/**
 * CampusNest backup job: run by cron.
 *
 *   node backup.js            backup + email the admin a report
 *   node backup.js --no-mail  backup only (used for the every-6-hours run)
 *
 * What it does
 *   1. Exports users + students from MySQL to ./backups/campusnest-<time>.json  (chmod 600)
 *   2. Runs mysqldump (if installed) to ./backups/student_portal-<time>.sql.gz
 *   3. Optionally copies both to BACKUP_COPY_DIR (a mounted drive, rsync target, etc.)
 *   4. Deletes backups older than BACKUP_RETENTION_DAYS (default 14)
 *   5. Emails the admin a report (success or failure)
 *
 * .env needs: DB_*, SMTP_*, MAIL_FROM, ADMIN_EMAIL
 * Optional:   BACKUP_DIR, BACKUP_COPY_DIR, BACKUP_RETENTION_DAYS
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const mysql = require('mysql2/promise');
const { sendMail } = require('./mailer');
const { dailyBackup } = require('./email-templates');

const sendReport = !process.argv.includes('--no-mail');
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || './backups');
const COPY_DIR = process.env.BACKUP_COPY_DIR ? path.resolve(process.env.BACKUP_COPY_DIR) : null;
const RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 14);
const ADMIN = process.env.ADMIN_EMAIL || process.env.DEFAULT_ADMIN_EMAIL;

const stamp = new Date().toISOString().replace(/[:.]/g, '-');

function dumpSql(file) {
  return new Promise((resolve, reject) => {
    const args = [
      `-h${process.env.DB_HOST || '127.0.0.1'}`,
      `-P${process.env.DB_PORT || 3306}`,
      `-u${process.env.DB_USER || 'root'}`,
      '--single-transaction',
      '--routines',
      process.env.DB_NAME || 'student_portal',
    ];
    // password via env, so it does not show up in `ps`
    const p = spawn('mysqldump', args, { env: { ...process.env, MYSQL_PWD: process.env.DB_PASSWORD || '' } });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => reject(e.code === 'ENOENT' ? Object.assign(new Error('mysqldump not installed'), { skip: true }) : e));
    const out = fs.createWriteStream(file, { mode: 0o600 });
    p.stdout.pipe(zlib.createGzip()).pipe(out);
    out.on('finish', () => (/error/i.test(err) ? reject(new Error(err.trim())) : resolve()));
  });
}

function prune() {
  const limit = Date.now() - RETENTION_DAYS * 864e5;
  let removed = 0;
  if (!fs.existsSync(BACKUP_DIR)) return 0;
  for (const f of fs.readdirSync(BACKUP_DIR)) {
    if (!/^(campusnest|student_portal)-/.test(f)) continue;
    const full = path.join(BACKUP_DIR, f);
    if (fs.statSync(full).mtimeMs < limit) {
      fs.unlinkSync(full);
      removed++;
    }
  }
  return removed;
}

async function run() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const started = new Date();
  const destinations = [];
  const summary = [];
  let status = 'SUCCESS';
  let error;

  let dbConnection = null;
  let users = [];
  let students = [];

  try {
    // Attempt connecting via MySQL first
    try {
      dbConnection = await mysql.createConnection({
        host: process.env.DB_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'student_portal',
        connectTimeout: 2000,
      });
      const [u] = await dbConnection.query('SELECT * FROM users');
      const [s] = await dbConnection.query('SELECT * FROM students');
      users = u;
      students = s;
    } catch (mysqlErr) {
      // Graceful fallback to multi-engine db adapter (SQLite / PostgreSQL)
      const db = require('./db');
      await db.init();
      users = await db.q('SELECT * FROM users');
      students = await db.q('SELECT * FROM students');
    }

    // 1) JSON export
    const jsonFile = path.join(BACKUP_DIR, `campusnest-${stamp}.json`);
    fs.writeFileSync(jsonFile, JSON.stringify({ createdAt: started.toISOString(), users, students }, null, 2), { mode: 0o600 });
    summary.push({ value: users.length, label: 'Users Backed Up' }, { value: students.length, label: 'Students Backed Up' });
    destinations.push({ ok: true, title: 'Local Device (JSON)', detail: `Location: ${path.relative(process.cwd(), jsonFile)} | ${(fs.statSync(jsonFile).size / 1024).toFixed(1)} KB` });

    // 2) SQL dump
    const sqlFile = path.join(BACKUP_DIR, `student_portal-${stamp}.sql.gz`);
    try {
      await dumpSql(sqlFile);
      destinations.push({ ok: true, title: 'MySQL Dump (.sql.gz)', detail: `Location: ${path.relative(process.cwd(), sqlFile)} | Structure + data` });
    } catch (e) {
      if (e.skip) destinations.push({ ok: null, title: 'MySQL Dump (.sql.gz)', detail: 'Skipped: mysqldump is not installed on this server' });
      else throw e;
    }

    // 3) optional off-device copy
    if (COPY_DIR) {
      fs.mkdirSync(COPY_DIR, { recursive: true });
      for (const f of fs.readdirSync(BACKUP_DIR).filter((n) => n.includes(stamp))) {
        fs.copyFileSync(path.join(BACKUP_DIR, f), path.join(COPY_DIR, f));
      }
      destinations.push({ ok: true, title: 'Off-device copy', detail: `Folder: ${COPY_DIR}` });
    } else {
      destinations.push({ ok: null, title: 'Off-device copy', detail: 'Not configured (set BACKUP_COPY_DIR in .env)' });
    }

    // 4) retention
    const removed = prune();
    summary.push({ value: fs.readdirSync(BACKUP_DIR).length, label: 'Files in backups/' }, { value: removed, label: `Old files removed (>${RETENTION_DAYS}d)` });
  } catch (e) {
    status = 'FAILED';
    error = e.stack || e.message;
    destinations.push({ ok: false, title: 'Backup', detail: e.message });
    console.error('[backup] FAILED:', e);
  } finally {
    if (dbConnection) await dbConnection.end().catch(() => {});
  }

  console.log(`[backup] ${status} at ${new Date().toISOString()}`);

  if (sendReport) {
    if (!ADMIN) {
      console.error('[backup] ADMIN_EMAIL not set: report not sent');
    } else {
      const { subject, html } = dailyBackup({
        adminEmail: ADMIN,
        status,
        summary,
        destinations,
        schedule: [
          'Daily Email Report: 1:31 am (cron, Asia/Kolkata)',
          'Local JSON + SQL backup: every 6 hours (cron, no email)',
          `Retention: last ${RETENTION_DAYS} days`,
        ],
        generatedAt: new Date(),
        error,
      });
      await sendMail({ to: ADMIN, subject, html });
      console.log(`[backup] report sent to ${ADMIN}`);
    }
  }
  if (status === 'FAILED') process.exitCode = 1;
}

run().catch((e) => {
  console.error('[backup] fatal:', e);
  process.exit(1);
});


// Multi-engine database layer: PostgreSQL / MySQL with automatic local SQLite fallback for testing.
// Tables are created automatically on first start.
const path = require('path');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

let clientType = 'none'; // 'pg', 'mysql', or 'sqlite'
let pgPool = null;
let mysqlPool = null;
let sqliteDb = null;

function toPgSql(sql) {
  let paramIndex = 1;
  let pgSql = sql.replace(/\?/g, () => `$${paramIndex++}`);
  pgSql = pgSql.replace(/`([^`]+)`/g, '"$1"');
  return pgSql;
}

async function tryPostgres() {
  const { Pool } = require('pg');
  const connectionString = process.env.DATABASE_URL || undefined;
  const config = connectionString
    ? {
        connectionString,
        connectionTimeoutMillis: 5000,
        ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false },
      }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: process.env.DB_NAME || 'aether_client',
        connectionTimeoutMillis: 2500,
        ssl: String(process.env.DATABASE_SSL) === 'true' ? { rejectUnauthorized: false } : false,
      };

  const pool = new Pool(config);
  await pool.query('SELECT 1');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id              CHAR(36)     NOT NULL PRIMARY KEY,
      name            VARCHAR(80)  NOT NULL,
      email           VARCHAR(120) NOT NULL UNIQUE,
      password_hash   VARCHAR(100) NOT NULL,
      active          SMALLINT     NOT NULL DEFAULT 0,
      role            VARCHAR(20)  NOT NULL DEFAULT 'user',
      activation_hash CHAR(64)     NULL,
      activation_exp  BIGINT       NULL,
      reset_hash      CHAR(64)     NULL,
      reset_exp       BIGINT       NULL,
      created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_users_activation ON users (activation_hash);
    CREATE INDEX IF NOT EXISTS idx_users_reset ON users (reset_hash);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'user';
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS students (
      id           SERIAL       PRIMARY KEY,
      user_id      CHAR(36)     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id   VARCHAR(20)  NOT NULL UNIQUE,
      name         VARCHAR(80)  NOT NULL,
      gender       VARCHAR(20)  NOT NULL DEFAULT '',
      dob          DATE         NOT NULL,
      address      VARCHAR(300) NOT NULL,
      degree       VARCHAR(30)  NOT NULL,
      group_name   VARCHAR(40)  NOT NULL,
      father_name  VARCHAR(80)  NOT NULL,
      contact      VARCHAR(15)  NOT NULL,
      languages    VARCHAR(255) NOT NULL,
      submitted_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  pgPool = pool;
  clientType = 'pg';
  const targetHost = config.host || 'PostgreSQL';
  const targetDb = config.database || process.env.DB_NAME || 'aether_client';
  console.log(`[db] Connected to PostgreSQL at ${targetHost}/${targetDb}`);
}

async function tryMysql() {
  const mysql = require('mysql2/promise');
  const cfg = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'student_portal',
    connectTimeout: 2500,
  };

  try {
    const boot = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      connectTimeout: 2500,
    });
    await boot.query(`CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await boot.end();
  } catch (e) {
    if (e.code !== 'ER_DBACCESS_DENIED_ERROR' && e.code !== 'ER_ACCESS_DENIED_ERROR') throw e;
  }

  const pool = mysql.createPool({ ...cfg, waitForConnections: true, connectionLimit: 10, dateStrings: true, charset: 'utf8mb4' });
  await pool.query('SELECT 1');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id              CHAR(36)     NOT NULL PRIMARY KEY,
      name            VARCHAR(80)  NOT NULL,
      email           VARCHAR(120) NOT NULL UNIQUE,
      password_hash   VARCHAR(100) NOT NULL,
      active          TINYINT(1)   NOT NULL DEFAULT 0,
      role            VARCHAR(20)  NOT NULL DEFAULT 'user',
      activation_hash CHAR(64)     NULL,
      activation_exp  BIGINT       NULL,
      reset_hash      CHAR(64)     NULL,
      reset_exp       BIGINT       NULL,
      created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_activation (activation_hash),
      INDEX idx_reset (reset_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  try {
    const [cols] = await pool.query(`SHOW COLUMNS FROM users LIKE 'role'`);
    if (!cols.length) {
      await pool.query(`ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'user'`);
    }
  } catch {}

  await pool.query(`
    CREATE TABLE IF NOT EXISTS students (
      id           INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id      CHAR(36)     NOT NULL,
      student_id   VARCHAR(20)  NOT NULL UNIQUE,
      name         VARCHAR(80)  NOT NULL,
      gender       VARCHAR(20)  NOT NULL DEFAULT '',
      dob          DATE         NOT NULL,
      address      VARCHAR(300) NOT NULL,
      degree       VARCHAR(30)  NOT NULL,
      group_name   VARCHAR(40)  NOT NULL,
      father_name  VARCHAR(80)  NOT NULL,
      contact      VARCHAR(15)  NOT NULL,
      languages    VARCHAR(255) NOT NULL,
      submitted_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_students_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  mysqlPool = pool;
  clientType = 'mysql';
  console.log(`[db] Connected to MySQL ${cfg.host}:${cfg.port}/${cfg.database}`);
}

function initSqlite() {
  const Database = require('better-sqlite3');
  const isVercel = Boolean(process.env.VERCEL);
  const dbDir = isVercel ? '/tmp' : __dirname;
  const dbPath = path.join(dbDir, 'student_portal.db');
  const db = new Database(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id              TEXT         NOT NULL PRIMARY KEY,
      name            TEXT         NOT NULL,
      email           TEXT         NOT NULL UNIQUE,
      password_hash   TEXT         NOT NULL,
      active          INTEGER      NOT NULL DEFAULT 0,
      role            TEXT         NOT NULL DEFAULT 'user',
      activation_hash TEXT         NULL,
      activation_exp  INTEGER      NULL,
      reset_hash      TEXT         NULL,
      reset_exp       INTEGER      NULL,
      created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_users_activation ON users (activation_hash);
    CREATE INDEX IF NOT EXISTS idx_users_reset ON users (reset_hash);

    CREATE TABLE IF NOT EXISTS students (
      id           INTEGER      PRIMARY KEY AUTOINCREMENT,
      user_id      TEXT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id   TEXT         NOT NULL UNIQUE,
      name         TEXT         NOT NULL,
      gender       TEXT         NOT NULL DEFAULT '',
      dob          TEXT         NOT NULL,
      address      TEXT         NOT NULL,
      degree       TEXT         NOT NULL,
      group_name   TEXT         NOT NULL,
      father_name  TEXT         NOT NULL,
      contact      TEXT         NOT NULL,
      languages    TEXT         NOT NULL,
      submitted_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('role')) {
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';");
  }

  sqliteDb = db;
  clientType = 'sqlite';
  console.log(`[db] Using local SQLite database file: ${dbPath}`);
}

async function autoCreateAdmin() {
  const email = (process.env.DEFAULT_ADMIN_EMAIL || 'user.cad75@gmail.com').trim().toLowerCase();
  const password = process.env.DEFAULT_ADMIN_PASSWORD || '@Ravi7pspk';
  const name = process.env.DEFAULT_ADMIN_NAME || 'Bhargavi';

  if (!email || !password) return;

  const existing = await findUserByEmail(email);
  if (!existing) {
    const id = crypto.randomUUID();
    const hash = await bcrypt.hash(password, 10);
    await q('INSERT INTO users (id, name, email, password_hash, active, role) VALUES (?,?,?,?,?,?)', [
      id,
      name,
      email,
      hash,
      1,
      'admin',
    ]);
    console.log(`[admin] Auto-created default admin user: ${email} (role: admin, active: 1)`);
  } else {
    await q("UPDATE users SET role = 'admin', active = 1 WHERE id = ?", [existing.id]);
    console.log(`[admin] Verified default admin account: ${email} (role: admin, active: 1)`);
  }

  // Ensure all non-admin accounts have role 'user'
  await q("UPDATE users SET role = 'user' WHERE LOWER(email) != ? AND role = 'admin'", [email]);
}

async function init() {
  const isPostgresPreferred =
    Boolean(process.env.DATABASE_URL) ||
    String(process.env.DB_PORT) === '5432' ||
    String(process.env.DB_NAME) === 'aether_client' ||
    String(process.env.DB_DRIVER) === 'postgres';

  if (isPostgresPreferred) {
    try {
      await tryPostgres();
    } catch (err) {
      console.warn(`[db] PostgreSQL not accessible (${err.message || 'connection failed'}).`);
      console.warn('[db] Automatically falling back to local SQLite database so localhost testing works smoothly.');
      initSqlite();
    }
  } else {
    try {
      await tryMysql();
    } catch (err) {
      console.warn(`[db] MySQL not accessible (${err.message || 'connection failed'}).`);
      console.warn('[db] Automatically falling back to local SQLite database so localhost testing works smoothly.');
      initSqlite();
    }
  }

  await autoCreateAdmin();
}

async function q(sql, params = []) {
  if (clientType === 'pg') {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows;
  }

  if (clientType === 'mysql') {
    const [rows] = await mysqlPool.execute(sql, params);
    return rows;
  }

  if (clientType === 'sqlite') {
    const upper = sql.trim().toUpperCase();
    if (upper.startsWith('SELECT') || upper.startsWith('PRAGMA')) {
      return sqliteDb.prepare(sql).all(params);
    } else {
      return sqliteDb.prepare(sql).run(params);
    }
  }

  throw new Error('Database not initialized');
}

async function one(sql, params = []) {
  if (clientType === 'pg') {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows[0] || null;
  }

  if (clientType === 'mysql') {
    const [rows] = await mysqlPool.execute(sql, params);
    return rows[0] || null;
  }

  if (clientType === 'sqlite') {
    const row = sqliteDb.prepare(sql).get(params);
    return row || null;
  }

  throw new Error('Database not initialized');
}

const findUserByEmail = (email) => one('SELECT * FROM users WHERE LOWER(email) = ?', [String(email).toLowerCase()]);
const findUserById = (id) => one('SELECT * FROM users WHERE id = ?', [id]);

// Admin Data Access Methods
async function getAllStudents({ search = '', degree = '' } = {}) {
  let sql = `
    SELECT 
      s.id,
      s.user_id AS userId,
      s.student_id AS studentId,
      s.name,
      s.gender,
      s.dob,
      s.address,
      s.degree,
      s.group_name AS "group",
      s.father_name AS fatherName,
      s.contact,
      s.languages,
      s.submitted_at AS submittedAt,
      u.email AS submittedByEmail,
      u.name AS submittedByName
    FROM students s
    LEFT JOIN users u ON s.user_id = u.id
    WHERE 1=1
  `;
  const params = [];

  if (degree) {
    sql += ' AND s.degree = ?';
    params.push(degree);
  }

  if (search) {
    const term = `%${search.trim()}%`;
    sql += ' AND (s.student_id LIKE ? OR s.name LIKE ? OR s.father_name LIKE ? OR s.contact LIKE ? OR s.address LIKE ?)';
    params.push(term, term, term, term, term);
  }

  sql += ' ORDER BY s.id DESC';
  const rows = await q(sql, params);
  return rows.map((r) => ({
    ...r,
    languages:
      typeof r.languages === 'string'
        ? r.languages.split(',').filter(Boolean)
        : Array.isArray(r.languages)
        ? r.languages
        : [],
  }));
}

async function getStudentById(id) {
  const row = await one(
    `
    SELECT 
      s.id,
      s.user_id AS userId,
      s.student_id AS studentId,
      s.name,
      s.gender,
      s.dob,
      s.address,
      s.degree,
      s.group_name AS "group",
      s.father_name AS fatherName,
      s.contact,
      s.languages,
      s.submitted_at AS submittedAt,
      u.email AS submittedByEmail,
      u.name AS submittedByName
    FROM students s
    LEFT JOIN users u ON s.user_id = u.id
    WHERE s.id = ?
  `,
    [id]
  );
  if (!row) return null;
  return {
    ...row,
    languages:
      typeof row.languages === 'string'
        ? row.languages.split(',').filter(Boolean)
        : Array.isArray(row.languages)
        ? row.languages
        : [],
  };
}

async function createStudent(s, userId) {
  const langs = Array.isArray(s.languages) ? s.languages.join(',') : String(s.languages || '');
  await q(
    `INSERT INTO students (user_id, student_id, name, gender, dob, address, degree, group_name, father_name, contact, languages)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [userId, s.studentId, s.name, s.gender || '', s.dob, s.address, s.degree, s.group, s.fatherName, s.contact, langs]
  );
  return await one('SELECT * FROM students WHERE student_id = ?', [s.studentId]);
}

async function updateStudent(id, s) {
  const langs = Array.isArray(s.languages) ? s.languages.join(',') : String(s.languages || '');
  await q(
    `UPDATE students 
     SET student_id = ?, name = ?, gender = ?, dob = ?, address = ?, degree = ?, group_name = ?, father_name = ?, contact = ?, languages = ?
     WHERE id = ?`,
    [s.studentId, s.name, s.gender || '', s.dob, s.address, s.degree, s.group, s.fatherName, s.contact, langs, id]
  );
  return await getStudentById(id);
}

async function deleteStudent(id) {
  const existing = await getStudentById(id);
  if (!existing) return null;
  await q('DELETE FROM students WHERE id = ?', [id]);
  return existing;
}

async function getStats() {
  const all = await q('SELECT degree, languages FROM students');
  const total = all.length;
  const degreeMap = {};
  all.forEach((r) => {
    degreeMap[r.degree] = (degreeMap[r.degree] || 0) + 1;
  });
  const topDegree = Object.entries(degreeMap).sort((a, b) => b[1] - a[1])[0] || ['None', 0];
  return {
    totalStudents: total,
    degreeCounts: degreeMap,
    topDegree: topDegree[0],
    topDegreeCount: topDegree[1],
  };
}

module.exports = {
  init,
  q,
  one,
  findUserByEmail,
  findUserById,
  getAllStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  getStats,
};

require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const db = require('./db');
const { sendMail, templates } = require('./mailer');

const PORT = process.env.PORT || 3000;
const BASE = process.env.BASE_URL || `http://localhost:${PORT}`;
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const ADMIN_EMAIL = (process.env.DEFAULT_ADMIN_EMAIL || 'user.cad75@gmail.com').trim().toLowerCase();

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

// Auto-initialize DB before any route handler (ensures serverless & Vercel readiness)
let dbInitPromise = null;
function ensureDb() {
  if (!dbInitPromise) {
    dbInitPromise = db.init();
  }
  return dbInitPromise;
}
app.use(async (req, res, next) => {
  try {
    await ensureDb();
    next();
  } catch (err) {
    next(err);
  }
});

// ---------- protected page routes (must be before static) ----------
// These serve HTML files only to authenticated users, redirecting others to /
const pageAuth = (req, res, next) => {
  try {
    const p = jwt.verify(req.cookies.sid, SECRET);
    if (p && p.id) return next();
  } catch {}
  res.redirect('/?next=' + encodeURIComponent(req.path));
};

const pageAdminAuth = (req, res, next) => {
  try {
    const p = jwt.verify(req.cookies.sid, SECRET);
    if (p && p.id) {
      // We'll verify admin role in the route handler; here just ensure logged in
      return next();
    }
  } catch {}
  res.redirect('/?next=' + encodeURIComponent(req.path));
};

app.get('/admin.html', pageAdminAuth, async (req, res) => {
  try {
    const p = jwt.verify(req.cookies.sid, SECRET);
    const user = await db.findUserById(p.id);
    if (!user || !user.active || !isAdmin(user)) {
      return res.redirect('/register.html');
    }
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
  } catch {
    res.redirect('/');
  }
});

app.get('/register.html', pageAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'register.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '');
const strongPw = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 72 && /[A-Za-z]/.test(p) && /\d/.test(p);
const clean = (s, max = 200) => String(s ?? '').trim().slice(0, max);
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isAdmin = (user) => Boolean(user && (user.role === 'admin' || String(user.email).trim().toLowerCase() === ADMIN_EMAIL));

// naive in-memory rate limiter (per IP + route)
const hits = new Map();
const limit = (max, windowMs) => (req, res, next) => {
  const key = req.ip + req.path;
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) return res.status(429).json({ error: 'Too many attempts. Please wait a minute and try again.' });
  arr.push(now);
  hits.set(key, arr);
  next();
};

const auth = wrap(async (req, res, next) => {
  try {
    const p = jwt.verify(req.cookies.sid, SECRET);
    const user = await db.findUserById(p.id);
    if (!user || !user.active) throw new Error('invalid');
    user.isAdmin = isAdmin(user);
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Please sign in.' });
  }
});

const adminAuth = [
  auth,
  (req, res, next) => {
    if (!req.user.isAdmin) {
      return res.status(403).json({ error: 'Access denied: Administrator privileges required.' });
    }
    next();
  },
];

const emailTemplates = require('./email-templates');

async function issueActivation(user) {
  const token = newToken();
  await db.q('UPDATE users SET activation_hash = ?, activation_exp = ? WHERE id = ?', [
    sha(token),
    Date.now() + 24 * 3600 * 1000,
    user.id,
  ]);
  const m = emailTemplates.accountCreated({
    name: user.name,
    email: user.email,
    userId: user.id,
    activationLink: `${BASE}/api/auth/activate?token=${token}`,
  });
  return sendMail({ to: user.email, ...m });
}

// ---------- auth routes ----------
app.post(
  '/api/auth/signup',
  limit(10, 60000),
  wrap(async (req, res) => {
    const name = clean(req.body.name, 80),
      email = clean(req.body.email, 120).toLowerCase(),
      password = req.body.password;

    if (name.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
    if (!emailOk(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!strongPw(password)) return res.status(400).json({ error: 'Password needs 8+ characters with letters and numbers.' });
    if (req.body.terms !== true) return res.status(400).json({ error: 'Please accept the Terms of Service and Privacy Policy.' });

    const existing = await db.findUserByEmail(email);
    if (existing) {
      if (!existing.active) {
        // Recover inactive account from a previous failed attempt
        const pwHash = await bcrypt.hash(password, 10);
        await db.q('UPDATE users SET name = ?, password_hash = ?, active = 1, activation_hash = NULL, activation_exp = NULL WHERE id = ?', [
          name,
          pwHash,
          existing.id,
        ]);
        const token = jwt.sign({ id: existing.id }, SECRET, { expiresIn: '8h' });
        res.cookie('sid', token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: BASE.startsWith('https'),
        });
        return res.json({
          ok: true,
          autoLogin: true,
          message: 'Account activated! Welcome to CampusNest.',
          redirect: '/register.html',
        });
      }
      return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
    }

    const user = { id: crypto.randomUUID(), name, email };
    // Regular signups are always assigned the 'user' role and activated immediately
    await db.q('INSERT INTO users (id, name, email, password_hash, role, active) VALUES (?,?,?,?,?,?)', [
      user.id,
      name,
      email,
      await bcrypt.hash(password, 10),
      'user',
      1,
    ]);

    // Send welcome email in background (non-blocking so signup never fails on email delays)
    issueActivation(user).catch((err) => {
      console.warn('[mail] Welcome email notice:', err.message);
    });

    // Auto-login newly registered user
    const token = jwt.sign({ id: user.id }, SECRET, { expiresIn: '8h' });
    res.cookie('sid', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: BASE.startsWith('https'),
    });

    res.json({
      ok: true,
      autoLogin: true,
      message: 'Account created! Welcome to CampusNest.',
      redirect: '/register.html',
    });
  })
);

app.get(
  '/api/auth/activate',
  wrap(async (req, res) => {
    const h = sha(String(req.query.token || ''));
    const user = await db.one('SELECT * FROM users WHERE activation_hash = ? AND activation_exp > ?', [h, Date.now()]);
    if (!user) return res.redirect('/?msg=activation_failed');
    await db.q('UPDATE users SET active = 1, activation_hash = NULL, activation_exp = NULL WHERE id = ?', [user.id]);
    sendMail({ to: user.email, ...templates.activated(user.name, BASE) }).catch(console.error);
    res.redirect('/?msg=activated');
  })
);

app.post(
  '/api/auth/resend',
  limit(5, 60000),
  wrap(async (req, res) => {
    const user = await db.findUserByEmail(clean(req.body.email, 120));
    if (user && !user.active) await issueActivation(user);
    res.json({ ok: true, message: 'If that account needs activation, a new email is on its way.' });
  })
);

app.post(
  '/api/auth/login',
  limit(10, 60000),
  wrap(async (req, res) => {
    const user = await db.findUserByEmail(clean(req.body.email, 120));
    const ok = user && (await bcrypt.compare(String(req.body.password || ''), user.password_hash));
    if (!ok) return res.status(401).json({ error: 'Incorrect email or password.' });
    if (!user.active) return res.status(403).json({ error: 'Please activate your account first. Check your email.', needsActivation: true });

    const userIsAdmin = isAdmin(user);
    const remember = !!req.body.remember;
    const token = jwt.sign({ id: user.id }, SECRET, { expiresIn: remember ? '30d' : '8h' });
    res.cookie('sid', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: BASE.startsWith('https'),
      maxAge: remember ? 30 * 864e5 : undefined,
    });
    res.json({
      ok: true,
      name: user.name,
      isAdmin: userIsAdmin,
      redirect: userIsAdmin ? '/admin.html' : '/register.html',
    });
  })
);

app.post(
  '/api/auth/forgot',
  limit(5, 60000),
  wrap(async (req, res) => {
    const user = await db.findUserByEmail(clean(req.body.email, 120));
    if (user) {
      const token = newToken();
      await db.q('UPDATE users SET reset_hash = ?, reset_exp = ? WHERE id = ?', [sha(token), Date.now() + 30 * 60 * 1000, user.id]);
      const m = emailTemplates.resetPassword({
        name: user.name,
        email: user.email,
        resetLink: `${BASE}/reset.html?token=${token}`,
        expiresInMinutes: 30,
      });
      sendMail({ to: user.email, ...m }).catch(console.error);
    }
    res.json({ ok: true, message: 'If that email is registered, a reset link has been sent.' });
  })
);

app.post(
  '/api/auth/reset',
  limit(10, 60000),
  wrap(async (req, res) => {
    const h = sha(String(req.query.token || req.body.token || ''));
    const user = await db.one('SELECT * FROM users WHERE reset_hash = ? AND reset_exp > ?', [h, Date.now()]);
    if (!user) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    if (!strongPw(req.body.password)) return res.status(400).json({ error: 'Password needs 8+ characters with letters and numbers.' });

    await db.q('UPDATE users SET password_hash = ?, active = 1, reset_hash = NULL, reset_exp = NULL WHERE id = ?', [
      await bcrypt.hash(req.body.password, 10),
      user.id,
    ]);
    sendMail({ to: user.email, ...templates.passwordChanged(user.name, BASE) }).catch(console.error);
    res.json({ ok: true, message: 'Password updated. You can sign in now.' });
  })
);

app.post(
  '/api/auth/change-password',
  auth,
  limit(10, 60000),
  wrap(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const user = await db.findUserById(req.user.id);
    const ok = user && (await bcrypt.compare(String(currentPassword || ''), user.password_hash));
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect.' });
    if (!strongPw(newPassword)) return res.status(400).json({ error: 'New password needs 8+ characters with letters and numbers.' });
    if (currentPassword === newPassword) return res.status(400).json({ error: 'New password must be different from current password.' });

    await db.q('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(newPassword, 10), user.id]);
    sendMail({ to: user.email, ...templates.passwordChanged(user.name, BASE) }).catch(console.error);
    res.json({ ok: true, message: 'Password updated successfully!' });
  })
);

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('sid');
  res.json({ ok: true });
});

app.get('/api/admin/test-email', adminAuth, async (req, res) => {
  try {
    const to = req.query.to || req.user.email;
    const testResult = await sendMail({
      to,
      subject: 'CampusNest SMTP Live Test',
      html: '<h3>CampusNest SMTP Test</h3><p>If you see this, your email delivery is working!</p>',
      text: 'CampusNest SMTP Test: If you see this, your email delivery is working!',
    });
    res.json({ ok: true, to, testResult });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/me', async (req, res) => {
  try {
    if (!req.cookies.sid) {
      return res.json({ authenticated: false });
    }
    const p = jwt.verify(req.cookies.sid, SECRET);
    const user = await db.findUserById(p.id);
    if (!user || !user.active) {
      return res.json({ authenticated: false });
    }
    user.isAdmin = isAdmin(user);
    res.json({
      authenticated: true,
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isAdmin: user.isAdmin,
    });
  } catch {
    res.json({ authenticated: false });
  }
});

// ---------- student registration options and validation ----------
const DEGREES = {
  'B.Tech': ['CSE', 'ECE', 'EEE', 'Mechanical', 'Civil', 'IT'],
  'B.Sc': ['Computer Science', 'Maths', 'Physics', 'Chemistry'],
  'B.Com': ['General', 'Computers', 'Accounting'],
  'BBA': ['Marketing', 'Finance', 'HR'],
  'MBA': ['Marketing', 'Finance', 'HR', 'Analytics'],
  'M.Tech': ['CSE', 'VLSI', 'AI & ML'],
};
const LANGS = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Urdu', 'Other'];

function validateStudentInput(b) {
  const errors = {};
  const s = {
    studentId: clean(b.studentId, 20),
    name: clean(b.name, 80),
    gender: clean(b.gender, 20),
    dob: clean(b.dob, 10),
    address: clean(b.address, 300),
    degree: clean(b.degree, 30),
    group: clean(b.group, 40),
    fatherName: clean(b.fatherName, 80),
    contact: clean(b.contact, 15),
    languages: (Array.isArray(b.languages)
      ? b.languages
      : typeof b.languages === 'string'
      ? b.languages.split(',')
      : []
    )
      .map((l) => l.trim())
      .filter((l) => LANGS.includes(l)),
  };

  if (!/^[A-Za-z0-9-]{3,20}$/.test(s.studentId)) errors.studentId = 'Use 3-20 letters/numbers.';
  if (s.name.length < 2) errors.name = 'Enter the student name.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.dob) || isNaN(new Date(s.dob)) || new Date(s.dob) > new Date())
    errors.dob = 'Enter a valid date of birth.';
  if (s.address.length < 5) errors.address = 'Enter the address.';
  if (!DEGREES[s.degree]) errors.degree = 'Choose a degree.';
  else if (!DEGREES[s.degree].includes(s.group)) errors.group = 'Choose a group.';
  if (s.fatherName.length < 2) errors.fatherName = "Enter father's name.";
  if (!/^[6-9]\d{9}$/.test(s.contact)) errors.contact = 'Enter a valid 10-digit mobile number.';
  if (!s.languages.length) errors.languages = 'Pick at least one language.';

  return { s, errors, isValid: Object.keys(errors).length === 0 };
}

app.get('/api/options', (req, res) => res.json({
  degrees: DEGREES,
  languages: LANGS,
  whatsappNumber: (process.env.WHATSAPP_NUMBER || '919848012345').replace(/\D/g, '')
}));

// Regular user student submission
app.post(
  '/api/students',
  auth,
  wrap(async (req, res) => {
    const { s, errors, isValid } = validateStudentInput(req.body);
    if (!isValid) return res.status(400).json({ error: 'Please fix the highlighted fields.', errors });

    try {
      await db.createStudent(s, req.user.id);
      const conf = emailTemplates.formSubmission({
        name: req.user.name,
        email: req.user.email,
        student: { student_id: s.studentId, name: s.name, degree: s.degree, group_name: s.group, languages: s.languages },
      });
      sendMail({ to: req.user.email, ...conf }).catch(console.error);
    } catch (e) {
      if (
        e.code === 'ER_DUP_ENTRY' ||
        e.code === '23505' ||
        e.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        /UNIQUE constraint/i.test(e.message || '')
      ) {
        return res
          .status(409)
          .json({ error: 'That Student ID is already registered.', errors: { studentId: 'Already registered.' } });
      }
      throw e;
    }
    // Return the new student record id for edit mode
  const created = await db.one('SELECT id FROM students WHERE student_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1', [s.studentId, req.user.id]);
  res.json({ ok: true, message: 'Registration submitted successfully!', student: { ...s, id: created ? created.id : null } });
  })
);

app.get(
  '/api/students',
  auth,
  wrap(async (req, res) => {
    const rows = await db.q(
      'SELECT student_id AS studentId, name, gender, dob, address, degree, group_name AS "group", father_name AS fatherName, contact, languages, submitted_at AS submittedAt FROM students WHERE user_id = ? ORDER BY id DESC',
      [req.user.id]
    );
    res.json(
      rows.map((r) => ({
        ...r,
        languages: typeof r.languages === 'string' ? r.languages.split(',').filter(Boolean) : r.languages || [],
      }))
    );
  })
);

// Student self-edit: get own record by DB row id
app.get(
  '/api/students/:id',
  auth,
  wrap(async (req, res) => {
    const student = await db.one(
      'SELECT id, student_id AS studentId, name, gender, dob, address, degree, group_name AS "group", father_name AS fatherName, contact, languages, submitted_at AS submittedAt FROM students WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!student) return res.status(404).json({ error: 'Record not found or access denied.' });
    if (typeof student.languages === 'string') student.languages = student.languages.split(',').filter(Boolean);
    res.json({ ok: true, student });
  })
);

// Student self-edit: update own record
app.put(
  '/api/students/:id',
  auth,
  wrap(async (req, res) => {
    const existing = await db.one('SELECT id FROM students WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!existing) return res.status(404).json({ error: 'Record not found or access denied.' });

    const { s, errors, isValid } = validateStudentInput(req.body);
    if (!isValid) return res.status(400).json({ error: 'Please fix the highlighted fields.', errors });

    try {
      const updated = await db.updateStudent(req.params.id, s);
      res.json({ ok: true, message: 'Registration updated successfully!', student: { ...updated, id: req.params.id } });
    } catch (e) {
      if (
        e.code === 'ER_DUP_ENTRY' || e.code === '23505' ||
        e.code === 'SQLITE_CONSTRAINT_UNIQUE' || /UNIQUE constraint/i.test(e.message || '')
      ) {
        return res.status(409).json({ error: 'That Student ID is already registered.', errors: { studentId: 'Already registered.' } });
      }
      throw e;
    }
  })
);

// =============================================================================
// ADMIN API ROUTES (Protected: Only Default Admin Account)
// Student self-edit: get own record by DB row id
app.get(
  '/api/students/:id',
  auth,
  wrap(async (req, res) => {
    const student = await db.one(
      'SELECT id, student_id AS studentId, name, gender, dob, address, degree, group_name AS "group", father_name AS fatherName, contact, languages, submitted_at AS submittedAt FROM students WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!student) return res.status(404).json({ error: 'Record not found or access denied.' });
    if (typeof student.languages === 'string') student.languages = student.languages.split(',').filter(Boolean);
    res.json({ ok: true, student });
  })
);

// Student self-edit: update own record
app.put(
  '/api/students/:id',
  auth,
  wrap(async (req, res) => {
    const existing = await db.one('SELECT id FROM students WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!existing) return res.status(404).json({ error: 'Record not found or access denied.' });

    const { s, errors, isValid } = validateStudentInput(req.body);
    if (!isValid) return res.status(400).json({ error: 'Please fix the highlighted fields.', errors });

    try {
      const updated = await db.updateStudent(req.params.id, s);
      res.json({ ok: true, message: 'Registration updated successfully!', student: { ...updated, id: req.params.id } });
    } catch (e) {
      if (
        e.code === 'ER_DUP_ENTRY' || e.code === '23505' ||
        e.code === 'SQLITE_CONSTRAINT_UNIQUE' || /UNIQUE constraint/i.test(e.message || '')
      ) {
        return res.status(409).json({ error: 'That Student ID is already registered.', errors: { studentId: 'Already registered.' } });
      }
      throw e;
    }
  })
);

// =============================================================================

// 1. Read all submitted forms with stats and search/filter
app.get(
  '/api/admin/students',
  adminAuth,
  wrap(async (req, res) => {
    const search = clean(req.query.q || req.query.search, 100);
    const degree = clean(req.query.degree, 40);
    const students = await db.getAllStudents({ search, degree });
    const stats = await db.getStats();
    res.json({ ok: true, students, stats });
  })
);

// 2. Read single student
app.get(
  '/api/admin/students/:id',
  adminAuth,
  wrap(async (req, res) => {
    const student = await db.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student record not found.' });
    res.json({ ok: true, student });
  })
);

// 3. Create student (Admin manual entry)
app.post(
  '/api/admin/students',
  adminAuth,
  wrap(async (req, res) => {
    const { s, errors, isValid } = validateStudentInput(req.body);
    if (!isValid) return res.status(400).json({ error: 'Please fix the highlighted fields.', errors });

    try {
      const created = await db.createStudent(s, req.user.id);
      res.json({ ok: true, message: 'Student created successfully!', student: created });
    } catch (e) {
      if (
        e.code === 'ER_DUP_ENTRY' ||
        e.code === '23505' ||
        e.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        /UNIQUE constraint/i.test(e.message || '')
      ) {
        return res
          .status(409)
          .json({ error: 'That Student ID is already registered.', errors: { studentId: 'Already registered.' } });
      }
      throw e;
    }
  })
);

// 4. Update student
app.put(
  '/api/admin/students/:id',
  adminAuth,
  wrap(async (req, res) => {
    const existing = await db.getStudentById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Student record not found.' });

    const { s, errors, isValid } = validateStudentInput(req.body);
    if (!isValid) return res.status(400).json({ error: 'Please fix the highlighted fields.', errors });

    try {
      const updated = await db.updateStudent(req.params.id, s);
      res.json({ ok: true, message: 'Student record updated successfully!', student: updated });
    } catch (e) {
      if (
        e.code === 'ER_DUP_ENTRY' ||
        e.code === '23505' ||
        e.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        /UNIQUE constraint/i.test(e.message || '')
      ) {
        return res
          .status(409)
          .json({ error: 'That Student ID is already registered.', errors: { studentId: 'Already registered.' } });
      }
      throw e;
    }
  })
);

// 5. Delete student
app.delete(
  '/api/admin/students/:id',
  adminAuth,
  wrap(async (req, res) => {
    const deleted = await db.deleteStudent(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Student record not found.' });
    res.json({ ok: true, message: `Student ${deleted.name} (${deleted.studentId}) deleted successfully.`, student: deleted });
  })
);

// 6. Export backup (JSON or CSV)
app.get(
  '/api/admin/backup/export',
  adminAuth,
  wrap(async (req, res) => {
    const students = await db.getAllStudents();
    const format = String(req.query.format || 'json').toLowerCase();
    const dateStr = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const header = ['ID', 'Student ID', 'Name', 'Gender', 'DOB', 'Address', 'Degree', 'Group', 'Father Name', 'Contact', 'Languages', 'Submitted At', 'Submitted By'];
      const csvRows = [header.join(',')];
      students.forEach((r) => {
        const vals = [
          r.id,
          `"${String(r.studentId || '').replace(/"/g, '""')}"`,
          `"${String(r.name || '').replace(/"/g, '""')}"`,
          `"${String(r.gender || '').replace(/"/g, '""')}"`,
          `"${String(r.dob || '').replace(/"/g, '""')}"`,
          `"${String(r.address || '').replace(/"/g, '""')}"`,
          `"${String(r.degree || '').replace(/"/g, '""')}"`,
          `"${String(r.group || '').replace(/"/g, '""')}"`,
          `"${String(r.fatherName || '').replace(/"/g, '""')}"`,
          `"${String(r.contact || '').replace(/"/g, '""')}"`,
          `"${(Array.isArray(r.languages) ? r.languages.join('; ') : String(r.languages || '')).replace(/"/g, '""')}"`,
          `"${String(r.submittedAt || '').replace(/"/g, '""')}"`,
          `"${String(r.submittedByEmail || '').replace(/"/g, '""')}"`,
        ];
        csvRows.push(vals.join(','));
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="campusnest_students_${dateStr}.csv"`);
      return res.send(csvRows.join('\r\n'));
    }

    // Default JSON backup
    const backupData = {
      version: '1.0',
      appName: 'CampusNest Student Portal',
      exportTimestamp: new Date().toISOString(),
      exportedBy: req.user.email,
      totalRecords: students.length,
      students,
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="campusnest_backup_${dateStr}.json"`);
    res.send(JSON.stringify(backupData, null, 2));
  })
);

// 7. Import backup (JSON)
app.post(
  '/api/admin/backup/import',
  adminAuth,
  wrap(async (req, res) => {
    const data = req.body;
    let list = [];
    if (Array.isArray(data)) {
      list = data;
    } else if (data && Array.isArray(data.students)) {
      list = data.students;
    } else {
      return res.status(400).json({ error: 'Invalid backup format. Expected an array of student records or a { students: [...] } object.' });
    }

    if (!list.length) {
      return res.status(400).json({ error: 'No student records found in import payload.' });
    }

    let imported = 0,
      updated = 0,
      skipped = 0;
    const errors = [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const { s, errors: fieldErrs, isValid } = validateStudentInput(item);
      if (!isValid) {
        skipped++;
        errors.push({ index: i, studentId: item.studentId || `row ${i}`, error: Object.values(fieldErrs)[0] });
        continue;
      }

      // Check if student exists
      const existing = await db.one('SELECT id FROM students WHERE student_id = ?', [s.studentId]);
      if (existing) {
        await db.updateStudent(existing.id, s);
        updated++;
      } else {
        await db.createStudent(s, req.user.id);
        imported++;
      }
    }

    res.json({
      ok: true,
      message: `Import complete: ${imported} added, ${updated} updated, ${skipped} skipped.`,
      imported,
      updated,
      skipped,
      errors: errors.slice(0, 10),
    });
  })
);

// ---------- errors ----------
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

// Standalone execution (local node server.js) vs Serverless export (Vercel)
if (require.main === module) {
  ensureDb()
    .then(() => app.listen(PORT, () => console.log(`CampusNest running at ${BASE}`)))
    .catch((e) => {
      console.error('\n[db] Could not initialize database:', e.code || '', e.message);
      process.exit(1);
    });
}

module.exports = app;

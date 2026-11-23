# CampusNest · Student Registration Portal

Developed by **Bhargavi**

A full-stack student registration web app built with Node.js, Express, and SQLite (auto-fallback from PostgreSQL/MySQL). Features role-based authentication, an admin dashboard, email notifications, backup/restore, and a soft pastel clay-morphism UI.

---

## Table of Contents

1. [Requirements](#1-requirements)
2. [Installation](#2-installation)
3. [Environment Configuration](#3-environment-configuration)
4. [Database Setup](#4-database-setup)
5. [Running the App](#5-running-the-app)
6. [Admin Account](#6-admin-account)
7. [How to Use](#7-how-to-use)
8. [Email Setup (Gmail SMTP)](#8-email-setup-gmail-smtp)
9. [Backup System](#9-backup-system)
10. [Project Structure](#10-project-structure)
11. [API Reference](#11-api-reference)
12. [Troubleshooting](#12-troubleshooting)

---

## 1. Requirements

| Tool | Minimum version | Check |
|---|---|---|
| Node.js | 18 or newer | `node -v` |
| npm | 9 or newer | `npm -v` |
| PostgreSQL / MySQL | Optional | SQLite is used automatically if unavailable |

> **No database install needed for local development.** SQLite kicks in automatically.

---

## 2. Installation

```bash
# 1. Clone or download the project
cd C:\Users\<you>\Downloads\student-portal

# 2. Install dependencies
npm install

# 3. Create your environment file
copy .env.example .env
```

---

## 3. Environment Configuration

Open `.env` and fill in your values. All keys are explained below.

```ini
# ── Server ─────────────────────────────────────────────────────────────────
PORT=3000
BASE_URL=http://localhost:3000

# Session secret — change this to any long random string in production
JWT_SECRET=replace-with-a-long-random-string

# ── Email (Gmail SMTP) ──────────────────────────────────────────────────────
# See Section 8 for how to get a Gmail App Password
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_AUTH_REQUIRED=true
SMTP_USERNAME=your-email@gmail.com
SMTP_PASSWORD=your-16-character-app-password

EMAIL_FROM=CampusNest <your-email@gmail.com>
EMAIL_FROM_NAME=CampusNest
EMAIL_REPLY_TO=your-email@gmail.com
UNIVERSITY_DOMAIN=gmail.com
EMAIL_ENABLED=true
EMAIL_MAX_RETRIES=3
EMAIL_RETRY_DELAY_SECONDS=300

# ── WhatsApp Chat Support ───────────────────────────────────────────────────
# International format without '+' or spaces (e.g. 919848012345)
WHATSAPP_NUMBER=919848012345

# ── Admin Account ────────────────────────────────────────────────────────────
# This account is created automatically on first run
AUTO_CREATE_DEFAULT_ADMIN=true
DEFAULT_ADMIN_NAME=Bhargavi
DEFAULT_ADMIN_EMAIL=your-admin-email@gmail.com
DEFAULT_ADMIN_PASSWORD=YourStrongPassword@1

# ── Database (optional — SQLite is used if these are unreachable) ────────────
DB_HOST=localhost
DB_PORT=5432
DB_NAME=campusnest
DB_USER=postgres
DB_PASSWORD=postgres
DATABASE_SSL=false
```

> **Tip:** Generate a secure JWT secret with:
> ```bash
> node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
> ```

---

## 4. Database Setup

### Option A — SQLite (zero setup, recommended for development)

Do nothing. The app detects that PostgreSQL/MySQL is unavailable and automatically creates `student_portal.db` in the project folder.

### Option B — PostgreSQL

1. Install PostgreSQL from https://www.postgresql.org/download/
2. Open pgAdmin or `psql` and run:

```sql
CREATE DATABASE campusnest;
```

3. Set the matching values in `.env`:

```ini
DB_HOST=localhost
DB_PORT=5432
DB_NAME=campusnest
DB_USER=postgres
DB_PASSWORD=your_pg_password
```

4. Tables are created automatically on first run. You can also run them manually:

```bash
psql -U postgres -d campusnest -f schema.sql
```

### Option C — MySQL / MariaDB

1. Install MySQL from https://dev.mysql.com/downloads/installer/ (choose "Server only")
2. Open MySQL shell and run:

```sql
CREATE DATABASE campusnest CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

3. Set in `.env`:

```ini
DB_HOST=localhost
DB_PORT=3306
DB_NAME=campusnest
DB_USER=root
DB_PASSWORD=your_mysql_password
```

---

## 5. Running the App

```bash
node server.js
```

You should see:

```
[db] Using local SQLite database file: student_portal.db
[admin] Verified default admin account: your-admin@gmail.com (role: admin, active: 1)
CampusNest running at http://localhost:3000
```

Open **http://localhost:3000** in your browser.

To restart automatically on file changes (optional):

```bash
npm install -g nodemon
nodemon server.js
```

---

## 6. Admin Account

The admin account is **created automatically** when the server starts for the first time, using the values from `.env`:

```
Email:    DEFAULT_ADMIN_EMAIL (e.g. your-admin@gmail.com)
Password: DEFAULT_ADMIN_PASSWORD
Name:     DEFAULT_ADMIN_NAME (Bhargavi)
Role:     admin
```

- Only one admin account exists at a time.
- The admin logs in at the same login page as students (**http://localhost:3000**).
- After login, the admin is automatically redirected to the **Admin Dashboard** (`/admin.html`).
- Students are redirected to the **Registration Form** (`/register.html`).

---

## 7. How to Use

### Student Flow

| Step | Action |
|---|---|
| 1 | Go to **http://localhost:3000** and click **Sign up** |
| 2 | Enter your name, email, and password → click **Sign up** |
| 3 | Check your inbox for the activation email and click the button |
| 4 | Log in with your email and password |
| 5 | Fill out the **Student Registration Form** and click **Submit** |
| 6 | After submission — the form switches to edit mode. Update any field and click **Update Registration** |
| 7 | Click **Sign out** when done |

### Admin Flow

| Step | Action |
|---|---|
| 1 | Log in at **http://localhost:3000** using the admin email and password |
| 2 | You are taken to the **Admin Dashboard** automatically |
| 3 | View all student submissions in the table |
| 4 | Use the **Edit** (✏️) or **Delete** (🗑️) icons on any row |
| 5 | Search by name/student ID, or filter by degree using the controls at the top |
| 6 | Click **Export JSON** or **Export CSV** to download all data |
| 7 | Click **Import Backup** to restore from a JSON file |
| 8 | Click **Change Password** to update your admin password |
| 9 | Click **Sign out** to end the session |

---

## 8. Email Setup (Gmail SMTP)

### Step-by-step: get a Gmail App Password

1. Sign in to the Google account you want to use as the sender.
2. Go to **https://myaccount.google.com/security**
3. Under *How you sign in to Google*, enable **2-Step Verification** (required).
4. Go to **https://myaccount.google.com/apppasswords**
5. Choose app: **Mail** → device: **Other** → type `CampusNest` → click **Generate**.
6. Copy the 16-character password shown (e.g. `qozo vfsr lgui qyvh` — spaces are OK).
7. Paste it into `.env` as `SMTP_PASSWORD`.

### `.env` values for Gmail

```ini
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_AUTH_REQUIRED=true
SMTP_USERNAME=your-email@gmail.com
SMTP_PASSWORD=qozo vfsr lgui qyvh
EMAIL_FROM=CampusNest <your-email@gmail.com>
EMAIL_ENABLED=true
```

---

## 9. Backup System

### Run a manual backup

```bash
node backup.js
```

This creates a timestamped JSON snapshot in `./backups/`, and emails the admin a report.

```bash
node backup.js --no-mail    # skip the email
```

### Automatic daily backup (Linux / macOS)

```bash
bash install-cron.sh
```

This installs two cron jobs:
- **Every 6 hours** — silent backup (no email)
- **Daily at 1:00 am** — backup + email report to admin

### Restore from backup

In the **Admin Dashboard → Import Backup**, upload the `.json` file from `./backups/`.  
Existing student IDs are updated; new IDs are inserted.

Backups are kept for **30 days** (older files are deleted automatically).

---

## 10. Project Structure

```
student-portal/
│
├── server.js              Main Express application (API routes, session & page auth guards)
├── db.js                  Unified database adapter (PostgreSQL → MySQL → SQLite auto-fallback)
├── email-templates.js     Cross-client HTML email templates (table layout, inline CSS)
├── mailer.js              Nodemailer transport service with Ethereal development fallback
├── backup.js              Automated backup job (JSON snapshot, SQL dump, retention)
├── install-cron.sh        Daily cron automation installer (Linux/macOS)
├── schema.sql             DDL schema script for manual database setup
│
├── .env                   Local environment configuration (not committed)
├── .env.example           Documented template for environment variables
├── .gitignore             Git ignore rules (ignoring node_modules, .env, backups, sqlite)
│
├── backups/               Directory for automated JSON and SQL backup snapshots
├── student_portal.db      Local SQLite database (automatic local development fallback)
│
└── public/                Frontend client application
    ├── index.html         Authentication portal (Sign in, Sign up, Forgot password)
    ├── register.html      Student registration form with in-place live edit mode
    ├── admin.html         Admin dashboard (protected CRUD, stats, export, import)
    ├── reset.html         Password reset page (token-authenticated)
    ├── css/style.css      Claymorphism design system & responsive layout styles
    ├── js/common.js       Client-side utilities (toasts, ripples, API wrapper)
    └── img/scene.svg      Animated SVG hero illustration
```

---

## 11. API Reference

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/signup` | Create account, send activation email |
| `GET` | `/api/auth/activate?token=` | Activate account, redirect to login |
| `POST` | `/api/auth/resend` | Resend activation email |
| `POST` | `/api/auth/login` | Sign in — sets `sid` httpOnly cookie |
| `POST` | `/api/auth/forgot` | Send password reset email |
| `POST` | `/api/auth/reset` | Set new password from token |
| `POST` | `/api/auth/change-password` | Change password (authenticated) |
| `POST` | `/api/auth/logout` | Clear session cookie |
| `GET` | `/api/me` | Get current logged-in user info |

### Student (requires login)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/options` | Degree/group list and available languages |
| `POST` | `/api/students` | Submit registration (returns `id` for edit) |
| `GET` | `/api/students` | List own submissions |
| `GET` | `/api/students/:id` | Get own record by database row ID |
| `PUT` | `/api/students/:id` | Update own record (also updates timestamp) |

### Admin only

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/admin/students` | All students + stats, supports `?q=` and `?degree=` |
| `GET` | `/api/admin/students/:id` | Single student record |
| `POST` | `/api/admin/students` | Manually add a student record |
| `PUT` | `/api/admin/students/:id` | Edit any student record |
| `DELETE` | `/api/admin/students/:id` | Delete a student record |
| `GET` | `/api/admin/backup/export?format=json` | Download JSON backup |
| `GET` | `/api/admin/backup/export?format=csv` | Download CSV export |
| `POST` | `/api/admin/backup/import` | Restore from JSON backup (upserts) |

---

## 12. Troubleshooting

| Problem | Solution |
|---|---|
| **Server won't start — `address already in use`** | Another process is on port 3000. Set `PORT=3001` in `.env` and update `BASE_URL=http://localhost:3001` |
| **No email arrives** | Check the terminal — if SMTP is not configured, an Ethereal preview link is printed. Verify `SMTP_USERNAME` and `SMTP_PASSWORD` in `.env` |
| **Gmail auth error** | Make sure you are using an **App Password** (16 characters), not your normal Gmail password |
| **Activation link says "invalid or expired"** | Links expire after 24 hours and work once. Use **Resend activation** on the login page |
| **`/admin.html` redirects to login page** | You are not logged in, or logged in with a student account |
| **Student ID already registered** | Each Student ID must be unique. Use a different ID |
| **Database error on start** | SQLite is used automatically — this should not happen unless `student_portal.db` is locked by another process. Close other terminals and retry |
| **Forgot password email not arriving** | Check spam folder. Verify `EMAIL_ENABLED=true` and SMTP values in `.env` |

---

## Security

- Passwords are hashed with **bcrypt** (cost factor 10)
- Activation and reset tokens are **SHA-256 hashed one-time values** with expiry
- Sessions use **httpOnly, sameSite=lax** JWT cookies — not readable by JavaScript
- `/admin.html` and `/register.html` are **server-side protected** — unauthenticated requests get a 302 redirect, not the page
- All database queries use **parameterized statements** — no SQL injection
- Auth endpoints have **per-IP rate limiting**
- Forgot-password always returns the same response regardless of whether the email exists (no user enumeration)

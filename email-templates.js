/**
 * CampusNest: HTML email templates (table layout + inline CSS, works in Gmail / Outlook / Apple Mail).
 *
 * Exports:
 *   accountCreated({ name, email, userId, activationLink, createdAt })
 *   resetPassword({ name, email, resetLink, expiresInMinutes, requestedAt })
 *   formSubmission({ name, email, student, submittedAt })
 *   dailyBackup({ adminEmail, status, summary, destinations, schedule, generatedAt, error })
 *
 * Each returns { subject, html }.
 */

const BRAND = {
  name: 'CampusNest',
  tagline: 'Student Registration Portal',
  primary: '#7c6cf0',
  primaryDark: '#5b4bd6',
  soft: '#f1eeff',
  peach: '#ffe9df',
  mint: '#e3f8ee',
  text: '#2d2a45',
  muted: '#756f93',
  line: '#e7e3f7',
  bg: '#f6f4ff',
  version: 'v1.0',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmt = (d = new Date()) =>
  new Date(d).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

/* ---------- building blocks ---------- */

const button = (href, label, color = BRAND.primary) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:26px auto;">
  <tr>
    <td align="center" bgcolor="${color}" style="border-radius:14px;box-shadow:0 6px 0 ${BRAND.primaryDark};">
      <a href="${esc(href)}" target="_blank"
         style="display:inline-block;padding:15px 34px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:14px;">
        ${esc(label)}
      </a>
    </td>
  </tr>
</table>`;

const infoRows = (rows) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
          style="background:${BRAND.soft};border:1px solid ${BRAND.line};border-radius:14px;margin:20px 0;">` +
  rows
    .map(
      ([k, v], i) => `
    <tr>
      <td style="padding:12px 18px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:${BRAND.muted};width:38%;${
        i ? `border-top:1px solid ${BRAND.line};` : ''
      }">${esc(k)}</td>
      <td style="padding:12px 18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${BRAND.text};font-weight:bold;${
        i ? `border-top:1px solid ${BRAND.line};` : ''
      }">${v}</td>
    </tr>`
    )
    .join('') +
  `</table>`;

const para = (html) =>
  `<p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:${BRAND.text};">${html}</p>`;

const small = (html) =>
  `<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${BRAND.muted};">${html}</p>`;

const h2 = (html) =>
  `<h2 style="margin:26px 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:17px;color:${BRAND.text};">${html}</h2>`;

/** Wraps body HTML in the shared CampusNest shell. */
function layout({ preheader, icon, title, subtitle, body, footerNote }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(title)}</title>
<style>
  @media only screen and (max-width:620px) {
    .container { width:100% !important; }
    .px { padding-left:20px !important; padding-right:20px !important; }
    .stat { display:block !important; width:100% !important; box-sizing:border-box; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${BRAND.bg};">${esc(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.bg}">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0"
               style="width:600px;max-width:600px;background:#ffffff;border-radius:22px;border:1px solid ${BRAND.line};overflow:hidden;">
          <!-- header -->
          <tr>
            <td align="center" bgcolor="${BRAND.primary}" class="px"
                style="padding:34px 30px;background:linear-gradient(135deg,${BRAND.primary},#a99bff);">
              <div style="font-size:42px;line-height:1;">${icon}</div>
              <h1 style="margin:12px 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:25px;color:#ffffff;">${esc(title)}</h1>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#ece8ff;">${esc(subtitle)}</div>
            </td>
          </tr>
          <!-- body -->
          <tr>
            <td class="px" style="padding:30px 36px 18px;">
              ${body}
            </td>
          </tr>
          <!-- footer -->
          <tr>
            <td class="px" align="center" style="padding:20px 36px 28px;border-top:1px solid ${BRAND.line};background:#fbfaff;">
              ${footerNote ? small(footerNote) : ''}
              ${small(`&copy; ${new Date().getFullYear()} ${BRAND.name} &middot; ${BRAND.tagline}`)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* ---------- 1. Account created (with ID) ---------- */

function accountCreated({ name, email, userId, activationLink, createdAt = new Date() }) {
  const idLabel = `USR-${String(userId).padStart(5, '0')}`;
  const body = `
    ${para(`Hello <b>${esc(name || email)}</b>,`)}
    ${para(`Welcome to ${BRAND.name}! Your account has been created. Please activate it to start filling the Student Registration form.`)}
    ${infoRows([
      ['Account ID', esc(idLabel)],
      ['Email', esc(email)],
      ['Status', `<span style="color:#d97706;">&#9203; Pending activation</span>`],
      ['Created on', esc(fmt(createdAt))],
    ])}
    ${button(activationLink, 'Activate my account')}
    ${small('This link works once and expires in 24 hours. If the button does not work, copy this address into your browser:')}
    ${small(`<a href="${esc(activationLink)}" style="color:${BRAND.primaryDark};word-break:break-all;">${esc(activationLink)}</a>`)}
    ${small('If you did not create this account, you can safely ignore this email.')}`;
  return {
    subject: `Welcome to ${BRAND.name}: activate your account (${idLabel})`,
    html: layout({
      preheader: `Your account ${idLabel} is ready. Activate it to continue.`,
      icon: '&#127881;',
      title: 'Account Created',
      subtitle: BRAND.tagline,
      body,
      footerNote: 'This is an automated email. Please do not reply to this message.',
    }),
  };
}

/* ---------- 2. Reset password ---------- */

function resetPassword({ name, email, resetLink, expiresInMinutes = 60, requestedAt = new Date() }) {
  const body = `
    ${para(`Hello <b>${esc(name || email)}</b>,`)}
    ${para('We received a request to reset the password for your account. Click the button below to choose a new one.')}
    ${button(resetLink, 'Reset my password')}
    ${infoRows([
      ['Account', esc(email)],
      ['Requested on', esc(fmt(requestedAt))],
      ['Link valid for', `${esc(expiresInMinutes)} minutes (single use)`],
    ])}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="background:${BRAND.peach};border-radius:12px;margin:6px 0 16px;">
      <tr><td style="padding:14px 18px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#8a4b2a;">
        &#128274; <b>Did not request this?</b> Ignore this email. Your password will stay the same.
      </td></tr>
    </table>
    ${small('If the button does not work, copy this address into your browser:')}
    ${small(`<a href="${esc(resetLink)}" style="color:${BRAND.primaryDark};word-break:break-all;">${esc(resetLink)}</a>`)}`;
  return {
    subject: `${BRAND.name}: reset your password`,
    html: layout({
      preheader: `Reset link valid for ${expiresInMinutes} minutes.`,
      icon: '&#128273;',
      title: 'Reset Your Password',
      subtitle: BRAND.tagline,
      body,
      footerNote: 'This is an automated email. Please do not reply to this message.',
    }),
  };
}

/* ---------- 3. Form submission (Student Registration) ---------- */

function formSubmission({ name, email, student, submittedAt = new Date() }) {
  const langs = Array.isArray(student.languages) ? student.languages.join(', ') : student.languages;
  const rows = [
    ['Student ID', esc(student.student_id)],
    ['Name', esc(student.name)],
    ['Degree', esc(student.degree)],
    ['Group', esc(student.group_name)],
    ['Languages', esc(langs || '-')],
    ['Submitted on', esc(fmt(submittedAt))],
  ];
  const body = `
    ${para(`Hello <b>${esc(name || email)}</b>,`)}
    ${para('Your <b>Student Registration</b> form has been received and saved successfully. Here is a copy for your records:')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="background:${BRAND.mint};border-radius:12px;margin:0 0 4px;">
      <tr><td style="padding:12px 18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#17694a;font-weight:bold;">
        &#9989; Registration status: SUBMITTED
      </td></tr>
    </table>
    ${infoRows(rows)}
    ${para('If any detail above is wrong, please contact your administrator with your Student ID.')}`;
  return {
    subject: `${BRAND.name}: registration received (${student.student_id})`,
    html: layout({
      preheader: `Student ${student.name} registered successfully.`,
      icon: '&#128221;',
      title: 'Registration Received',
      subtitle: 'Student Registration Form',
      body,
      footerNote: 'This is an automated email. Please do not reply to this message.',
    }),
  };
}

/* ---------- 4. Admin daily backup report ---------- */

const statCell = (value, label, bg) => `
  <td class="stat" width="25%" align="center" style="padding:6px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="background:${bg};border-radius:14px;">
      <tr><td align="center" style="padding:16px 6px;">
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;font-weight:bold;color:${BRAND.primaryDark};">${esc(value)}</div>
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${BRAND.muted};margin-top:4px;">${esc(label)}</div>
      </td></tr>
    </table>
  </td>`;

/**
 * summary: [{ value, label }]  (up to 4 per row; extra items wrap into new rows)
 * destinations: [{ ok: true|false|null, title, detail }]   null = skipped
 * schedule: [ 'Daily Email Report: 1:31 am', ... ]
 */
function dailyBackup({ adminEmail, status = 'SUCCESS', summary = [], destinations = [], schedule = [], generatedAt = new Date(), error }) {
  const ok = status === 'SUCCESS';
  const tints = [BRAND.soft, BRAND.peach, BRAND.mint, '#fff6d9'];

  const rows = [];
  for (let i = 0; i < summary.length; i += 4) rows.push(summary.slice(i, i + 4));
  const statsHtml = rows
    .map(
      (r) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${r
        .map((s, i) => statCell(s.value, s.label, tints[i % tints.length]))
        .join('')}</tr></table>`
    )
    .join('');

  const destHtml = destinations
    .map((d) => {
      const icon = d.ok === true ? '&#9989;' : d.ok === false ? '&#10060;' : '&#9898;';
      return `
      <tr>
        <td width="34" valign="top" style="padding:12px 0 12px 16px;font-size:18px;">${icon}</td>
        <td style="padding:12px 16px 12px 6px;font-family:Arial,Helvetica,sans-serif;border-top:1px solid ${BRAND.line};">
          <div style="font-size:14px;font-weight:bold;color:${BRAND.text};">${esc(d.title)}</div>
          <div style="font-size:12px;color:${BRAND.muted};margin-top:3px;">${esc(d.detail)}</div>
        </td>
      </tr>`;
    })
    .join('');

  const scheduleHtml = schedule
    .map((s) => `<li style="margin:0 0 6px;">${esc(s)}</li>`)
    .join('');

  const body = `
    ${para(`Hello <b>${esc(adminEmail)}</b>,`)}
    ${para(
      ok
        ? `Your automated daily backup has completed successfully at <b>${esc(fmt(generatedAt))}</b>.`
        : `Your automated daily backup <b>did not complete</b> at <b>${esc(fmt(generatedAt))}</b>. Please check the server.`
    )}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="background:${ok ? BRAND.mint : '#ffe3e3'};border-radius:12px;margin:0 0 6px;">
      <tr><td style="padding:14px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:${ok ? '#17694a' : '#b42318'};">
        ${ok ? '&#9989;' : '&#10060;'} Backup Status: ${esc(status)}
      </td></tr>
    </table>
    ${error ? `<pre style="margin:10px 0;padding:12px 14px;background:#2d2a45;color:#ffd7d7;border-radius:10px;font-size:12px;white-space:pre-wrap;word-break:break-word;">${esc(error)}</pre>` : ''}

    ${h2('&#128202; Backup Summary')}
    ${statsHtml}

    ${h2('&#9729;&#65039; Backup Destinations')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="background:#ffffff;border:1px solid ${BRAND.line};border-radius:14px;">
      ${destHtml}
    </table>

    ${h2('&#9200; Schedule Information')}
    <ul style="margin:0 0 6px;padding-left:20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:${BRAND.text};">
      ${scheduleHtml}
    </ul>

    ${h2('&#128190; Data Protection')}
    ${para('Your data is saved in more than one place with automatic backups. If the server fails, restore from the latest file with minimal data loss.')}
    ${small(`Report generated on: ${esc(new Date(generatedAt).toISOString())}<br>System: ${BRAND.name} ${BRAND.version}`)}`;

  return {
    subject: `${ok ? '\u2705' : '\u274C'} ${BRAND.name} Daily Backup Report: ${status}`,
    html: layout({
      preheader: ok ? 'Daily backup completed successfully.' : 'Daily backup FAILED. Action needed.',
      icon: '&#128230;',
      title: 'Daily Backup Report',
      subtitle: `${BRAND.name} ${BRAND.tagline}`,
      body,
      footerNote: 'This is an automated email. Please do not reply to this message.',
    }),
  };
}

module.exports = { accountCreated, resetPassword, formSubmission, dailyBackup, BRAND };


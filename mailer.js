const nodemailer = require('nodemailer');

let transporterPromise;

async function getTransporter() {
  if (transporterPromise) return transporterPromise;
  transporterPromise = (async () => {
    const host = process.env.SMTP_HOST || process.env.MTP_HOST;
    const user = process.env.SMTP_USER || process.env.SMTP_USERNAME;
    const rawPass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
    const pass = rawPass ? String(rawPass).replace(/['"]/g, '').trim() : undefined;
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE) === 'true';

    if (host) {
      console.log(`[mail] Using SMTP server: ${host}:${port} (${user || 'anonymous'})`);
      if (host.toLowerCase().includes('gmail')) {
        return nodemailer.createTransport({
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          auth: user ? { user, pass } : undefined,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
        });
      }
      return nodemailer.createTransport({
        host,
        port,
        secure: port === 465 || secure,
        auth: user ? { user, pass } : undefined,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
    }

    // Dev fallback 1: Ethereal fake inbox (needs internet)
    try {
      const acc = await nodemailer.createTestAccount();
      console.log('[mail] Using Ethereal test inbox:', acc.user);
      return nodemailer.createTransport({
        host: acc.smtp.host,
        port: acc.smtp.port,
        secure: acc.smtp.secure,
        auth: { user: acc.user, pass: acc.pass },
      });
    } catch (e) {
      // Dev fallback 2: just print the message
      console.log('[mail] No SMTP configured and Ethereal unreachable: printing emails to console');
      return nodemailer.createTransport({ jsonTransport: true });
    }
  })();
  return transporterPromise;
}

async function sendMail({ to, subject, html, text }) {
  if (process.env.EMAIL_ENABLED === 'false') {
    console.log(`[mail] Email disabled (EMAIL_ENABLED=false). Skipped email to ${to}`);
    return { messageId: 'mock-disabled' };
  }
  try {
    const t = await getTransporter();
    const from = process.env.MAIL_FROM || process.env.EMAIL_FROM || 'CampusNest <user.cad75@gmail.com>';
    const replyTo = process.env.EMAIL_REPLY_TO || undefined;

    const info = await t.sendMail({
      from,
      replyTo,
      to,
      subject,
      html,
      text,
    });

    const preview = nodemailer.getTestMessageUrl(info);
    if (preview) {
      console.log(`[mail] Preview link for ${to}: ${preview}`);
    } else if (info.messageId) {
      console.log(`[mail] Email delivered to ${to} (Message ID: ${info.messageId})`);
    } else if (info.message) {
      console.log(`[mail] To: ${to} | ${subject}\n${text}\n`);
    }
    return info;
  } catch (err) {
    console.error(`[mail] Could not send email to ${to}: ${err.message}`);
    return { error: err.message, failed: true };
  }
}

const shell = (title, body, btnText, link, foot) => `
<div style="background:#f3edfa;padding:32px 12px;font-family:Segoe UI,Arial,sans-serif">
  <div style="max-width:520px;margin:auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(139,111,214,.2)">
    <div style="background:linear-gradient(135deg,#a78bfa,#f9a8d4);padding:28px;color:#fff;text-align:center">
      <div style="font-size:34px">🌸</div>
      <h1 style="margin:6px 0 0;font-size:22px">${title}</h1>
    </div>
    <div style="padding:28px;color:#333;line-height:1.6;font-size:15px">
      ${body}
      <p style="text-align:center;margin:28px 0">
        <a href="${link}" style="background:linear-gradient(135deg,#8b6fd6,#a78bfa);color:#fff;text-decoration:none;padding:13px 30px;border-radius:30px;font-weight:600;display:inline-block">${btnText}</a>
      </p>
      <p style="font-size:12px;color:#888">Button not working? Paste this link in your browser:<br><span style="word-break:break-all">${link}</span></p>
      <p style="font-size:12px;color:#888">${foot}</p>
    </div>
  </div>
</div>`;

const templates = {
  activation: (name, link) => ({
    subject: 'Activate your CampusNest account',
    html: shell('Welcome aboard, ' + name + '!', '<p>Thanks for signing up. Please confirm your email address to activate your account. This link is valid for 24 hours.</p>', 'Activate account', link, "If you didn't create this account, you can ignore this email."),
    text: `Hi ${name}, activate your account (valid 24h): ${link}`,
  }),
  reset: (name, link) => ({
    subject: 'Reset your CampusNest password',
    html: shell('Password reset', `<p>Hi ${name}, we received a request to reset your password. This link is valid for 30 minutes and can be used once.</p>`, 'Reset password', link, "If you didn't request this, your password stays unchanged."),
    text: `Hi ${name}, reset your password (valid 30 min): ${link}`,
  }),
  activated: (name, link) => ({
    subject: 'Your account is active 🎉',
    html: shell('You are all set!', `<p>Hi ${name}, your account is now active. You can sign in and complete your student registration.</p>`, 'Go to login', link, ''),
    text: `Hi ${name}, your account is active. Login: ${link}`,
  }),
  passwordChanged: (name, link) => ({
    subject: 'Your password was changed',
    html: shell('Password updated', `<p>Hi ${name}, your password was just changed. If this wasn't you, reset it immediately.</p>`, 'Sign in', link, ''),
    text: `Hi ${name}, your password was changed. Login: ${link}`,
  }),
};

module.exports = { sendMail, templates };

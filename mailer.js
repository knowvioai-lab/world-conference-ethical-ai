// Sends a confirmation email when SMTP_* variables are configured; otherwise does nothing.
let transporter = null;
if (process.env.SMTP_HOST) {
  const nodemailer = require('nodemailer');
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sendConfirmation(reg, settings, req) {
  if (!transporter) return;
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  const ticketUrl = `${base}/ticket/${reg.ticket_code}`;
  const when = new Date(settings.event_date_iso).toUTCString().replace('GMT', 'UTC');
  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e3e6ff;border-radius:14px;overflow:hidden">
    <div style="background:#0b1f8f;color:#fff;padding:28px">
      <div style="font-size:12px;letter-spacing:2px;color:#ffd21f">YOU'RE REGISTERED</div>
      <h1 style="margin:8px 0 0;font-size:24px">${esc(settings.event_name)}</h1>
      <p style="margin:6px 0 0;color:#cdd4ff">${esc(settings.theme)}</p>
    </div>
    <div style="padding:28px;color:#14183a">
      <p>Hi ${esc(reg.full_name.split(' ')[0])},</p>
      <p>Your free seat is confirmed. Here are your details:</p>
      <p style="font-size:20px;font-weight:bold;letter-spacing:2px;background:#ffd21f;display:inline-block;padding:8px 14px;border-radius:8px">${esc(reg.ticket_code)}</p>
      <p><b>When:</b> Saturday, 19 December 2026 · 6:00 PM ${esc(settings.timezone_label)}<br><small style="color:#666">(${esc(when)})</small></p>
      <p><b>Where:</b> Live on Zoom &amp; YouTube. Joining links appear on your ticket page.</p>
      <p><a href="${ticketUrl}" style="background:#1f5bff;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block">View my ticket</a></p>
      <p style="color:#666;font-size:13px">Hosted by ${esc(settings.host)} · ${esc(settings.host_url)}</p>
    </div>
  </div>`;
  await transporter.sendMail({
    from: process.env.MAIL_FROM || `"${settings.host}" <${process.env.SMTP_USER}>`,
    to: reg.email,
    subject: `Your ticket: ${settings.event_name} (${reg.ticket_code})`,
    html,
    text: `You're registered for ${settings.event_name}. Ticket: ${reg.ticket_code}. View your ticket: ${ticketUrl}`,
  });
}
module.exports = { sendConfirmation };

// Transactional email through Resend's HTTP API (no SDK needed).
// Without RESEND_API_KEY, messages are printed to the console so local dev just works.
const config = require('../config');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const layout = (title, rows) => `<!doctype html><html><body style="margin:0;background:#F6F4F0;font-family:Helvetica,Arial,sans-serif;color:#1A1918">
<div style="max-width:520px;margin:0 auto;padding:40px 28px">
  <p style="font-size:14px;letter-spacing:-.02em;margin:0 0 32px">brows by ilda</p>
  <h1 style="font-weight:300;font-size:26px;letter-spacing:-.03em;margin:0 0 24px">${esc(title)}</h1>
  <table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(([k, v]) =>
    `<tr><td style="padding:10px 0;border-top:1px solid #DCD7CE;color:#6E6A63;width:40%">${esc(k)}</td><td style="padding:10px 0;border-top:1px solid #DCD7CE">${esc(v)}</td></tr>`).join('')}</table>
</div></body></html>`;

async function send({ to, subject, html, text, replyTo }) {
  if (!to) return { skipped: true };
  if (!config.email.resendApiKey) {
    console.log(`\n[email:dev] to: ${to}\n[email:dev] subject: ${subject}\n${text}\n`);
    return { logged: true };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.email.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.email.from, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
    return { sent: true };
  } catch (err) {
    // an email problem must never lose a booking: log and carry on
    console.error('[email] failed:', err.message);
    return { failed: true };
  }
}

const SQ_DAYS = ['e diel', 'e hënë', 'e martë', 'e mërkurë', 'e enjte', 'e premte', 'e shtunë'];
const SQ_MONTHS = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
const longDate = ymd => { const d = new Date(ymd + 'T12:00:00Z'); return `${SQ_DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${SQ_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

function bookingEmails(b, serviceName, clientEmail) {
  const when = `${longDate(b.day)}, ora ${b.time}`;
  const rows = [['trajtimi', serviceName], ['data', when], ['emri', b.name], ['kontakti', b.contact], ['shënim', b.note || '—']];
  const toStudio = send({
    to: config.email.studioInbox,
    subject: `kërkesë e re: ${serviceName} — ${when}`,
    html: layout('kërkesë e re për termin', rows),
    text: rows.map(r => `${r[0]}: ${r[1]}`).join('\n'),
    replyTo: clientEmail || undefined,
  });
  const toClient = clientEmail ? send({
    to: clientEmail,
    subject: 'e morëm kërkesën tuaj — brows by ilda',
    html: layout(`faleminderit, ${b.name.toLowerCase()}.`, [['trajtimi', serviceName], ['data e kërkuar', when], ['statusi', 'në pritje — ilda do ta konfirmojë orarin']]),
    text: `faleminderit, ${b.name}.\n${serviceName}, ${when}.\nilda do t'ju kontaktojë për ta konfirmuar terminin.`,
    replyTo: config.email.studioInbox || undefined,
  }) : Promise.resolve({ skipped: true });
  return Promise.all([toStudio, toClient]);
}

function orderEmail(order) {
  const items = JSON.parse(order.items_json).map(i => `${i.qty} × lapsi i vetullave (${i.shadeName})`).join(', ');
  const rows = [['artikujt', items], ['totali', `€${(order.total_cents / 100).toFixed(2)}`], ['klienti', `${order.customer_name || ''} ${order.customer_email || ''}`.trim()]];
  return send({
    to: config.email.studioInbox,
    subject: `porosi e re — €${(order.total_cents / 100).toFixed(2)}`,
    html: layout('porosi e re e paguar', rows),
    text: rows.map(r => `${r[0]}: ${r[1]}`).join('\n'),
  });
}

module.exports = { send, bookingEmails, orderEmail };

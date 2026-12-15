// Emails Ilda (and the client, if they left an email) when a new visit request is saved.
// Triggered by a Supabase Database Webhook on INSERT into public.bookings.
// Secrets: RESEND_API_KEY, STUDIO_EMAIL, EMAIL_FROM, WEBHOOK_SECRET
const SERVICES: Record<string, string> = {
  'shape': 'formësim vetullash',
  'shape-tint': 'formësim & ngjyrosje vetullash',
  'lamination': 'laminim vetullash',
  'combo': 'kombo vetullash (formësim, ngjyrosje & laminim)',
  'lash-lift': 'lifting qerpikësh',
  'lam-lash': 'laminim vetullash & lifting qerpikësh',
  'face-wax': 'depilim fytyre me dyll',
};
const DAYS = ['e diel', 'e hënë', 'e martë', 'e mërkurë', 'e enjte', 'e premte', 'e shtunë'];
const MONTHS = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
const longDate = (ymd: string) => { const d = new Date(ymd + 'T12:00:00Z'); return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const layout = (title: string, rows: [string, string][]) => `<!doctype html><html><body style="margin:0;background:#F6F4F0;font-family:Helvetica,Arial,sans-serif;color:#1A1918">
<div style="max-width:520px;margin:0 auto;padding:40px 28px">
<p style="font-size:14px;margin:0 0 32px">brows by ilda</p>
<h1 style="font-weight:300;font-size:26px;letter-spacing:-.03em;margin:0 0 24px">${esc(title)}</h1>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(([k, v]) =>
  `<tr><td style="padding:10px 0;border-top:1px solid #DCD7CE;color:#6E6A63;width:40%">${esc(k)}</td><td style="padding:10px 0;border-top:1px solid #DCD7CE">${esc(v)}</td></tr>`).join('')}</table>
</div></body></html>`;

async function send(to: string, subject: string, html: string, text: string, replyTo?: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key || !to) { console.log('[email skipped]', subject); return; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: Deno.env.get('EMAIL_FROM') || 'brows by ilda <onboarding@resend.dev>', to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) console.error('[email failed]', res.status, await res.text());
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (secret && req.headers.get('x-webhook-secret') !== secret) return new Response('unauthorized', { status: 401 });

  const payload = await req.json().catch(() => null);
  const b = payload?.record;
  if (payload?.type !== 'INSERT' || !b) return new Response('ignored', { status: 200 });

  const service = SERVICES[b.service] || b.service;
  const when = `${longDate(b.day)}, ora ${b.time}`;
  const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(b.contact);
  const rows: [string, string][] = [['trajtimi', service], ['data', when], ['emri', b.name], ['kontakti', b.contact], ['shënim', b.note || '—']];

  await send(Deno.env.get('STUDIO_EMAIL') || '', `kërkesë e re: ${service} — ${when}`,
    layout('kërkesë e re për termin', rows), rows.map(r => `${r[0]}: ${r[1]}`).join('\n'), isMail ? b.contact : undefined);

  if (isMail) {
    await send(b.contact, 'e morëm kërkesën tuaj — brows by ilda',
      layout(`faleminderit, ${String(b.name).toLowerCase()}.`, [['trajtimi', service], ['data e kërkuar', when], ['statusi', 'në pritje — ilda do ta konfirmojë orarin']]),
      `faleminderit, ${b.name}.\n${service}, ${when}.\nilda do t'ju kontaktojë për ta konfirmuar terminin.`,
      Deno.env.get('STUDIO_EMAIL') || undefined);
  }
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
});

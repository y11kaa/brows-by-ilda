// Request validation. Messages are in Albanian because they are shown to visitors as-is.
const { z } = require('zod');
const { SHADES, SERVICES, TIME_SLOTS, CLOSED_WEEKDAYS, BOOKING_WINDOW_DAYS, MAX_QTY_PER_SHADE } = require('./catalog');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[\d\s().-]{6,20}$/;
const isEmail = s => EMAIL_RE.test(s);
const isPhone = s => PHONE_RE.test(s) && s.replace(/\D/g, '').length >= 6;

// strip control characters (keeps line breaks in notes)
const clean = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

const checkoutSchema = z.object({
  items: z.array(z.object({
    shade: z.enum(Object.keys(SHADES), { error: 'nuancë e panjohur.' }),
    qty: z.number({ error: 'sasi e pavlefshme.' }).int('sasi e pavlefshme.').min(1, 'sasi e pavlefshme.').max(MAX_QTY_PER_SHADE, `maksimumi ${MAX_QTY_PER_SHADE} copë për nuancë.`),
  }).strict()).min(1, 'shporta është bosh.').max(Object.keys(SHADES).length),
}).strict().superRefine((v, ctx) => {
  const seen = new Set();
  v.items.forEach((i, idx) => {
    if (seen.has(i.shade)) ctx.addIssue({ code: 'custom', message: 'nuanca përsëritet në shportë.', path: ['items', idx] });
    seen.add(i.shade);
  });
});

/** Today's date in the studio's time zone, as YYYY-MM-DD. */
function studioToday(tz = process.env.STUDIO_TZ || 'Europe/Belgrade') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'datë e pavlefshme.').superRefine((day, ctx) => {
  const d = new Date(day + 'T12:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) return ctx.addIssue({ code: 'custom', message: 'datë e pavlefshme.' });
  const today = studioToday();
  if (day <= today) ctx.addIssue({ code: 'custom', message: 'zgjidhni një ditë nga nesër e tutje.' });
  else if (day > addDays(today, BOOKING_WINDOW_DAYS)) ctx.addIssue({ code: 'custom', message: `mund të rezervoni deri në ${BOOKING_WINDOW_DAYS} ditë përpara.` });
  else if (CLOSED_WEEKDAYS.includes(d.getUTCDay())) ctx.addIssue({ code: 'custom', message: 'studioja është e mbyllur atë ditë.' });
});

const bookingSchema = z.object({
  service: z.enum(Object.keys(SERVICES), { error: 'zgjidhni një trajtim.' }),
  day: daySchema,
  time: z.enum(TIME_SLOTS, { error: 'zgjidhni një orë.' }),
  name: z.string({ error: 'shkruani emrin tuaj.' }).transform(clean).pipe(z.string().min(1, 'shkruani emrin tuaj.').max(80, 'emri është shumë i gjatë.')),
  contact: z.string({ error: 'shkruani një email ose numër telefoni.' }).transform(clean).refine(s => isEmail(s) || isPhone(s), 'shkruani një email ose numër telefoni të vlefshëm.').transform(s => (isEmail(s) ? s.toLowerCase() : s)),
  note: z.string().optional().default('').transform(clean).pipe(z.string().max(600, 'shënimi është shumë i gjatë.')),
  website: z.string().optional(),                  // honeypot: real people leave it empty
}).strict();

const newsletterSchema = z.object({
  email: z.string({ error: 'shkruani adresën e email-it.' }).transform(s => clean(s).toLowerCase()).refine(isEmail, 'kjo adresë nuk duket e saktë.').pipe(z.string().max(254)),
  website: z.string().optional(),
}).strict();

const availabilitySchema = z.object({ day: daySchema });

module.exports = { checkoutSchema, bookingSchema, newsletterSchema, availabilitySchema, isEmail };

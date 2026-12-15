# brows by ilda

The website (in Albanian) plus a small Node.js backend for the shop, visit requests and the newsletter.

```
brows-by-ilda/
├─ public/                 the website: index.html, styles.css, script.js, media/
├─ src/
│  ├─ server.js            starts everything
│  ├─ app.js               express app: security headers, cors, rate limits, routes
│  ├─ config.js            reads .env
│  ├─ catalog.js           prices, shades, services, time slots (the source of truth)
│  ├─ validation.js        request checks (messages in Albanian)
│  ├─ db.js                sqlite tables
│  ├─ routes/              checkout, webhook, bookings, newsletter
│  ├─ services/email.js    emails through Resend (printed to the console in dev)
│  └─ middleware/errors.js json errors, never stack traces
├─ scripts/requests.js     list / confirm / decline visit requests
├─ test/api.test.js        api tests
├─ data/                   the sqlite file is created here
├─ .env.example
└─ package.json
```

## Run it locally

Needs Node 20 or newer.

```bash
npm install
cp .env.example .env        # then fill in what you have; everything is optional locally
npm run dev                 # http://localhost:3000
```

Without keys the site still works: visit requests and newsletter sign-ups are saved, emails are printed in the terminal, and checkout answers politely that online payment isn't active yet.

## API

| method | path | what it does |
|---|---|---|
| POST | `/api/checkout` | `{ items: [{ shade: "ash" \| "brown" \| "espresso", qty }] }` → `{ url }` of a Stripe Checkout page. Prices and shipping are calculated on the server. |
| POST | `/api/stripe/webhook` | Stripe calls this; the signature is verified, then the order is marked paid and Ilda gets an email. |
| GET | `/api/bookings/availability?day=YYYY-MM-DD` | `{ times, taken }` — only times, no personal data. |
| POST | `/api/bookings` | `{ service, day, time, name, contact, note? }` → saved as `pending`. `409` if the exact slot was just taken. |
| POST | `/api/newsletter` | `{ email }` → stored once, lower-cased. There is no endpoint that lists subscribers. |

Service ids: `shape`, `shape-tint`, `lamination`, `combo`, `lash-lift`, `lam-lash`, `face-wax`.
Time slots: 10:00, 11:30, 13:00, 14:30, 16:00, 17:30 (change them in `src/catalog.js` and `TIMES` in `public/script.js`).

## Payments (Stripe)

1. Put your test secret key in `STRIPE_SECRET_KEY`.
2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run `npm run stripe:listen`. Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET` and restart the server.
3. Add a pen to the bag, press checkout, and pay with the test card `4242 4242 4242 4242`, any future date, any CVC.
4. The terminal shows the webhook arriving; the order in `data/brows.db` turns `paid`.

For the live site, add a webhook endpoint in the Stripe dashboard pointing to `https://your-domain/api/stripe/webhook` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.expired`.

## Email (Resend)

Create a key at resend.com, verify the sending domain, then set `RESEND_API_KEY`, `EMAIL_FROM` and `STUDIO_EMAIL`. Ilda gets every new request and paid order; clients who left an email get a short confirmation. If sending fails, the request is still saved.

## Managing visit requests

```bash
npm run requests                 # upcoming pending + confirmed requests
npm run requests -- confirm 12   # confirm request 12
npm run requests -- decline 12   # decline it and free the slot
```

## Tests

```bash
npm test
```

Covers server-side pricing, smuggled prices, empty bags, Stripe off, bookings and double-booking, validation, newsletter de-duplication, error responses, and webhook signature checks.

Quick manual checks:

```bash
curl -X POST localhost:3000/api/newsletter -H 'content-type: application/json' -d '{"email":"test@example.com"}'
curl 'localhost:3000/api/bookings/availability?day=2026-12-18'
```

## Going live

- Set `NODE_ENV=production`, `SITE_URL=https://your-domain`, and `TRUST_PROXY=true` if the host sits behind a proxy (Render, Railway, Fly, nginx).
- Keep `data/` on a persistent disk so requests and orders survive restarts, and back it up.
- Never commit `.env`.

## GitHub Pages (the website only)

Every push to `main` publishes `public/` to **https://y11kaa.github.io/brows-by-ilda/** through `.github/workflows/pages.yml`.

One-time setup: repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.

GitHub Pages only serves files, so payments, visit requests and the newsletter need the Node server running somewhere else (Render, Railway, Fly). Once it is up:

1. In `public/index.html`, set `<meta name="api-base" content="https://your-backend-address">`.
2. On the server, set `SITE_URL=https://y11kaa.github.io/brows-by-ilda` (used for Stripe return links) — or keep your own domain there and add the Pages address to `EXTRA_ORIGINS=https://y11kaa.github.io`.

## Visit requests on the live site (Supabase)

On GitHub Pages there is no Node server, so visit requests go straight to Supabase:

1. Create a Supabase project and run `supabase/migrations/001_bookings.sql` (SQL editor). The `bookings` table is closed to the public; the site can only call `booking_taken(day)` and `request_booking(...)`, which validate everything and stop double-booking.
2. Put the project URL and anon key in `public/index.html` (`<meta name="supabase-url">`, `<meta name="supabase-anon-key">`). The anon key is public by design.
3. Emails (optional): deploy `supabase/functions/notify-booking`, set secrets `RESEND_API_KEY`, `STUDIO_EMAIL`, `EMAIL_FROM`, `WEBHOOK_SECRET`, and add a Database Webhook on `bookings` INSERT that calls the function with header `x-webhook-secret`.
4. Ilda sees and confirms requests in Supabase → Table Editor → `bookings` (set `status` to `confirmed` or `declined`; declining frees the slot).

## Ilda's panel

`https://y11kaa.github.io/brows-by-ilda/paneli/` — private page (not linked, not indexed) where Ilda sees, confirms and declines requests and sends the client a ready-written WhatsApp message or email.

Security model (`supabase/migrations/002_studio_panel.sql`, `003_hardening.sql`):
- The password is chosen by Ilda through a single-use activation code (expires after 72 h). Only bcrypt hashes are stored; nobody else ever sees her password.
- Signing in returns a random 256-bit session token; the phone keeps only that token (30 days, sliding). Only its SHA-256 is stored. "dil" revokes it on the server; changing the password signs out every other device.
- Wrong passwords: 5 per device/IP per 15 min, 30 per hour site-wide. A signed-in session is never locked out.
- Visit requests: 3 per IP per 10 min, 15 per 10 min site-wide. IPs are stored only as salted SHA-256 hashes. Bookings older than 180 days are deleted.
- The tables are closed (RLS on, no grants); anonymous visitors can call exactly eight functions, every one of which validates its input.
- Both pages ship a Content-Security-Policy; the panel allows scripts only from its own file and network calls only to the studio database.

New activation code (e.g. if Ilda forgets her password) — run in the Supabase SQL editor:
```sql
update public.studio_secret
   set hash = null,
       setup_hash = encode(extensions.digest('NEWCODE12345', 'sha256'), 'hex'),
       setup_expires = now() + interval '72 hours'
 where id = 1;
delete from public.studio_sessions;
```

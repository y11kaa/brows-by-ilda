// Entry point: opens the database, sets up Stripe if a key is present, and starts listening.
const config = require('./config');
const { openDb } = require('./db');
const { createApp } = require('./app');

const db = openDb();
const stripe = config.stripe.enabled ? require('stripe')(config.stripe.secretKey) : null;

if (!stripe) console.warn('[setup] STRIPE_SECRET_KEY not set: /api/checkout will answer 503 until it is.');
if (!config.email.resendApiKey) console.warn('[setup] RESEND_API_KEY not set: emails are printed to this console.');
if (!config.email.studioInbox) console.warn('[setup] STUDIO_EMAIL not set: studio notifications are skipped.');

const server = createApp({ db, stripe }).listen(config.port, () => {
  console.log(`brows by ilda running at http://localhost:${config.port}`);
});

const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

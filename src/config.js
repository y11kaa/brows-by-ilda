// Loads and checks environment settings once, so the rest of the app can import plain values.
require('dotenv').config();

const num = (v, fallback) => (v === undefined || v === '' ? fallback : Number(v));

const config = {
  env: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 3000),
  siteUrl: (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  // extra sites allowed to call the api, comma separated (e.g. https://y11kaa.github.io)
  extraOrigins: (process.env.EXTRA_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean),
  dbPath: process.env.DB_PATH || 'data/brows.db',
  trustProxy: process.env.TRUST_PROXY === 'true',

  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    shippingCountries: (process.env.SHIPPING_COUNTRIES || 'XK,AL,MK,ME,RS').split(',').map(s => s.trim()).filter(Boolean),
  },

  shop: {
    priceCents: num(process.env.PEN_PRICE_CENTS, 2400),
    freeShippingFromCents: num(process.env.FREE_SHIPPING_FROM_CENTS, 5000),
    shippingCents: num(process.env.SHIPPING_CENTS, 400),
    currency: 'eur',
  },

  email: {
    resendApiKey: process.env.RESEND_API_KEY || '',
    from: process.env.EMAIL_FROM || 'brows by ilda <hello@example.com>',
    studioInbox: process.env.STUDIO_EMAIL || '',
  },
};

config.isProd = config.env === 'production';
config.stripe.enabled = Boolean(config.stripe.secretKey);

module.exports = config;

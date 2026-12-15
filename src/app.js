// Builds the Express app. Takes its database and Stripe client as arguments so tests can pass their own.
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const config = require('./config');
const { notFound, errorHandler } = require('./middleware/errors');

function createApp({ db, stripe = null, serveStatic = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);    // behind a host's proxy, so rate limits see real IPs

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        mediaSrc: ["'self'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));

  // only the site itself may call the api from a browser
  const origins = [new URL(config.siteUrl).origin, ...config.extraOrigins];
  const apiCors = cors({ origin: origins, methods: ['GET', 'POST'], maxAge: 600 });

  const limit = (windowMin, max) => rateLimit({
    windowMs: windowMin * 60 * 1000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'shumë kërkesa. provoni përsëri pas pak.' },
  });

  // stripe webhook needs the raw body, so it is mounted before express.json()
  app.use('/api/stripe/webhook', require('./routes/webhook')({ db, stripe }));

  app.use('/api', apiCors, express.json({ limit: '10kb' }));
  app.use('/api', limit(15, 120));                                  // general ceiling
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/checkout', limit(15, 20), require('./routes/checkout')({ db, stripe }));
  app.use('/api/bookings', require('./routes/bookings')({ db, limiter: limit(60, 8) }));
  app.use('/api/newsletter', limit(60, 10), require('./routes/newsletter')({ db }));
  app.use('/api', notFound);

  if (serveStatic) {
    app.use(express.static(path.join(__dirname, '..', 'public'), {
      maxAge: config.isProd ? '7d' : 0,
      setHeaders: (res, file) => { if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); },
    }));
  }

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

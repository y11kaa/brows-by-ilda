// POST /api/stripe/webhook — verified Stripe events. Mounted with a raw body parser (see app.js).
const express = require('express');
const config = require('../config');
const { orderEmail } = require('../services/email');

module.exports = ({ db, stripe }) => {
  const router = express.Router();
  const getOrder = db.prepare('SELECT * FROM orders WHERE session_id = ?');
  const markPaid = db.prepare(`UPDATE orders SET status = 'paid', paid_at = datetime('now'),
    customer_email = @email, customer_name = @name, shipping_json = @shipping, total_cents = @total
    WHERE session_id = @session_id AND status != 'paid'`);
  const markExpired = db.prepare(`UPDATE orders SET status = 'expired' WHERE session_id = ? AND status = 'open'`);

  router.post('/', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    if (!stripe || !config.stripe.webhookSecret) return res.status(503).json({ error: 'webhook not configured' });

    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, req.get('stripe-signature'), config.stripe.webhookSecret);
    } catch (err) {
      console.warn('[webhook] bad signature:', err.message);
      return res.status(400).json({ error: 'invalid signature' });
    }

    try {
      if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
        const s = event.data.object;
        if (s.payment_status === 'paid') {
          const changed = markPaid.run({
            session_id: s.id,
            email: s.customer_details?.email || null,
            name: s.customer_details?.name || null,
            shipping: JSON.stringify(s.collected_information?.shipping_details || s.shipping_details || null),
            total: s.amount_total ?? 0,
          }).changes;
          // idempotent: a repeated event changes nothing and sends nothing
          if (changed) orderEmail(getOrder.get(s.id)).catch(() => {});
          else if (!getOrder.get(s.id)) console.warn('[webhook] paid session not found locally:', s.id);
        }
      } else if (event.type === 'checkout.session.expired') {
        markExpired.run(event.data.object.id);
      }
      res.json({ received: true });
    } catch (err) {
      console.error('[webhook] handler error:', err);
      res.status(500).json({ error: 'handler error' });   // stripe will retry
    }
  });

  return router;
};

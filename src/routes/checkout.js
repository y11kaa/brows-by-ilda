// POST /api/checkout — prices the bag on the server and opens a Stripe Checkout Session.
const express = require('express');
const config = require('../config');
const { PRODUCT, priceBag } = require('../catalog');
const { checkoutSchema } = require('../validation');
const { validate, HttpError } = require('../middleware/errors');

module.exports = ({ db, stripe }) => {
  const router = express.Router();
  const insertOrder = db.prepare(`INSERT INTO orders (session_id, items_json, subtotal_cents, shipping_cents, total_cents, currency)
    VALUES (@session_id, @items_json, @subtotal_cents, @shipping_cents, @total_cents, @currency)`);

  router.post('/', validate(checkoutSchema), async (req, res, next) => {
    try {
      if (!stripe) throw new HttpError(503, 'pagesa online nuk është aktive ende. kërkojeni lapsin gjatë vizitës.');
      const order = priceBag(req.valid.items);

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        locale: 'auto',
        line_items: order.lines.map(l => ({
          quantity: l.qty,
          price_data: {
            currency: config.shop.currency,
            unit_amount: l.unitCents,
            product_data: { name: `${PRODUCT.name} — ${l.shadeName}`, metadata: { product: PRODUCT.id, shade: l.shade } },
          },
        })),
        shipping_address_collection: { allowed_countries: config.stripe.shippingCountries },
        shipping_options: [{
          shipping_rate_data: {
            display_name: order.shippingCents === 0 ? 'transport falas' : 'transport standard',
            type: 'fixed_amount',
            fixed_amount: { amount: order.shippingCents, currency: config.shop.currency },
          },
        }],
        phone_number_collection: { enabled: true },
        metadata: {
          items: JSON.stringify(order.lines.map(l => ({ shade: l.shade, qty: l.qty }))),
          subtotal_cents: String(order.subtotalCents),
          shipping_cents: String(order.shippingCents),
        },
        success_url: `${config.siteUrl}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${config.siteUrl}/?checkout=cancelled`,
      }, { idempotencyKey: req.get('Idempotency-Key') || undefined });

      insertOrder.run({
        session_id: session.id,
        items_json: JSON.stringify(order.lines),
        subtotal_cents: order.subtotalCents,
        shipping_cents: order.shippingCents,
        total_cents: order.totalCents,
        currency: config.shop.currency,
      });

      res.status(201).json({ url: session.url, totalCents: order.totalCents });
    } catch (err) {
      if (err.type && String(err.type).startsWith('Stripe')) {
        console.error('[stripe]', err.message);
        return next(new HttpError(502, 'pagesa nuk u hap dot. provoni përsëri pas pak.'));
      }
      next(err);
    }
  });

  return router;
};

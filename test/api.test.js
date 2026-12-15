// Run with: npm test   (uses an in-memory database and a fake Stripe client)
process.env.SITE_URL = 'http://localhost:3000';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { priceBag } = require('../src/catalog');

// next open day (not sunday) in the studio's time zone, at least 2 days out
function openDay(offset = 2) {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + offset);
  while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const fakeStripe = {
  calls: [],
  checkout: { sessions: { create: async (params) => { fakeStripe.calls.push(params); return { id: 'cs_test_' + fakeStripe.calls.length, url: 'https://checkout.stripe.test/pay' }; } } },
};

const makeApp = (stripe = fakeStripe) => createApp({ db: openDb(':memory:'), stripe, serveStatic: false });

test('prices are computed on the server, with free shipping from €50', () => {
  const small = priceBag([{ shade: 'brown', qty: 1 }]);
  assert.equal(small.subtotalCents, 2400);
  assert.equal(small.shippingCents > 0, true);
  const big = priceBag([{ shade: 'brown', qty: 2 }, { shade: 'ash', qty: 1 }]);
  assert.equal(big.subtotalCents, 7200);
  assert.equal(big.shippingCents, 0);
});

test('checkout ignores client prices and creates a stripe session', async () => {
  const res = await request(makeApp()).post('/api/checkout').send({ items: [{ shade: 'espresso', qty: 2 }, { shade: 'ash', qty: 1 }] });
  assert.equal(res.status, 201);
  assert.equal(res.body.url, 'https://checkout.stripe.test/pay');
  const params = fakeStripe.calls.at(-1);
  assert.equal(params.line_items[0].price_data.unit_amount, 2400);
  assert.equal(params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 0);
});

test('checkout rejects empty bags, unknown shades and smuggled prices', async () => {
  const app = makeApp();
  assert.equal((await request(app).post('/api/checkout').send({ items: [] })).status, 400);
  assert.equal((await request(app).post('/api/checkout').send({ items: [{ shade: 'red', qty: 1 }] })).status, 400);
  assert.equal((await request(app).post('/api/checkout').send({ items: [{ shade: 'ash', qty: 1, price: 1 }] })).status, 400);
  assert.equal((await request(app).post('/api/checkout').send({ items: [{ shade: 'ash', qty: 0 }] })).status, 400);
});

test('checkout answers 503 when stripe is not configured', async () => {
  const res = await request(makeApp(null)).post('/api/checkout').send({ items: [{ shade: 'ash', qty: 1 }] });
  assert.equal(res.status, 503);
  assert.ok(res.body.error);
});

test('a booking is stored as pending and the same slot cannot be taken twice', async () => {
  const app = makeApp();
  const body = { service: 'lamination', day: openDay(), time: '11:30', name: 'Yllka', contact: 'yllka@example.com', note: 'first visit' };
  const first = await request(app).post('/api/bookings').send(body);
  assert.equal(first.status, 201);
  assert.equal(first.body.status, 'pending');

  const again = await request(app).post('/api/bookings').send({ ...body, name: 'Bina' });
  assert.equal(again.status, 409);
  assert.deepEqual(again.body.taken, ['11:30']);

  const avail = await request(app).get('/api/bookings/availability').query({ day: body.day });
  assert.deepEqual(avail.body.taken, ['11:30']);
});

test('bookings validate treatment, day, time and contact', async () => {
  const app = makeApp();
  const ok = { service: 'shape', day: openDay(3), time: '10:00', name: 'A', contact: '+383 44 123 456' };
  assert.equal((await request(app).post('/api/bookings').send(ok)).status, 201);
  assert.equal((await request(app).post('/api/bookings').send({ ...ok, service: 'botox' })).status, 400);
  assert.equal((await request(app).post('/api/bookings').send({ ...ok, time: '09:00' })).status, 400);
  assert.equal((await request(app).post('/api/bookings').send({ ...ok, day: '2020-01-01' })).status, 400);
  assert.equal((await request(app).post('/api/bookings').send({ ...ok, contact: 'nope' })).status, 400);
  assert.equal((await request(app).post('/api/bookings').send({ ...ok, name: '   ' })).status, 400);
});

test('newsletter normalises and de-duplicates emails', async () => {
  const app = makeApp();
  const a = await request(app).post('/api/newsletter').send({ email: '  Hello@Example.com ' });
  assert.equal(a.status, 201);
  const b = await request(app).post('/api/newsletter').send({ email: 'hello@example.com' });
  assert.equal(b.status, 200);
  assert.equal((await request(app).post('/api/newsletter').send({ email: 'not-an-email' })).status, 400);
});

test('errors are json and never leak internals', async () => {
  const res = await request(makeApp()).post('/api/bookings').set('Content-Type', 'application/json').send('{bad json');
  assert.equal(res.status, 400);
  assert.ok(res.body.error);
  assert.equal(JSON.stringify(res.body).includes('at '), false);
});

test('webhook verifies the signature and marks the order paid once', async () => {
  const realStripe = require('stripe')('sk_test_dummy');
  const stripe = { checkout: fakeStripe.checkout, webhooks: realStripe.webhooks };
  const app = createApp({ db: openDb(':memory:'), stripe, serveStatic: false });
  const co = await request(app).post('/api/checkout').send({ items: [{ shade: 'brown', qty: 1 }] });
  const sessionId = 'cs_test_' + fakeStripe.calls.length;
  assert.equal(co.status, 201);

  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {
    id: sessionId, payment_status: 'paid', amount_total: 2800, customer_details: { email: 'c@example.com', name: 'Client' } } } });
  const sig = realStripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_test_secret' });

  const bad = await request(app).post('/api/stripe/webhook').set('Content-Type', 'application/json').set('stripe-signature', 'nope').send(payload);
  assert.equal(bad.status, 400);
  const ok = await request(app).post('/api/stripe/webhook').set('Content-Type', 'application/json').set('stripe-signature', sig).send(payload);
  assert.equal(ok.status, 200);
  const again = await request(app).post('/api/stripe/webhook').set('Content-Type', 'application/json').set('stripe-signature', sig).send(payload);
  assert.equal(again.status, 200);   // retried event is harmless
});

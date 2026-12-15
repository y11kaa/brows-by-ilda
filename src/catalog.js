// The single source of truth for what can be bought and booked.
// Prices here are authoritative: the server never trusts prices sent by the browser.
const config = require('./config');

const PRODUCT = {
  id: 'brow-pen',
  name: 'lapsi i vetullave',
  priceCents: config.shop.priceCents,
};

const SHADES = {
  ash: 'hi i butë',
  brown: 'kafe e ngrohtë',
  espresso: 'espreso e thellë',
};

const SERVICES = {
  'shape': { name: 'formësim vetullash', priceCents: 1000 },
  'shape-tint': { name: 'formësim & ngjyrosje vetullash', priceCents: 1500 },
  'lamination': { name: 'laminim vetullash', priceCents: 2500 },
  'combo': { name: 'kombo vetullash (formësim, ngjyrosje & laminim)', priceCents: 3000 },
  'lash-lift': { name: 'lifting qerpikësh', priceCents: 2000 },
  'lam-lash': { name: 'laminim vetullash & lifting qerpikësh', priceCents: 4000 },
  'face-wax': { name: 'depilim fytyre me dyll', priceCents: 1000 },
};

// bookable start times; keep in sync with TIMES in public/script.js
const TIME_SLOTS = ['10:00', '11:30', '13:00', '14:30', '16:00', '17:30'];
const CLOSED_WEEKDAYS = [0];          // sunday
const BOOKING_WINDOW_DAYS = 60;

const MAX_QTY_PER_SHADE = 9;

/** Builds an order from bag items using server prices and shipping rules. */
function priceBag(items) {
  const lines = items.map(({ shade, qty }) => ({
    shade,
    shadeName: SHADES[shade],
    qty,
    unitCents: PRODUCT.priceCents,
    totalCents: PRODUCT.priceCents * qty,
  }));
  const subtotalCents = lines.reduce((n, l) => n + l.totalCents, 0);
  const shippingCents = subtotalCents >= config.shop.freeShippingFromCents ? 0 : config.shop.shippingCents;
  return { lines, subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
}

module.exports = { PRODUCT, SHADES, SERVICES, TIME_SLOTS, CLOSED_WEEKDAYS, BOOKING_WINDOW_DAYS, MAX_QTY_PER_SHADE, priceBag };

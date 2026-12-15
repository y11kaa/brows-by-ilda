// Studio visit requests.
//   GET  /api/bookings/availability?day=YYYY-MM-DD  -> which times are already held (no personal data)
//   POST /api/bookings                               -> new request, stored as 'pending'
const express = require('express');
const { SERVICES, TIME_SLOTS } = require('../catalog');
const { bookingSchema, availabilitySchema, isEmail } = require('../validation');
const { validate, HttpError } = require('../middleware/errors');
const { bookingEmails } = require('../services/email');

module.exports = ({ db, limiter }) => {
  const router = express.Router();
  const takenOn = db.prepare(`SELECT time FROM bookings WHERE day = ? AND status IN ('pending','confirmed')`);
  const insert = db.prepare(`INSERT INTO bookings (service, day, time, name, contact, note)
    VALUES (@service, @day, @time, @name, @contact, @note)`);

  router.get('/availability', validate(availabilitySchema, 'query'), (req, res) => {
    const taken = takenOn.all(req.valid.day).map(r => r.time);
    res.set('Cache-Control', 'no-store').json({ day: req.valid.day, times: TIME_SLOTS, taken });
  });

  router.post('/', limiter, validate(bookingSchema), async (req, res, next) => {
    try {
      const { website, ...b } = req.valid;
      // honeypot filled in: answer like a success, store nothing
      if (website) return res.status(201).json({ status: 'pending' });

      let id;
      try {
        id = insert.run(b).lastInsertRowid;
      } catch (err) {
        if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
          throw new HttpError(409, 'kjo orë sapo u zu. ju lutemi zgjidhni një orë tjetër.', { taken: takenOn.all(b.day).map(r => r.time) });
        }
        throw err;
      }

      // emails go out in the background; the request is already safely stored
      bookingEmails(b, SERVICES[b.service].name, isEmail(b.contact) ? b.contact : null).catch(() => {});

      res.status(201).json({ id: Number(id), status: 'pending', service: SERVICES[b.service].name, day: b.day, time: b.time });
    } catch (err) { next(err); }
  });

  return router;
};

// POST /api/newsletter — stores unique subscribers. There is deliberately no endpoint that lists them.
const express = require('express');
const { newsletterSchema } = require('../validation');
const { validate } = require('../middleware/errors');

module.exports = ({ db }) => {
  const router = express.Router();
  const insert = db.prepare('INSERT INTO subscribers (email) VALUES (?) ON CONFLICT(email) DO NOTHING');

  router.post('/', validate(newsletterSchema), (req, res) => {
    if (req.valid.website) return res.status(201).json({ status: 'subscribed' });   // honeypot
    const added = insert.run(req.valid.email).changes === 1;
    // the same calm answer either way, so the endpoint can't be used to check who subscribed
    res.status(added ? 201 : 200).json({ status: 'subscribed', message: 'faleminderit — shënimi i radhës do t’ju gjejë.' });
  });

  return router;
};

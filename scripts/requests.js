// Small helper for the studio: list visit requests and change their status from the terminal.
//   npm run requests                      -> upcoming pending + confirmed requests
//   npm run requests -- confirm 12        -> mark request 12 as confirmed
//   npm run requests -- decline 12        -> free the slot again
const { openDb } = require('../src/db');
const db = openDb();
const [cmd, id] = process.argv.slice(2);

if (['confirm', 'decline', 'cancel'].includes(cmd)) {
  const status = { confirm: 'confirmed', decline: 'declined', cancel: 'cancelled' }[cmd];
  const n = db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, Number(id)).changes;
  console.log(n ? `request ${id} → ${status}` : `no request with id ${id}`);
} else {
  const rows = db.prepare(`SELECT id, day, time, service, name, contact, status, note FROM bookings
    WHERE status IN ('pending','confirmed') AND day >= date('now') ORDER BY day, time`).all();
  console.table(rows);
}
db.close();

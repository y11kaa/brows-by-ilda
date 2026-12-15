// SQLite storage. One file, created on first run, no separate database server needed.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('./config');

function openDb(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS bookings (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      service     TEXT NOT NULL,
      day         TEXT NOT NULL,            -- YYYY-MM-DD (studio local date)
      time        TEXT NOT NULL,            -- HH:MM
      name        TEXT NOT NULL,
      contact     TEXT NOT NULL,
      note        TEXT NOT NULL DEFAULT '',
      status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','cancelled')),
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- an exact slot can only be held by one active request
    CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_slot
      ON bookings(day, time) WHERE status IN ('pending','confirmed');

    CREATE TABLE IF NOT EXISTS subscribers (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      email       TEXT NOT NULL UNIQUE,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id      TEXT NOT NULL UNIQUE,     -- stripe checkout session
      status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','expired')),
      items_json      TEXT NOT NULL,
      subtotal_cents  INTEGER NOT NULL,
      shipping_cents  INTEGER NOT NULL,
      total_cents     INTEGER NOT NULL,
      currency        TEXT NOT NULL DEFAULT 'eur',
      customer_email  TEXT,
      customer_name   TEXT,
      shipping_json   TEXT,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at         TEXT
    );
  `);
  return db;
}

module.exports = { openDb };

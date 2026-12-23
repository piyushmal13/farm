import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'farm.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS batches (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    breed TEXT NOT NULL DEFAULT 'Gavran / Desi',
    hatch_date TEXT NOT NULL,
    initial_chicks INTEGER NOT NULL DEFAULT 0,
    shed TEXT NOT NULL DEFAULT 'Shed 1',
    chick_cost REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS daily_logs (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    date TEXT NOT NULL,
    mortality INTEGER NOT NULL DEFAULT 0,
    feed_kg REAL NOT NULL DEFAULT 0,
    feed_type TEXT NOT NULL DEFAULT 'starter',
    green_fodder_kg REAL NOT NULL DEFAULT 0,
    water_liters REAL NOT NULL DEFAULT 0,
    avg_weight_g REAL NOT NULL DEFAULT 0,
    eggs_collected INTEGER NOT NULL DEFAULT 0,
    temp_c REAL DEFAULT NULL,
    humidity REAL DEFAULT NULL,
    symptoms TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS health_events (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'vaccine',
    name TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    done_date TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    dose TEXT DEFAULT '',
    cost REAL NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS inventory (
    id TEXT PRIMARY KEY,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'feed',
    unit TEXT NOT NULL DEFAULT 'kg',
    quantity REAL NOT NULL DEFAULT 0,
    min_threshold REAL NOT NULL DEFAULT 50,
    unit_cost REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS parties (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'buyer',
    phone TEXT DEFAULT '',
    village TEXT DEFAULT '',
    opening_balance REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    batch_id TEXT DEFAULT '',
    party_id TEXT DEFAULT '',
    account TEXT NOT NULL DEFAULT 'cash',
    amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    quantity REAL NOT NULL DEFAULT 0,
    unit TEXT DEFAULT '',
    rate REAL NOT NULL DEFAULT 0,
    description TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS iot_readings (
    id TEXT PRIMARY KEY,
    shed TEXT NOT NULL DEFAULT 'Shed 1',
    temp_c REAL NOT NULL,
    humidity REAL NOT NULL DEFAULT 60,
    ammonia_ppm REAL NOT NULL DEFAULT 5,
    brooder_on INTEGER NOT NULL DEFAULT 0,
    water_ok INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'manual',
    recorded_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS media_items (
    id TEXT PRIMARY KEY,
    batch_id TEXT DEFAULT '',
    date TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'story',
    media_type TEXT NOT NULL DEFAULT 'image',
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    filename TEXT NOT NULL,
    caption TEXT DEFAULT '',
    drive_url TEXT DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_daily_logs_batch ON daily_logs(batch_id, date);
  CREATE INDEX IF NOT EXISTS idx_health_batch ON health_events(batch_id, scheduled_date);
  CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date, batch_id, party_id);
`);

export const SYNC_TABLES = {
  batches: ['id', 'name', 'breed', 'hatch_date', 'initial_chicks', 'shed', 'chick_cost', 'status', 'notes', 'updated_at', 'device_id', 'deleted'],
  daily_logs: ['id', 'batch_id', 'date', 'mortality', 'feed_kg', 'feed_type', 'green_fodder_kg', 'water_liters', 'avg_weight_g', 'eggs_collected', 'temp_c', 'humidity', 'symptoms', 'notes', 'updated_at', 'device_id', 'deleted'],
  health_events: ['id', 'batch_id', 'type', 'name', 'scheduled_date', 'done_date', 'status', 'dose', 'cost', 'notes', 'updated_at', 'device_id', 'deleted'],
  inventory: ['id', 'item_name', 'category', 'unit', 'quantity', 'min_threshold', 'unit_cost', 'updated_at', 'device_id', 'deleted'],
  parties: ['id', 'name', 'role', 'phone', 'village', 'opening_balance', 'updated_at', 'device_id', 'deleted'],
  transactions: ['id', 'date', 'type', 'category', 'batch_id', 'party_id', 'account', 'amount', 'paid_amount', 'quantity', 'unit', 'rate', 'description', 'updated_at', 'device_id', 'deleted'],
  iot_readings: ['id', 'shed', 'temp_c', 'humidity', 'ammonia_ppm', 'brooder_on', 'water_ok', 'source', 'recorded_at', 'updated_at', 'device_id', 'deleted'],
  media_items: ['id', 'batch_id', 'date', 'category', 'media_type', 'mime_type', 'filename', 'caption', 'drive_url', 'size_bytes', 'updated_at', 'device_id', 'deleted']
};

export function pullSince(since = '') {
  const result = {};
  for (const table of Object.keys(SYNC_TABLES)) {
    if (since) {
      result[table] = db.prepare(`SELECT * FROM ${table} WHERE updated_at > ? ORDER BY updated_at ASC`).all(since);
    } else {
      result[table] = db.prepare(`SELECT * FROM ${table} ORDER BY updated_at ASC`).all();
    }
  }
  return result;
}

export function upsertSyncPayload(payload) {
  let applied = 0;
  db.exec('BEGIN');
  try {
    for (const [table, cols] of Object.entries(SYNC_TABLES)) {
      const rows = Array.isArray(payload?.[table]) ? payload[table] : [];
      if (rows.length === 0) continue;

      const checkStmt = db.prepare(`SELECT updated_at FROM ${table} WHERE id = ?`);
      const placeholders = cols.map(() => '?').join(', ');
      const updateSet = cols
        .filter((c) => c !== 'id')
        .map((c) => `${c} = excluded.${c}`)
        .join(', ');
      const upsertStmt = db.prepare(
        `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(id) DO UPDATE SET ${updateSet}`
      );

      for (const row of rows) {
        if (!row?.id || !row?.updated_at) continue;
        const existing = checkStmt.get(row.id);
        if (existing && existing.updated_at >= row.updated_at) {
          continue;
        }
        const values = cols.map((c) => {
          const val = row[c];
          if (val === undefined) return null;
          if (typeof val === 'boolean') return val ? 1 : 0;
          return val;
        });
        upsertStmt.run(...values);
        applied++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return applied;
}

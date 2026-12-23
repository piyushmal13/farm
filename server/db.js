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
`);

export const TABLE_SCHEMAS = {
  batches: {
    id: 'TEXT PRIMARY KEY',
    name: 'TEXT NOT NULL',
    breed: "TEXT NOT NULL DEFAULT 'Gavran / Desi'",
    hatch_date: 'TEXT NOT NULL',
    initial_chicks: 'INTEGER NOT NULL DEFAULT 0',
    shed: "TEXT NOT NULL DEFAULT 'Shed 1'",
    chick_cost: 'REAL NOT NULL DEFAULT 0',
    target_sale_days: 'INTEGER NOT NULL DEFAULT 85',
    status: "TEXT NOT NULL DEFAULT 'active'",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  daily_logs: {
    id: 'TEXT PRIMARY KEY',
    batch_id: 'TEXT NOT NULL',
    date: 'TEXT NOT NULL',
    mortality: 'INTEGER NOT NULL DEFAULT 0',
    mortality_cause: "TEXT DEFAULT ''",
    suspected_disease: "TEXT DEFAULT ''",
    feed_kg: 'REAL NOT NULL DEFAULT 0',
    feed_type: "TEXT NOT NULL DEFAULT 'starter'",
    green_fodder_kg: 'REAL NOT NULL DEFAULT 0',
    water_liters: 'REAL NOT NULL DEFAULT 0',
    avg_weight_g: 'REAL NOT NULL DEFAULT 0',
    eggs_collected: 'INTEGER NOT NULL DEFAULT 0',
    eggs_cracked: 'INTEGER NOT NULL DEFAULT 0',
    temp_c: 'REAL DEFAULT NULL',
    humidity: 'REAL DEFAULT NULL',
    symptoms: "TEXT DEFAULT ''",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  egg_logs: {
    id: 'TEXT PRIMARY KEY',
    date: 'TEXT NOT NULL',
    batch_id: "TEXT DEFAULT ''",
    shed: "TEXT DEFAULT 'Shed 1'",
    laid_count: 'INTEGER NOT NULL DEFAULT 0',
    cracked_count: 'INTEGER NOT NULL DEFAULT 0',
    sold_count: 'INTEGER NOT NULL DEFAULT 0',
    home_use_count: 'INTEGER NOT NULL DEFAULT 0',
    incubator_set_count: 'INTEGER NOT NULL DEFAULT 0',
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  incubator_batches: {
    id: 'TEXT PRIMARY KEY',
    name: 'TEXT NOT NULL',
    set_date: 'TEXT NOT NULL',
    eggs_set: 'INTEGER NOT NULL DEFAULT 0',
    fertile_day7: 'INTEGER NOT NULL DEFAULT 0',
    candled_day18: 'INTEGER NOT NULL DEFAULT 0',
    chicks_hatched: 'INTEGER NOT NULL DEFAULT 0',
    temp_c: 'REAL NOT NULL DEFAULT 37.5',
    humidity: 'REAL NOT NULL DEFAULT 55',
    status: "TEXT NOT NULL DEFAULT 'incubating'",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  health_events: {
    id: 'TEXT PRIMARY KEY',
    batch_id: 'TEXT NOT NULL',
    type: "TEXT NOT NULL DEFAULT 'vaccine'",
    name: 'TEXT NOT NULL',
    scheduled_date: 'TEXT NOT NULL',
    done_date: "TEXT DEFAULT ''",
    status: "TEXT NOT NULL DEFAULT 'pending'",
    dose: "TEXT DEFAULT ''",
    route: "TEXT DEFAULT ''",
    lot_number: "TEXT DEFAULT ''",
    birds_treated: 'INTEGER NOT NULL DEFAULT 0',
    cost: 'REAL NOT NULL DEFAULT 0',
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  inventory: {
    id: 'TEXT PRIMARY KEY',
    item_name: 'TEXT NOT NULL',
    category: "TEXT NOT NULL DEFAULT 'feed'",
    unit: "TEXT NOT NULL DEFAULT 'kg'",
    quantity: 'REAL NOT NULL DEFAULT 0',
    min_threshold: 'REAL NOT NULL DEFAULT 50',
    unit_cost: 'REAL NOT NULL DEFAULT 0',
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  parties: {
    id: 'TEXT PRIMARY KEY',
    name: 'TEXT NOT NULL',
    role: "TEXT NOT NULL DEFAULT 'buyer_retail'",
    phone: "TEXT DEFAULT ''",
    village: "TEXT DEFAULT ''",
    address: "TEXT DEFAULT ''",
    preferred_items: "TEXT DEFAULT ''",
    regular_rate: 'REAL NOT NULL DEFAULT 0',
    credit_limit: 'REAL NOT NULL DEFAULT 0',
    opening_balance: 'REAL NOT NULL DEFAULT 0',
    last_visit_date: "TEXT DEFAULT ''",
    next_followup_date: "TEXT DEFAULT ''",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  orders: {
    id: 'TEXT PRIMARY KEY',
    order_date: 'TEXT NOT NULL',
    delivery_date: 'TEXT NOT NULL',
    delivery_slot: "TEXT DEFAULT 'Morning'",
    party_id: "TEXT DEFAULT ''",
    customer_name: 'TEXT NOT NULL',
    customer_phone: "TEXT DEFAULT ''",
    customer_type: "TEXT NOT NULL DEFAULT 'hotel'",
    item_type: "TEXT NOT NULL DEFAULT 'live_gavran'",
    qty: 'REAL NOT NULL DEFAULT 0',
    unit: "TEXT NOT NULL DEFAULT 'kg'",
    rate: 'REAL NOT NULL DEFAULT 0',
    total_amount: 'REAL NOT NULL DEFAULT 0',
    advance_paid: 'REAL NOT NULL DEFAULT 0',
    status: "TEXT NOT NULL DEFAULT 'pending'",
    converted_tx_id: "TEXT DEFAULT ''",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  transactions: {
    id: 'TEXT PRIMARY KEY',
    date: 'TEXT NOT NULL',
    type: 'TEXT NOT NULL',
    category: 'TEXT NOT NULL',
    batch_id: "TEXT DEFAULT ''",
    party_id: "TEXT DEFAULT ''",
    order_id: "TEXT DEFAULT ''",
    account: "TEXT NOT NULL DEFAULT 'cash'",
    amount: 'REAL NOT NULL DEFAULT 0',
    paid_amount: 'REAL NOT NULL DEFAULT 0',
    quantity: 'REAL NOT NULL DEFAULT 0',
    unit: "TEXT DEFAULT ''",
    rate: 'REAL NOT NULL DEFAULT 0',
    description: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  staff_attendance: {
    id: 'TEXT PRIMARY KEY',
    date: 'TEXT NOT NULL',
    worker_name: 'TEXT NOT NULL',
    party_id: "TEXT DEFAULT ''",
    status: "TEXT NOT NULL DEFAULT 'present'",
    wage_amount: 'REAL NOT NULL DEFAULT 0',
    advance_paid: 'REAL NOT NULL DEFAULT 0',
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  hydroponic_trays: {
    id: 'TEXT PRIMARY KEY',
    rack_tray: 'TEXT NOT NULL',
    crop: "TEXT NOT NULL DEFAULT 'Maize'",
    soak_date: 'TEXT NOT NULL',
    seed_kg: 'REAL NOT NULL DEFAULT 1',
    expected_harvest_date: 'TEXT NOT NULL',
    actual_harvest_kg: 'REAL NOT NULL DEFAULT 0',
    moisture_ok: 'INTEGER NOT NULL DEFAULT 1',
    mold_alert: 'INTEGER NOT NULL DEFAULT 0',
    status: "TEXT NOT NULL DEFAULT 'growing'",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  hydroponic_calls: {
    id: 'TEXT PRIMARY KEY',
    date: 'TEXT NOT NULL',
    caller_name: 'TEXT NOT NULL',
    phone: "TEXT DEFAULT ''",
    call_type: "TEXT NOT NULL DEFAULT 'buy_fodder'",
    qty_kg: 'REAL NOT NULL DEFAULT 0',
    rate: 'REAL NOT NULL DEFAULT 0',
    status: "TEXT NOT NULL DEFAULT 'open'",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  visitor_logs: {
    id: 'TEXT PRIMARY KEY',
    entry_time: 'TEXT NOT NULL',
    exit_time: "TEXT DEFAULT ''",
    person_name: 'TEXT NOT NULL',
    phone: "TEXT DEFAULT ''",
    visitor_type: "TEXT NOT NULL DEFAULT 'buyer'",
    vehicle_no: "TEXT DEFAULT ''",
    items_carried: "TEXT DEFAULT ''",
    footbath_done: 'INTEGER NOT NULL DEFAULT 1',
    sanitizer_spray_done: 'INTEGER NOT NULL DEFAULT 1',
    visited_other_farm_48h: 'INTEGER NOT NULL DEFAULT 0',
    photo_media_id: "TEXT DEFAULT ''",
    notes: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  iot_devices: {
    id: 'TEXT PRIMARY KEY',
    shed: "TEXT NOT NULL DEFAULT 'Shed 1'",
    name: 'TEXT NOT NULL',
    device_type: "TEXT NOT NULL DEFAULT 'fogger'",
    state: "TEXT NOT NULL DEFAULT 'off'",
    auto_rule: "TEXT DEFAULT '{}'",
    stream_url: "TEXT DEFAULT ''",
    last_triggered_at: "TEXT DEFAULT ''",
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  iot_readings: {
    id: 'TEXT PRIMARY KEY',
    shed: "TEXT NOT NULL DEFAULT 'Shed 1'",
    temp_c: 'REAL NOT NULL',
    humidity: 'REAL NOT NULL DEFAULT 60',
    ammonia_ppm: 'REAL NOT NULL DEFAULT 5',
    water_level_pct: 'REAL NOT NULL DEFAULT 80',
    hopper_feed_pct: 'REAL NOT NULL DEFAULT 75',
    brooder_on: 'INTEGER NOT NULL DEFAULT 0',
    water_ok: 'INTEGER NOT NULL DEFAULT 1',
    source: "TEXT NOT NULL DEFAULT 'manual'",
    recorded_at: 'TEXT NOT NULL',
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  },
  media_items: {
    id: 'TEXT PRIMARY KEY',
    batch_id: "TEXT DEFAULT ''",
    date: 'TEXT NOT NULL',
    category: "TEXT NOT NULL DEFAULT 'story'",
    media_type: "TEXT NOT NULL DEFAULT 'image'",
    mime_type: "TEXT NOT NULL DEFAULT 'image/jpeg'",
    filename: 'TEXT NOT NULL',
    caption: "TEXT DEFAULT ''",
    counted_objects: 'INTEGER NOT NULL DEFAULT 0',
    count_label: "TEXT DEFAULT ''",
    markers_json: "TEXT DEFAULT '[]'",
    drive_url: "TEXT DEFAULT ''",
    size_bytes: 'INTEGER NOT NULL DEFAULT 0',
    updated_at: 'TEXT NOT NULL',
    device_id: 'TEXT NOT NULL',
    deleted: 'INTEGER NOT NULL DEFAULT 0'
  }
};

// Auto-create and safely migrate columns
for (const [table, columns] of Object.entries(TABLE_SCHEMAS)) {
  const colDefs = Object.entries(columns)
    .map(([col, def]) => `${col} ${def}`)
    .join(', ');
  db.exec(`CREATE TABLE IF NOT EXISTS ${table} (${colDefs})`);

  const existingCols = new Set(
    db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name)
  );
  for (const [col, def] of Object.entries(columns)) {
    if (!existingCols.has(col)) {
      const cleanDef = def.replace('PRIMARY KEY', '');
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${cleanDef}`);
    }
  }
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_daily_logs_batch ON daily_logs(batch_id, date);
  CREATE INDEX IF NOT EXISTS idx_egg_logs_date ON egg_logs(date);
  CREATE INDEX IF NOT EXISTS idx_orders_delivery ON orders(delivery_date, status);
  CREATE INDEX IF NOT EXISTS idx_health_batch ON health_events(batch_id, scheduled_date);
  CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date, batch_id, party_id);
  CREATE INDEX IF NOT EXISTS idx_visitor_time ON visitor_logs(entry_time);
`);

export const SYNC_TABLES = Object.fromEntries(
  Object.entries(TABLE_SCHEMAS).map(([table, cols]) => [table, Object.keys(cols)])
);

export function pullSince(since = '') {
  const result = {};
  for (const table of Object.keys(SYNC_TABLES)) {
    if (since) {
      result[table] = db
        .prepare(`SELECT * FROM ${table} WHERE updated_at > ? ORDER BY updated_at ASC`)
        .all(since);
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

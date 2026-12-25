import type { FarmData, SyncMeta } from '../types';
import { addDaysISO, generateVaccineSchedule, todayISO } from './poultry';

const DB_NAME = 'gavran_farm_os_v1';
const DB_VERSION = 3;

export type TableName = keyof FarmData;

export const TABLES: TableName[] = [
  'batches',
  'daily_logs',
  'egg_logs',
  'incubator_batches',
  'health_events',
  'inventory',
  'parties',
  'orders',
  'transactions',
  'staff_attendance',
  'hydroponic_trays',
  'hydroponic_calls',
  'visitor_logs',
  'iot_devices',
  'iot_readings',
  'media_items'
];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const table of TABLES) {
        if (!db.objectStoreNames.contains(table)) {
          db.createObjectStore(table, { keyPath: 'id' });
        }
      }
      if (!db.objectStoreNames.contains('media_blobs')) {
        db.createObjectStore('media_blobs', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getDeviceId(): Promise<string> {
  const existing = localStorage.getItem('gavran_device_id');
  if (existing) return existing;
  const id = `dev_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`;
  localStorage.setItem('gavran_device_id', id);
  return id;
}

export async function loadAllData(): Promise<FarmData> {
  const db = await openDB();
  const result = {} as FarmData;
  await Promise.all(
    TABLES.map(
      (table) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(table, 'readonly');
          const req = tx.objectStore(table).getAll();
          req.onsuccess = () => {
            (result[table] as unknown[]) = req.result || [];
            resolve();
          };
          req.onerror = () => reject(req.error);
        })
    )
  );
  return result;
}

export async function putRecord<T extends SyncMeta>(table: TableName, record: T): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(table, 'readwrite');
    tx.objectStore(table).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function mergeRemoteData(remote: Partial<FarmData>): Promise<number> {
  const db = await openDB();
  let applied = 0;

  for (const table of TABLES) {
    const rows = remote[table];
    if (!Array.isArray(rows) || rows.length === 0) continue;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(table, 'readwrite');
      const store = tx.objectStore(table);

      for (const row of rows) {
        if (!row?.id || !row?.updated_at) continue;
        const getReq = store.get(row.id);
        getReq.onsuccess = () => {
          const local = getReq.result as SyncMeta | undefined;
          if (!local || local.updated_at < row.updated_at) {
            store.put(row);
            applied++;
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  return applied;
}

export async function saveMediaBlob(id: string, dataUrl: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('media_blobs', 'readwrite');
    tx.objectStore('media_blobs').put({ id, dataUrl });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getMediaBlob(id: string): Promise<string | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_blobs', 'readonly');
    const req = tx.objectStore('media_blobs').get(id);
    req.onsuccess = () => resolve(req.result?.dataUrl || null);
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllLocalData(): Promise<void> {
  const db = await openDB();
  for (const table of [...TABLES, 'media_blobs']) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(table, 'readwrite');
      tx.objectStore(table).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export async function seedStarterDataIfEmpty(): Promise<void> {
  // Intentionally start with zero fake numbers so real farm balances & bird counts are accurate.
  // Users can create their real batch in 10 seconds or optionally load demo data via loadDemoPreviewData().
  return;
}

export async function loadDemoPreviewData(): Promise<void> {
  const deviceId = await getDeviceId();
  const now = new Date().toISOString();
  const today = todayISO();
  const hatchDate = addDaysISO(today, -14);

  const sampleBatch = {
    id: 'batch_gavran_demo',
    name: 'Demo Batch #1 (Gavran)',
    breed: 'Pure Gavran / Desi',
    hatch_date: hatchDate,
    initial_chicks: 300,
    shed: 'Shed 1',
    chick_cost: 10500,
    target_sale_days: 85,
    status: 'active' as const,
    notes: 'Demo data — tap Reset in Money & Sync to clear',
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  };
  await putRecord('batches', sampleBatch);

  for (const v of generateVaccineSchedule(sampleBatch, deviceId)) {
    await putRecord('health_events', v);
  }

  await putRecord('daily_logs', {
    id: 'log_demo_1',
    batch_id: sampleBatch.id,
    date: today,
    mortality: 1,
    mortality_cause: 'weak_chick',
    suspected_disease: '',
    feed_kg: 6.5,
    feed_type: 'starter',
    green_fodder_kg: 2.0,
    water_liters: 14,
    avg_weight_g: 155,
    eggs_collected: 0,
    eggs_cracked: 0,
    temp_c: 30.5,
    humidity: 62,
    symptoms: '',
    notes: 'Sample daily log',
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  await putRecord('inventory', {
    id: 'inv_demo_feed',
    item_name: 'Starter Feed',
    category: 'feed',
    unit: 'kg',
    quantity: 150,
    min_threshold: 50,
    unit_cost: 42,
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  await putRecord('hydroponic_trays', {
    id: 'hydro_demo_1',
    rack_tray: 'Rack A - Tray 1',
    crop: 'Maize',
    soak_date: addDaysISO(today, -5),
    seed_kg: 2,
    expected_harvest_date: addDaysISO(today, 3),
    actual_harvest_kg: 0,
    moisture_ok: 1,
    mold_alert: 0,
    status: 'growing',
    notes: 'Day 5 sprouts growing',
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  const starterDevices = [
    { id: 'dev_fogger_1', name: 'Shed 1 Fogger', device_type: 'fogger' as const, state: 'auto' as const, auto_rule: '{"tempAbove":33}' },
    { id: 'dev_water_1', name: 'Water Pump', device_type: 'water_pump' as const, state: 'auto' as const, auto_rule: '{"waterBelow":25}' },
    { id: 'dev_feeder_1', name: 'Auto Feeder', device_type: 'feeder' as const, state: 'off' as const, auto_rule: '{"schedule":"07:00,13:00,17:30"}' },
    { id: 'dev_heater_1', name: 'Brooder Heater', device_type: 'heater' as const, state: 'auto' as const, auto_rule: '{"tempBelow":29}' },
    { id: 'dev_cam_1', name: 'Shed 1 Camera', device_type: 'camera' as const, state: 'on' as const, auto_rule: '{}' }
  ];
  for (const d of starterDevices) {
    await putRecord('iot_devices', {
      ...d,
      shed: 'Shed 1',
      stream_url: '',
      last_triggered_at: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
  }
}

// All related rows commit together. Duplicate invoices abort the entire write.
export type NewRow = { [K in TableName]: [K, FarmData[K][number]] }[TableName];
export async function postEntries(rows: NewRow[], order?: FarmData['orders'][number],
  feed?: { id: string; kg: number; device: string }) {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const stores = new Set(rows.map(([table]) => table));
      if (order) stores.add('orders');
      if (feed) stores.add('inventory');
      const tx = db.transaction([...stores], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(new Error('Entry not saved. Refresh and check for an existing record.'));
      try {
        for (const [table, row] of rows) tx.objectStore(table).add(row);
        if (feed) {
          const inventory = tx.objectStore('inventory');
          const get = inventory.get(feed.id);
          get.onsuccess = () => {
            const item = get.result;
            if (!item || item.deleted || item.category !== 'feed' || !/^kgs?$/i.test(item.unit.trim()) ||
                !Number.isFinite(item.quantity) || !(feed.kg > 0 && feed.kg <= item.quantity)) {
              tx.abort();
              return;
            }
            inventory.put({ ...item, quantity: Number((item.quantity - feed.kg).toFixed(6)),
              updated_at: new Date().toISOString(), device_id: feed.device });
          };
        }
        if (order) {
          const orders = tx.objectStore('orders');
          const get = orders.get(order.id);
          get.onsuccess = () => {
            const current = get.result;
            if (!current || current.deleted || current.updated_at !== order.updated_at || current.converted_tx_id) {
              tx.abort();
              return;
            }
            orders.put({ ...order, updated_at: new Date().toISOString() });
          };
        }
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

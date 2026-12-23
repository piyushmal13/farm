import type { FarmData, SyncMeta } from '../types';
import { addDaysISO, generateVaccineSchedule, todayISO } from './poultry';

const DB_NAME = 'gavran_farm_os_v1';
const DB_VERSION = 1;

export type TableName = keyof FarmData;

const TABLES: TableName[] = [
  'batches',
  'daily_logs',
  'health_events',
  'inventory',
  'parties',
  'transactions',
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
  const seeded = localStorage.getItem('gavran_seeded_v1');
  if (seeded) return;

  const data = await loadAllData();
  if (data.batches.length > 0) {
    localStorage.setItem('gavran_seeded_v1', '1');
    return;
  }

  const deviceId = await getDeviceId();
  const now = new Date().toISOString();
  const hatchDate = addDaysISO(todayISO(), -14); // 14-day-old sample batch

  const sampleBatch = {
    id: 'batch_gavran_1',
    name: 'Batch #1 (Desi Gavran)',
    breed: 'Pure Gavran / Kadaknath Mix',
    hatch_date: hatchDate,
    initial_chicks: 300,
    shed: 'Shed 1',
    chick_cost: 10500,
    status: 'active' as const,
    notes: 'Sample starter flock — edit or delete anytime',
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  };

  await putRecord('batches', sampleBatch);

  const vaccines = generateVaccineSchedule(sampleBatch, deviceId);
  for (const v of vaccines) {
    await putRecord('health_events', v);
  }

  await putRecord('daily_logs', {
    id: 'log_seed_1',
    batch_id: sampleBatch.id,
    date: todayISO(),
    mortality: 1,
    feed_kg: 6.5,
    feed_type: 'starter',
    green_fodder_kg: 1.5,
    water_liters: 14,
    avg_weight_g: 155,
    eggs_collected: 0,
    temp_c: 30.5,
    humidity: 62,
    symptoms: '',
    notes: 'Active chicks, drinking well',
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  await putRecord('inventory', {
    id: 'inv_starter_feed',
    item_name: 'Pre-Starter / Starter Crumble (50kg)',
    category: 'feed',
    unit: 'kg',
    quantity: 150,
    min_threshold: 50,
    unit_cost: 42,
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  await putRecord('parties', {
    id: 'party_mandi_1',
    name: 'Ramesh Poultry Trader',
    role: 'buyer',
    phone: '9876543210',
    village: 'Main Mandi',
    opening_balance: 0,
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  await putRecord('iot_readings', {
    id: 'iot_seed_1',
    shed: 'Shed 1',
    temp_c: 30.5,
    humidity: 62,
    ammonia_ppm: 4,
    brooder_on: 1,
    water_ok: 1,
    source: 'manual',
    recorded_at: now,
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  });

  localStorage.setItem('gavran_seeded_v1', '1');
}

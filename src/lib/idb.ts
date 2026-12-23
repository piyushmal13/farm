import type { FarmData, SyncMeta } from '../types';
import { addDaysISO, generateVaccineSchedule, todayISO } from './poultry';

const DB_NAME = 'gavran_farm_os_v1';
const DB_VERSION = 2;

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
  const seeded = localStorage.getItem('gavran_seeded_v2');
  if (seeded) return;

  const data = await loadAllData();
  const deviceId = await getDeviceId();
  const now = new Date().toISOString();
  const today = todayISO();

  if (data.batches.length === 0) {
    const hatchDate = addDaysISO(today, -14);
    const sampleBatch = {
      id: 'batch_gavran_1',
      name: 'Batch #1 (Desi Gavran)',
      breed: 'Pure Gavran / Kadaknath Mix',
      hatch_date: hatchDate,
      initial_chicks: 300,
      shed: 'Shed 1',
      chick_cost: 10500,
      target_sale_days: 85,
      status: 'active' as const,
      notes: 'Sample starter flock — edit or reset anytime',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    };
    await putRecord('batches', sampleBatch);

    for (const v of generateVaccineSchedule(sampleBatch, deviceId)) {
      await putRecord('health_events', v);
    }

    await putRecord('daily_logs', {
      id: 'log_seed_1',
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
      notes: 'Active chicks, drinking well',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });

    await putRecord('inventory', {
      id: 'inv_starter_feed',
      item_name: 'Pre-Starter / Starter Crumble',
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
      id: 'party_hotel_1',
      name: 'Hotel Annapurna Dhaba',
      role: 'buyer_hotel',
      phone: '9876543210',
      village: 'Highway Chowk',
      address: 'Near Bus Stand, Main Road',
      preferred_items: 'Desi Murgi 1.4kg + Desi Eggs',
      regular_rate: 360,
      credit_limit: 15000,
      opening_balance: 0,
      last_visit_date: today,
      next_followup_date: addDaysISO(today, 3),
      notes: 'Prefers Friday & Sunday morning delivery',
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
      water_level_pct: 85,
      hopper_feed_pct: 78,
      brooder_on: 1,
      water_ok: 1,
      source: 'manual',
      recorded_at: now,
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
  }

  // Seed starter hydroponic tray & IoT automation devices if empty (even on upgrade from v1)
  if (data.hydroponic_trays.length === 0) {
    await putRecord('hydroponic_trays', {
      id: 'hydro_tray_1',
      rack_tray: 'Rack A - Tray 1',
      crop: 'Maize',
      soak_date: addDaysISO(today, -5),
      seed_kg: 2,
      expected_harvest_date: addDaysISO(today, 2),
      actual_harvest_kg: 0,
      moisture_ok: 1,
      mold_alert: 0,
      status: 'growing',
      notes: 'Day 5 sprouts 6 inch tall, clean misting',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
  }

  if (data.iot_devices.length === 0) {
    const starterDevices = [
      { id: 'dev_fogger_1', name: 'Shed 1 Fogger (फवारा)', device_type: 'fogger' as const, state: 'auto' as const, auto_rule: '{"tempAbove":33}' },
      { id: 'dev_water_1', name: 'Water Motor / Drinker Pump (पानी)', device_type: 'water_pump' as const, state: 'auto' as const, auto_rule: '{"waterBelow":25}' },
      { id: 'dev_feeder_1', name: 'Auto Feeder Auger (चारा)', device_type: 'feeder' as const, state: 'off' as const, auto_rule: '{"schedule":"07:00,13:00,17:30"}' },
      { id: 'dev_heater_1', name: 'Brooder Heater (हीटर)', device_type: 'heater' as const, state: 'auto' as const, auto_rule: '{"tempBelow":29}' },
      { id: 'dev_cam_1', name: 'Shed 1 IP Camera (कैमरा)', device_type: 'camera' as const, state: 'on' as const, auto_rule: '{}' }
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

  localStorage.setItem('gavran_seeded_v2', '1');
}

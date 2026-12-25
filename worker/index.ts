/// <reference types="@cloudflare/workers-types" />

export interface Env {
  DB: D1Database;
  FARM_SYNC_PIN?: string;
}

const SYNC_TABLES: Record<string, string[]> = {
  batches: ['id', 'name', 'breed', 'hatch_date', 'initial_chicks', 'shed', 'chick_cost', 'target_sale_days', 'status', 'notes', 'updated_at', 'device_id', 'deleted'],
  daily_logs: ['id', 'batch_id', 'date', 'mortality', 'mortality_cause', 'suspected_disease', 'feed_kg', 'feed_type', 'green_fodder_kg', 'water_liters', 'avg_weight_g', 'eggs_collected', 'eggs_cracked', 'temp_c', 'humidity', 'symptoms', 'notes', 'updated_at', 'device_id', 'deleted'],
  egg_logs: ['id', 'date', 'batch_id', 'shed', 'laid_count', 'cracked_count', 'sold_count', 'home_use_count', 'incubator_set_count', 'notes', 'updated_at', 'device_id', 'deleted'],
  incubator_batches: ['id', 'name', 'set_date', 'eggs_set', 'fertile_day7', 'candled_day18', 'chicks_hatched', 'temp_c', 'humidity', 'status', 'notes', 'updated_at', 'device_id', 'deleted'],
  health_events: ['id', 'batch_id', 'type', 'name', 'scheduled_date', 'done_date', 'status', 'dose', 'route', 'lot_number', 'birds_treated', 'cost', 'notes', 'updated_at', 'device_id', 'deleted'],
  inventory: ['id', 'item_name', 'category', 'unit', 'quantity', 'min_threshold', 'unit_cost', 'updated_at', 'device_id', 'deleted'],
  parties: ['id', 'name', 'role', 'phone', 'village', 'address', 'preferred_items', 'regular_rate', 'credit_limit', 'opening_balance', 'last_visit_date', 'next_followup_date', 'notes', 'updated_at', 'device_id', 'deleted'],
  orders: ['id', 'order_date', 'delivery_date', 'delivery_slot', 'party_id', 'customer_name', 'customer_phone', 'customer_type', 'item_type', 'qty', 'unit', 'rate', 'total_amount', 'advance_paid', 'status', 'converted_tx_id', 'notes', 'updated_at', 'device_id', 'deleted'],
  transactions: ['id', 'date', 'type', 'category', 'batch_id', 'party_id', 'order_id', 'account', 'amount', 'paid_amount', 'quantity', 'unit', 'rate', 'description', 'updated_at', 'device_id', 'deleted'],
  staff_attendance: ['id', 'date', 'worker_name', 'party_id', 'status', 'wage_amount', 'advance_paid', 'notes', 'updated_at', 'device_id', 'deleted'],
  hydroponic_trays: ['id', 'rack_tray', 'crop', 'soak_date', 'seed_kg', 'expected_harvest_date', 'actual_harvest_kg', 'moisture_ok', 'mold_alert', 'status', 'notes', 'updated_at', 'device_id', 'deleted'],
  hydroponic_calls: ['id', 'date', 'caller_name', 'phone', 'call_type', 'qty_kg', 'rate', 'status', 'notes', 'updated_at', 'device_id', 'deleted'],
  visitor_logs: ['id', 'entry_time', 'exit_time', 'person_name', 'phone', 'visitor_type', 'vehicle_no', 'items_carried', 'footbath_done', 'sanitizer_spray_done', 'visited_other_farm_48h', 'photo_media_id', 'notes', 'updated_at', 'device_id', 'deleted'],
  iot_devices: ['id', 'shed', 'name', 'device_type', 'state', 'auto_rule', 'stream_url', 'last_triggered_at', 'updated_at', 'device_id', 'deleted'],
  iot_readings: ['id', 'shed', 'temp_c', 'humidity', 'ammonia_ppm', 'water_level_pct', 'hopper_feed_pct', 'brooder_on', 'water_ok', 'source', 'recorded_at', 'updated_at', 'device_id', 'deleted'],
  media_items: ['id', 'batch_id', 'date', 'category', 'media_type', 'mime_type', 'filename', 'caption', 'counted_objects', 'count_label', 'markers_json', 'drive_url', 'size_bytes', 'updated_at', 'device_id', 'deleted']
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Farm-Key'
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

async function verifyFarmPin(request: Request, expectedPin?: string): Promise<boolean> {
  if (!expectedPin) return true;
  const provided = request.headers.get('X-Farm-Key') || '';
  const enc = new TextEncoder();
  const a = await crypto.subtle.digest('SHA-256', enc.encode(provided));
  const b = await crypto.subtle.digest('SHA-256', enc.encode(expectedPin));
  const viewA = new Uint8Array(a);
  const viewB = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) diff |= viewA[i] ^ viewB[i];
  return diff === 0;
}

type MediaBlobRow = {
  mime_type: string;
  data_url: string;
};

function extractMediaId(pathname: string): string {
  return pathname.slice('/api/media/'.length).replace(/[^a-zA-Z0-9_-]/g, '');
}

function buildMediaResponse(row: MediaBlobRow): Response {
  const base64 = row.data_url.includes(',') ? row.data_url.split(',')[1] : row.data_url;
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const mimeType = row.mime_type || 'application/octet-stream';
  const headers: Record<string, string> = {
    'Content-Type': mimeType,
    'X-Content-Type-Options': 'nosniff',
    ...CORS_HEADERS
  };
  if (!/^(image\/(jpeg|jpg|png|webp|gif)|video\/)/i.test(mimeType)) {
    headers['Content-Disposition'] = 'attachment';
  }
  return new Response(bin, { headers });
}

async function handlePublicBatch(url: URL, env: Env): Promise<Response> {
  const batchId = (url.searchParams.get('id') || '').trim();
  if (!batchId) {
    return jsonResponse({ ok: false, error: 'Missing id query parameter' }, 400);
  }

  const batch = await env.DB.prepare(
    `SELECT id, name, breed, hatch_date, shed, status
     FROM batches
     WHERE id = ? AND COALESCE(deleted, 0) = 0`
  )
    .bind(batchId)
    .first<{
      id: string;
      name: string;
      breed: string;
      hatch_date: string;
      shed: string;
      status: string;
    }>();

  if (!batch) {
    return jsonResponse({ ok: false, error: 'Batch not found' }, 404);
  }

  const [metricsRow, vaccinesRes, mediaRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
         COALESCE(SUM(mortality), 0) AS totalMortality,
         COALESCE(SUM(feed_kg), 0) AS totalFeedKg,
         COALESCE(SUM(green_fodder_kg), 0) AS totalGreenFodderKg
       FROM daily_logs
       WHERE batch_id = ? AND deleted = 0`
    )
      .bind(batchId)
      .first<{
        totalMortality: number;
        totalFeedKg: number;
        totalGreenFodderKg: number;
      }>(),
    env.DB.prepare(
      `SELECT name, done_date
       FROM health_events
       WHERE batch_id = ? AND deleted = 0 AND status = 'done' AND type = 'vaccine'
       ORDER BY done_date ASC, scheduled_date ASC`
    )
      .bind(batchId)
      .all<{ name: string; done_date: string }>(),
    env.DB.prepare(
      `SELECT id, media_type, category, caption, date
       FROM media_items
       WHERE batch_id = ? AND deleted = 0 AND COALESCE(category, '') != 'visitor'
       ORDER BY date DESC, updated_at DESC`
    )
      .bind(batchId)
      .all<{
        id: string;
        media_type: string;
        category: string;
        caption: string;
        date: string;
      }>()
  ]);

  return jsonResponse({
    ok: true,
    batch: {
      id: batch.id,
      name: batch.name,
      breed: batch.breed,
      hatch_date: batch.hatch_date,
      shed: batch.shed,
      status: batch.status
    },
    metrics: {
      totalMortality: Number(metricsRow?.totalMortality ?? 0),
      totalFeedKg: Number(metricsRow?.totalFeedKg ?? 0),
      totalGreenFodderKg: Number(metricsRow?.totalGreenFodderKg ?? 0)
    },
    vaccines: (vaccinesRes.results || []).map((v) => ({
      name: v.name,
      done_date: v.done_date || ''
    })),
    mediaIds: (mediaRes.results || []).map((m) => ({
      id: m.id,
      media_type: m.media_type,
      category: m.category,
      caption: m.caption || '',
      date: m.date
    }))
  });
}

async function tryServePublicBatchMedia(url: URL, env: Env): Promise<Response | null> {
  const id = extractMediaId(url.pathname);
  if (!id) return null;

  const batchIdParam = (url.searchParams.get('batchId') || '').trim();
  const baseSql = `SELECT mb.mime_type, mb.data_url
    FROM media_blobs mb
    INNER JOIN media_items mi ON mi.id = mb.id
    INNER JOIN batches b ON b.id = mi.batch_id
    WHERE mb.id = ?
      AND mi.deleted = 0
      AND mi.batch_id IS NOT NULL
      AND mi.batch_id != ''
      AND COALESCE(mi.category, '') != 'visitor'
      AND b.deleted = 0`;

  const row = batchIdParam
    ? await env.DB.prepare(`${baseSql} AND mi.batch_id = ?`).bind(id, batchIdParam).first<MediaBlobRow>()
    : await env.DB.prepare(baseSql).bind(id).first<MediaBlobRow>();

  return row ? buildMediaResponse(row) : null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    console.log(JSON.stringify({ message: 'worker_request', method: request.method, path: url.pathname }));

    if (url.pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        service: 'gavran-farm-cloud-worker',
        version: '2.0.0',
        tables: Object.keys(SYNC_TABLES).length,
        protectedByPin: Boolean(env.FARM_SYNC_PIN),
        timestamp: new Date().toISOString()
      });
    }

    try {
      // Public read-only anonymized QR traceability endpoints (before verifyFarmPin)
      if (url.pathname === '/api/batch-public' && request.method === 'GET') {
        return await handlePublicBatch(url, env);
      }

      if (url.pathname.startsWith('/api/media/') && request.method === 'GET') {
        const publicMedia = await tryServePublicBatchMedia(url, env);
        if (publicMedia) return publicMedia;
      }

      // Never expose a writable/readable farm database without an explicitly configured secret.
      if (!env.FARM_SYNC_PIN || env.FARM_SYNC_PIN.trim().length < 8) {
        return jsonResponse({ ok: false, error: 'Farm cloud is not configured: set a strong FARM_SYNC_PIN secret before using sync.' }, 503);
      }
      const authorized = await verifyFarmPin(request, env.FARM_SYNC_PIN);
      if (!authorized) {
        return jsonResponse({ ok: false, error: 'Unauthorized: invalid X-Farm-Key PIN' }, 401);
      }
      if (url.pathname === '/api/sync/pull' && request.method === 'GET') {
        // Pull a complete, bounded farm snapshot on every sync. The previous timestamp
        // cursor compared client-generated updated_at values with server time; clock skew
        // could permanently skip records from the other phone. The client merges by id/version.
        const data: Record<string, unknown[]> = {};
        let totalRows = 0;
        for (const table of Object.keys(SYNC_TABLES)) {
          const res = await env.DB.prepare(`SELECT * FROM ${table} ORDER BY updated_at ASC`).all();
          const rows = res.results || [];
          totalRows += rows.length;
          if (totalRows > 50000) {
            return jsonResponse({ ok: false, error: 'Farm snapshot exceeds the safe sync limit; contact support before continuing.' }, 413);
          }
          data[table] = rows;
        }
        return jsonResponse({ ok: true, serverTime: new Date().toISOString(), fullSnapshot: true, totalRows, data });
      }

      if (url.pathname === '/api/sync/push' && request.method === 'POST') {
        const body = (await request.json()) as { data?: Record<string, Record<string, unknown>[]> };
        const payload = body?.data || (body as Record<string, Record<string, unknown>[]>);
        let applied = 0;

        for (const [table, cols] of Object.entries(SYNC_TABLES)) {
          const rows = Array.isArray(payload?.[table]) ? payload[table] : [];
          if (rows.length === 0) continue;

          const placeholders = cols.map(() => '?').join(', ');
          const updateSet = cols
            .filter((c) => c !== 'id')
            .map((c) => `${c} = excluded.${c}`)
            .join(', ');
          const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})
            ON CONFLICT(id) DO UPDATE SET ${updateSet} WHERE excluded.updated_at > ${table}.updated_at`;

          const stmts = [];
          for (const row of rows) {
            if (!row?.id || !row?.updated_at) continue;
            const values = cols.map((c) => {
              const v = row[c];
              if (v === undefined) return null;
              if (typeof v === 'boolean') return v ? 1 : 0;
              return v;
            });
            stmts.push(env.DB.prepare(sql).bind(...values));
          }
          if (stmts.length > 0) {
            const results = await env.DB.batch(stmts);
            for (const r of results) applied += r.meta?.changes || 0;
          }
        }
        return jsonResponse({ ok: true, applied, serverTime: new Date().toISOString() });
      }

      if (url.pathname === '/api/media' && request.method === 'POST') {
        const { id, dataUrl, mimeType = 'image/jpeg' } = (await request.json()) as {
          id?: string;
          dataUrl?: string;
          mimeType?: string;
        };
        if (!id || !dataUrl) return jsonResponse({ ok: false, error: 'Missing id or dataUrl' }, 400);
        const now = new Date().toISOString();
        await env.DB.prepare(
          `INSERT INTO media_blobs (id, mime_type, data_url, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET data_url = excluded.data_url, updated_at = excluded.updated_at`
        )
          .bind(id, mimeType, dataUrl, now)
          .run();
        return jsonResponse({ ok: true, id, url: `/api/media/${id}` });
      }

      if (url.pathname.startsWith('/api/media/') && request.method === 'GET') {
        const id = extractMediaId(url.pathname);
        if (!id) return jsonResponse({ ok: false, error: 'Media not found' }, 404);
        const row = await env.DB.prepare(`SELECT mime_type, data_url FROM media_blobs WHERE id = ?`)
          .bind(id)
          .first<MediaBlobRow>();
        if (!row) return jsonResponse({ ok: false, error: 'Media not found' }, 404);
        return buildMediaResponse(row);
      }

      if (url.pathname === '/api/iot/ingest' && request.method === 'POST') {
        const body = (await request.json()) as Record<string, unknown>;
        const shed = String(body.shed || 'Shed 1');
        const tempC = Number(body.temp_c);
        if (Number.isNaN(tempC)) return jsonResponse({ ok: false, error: 'temp_c required' }, 400);
        const now = new Date().toISOString();
        const id = `iot_${crypto.randomUUID().slice(0, 12)}`;
        await env.DB.prepare(
          `INSERT INTO iot_readings (id, shed, temp_c, humidity, ammonia_ppm, water_level_pct, hopper_feed_pct, brooder_on, water_ok, source, recorded_at, updated_at, device_id, deleted)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sensor', ?, ?, 'cloud-iot', 0)`
        )
          .bind(
            id,
            shed,
            tempC,
            Number(body.humidity ?? 60),
            Number(body.ammonia_ppm ?? 5),
            Number(body.water_level_pct ?? 80),
            Number(body.hopper_feed_pct ?? 75),
            body.brooder_on ? 1 : 0,
            body.water_ok === 0 ? 0 : 1,
            now,
            now
          )
          .run();
        return jsonResponse({ ok: true, id, recorded_at: now });
      }

      if (url.pathname === '/api/iot/poll' && request.method === 'GET') {
        const shed = url.searchParams.get('shed') || 'Shed 1';
        const devs = await env.DB.prepare(`SELECT * FROM iot_devices WHERE shed = ? AND deleted = 0`).bind(shed).all();
        const latest = await env.DB.prepare(
          `SELECT * FROM iot_readings WHERE shed = ? AND deleted = 0 ORDER BY recorded_at DESC LIMIT 1`
        )
          .bind(shed)
          .first<Record<string, unknown>>();

        const relays: Record<string, number> = {};
        for (const dev of devs.results || []) {
          if (dev.device_type === 'camera') continue;
          let on = dev.state === 'on';
          if (dev.state === 'auto' && latest) {
            try {
              const rule = JSON.parse(String(dev.auto_rule || '{}'));
              if (typeof rule.tempAbove === 'number' && Number(latest.temp_c) >= rule.tempAbove) on = true;
              if (typeof rule.tempBelow === 'number' && Number(latest.temp_c) <= rule.tempBelow) on = true;
              if (typeof rule.waterBelow === 'number' && Number(latest.water_level_pct) <= rule.waterBelow) on = true;
            } catch {
              // ignore invalid JSON
            }
          }
          relays[String(dev.device_type)] = on ? 1 : 0;
        }
        return jsonResponse({ ok: true, shed, relays, latestReading: latest || null, serverTime: new Date().toISOString() });
      }

      if (url.pathname === '/api/iot/command' && request.method === 'POST') {
        const { id, state } = (await request.json()) as { id?: string; state?: string };
        if (!id || !state || !['on', 'off', 'auto'].includes(state)) {
          return jsonResponse({ ok: false, error: 'Valid id and state required' }, 400);
        }
        const now = new Date().toISOString();
        await env.DB.prepare(`UPDATE iot_devices SET state = ?, last_triggered_at = ?, updated_at = ? WHERE id = ?`)
          .bind(state, now, now, id)
          .run();
        return jsonResponse({ ok: true, id, state, updated_at: now });
      }

      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    } catch (err) {
      console.error(JSON.stringify({ message: 'worker_error', error: err instanceof Error ? err.message : String(err) }));
      return jsonResponse({ ok: false, error: err instanceof Error ? err.message : 'Internal error' }, 500);
    }
  }
} satisfies ExportedHandler<Env>;

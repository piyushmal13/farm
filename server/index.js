import express from 'express';
import cors from 'cors';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { db, MEDIA_DIR, pullSince, upsertSyncPayload } from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: '60mb' }));

const sseClients = new Set();

function broadcastUpdate(reason = 'sync', extra = {}) {
  const payload = JSON.stringify({
    type: 'farm-update',
    reason,
    timestamp: new Date().toISOString(),
    ...extra
  });
  for (const res of sseClients) {
    try {
      res.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function getLocalUrls() {
  const urls = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${PORT}`);
      }
    }
  }
  return urls;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'gavran-farm-os',
    timestamp: new Date().toISOString(),
    lanUrls: getLocalUrls(),
    connectedPhones: sseClients.size,
    port: PORT
  });
});

// Real-time Server-Sent Events stream for instant multi-phone sync
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);
  sseClients.add(res);

  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(ping);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(ping);
    sseClients.delete(res);
  });
});

app.get('/api/sync/pull', (req, res) => {
  const since = typeof req.query.since === 'string' ? req.query.since : '';
  const data = pullSince(since);
  res.json({
    ok: true,
    serverTime: new Date().toISOString(),
    data
  });
});

app.post('/api/sync/push', (req, res) => {
  try {
    const applied = upsertSyncPayload(req.body?.data || req.body);
    if (applied > 0) {
      broadcastUpdate('sync-push', { applied });
    }
    res.json({
      ok: true,
      applied,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Sync push failed' });
  }
});

app.post('/api/media', (req, res) => {
  try {
    const { id, dataUrl, mimeType = 'image/jpeg', filename = `${id}.jpg` } = req.body || {};
    if (!id || !dataUrl) {
      return res.status(400).json({ ok: false, error: 'Missing id or dataUrl' });
    }
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    const buffer = Buffer.from(base64, 'base64');
    const safeExt = path.extname(filename) || (mimeType.includes('video') ? '.mp4' : '.jpg');
    const filePath = path.join(MEDIA_DIR, `${id}${safeExt}`);
    fs.writeFileSync(filePath, buffer);
    broadcastUpdate('media-upload', { id });
    res.json({ ok: true, id, sizeBytes: buffer.length, url: `/api/media/${id}` });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Media upload failed' });
  }
});

app.get('/api/media/:id', (req, res) => {
  const id = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const files = fs.readdirSync(MEDIA_DIR).filter((f) => f.startsWith(`${id}.`));
  if (files.length === 0) {
    return res.status(404).json({ ok: false, error: 'Media not found' });
  }
  const fullPath = path.join(MEDIA_DIR, files[0]);
  res.sendFile(fullPath);
});

// IoT ESP32 / NodeMCU sensor ingestion + automatic relay rules (fogger, heater, water pump)
app.post('/api/iot/ingest', (req, res) => {
  try {
    const {
      shed = 'Shed 1',
      temp_c,
      humidity = 60,
      ammonia_ppm = 5,
      water_level_pct = 80,
      hopper_feed_pct = 75,
      brooder_on = 0,
      water_ok = 1
    } = req.body || {};

    if (typeof temp_c !== 'number') {
      return res.status(400).json({ ok: false, error: 'temp_c number is required' });
    }
    const now = new Date().toISOString();
    const id = `iot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    db.prepare(
      `INSERT INTO iot_readings (id, shed, temp_c, humidity, ammonia_ppm, water_level_pct, hopper_feed_pct, brooder_on, water_ok, source, recorded_at, updated_at, device_id, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sensor', ?, ?, 'iot-webhook', 0)`
    ).run(
      id,
      shed,
      temp_c,
      humidity,
      ammonia_ppm,
      water_level_pct,
      hopper_feed_pct,
      brooder_on ? 1 : 0,
      water_ok ? 1 : 0,
      now,
      now
    );

    // Evaluate auto rules for relays in this shed
    const devices = db.prepare(`SELECT * FROM iot_devices WHERE shed = ? AND deleted = 0`).all(shed);
    for (const dev of devices) {
      if (dev.state !== 'auto') continue;
      try {
        const rule = JSON.parse(dev.auto_rule || '{}');
        if (dev.device_type === 'fogger' && typeof rule.tempAbove === 'number' && temp_c >= rule.tempAbove) {
          db.prepare(`UPDATE iot_devices SET last_triggered_at = ?, updated_at = ? WHERE id = ?`).run(now, now, dev.id);
        }
      } catch {
        // ignore invalid rule JSON
      }
    }

    broadcastUpdate('iot-ingest', { shed, temp_c });
    res.json({ ok: true, id, recorded_at: now });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'IoT ingest failed' });
  }
});

// ESP32 / NodeMCU polls this free endpoint to read exact relay ON/OFF commands
app.get('/api/iot/poll', (req, res) => {
  const shed = typeof req.query.shed === 'string' ? req.query.shed : 'Shed 1';
  const devices = db.prepare(`SELECT * FROM iot_devices WHERE shed = ? AND deleted = 0`).all(shed);
  const latestReading = db
    .prepare(`SELECT * FROM iot_readings WHERE shed = ? AND deleted = 0 ORDER BY recorded_at DESC LIMIT 1`)
    .get(shed);

  const relays = {};
  for (const dev of devices) {
    if (dev.device_type === 'camera') continue;
    let effectiveOn = dev.state === 'on';
    if (dev.state === 'auto' && latestReading) {
      try {
        const rule = JSON.parse(dev.auto_rule || '{}');
        if (typeof rule.tempAbove === 'number' && latestReading.temp_c >= rule.tempAbove) effectiveOn = true;
        if (typeof rule.tempBelow === 'number' && latestReading.temp_c <= rule.tempBelow) effectiveOn = true;
        if (typeof rule.waterBelow === 'number' && latestReading.water_level_pct <= rule.waterBelow) effectiveOn = true;
      } catch {
        // ignore
      }
    }
    relays[dev.device_type] = effectiveOn ? 1 : 0;
  }

  res.json({ ok: true, shed, relays, latestReading: latestReading || null, serverTime: new Date().toISOString() });
});

app.post('/api/iot/command', (req, res) => {
  const { id, state } = req.body || {};
  if (!id || !['on', 'off', 'auto'].includes(state)) {
    return res.status(400).json({ ok: false, error: 'Valid id and state (on/off/auto) required' });
  }
  const now = new Date().toISOString();
  db.prepare(`UPDATE iot_devices SET state = ?, last_triggered_at = ?, updated_at = ? WHERE id = ?`).run(
    state,
    now,
    now,
    id
  );
  broadcastUpdate('iot-command', { id, state });
  res.json({ ok: true, id, state, updated_at: now });
});

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Gavran Farm OS server running on http://0.0.0.0:${PORT}`);
  for (const url of getLocalUrls()) {
    console.log(`  LAN / Multi-phone URL: ${url}`);
  }
});

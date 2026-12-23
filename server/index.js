import express from 'express';
import cors from 'cors';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { db, MEDIA_DIR, pullSince, upsertSyncPayload } from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: '50mb' }));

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
    port: PORT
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

app.post('/api/iot/ingest', (req, res) => {
  try {
    const {
      shed = 'Shed 1',
      temp_c,
      humidity = 60,
      ammonia_ppm = 5,
      brooder_on = 0,
      water_ok = 1
    } = req.body || {};

    if (typeof temp_c !== 'number') {
      return res.status(400).json({ ok: false, error: 'temp_c number is required' });
    }
    const now = new Date().toISOString();
    const id = `iot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    db.prepare(
      `INSERT INTO iot_readings (id, shed, temp_c, humidity, ammonia_ppm, brooder_on, water_ok, source, recorded_at, updated_at, device_id, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'sensor', ?, ?, 'iot-webhook', 0)`
    ).run(id, shed, temp_c, humidity, ammonia_ppm, brooder_on ? 1 : 0, water_ok ? 1 : 0, now, now);

    res.json({ ok: true, id, recorded_at: now });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'IoT ingest failed' });
  }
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

import { useEffect, useState } from 'react';
import {
  Camera,
  Cloud,
  Download,
  Droplets,
  Fan,
  Flame,
  Power,
  RefreshCw,
  Shield,
  Smartphone,
  Thermometer,
  Upload,
  Utensils
} from 'lucide-react';
import type { IotDevice, IotReading, Language } from '../types';
import { t } from '../lib/i18n';
import { sendIotRelayCommand } from '../api';
import { clearAllLocalData, getDeviceId, putRecord, seedStarterDataIfEmpty } from '../lib/idb';
import {
  exportFullBackupJson,
  getSyncConfig,
  importFullBackupJson,
  saveSyncConfig,
  syncWithCloudOrServer,
  syncWithGoogleSheets
} from '../lib/sync';
import { Badge, Card } from '../ui';
import { ActionModal, type ActionModalConfig } from '../components/ActionModal';

export function IoT({
  lang,
  iotDevices,
  iotReadings,
  liveConnected,
  onRefresh
}: {
  lang: Language;
  iotDevices: IotDevice[];
  iotReadings: IotReading[];
  liveConnected: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [shed, setShed] = useState('Shed 1');
  const [tempC, setTempC] = useState('30');
  const [humidity, setHumidity] = useState('60');
  const [ammonia, setAmmonia] = useState('5');
  const [waterPct, setWaterPct] = useState('85');
  const [feedPct, setFeedPct] = useState('75');

  const [newDevName, setNewDevName] = useState('');
  const [newDevType, setNewDevType] = useState<IotDevice['device_type']>('camera');
  const [newDevRule, setNewDevRule] = useState('');
  const [newStreamUrl, setNewStreamUrl] = useState('');

  const initialCfg = getSyncConfig();
  const [serverUrl, setServerUrl] = useState(initialCfg.serverUrl);
  const [farmPin, setFarmPin] = useState(initialCfg.farmPin);
  const [googleSyncUrl, setGoogleSyncUrl] = useState(initialCfg.googleSyncUrl);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [syncStatus, setSyncStatus] = useState('');
  const [modalConfig, setModalConfig] = useState<ActionModalConfig | null>(null);

  useEffect(() => {
    const base = serverUrl.trim().replace(/\/+$/, '');
    if (!base && (window.location.hostname.endsWith('github.io') || window.location.protocol === 'capacitor:')) {
      return;
    }
    fetch(`${base}/api/health`)
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.lanUrls)) setLanUrls(j.lanUrls);
      })
      .catch(() => {});
  }, [serverUrl]);

  async function toggleDeviceState(dev: IotDevice, nextState: IotDevice['state']) {
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    await putRecord('iot_devices', {
      ...dev,
      state: nextState,
      last_triggered_at: now,
      updated_at: now,
      device_id: deviceId
    });
    await sendIotRelayCommand(dev.id, nextState);
    await onRefresh();
  }

  async function handleAddDevice(e: React.FormEvent) {
    e.preventDefault();
    if (!newDevName.trim()) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    await putRecord('iot_devices', {
      id: `dev_${Date.now()}`,
      shed,
      name: newDevName.trim(),
      device_type: newDevType,
      state: newDevType === 'camera' ? 'on' : 'auto',
      auto_rule: newDevRule.trim() || '{}',
      stream_url: newStreamUrl.trim(),
      last_triggered_at: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    setNewDevName('');
    setNewDevRule('');
    setNewStreamUrl('');
    await onRefresh();
  }

  async function handleLogIot(e: React.FormEvent) {
    e.preventDefault();
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    await putRecord('iot_readings', {
      id: `iot_${Date.now()}`,
      shed,
      temp_c: Number(tempC) || 28,
      humidity: Number(humidity) || 60,
      ammonia_ppm: Number(ammonia) || 5,
      water_level_pct: Number(waterPct) || 80,
      hopper_feed_pct: Number(feedPct) || 75,
      brooder_on: 1,
      water_ok: (Number(waterPct) || 0) > 15 ? 1 : 0,
      source: 'manual',
      recorded_at: now,
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    await onRefresh();
  }

  async function handleCloudSync() {
    saveSyncConfig({ serverUrl, farmPin, googleSyncUrl });
    setSyncStatus('Syncing...');
    const res = await syncWithCloudOrServer(serverUrl);
    if (res.ok) {
      setSyncStatus(`Cloud Synced! Pushed ${res.pushed}, Pulled ${res.pulled}`);
      await onRefresh();
    } else {
      setSyncStatus(res.error || 'Sync failed');
    }
  }

  async function handleGoogleSync() {
    saveSyncConfig({ serverUrl, farmPin, googleSyncUrl });
    setSyncStatus('Syncing Google Sheet + Drive...');
    const res = await syncWithGoogleSheets();
    if (res.ok) {
      setSyncStatus(`Google Sync OK! Pushed ${res.pushed}, Pulled ${res.pulled}`);
      await onRefresh();
    } else {
      setSyncStatus(res.error || 'Google Sync error');
    }
  }

  async function handleExport() {
    const json = await exportFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gavran-farm-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const count = await importFullBackupJson(text);
    setSyncStatus(`Restored ${count} records!`);
    await onRefresh();
  }

  function handleResetDemo() {
    setModalConfig({
      title: 'Reset All Local Farm Data?',
      subtitle: 'Export a JSON backup first if you want to keep current entries. This clears local storage and reloads clean starter templates.',
      confirmLabel: 'Reset Data',
      danger: true,
      onConfirm: async () => {
        await clearAllLocalData();
        localStorage.removeItem('gavran_seeded_v2');
        await seedStarterDataIfEmpty();
        await onRefresh();
      }
    });
  }

  const activeDevices = iotDevices.filter((d) => !d.deleted);
  const cameras = activeDevices.filter((d) => d.device_type === 'camera');
  const relays = activeDevices.filter((d) => d.device_type !== 'camera');
  const latestReadings = [...iotReadings]
    .filter((r) => !r.deleted)
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
    .slice(0, 5);

  function DeviceIcon({ type }: { type: IotDevice['device_type'] }) {
    if (type === 'fogger' || type === 'water_pump') return <Droplets size={16} color="#0369a1" />;
    if (type === 'heater') return <Flame size={16} color="#DC2626" />;
    if (type === 'feeder') return <Utensils size={16} color="#A16207" />;
    if (type === 'fan') return <Fan size={16} color="#15803D" />;
    return <Power size={16} color="#14532D" />;
  }

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <Card
        title={
          <>
            <Thermometer size={18} color="var(--primary)" />
            {t('iotMonitor', lang)}
          </>
        }
        right={<Badge tone={liveConnected ? 'ok' : 'info'}>{liveConnected ? 'Live Connected' : 'Offline Ready'}</Badge>}
      >
        <div className="list-stack" style={{ marginBottom: 14 }}>
          {relays.map((dev) => (
            <div key={dev.id} className="row-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <DeviceIcon type={dev.device_type} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{dev.name}</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--muted)' }}>
                    {dev.shed} • Rule: {dev.auto_rule}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['on', 'auto', 'off'] as const).map((st) => (
                  <button
                    key={st}
                    className={`btn btn-sm ${dev.state === st ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => toggleDeviceState(dev, st)}
                  >
                    {st.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {cameras.map((cam) => (
          <div key={cam.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch', marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Camera size={16} color="var(--primary)" /> {cam.name}
              </div>
              <Badge tone={cam.stream_url ? 'ok' : 'info'}>{cam.stream_url ? 'Stream Active' : 'Camera Ready'}</Badge>
            </div>
            {cam.stream_url ? (
              <img
                src={cam.stream_url}
                alt={cam.name}
                style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 8, marginTop: 8, background: '#111' }}
              />
            ) : (
              <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 4 }}>
                Tip: Add any IP Camera / Android &ldquo;IP Webcam&rdquo; MJPEG stream URL below to watch live inside the app.
              </div>
            )}
          </div>
        ))}

        <form onSubmit={handleAddDevice} className="form-grid" style={{ paddingTop: 10, borderTop: '1px solid var(--border)', marginBottom: 12 }}>
          <div className="field"><label>Add Camera / Relay Device</label><input value={newDevName} onChange={(e) => setNewDevName(e.target.value)} placeholder="e.g. Shed 2 Fogger / Gate Cam" required /></div>
          <div className="field"><label>Device Type</label>
            <select value={newDevType} onChange={(e) => setNewDevType(e.target.value as IotDevice['device_type'])}>
              <option value="camera">IP Camera / CCTV Stream</option>
              <option value="fogger">Fogger / Sprinkler (फवारा)</option>
              <option value="water_pump">Water Motor / Drinker</option>
              <option value="feeder">Auto Feeder (चारा)</option>
              <option value="heater">Brooder Heater</option>
              <option value="fan">Exhaust Fan</option>
            </select>
          </div>
          {newDevType === 'camera' ? (
            <div className="field form-full"><label>MJPEG / Snapshot Stream URL</label><input value={newStreamUrl} onChange={(e) => setNewStreamUrl(e.target.value)} placeholder="http://192.168.x.x:8080/video" /></div>
          ) : (
            <div className="field form-full"><label>Auto Rule JSON</label><input value={newDevRule} onChange={(e) => setNewDevRule(e.target.value)} placeholder='{"tempAbove": 33}' /></div>
          )}
          <div className="form-full"><button type="submit" className="btn btn-secondary" style={{ width: '100%' }}>+ Add Hardware / Camera</button></div>
        </form>

        <form onSubmit={handleLogIot} className="form-grid" style={{ marginBottom: 10 }}>
          <div className="field"><label>Shed</label><input value={shed} onChange={(e) => setShed(e.target.value)} /></div>
          <div className="field"><label>Temp (°C) / RH (%)</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} />
              <input type="number" value={humidity} onChange={(e) => setHumidity(e.target.value)} />
            </div>
          </div>
          <div className="field"><label>Water Tank % / Hopper %</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="number" value={waterPct} onChange={(e) => setWaterPct(e.target.value)} />
              <input type="number" value={feedPct} onChange={(e) => setFeedPct(e.target.value)} />
            </div>
          </div>
          <div className="field"><label>Ammonia (ppm)</label><input type="number" value={ammonia} onChange={(e) => setAmmonia(e.target.value)} /></div>
          <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Log Shed Sensor Reading</button></div>
        </form>

        <div className="list-stack">
          {latestReadings.map((r) => (
            <div key={r.id} className="row-item">
              <div>
                <div style={{ fontWeight: 700 }}>{r.shed} • {r.temp_c}°C • {r.humidity}% RH</div>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                  Water {r.water_level_pct}% • Feed Hopper {r.hopper_feed_pct}% • NH3 {r.ammonia_ppm}ppm ({r.source})
                </div>
              </div>
              <Badge tone={r.water_ok ? 'ok' : 'danger'}>{r.recorded_at.slice(11, 16)}</Badge>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title={
          <>
            <Cloud size={18} color="var(--primary)" />
            {lang === 'hi' ? 'क्लाउड सर्वर व दोनों फोन सिंक (Zero Local Server)' : '100% Free Cloud Backend & Multi-Phone Sync'}
          </>
        }
        right={syncStatus && <Badge tone="info">{syncStatus}</Badge>}
      >
        <div className="list-stack" style={{ gap: 10 }}>
          {lanUrls.length > 0 && (
            <div className="alert-item alert-info">
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>Local Bridge URLs:</div>
                {lanUrls.map((u) => (
                  <div key={u} style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{u}</div>
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <label>Cloud Server URL (Cloudflare Worker / Netlify Site URL)</label>
            <input
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://gavran-farm-api.yourname.workers.dev"
            />
          </div>
          <div className="field">
            <label><Shield size={12} style={{ verticalAlign: 'middle' }} /> Security Sync PIN (X-Farm-Key, optional)</label>
            <input
              type="password"
              value={farmPin}
              onChange={(e) => setFarmPin(e.target.value)}
              placeholder="Secret PIN matching FARM_SYNC_PIN"
            />
          </div>
          <button className="btn btn-primary" onClick={handleCloudSync}>
            <RefreshCw size={16} /> {t('syncNow', lang)}
          </button>

          <div className="field" style={{ marginTop: 4 }}>
            <label>Free Google Sheets + Google Drive Apps Script URL (Zero-Limit Backup)</label>
            <input
              value={googleSyncUrl}
              onChange={(e) => setGoogleSyncUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
            />
          </div>
          <button className="btn btn-secondary" onClick={handleGoogleSync}>
            <Cloud size={16} /> Sync All 16 Tables + Photos to Free Google Sheet
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary" style={{ flex: 1 }} onClick={handleExport}>
              <Download size={15} /> {t('exportBackup', lang)}
            </button>
            <label className="btn btn-secondary" style={{ flex: 1 }}>
              <Upload size={15} /> {t('importBackup', lang)}
              <input type="file" accept="application/json" hidden onChange={handleImport} />
            </label>
          </div>

          <button className="btn btn-danger btn-sm" onClick={handleResetDemo}>
            Reset / Clear Local Data
          </button>
        </div>
      </Card>

      <Card
        title={
          <>
            <Smartphone size={18} color="var(--primary)" />
            {lang === 'hi' ? 'Android APK व iPhone (iOS) डाउनलोड लिंक' : 'Android APK & iOS App Install'}
          </>
        }
      >
        <div className="list-stack">
          <a
            href="https://github.com/piyushmal13/farm/releases/latest/download/gavran-farm-os.apk"
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary"
          >
            <Download size={16} /> Download Latest Android APK (GitHub Release)
          </a>
          <a
            href="https://piyushmal13.github.io/farm/"
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary"
          >
            Open Live iOS / Web App (GitHub Pages)
          </a>
          <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
            On iPhone (iOS): Open the GitHub Pages or Netlify URL in Safari, tap Share, then choose <strong>Add to Home Screen</strong> to install the full offline app.
          </div>
        </div>
      </Card>

      {modalConfig && (
        <ActionModal config={modalConfig} onClose={() => setModalConfig(null)} />
      )}
    </div>
  );
}

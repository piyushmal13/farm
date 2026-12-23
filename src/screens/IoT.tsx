import { useEffect, useState } from 'react';
import { Cloud, Download, RefreshCw, Smartphone, Thermometer, Upload } from 'lucide-react';
import type { IotReading, Language } from '../types';
import { t } from '../lib/i18n';
import { clearAllLocalData, getDeviceId, putRecord, seedStarterDataIfEmpty } from '../lib/idb';
import {
  exportFullBackupJson,
  getSyncConfig,
  importFullBackupJson,
  saveSyncConfig,
  syncWithGoogleSheets,
  syncWithPhoneServer
} from '../lib/sync';
import { Badge, Card } from '../ui';

export function IoT({
  lang,
  iotReadings,
  onRefresh
}: {
  lang: Language;
  iotReadings: IotReading[];
  onRefresh: () => Promise<void>;
}) {
  const [shed, setShed] = useState('Shed 1');
  const [tempC, setTempC] = useState('30');
  const [humidity, setHumidity] = useState('60');
  const [ammonia, setAmmonia] = useState('5');
  const [brooderOn, setBrooderOn] = useState(true);
  const [waterOk, setWaterOk] = useState(true);

  const initialCfg = getSyncConfig();
  const [serverUrl, setServerUrl] = useState(initialCfg.serverUrl);
  const [googleSyncUrl, setGoogleSyncUrl] = useState(initialCfg.googleSyncUrl);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [syncStatus, setSyncStatus] = useState('');

  useEffect(() => {
    const base = serverUrl.replace(/\/+$/, '');
    fetch(`${base}/api/health`)
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.lanUrls)) setLanUrls(j.lanUrls);
      })
      .catch(() => {});
  }, [serverUrl]);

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
      brooder_on: brooderOn ? 1 : 0,
      water_ok: waterOk ? 1 : 0,
      source: 'manual',
      recorded_at: now,
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    await onRefresh();
  }

  async function handlePhoneSync() {
    saveSyncConfig({ serverUrl, googleSyncUrl });
    setSyncStatus('Syncing with Phone Server...');
    const res = await syncWithPhoneServer(serverUrl);
    if (res.ok) {
      setSyncStatus(`Synced! Pushed ${res.pushed}, Pulled ${res.pulled}`);
      await onRefresh();
    } else {
      setSyncStatus(`Server offline or unreachable: ${res.error}`);
    }
  }

  async function handleGoogleSync() {
    saveSyncConfig({ serverUrl, googleSyncUrl });
    setSyncStatus('Syncing with Google Sheets...');
    const res = await syncWithGoogleSheets();
    if (res.ok) {
      setSyncStatus(`Google Sync OK! Pushed ${res.pushed}, Pulled ${res.pulled}`);
      await onRefresh();
    } else {
      setSyncStatus(`Google Sync error: ${res.error}`);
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
    setSyncStatus(`Restored ${count} records from backup!`);
    await onRefresh();
  }

  async function handleResetDemo() {
    if (!window.confirm('Clear all local data? (Make sure you exported a backup first if needed)')) return;
    await clearAllLocalData();
    localStorage.removeItem('gavran_seeded_v1');
    await seedStarterDataIfEmpty();
    await onRefresh();
  }

  const latest = [...iotReadings]
    .filter((r) => !r.deleted)
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
    .slice(0, 6);

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <Card
        title={
          <>
            <Thermometer size={18} color="var(--primary)" />
            {t('iotMonitor', lang)}
          </>
        }
      >
        <form onSubmit={handleLogIot} className="form-grid" style={{ marginBottom: 12 }}>
          <div className="field">
            <label>Shed</label>
            <input value={shed} onChange={(e) => setShed(e.target.value)} />
          </div>
          <div className="field">
            <label>Temperature (°C)</label>
            <input type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} />
          </div>
          <div className="field">
            <label>Humidity (%)</label>
            <input type="number" value={humidity} onChange={(e) => setHumidity(e.target.value)} />
          </div>
          <div className="field">
            <label>Ammonia (ppm)</label>
            <input type="number" value={ammonia} onChange={(e) => setAmmonia(e.target.value)} />
          </div>
          <div className="field">
            <label>Brooder Heat</label>
            <select value={brooderOn ? '1' : '0'} onChange={(e) => setBrooderOn(e.target.value === '1')}>
              <option value="1">ON</option>
              <option value="0">OFF</option>
            </select>
          </div>
          <div className="field">
            <label>Waterers Clean/Full</label>
            <select value={waterOk ? '1' : '0'} onChange={(e) => setWaterOk(e.target.value === '1')}>
              <option value="1">OK</option>
              <option value="0">Need Refill</option>
            </select>
          </div>
          <div className="form-full">
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Log Shed Reading
            </button>
          </div>
        </form>

        <div className="list-stack">
          {latest.map((r) => (
            <div key={r.id} className="row-item">
              <div>
                <div style={{ fontWeight: 700 }}>{r.shed} • {r.temp_c}°C • {r.humidity}% RH</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                  {r.recorded_at.slice(0, 16).replace('T', ' ')} • NH₃ {r.ammonia_ppm}ppm • {r.source}
                </div>
              </div>
              <Badge tone={r.water_ok ? 'ok' : 'danger'}>
                {r.brooder_on ? 'Heat ON' : 'Ambient'}
              </Badge>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title={
          <>
            <Smartphone size={18} color="var(--primary)" />
            {t('multiPhoneSync', lang)}
          </>
        }
        right={syncStatus && <Badge tone="info">{syncStatus}</Badge>}
      >
        <div className="list-stack" style={{ gap: 10 }}>
          {lanUrls.length > 0 && (
            <div className="alert-item alert-info">
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>Host Phone Active! Open on Android / iPhone:</div>
                {lanUrls.map((u) => (
                  <div key={u} style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{u}</div>
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <label>Host Phone Server URL (Blank = this phone, or http://192.168.x.x:4000)</label>
            <input
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://192.168.43.1:4000"
            />
          </div>
          <button className="btn btn-primary" onClick={handlePhoneSync}>
            <RefreshCw size={16} /> {t('syncNow', lang)} (Phone Server)
          </button>

          <div className="field" style={{ marginTop: 6 }}>
            <label>100% Free Google Sheets + Drive Apps Script URL (Optional Cloud)</label>
            <input
              value={googleSyncUrl}
              onChange={(e) => setGoogleSyncUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
            />
          </div>
          <button className="btn btn-secondary" onClick={handleGoogleSync}>
            <Cloud size={16} /> Sync with Free Google Sheet
          </button>

          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button className="btn btn-secondary" style={{ flex: 1 }} onClick={handleExport}>
              <Download size={15} /> {t('exportBackup', lang)}
            </button>
            <label className="btn btn-secondary" style={{ flex: 1 }}>
              <Upload size={15} /> {t('importBackup', lang)}
              <input type="file" accept="application/json" hidden onChange={handleImport} />
            </label>
          </div>

          <button className="btn btn-danger btn-sm" onClick={handleResetDemo} style={{ marginTop: 6 }}>
            Reset / Clear Local Data
          </button>
        </div>
      </Card>
    </div>
  );
}

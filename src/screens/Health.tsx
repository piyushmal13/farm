import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Droplets,
  Fan,
  Flame,
  MessageCircle,
  Package,
  Power,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Syringe,
  Thermometer,
  Utensils
} from 'lucide-react';
import type {
  Batch,
  DailyLog,
  FarmData,
  HealthEvent,
  InventoryItem,
  IotDevice,
  IotReading,
  Language,
  VisitorLog
} from '../types';
import { t } from '../lib/i18n';
import {
  SYMPTOM_CATALOG,
  buildWhatsAppUrl,
  computeMortalityByCause,
  copyTextToClipboard,
  diagnoseSymptoms,
  todayISO
} from '../lib/poultry';
import { computeBiosecurityScore, computeWithdrawalStatus } from '../lib/biosecurity';
import {
  AUTOMATION_PRESETS,
  generateEsp32Firmware,
  type AutomationPreset
} from '../lib/esp32Template';
import { getSyncConfig } from '../lib/sync';
import { sendIotRelayCommand } from '../api';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card } from '../ui';
import { HorizontalBreakdown } from '../components/Charts';
import { ActionModal, type ActionModalConfig } from '../components/ActionModal';

export function Health({
  lang,
  initialSub,
  data,
  batches,
  logs,
  healthEvents,
  inventory,
  visitorLogs,
  iotDevices,
  iotReadings,
  liveConnected,
  onRefresh
}: {
  lang: Language;
  initialSub?: string;
  data: FarmData;
  batches: Batch[];
  logs: DailyLog[];
  healthEvents: HealthEvent[];
  inventory: InventoryItem[];
  visitorLogs: VisitorLog[];
  iotDevices: IotDevice[];
  iotReadings: IotReading[];
  liveConnected: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'health' | 'iot' | 'gate'>(
    initialSub === 'iot' ? 'iot' : initialSub === 'gate' ? 'gate' : 'health'
  );

  useEffect(() => {
    if (initialSub === 'iot' || initialSub === 'gate' || initialSub === 'health' || initialSub === 'triage' || initialSub === 'vaccines') {
      setSub(initialSub === 'iot' ? 'iot' : initialSub === 'gate' ? 'gate' : 'health');
    }
  }, [initialSub]);

  // Symptom Triage
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);

  // Inventory form
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<InventoryItem['category']>('feed');
  const [qty, setQty] = useState('50');
  const [unit, setUnit] = useState('kg');
  const [threshold, setThreshold] = useState('25');

  // Visitor Gate form
  const [vName, setVName] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vType, setVType] = useState<VisitorLog['visitor_type']>('buyer');
  const [vVehicle, setVVehicle] = useState('');
  const [vItems, setVItems] = useState('');
  const [vFootbath, setVFootbath] = useState(true);
  const [vSpray, setVSpray] = useState(true);
  const [vOtherFarm, setVOtherFarm] = useState(false);

  // IoT state
  const [shed, setShed] = useState('Shed 1');
  const [tempC, setTempC] = useState('30');
  const [humidity, setHumidity] = useState('60');
  const [ammonia, setAmmonia] = useState('5');
  const [waterPct, setWaterPct] = useState('85');
  const [feedPct, setFeedPct] = useState('75');
  const [newDevName, setNewDevName] = useState('');
  const [newDevType, setNewDevType] = useState<IotDevice['device_type']>('camera');
  const [newDevRule, setNewDevRule] = useState('{"tempAbove":33}');
  const [newStreamUrl, setNewStreamUrl] = useState('');
  const [presetMsg, setPresetMsg] = useState('');

  // ESP32 Firmware generator state
  const [espShed, setEspShed] = useState('Shed 1');
  const [espServerUrl, setEspServerUrl] = useState(() => {
    const cfg = getSyncConfig();
    if (cfg.serverUrl) return cfg.serverUrl;
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      !window.location.hostname.endsWith('github.io')
    ) {
      return window.location.origin;
    }
    return 'http://192.168.1.100:4000';
  });
  const [espPin, setEspPin] = useState(() => getSyncConfig().farmPin);
  const [copiedEsp32, setCopiedEsp32] = useState(false);
  const [showEspCode, setShowEspCode] = useState(false);

  const [modalConfig, setModalConfig] = useState<ActionModalConfig | null>(null);

  function toggleSymptom(id: string) {
    setSelectedSymptoms((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function markVaccineDone(ev: HealthEvent) {
    setModalConfig({
      title: `Complete Vaccination: ${ev.name}`,
      subtitle: `Scheduled ${ev.scheduled_date} • ${ev.dose} (${ev.route})`,
      confirmLabel: 'Mark Completed',
      fields: [
        { key: 'lot', label: 'Vaccine Lot / Batch No', defaultValue: ev.lot_number || '', placeholder: 'Optional' },
        { key: 'birds', label: 'Birds Vaccinated', type: 'number', defaultValue: String(ev.birds_treated || 0) },
        { key: 'cost', label: 'Cost (₹)', type: 'number', defaultValue: String(ev.cost || 0) }
      ],
      onConfirm: async (vals) => {
        const deviceId = await getDeviceId();
        if (!Number.isSafeInteger(Number(vals.birds)) || Number(vals.birds) < 0 ||
            !Number.isFinite(Number(vals.cost)) || Number(vals.cost) < 0 || Number(vals.cost) !== Math.round(Number(vals.cost)*100)/100)
          throw Error('Check bird count and cost.');
        await putRecord('health_events', {
          ...ev,
          status: 'done',
          done_date: todayISO(),
          lot_number: (vals.lot || '').trim(),
          birds_treated: Number(vals.birds) || 0,
          cost: Number(vals.cost) || 0,
          updated_at: new Date().toISOString(),
          device_id: deviceId
        });
        await onRefresh();
      }
    });
  }

  async function handleAddStock(e: React.FormEvent) {
    e.preventDefault();
    if (!itemName.trim() || !unit.trim() || !qty || Number(qty) < 0 || Number(threshold) < 0)
      return alert('Check the stock name, unit, quantity and threshold.');
    const deviceId = await getDeviceId();
    await putRecord('inventory', {
      id: `inv_${Date.now()}`,
      item_name: itemName.trim(),
      category,
      unit,
      quantity: Number(qty) || 0,
      min_threshold: threshold === '' ? 10 : Number(threshold),
      unit_cost: 0,
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    });
    setItemName('');
    await onRefresh();
  }

  async function adjustStock(item: InventoryItem, delta: number) {
    const deviceId = await getDeviceId();
    if (Number(item.quantity) + delta < 0) return alert('Insufficient stock.');
    await putRecord('inventory', {
      ...item,
      quantity: Number(item.quantity) + delta,
      updated_at: new Date().toISOString(),
      device_id: deviceId
    });
    await onRefresh();
  }

  async function handleAddVisitor(e: React.FormEvent) {
    e.preventDefault();
    if (!vName.trim()) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    await putRecord('visitor_logs', {
      id: `vis_${Date.now()}`,
      entry_time: now,
      exit_time: '',
      person_name: vName.trim(),
      phone: vPhone.trim(),
      visitor_type: vType,
      vehicle_no: vVehicle.trim().toUpperCase(),
      items_carried: vItems.trim(),
      footbath_done: vFootbath ? 1 : 0,
      sanitizer_spray_done: vSpray ? 1 : 0,
      visited_other_farm_48h: vOtherFarm ? 1 : 0,
      photo_media_id: '',
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    setVName('');
    setVPhone('');
    setVVehicle('');
    setVItems('');
    setVOtherFarm(false);
    await onRefresh();
  }

  async function markVisitorExit(v: VisitorLog) {
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    await putRecord('visitor_logs', {
      ...v,
      exit_time: now,
      updated_at: now,
      device_id: deviceId
    });
    await onRefresh();
  }

  async function setupDefaultAutomation() {
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const defaults = [
      { id: 'dev_fogger_1', name: 'Shed Fogger (फवारा)', device_type: 'fogger' as const, state: 'auto' as const, auto_rule: '{"tempAbove":33}' },
      { id: 'dev_water_1', name: 'Water Pump (पानी मोटर)', device_type: 'water_pump' as const, state: 'auto' as const, auto_rule: '{"waterBelow":25}' },
      { id: 'dev_feeder_1', name: 'Auto Feeder (चारा)', device_type: 'feeder' as const, state: 'off' as const, auto_rule: '{"schedule":"07:00,13:00,17:30"}' },
      { id: 'dev_heater_1', name: 'Brooder Heater (हीटर)', device_type: 'heater' as const, state: 'auto' as const, auto_rule: '{"tempBelow":29}' },
      { id: 'dev_fan_1', name: 'Exhaust Fan (पंखा)', device_type: 'fan' as const, state: 'auto' as const, auto_rule: '{"tempAbove":31}' }
    ];
    for (const d of defaults) {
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
    await onRefresh();
  }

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

  async function applyAutomationPreset(preset: AutomationPreset) {
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const targetShed = shed.trim() || 'Shed 1';
    const existing = iotDevices.find(
      (d) => !d.deleted && d.shed === targetShed && d.device_type === preset.deviceType
    );

    if (existing) {
      await putRecord('iot_devices', {
        ...existing,
        state: 'auto',
        auto_rule: preset.autoRuleJson,
        last_triggered_at: now,
        updated_at: now,
        device_id: deviceId
      });
      await sendIotRelayCommand(existing.id, 'auto');
    } else {
      await putRecord('iot_devices', {
        id: `dev_${preset.deviceType}_${Date.now()}`,
        shed: targetShed,
        name: preset.name,
        device_type: preset.deviceType,
        state: 'auto',
        auto_rule: preset.autoRuleJson,
        stream_url: '',
        last_triggered_at: now,
        updated_at: now,
        device_id: deviceId,
        deleted: 0
      });
    }
    setPresetMsg(`Applied: ${preset.name}`);
    setTimeout(() => setPresetMsg(''), 2500);
    await onRefresh();
  }

  function downloadEsp32Ino(code: string) {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gavran-shed-esp32.ino';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  function DeviceIcon({ type }: { type: IotDevice['device_type'] }) {
    if (type === 'fogger' || type === 'water_pump') return <Droplets size={17} color="#0369A1" />;
    if (type === 'heater') return <Flame size={17} color="#DC2626" />;
    if (type === 'feeder') return <Utensils size={17} color="#B45309" />;
    if (type === 'fan') return <Fan size={17} color="#15803D" />;
    return <Power size={17} color="#14532D" />;
  }

  const diagnoses = diagnoseSymptoms(selectedSymptoms);
  const mortBreakdown = computeMortalityByCause(logs);
  const biosecurity = computeBiosecurityScore(data);
  const withdrawal = computeWithdrawalStatus(healthEvents);
  const bioGradeTone =
    biosecurity.grade === 'A'
      ? 'ok'
      : biosecurity.grade === 'B'
        ? 'info'
        : biosecurity.grade === 'C'
          ? 'warn'
          : 'danger';
  const firmwareCode = generateEsp32Firmware(espServerUrl, espShed, espPin);
  const today = todayISO();
  const sortedHealth = [...healthEvents]
    .filter((h) => !h.deleted)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return a.scheduled_date.localeCompare(b.scheduled_date);
    });

  const activeDevices = iotDevices.filter((d) => !d.deleted);
  const cameras = activeDevices.filter((d) => d.device_type === 'camera');
  const relays = activeDevices.filter((d) => d.device_type !== 'camera');
  const latestReadings = [...iotReadings]
    .filter((r) => !r.deleted)
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  const currentClimate = latestReadings[0];

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div className="subtabs">
        <button className={`subtab-btn ${sub === 'health' ? 'active' : ''}`} onClick={() => setSub('health')}>
          {lang === 'hi' ? 'बीमारी व टीका' : 'Health & Vaccines'}
        </button>
        <button className={`subtab-btn ${sub === 'iot' ? 'active' : ''}`} onClick={() => setSub('iot')}>
          {lang === 'hi' ? 'IoT व कैमरा' : 'IoT & Cameras'}
        </button>
        <button className={`subtab-btn ${sub === 'gate' ? 'active' : ''}`} onClick={() => setSub('gate')}>
          {lang === 'hi' ? 'गेट व स्टॉक' : 'Gate & Stock'}
        </button>
      </div>

      {sub === 'health' && (
        <>
          <Card
            title={
              <>
                <ShieldCheck size={18} color="var(--primary)" />
                {t('biosecurityScore', lang)}
              </>
            }
            right={
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <Badge tone={bioGradeTone}>
                  {biosecurity.score}/100 • Grade {biosecurity.grade}
                </Badge>
                <Badge tone={withdrawal.safeToSell ? 'ok' : 'danger'}>
                  {withdrawal.safeToSell ? 'Withdrawal Safe' : 'Withdrawal Hold'}
                </Badge>
              </div>
            }
          >
            <div className="list-stack" style={{ gap: 10 }}>
              <div className={`gauge-bar ${biosecurity.score < 70 ? 'accent' : ''}`}>
                <div style={{ width: `${Math.max(8, biosecurity.score)}%` }}>
                  {biosecurity.score}%
                </div>
              </div>

              <div
                className={`alert-item ${withdrawal.safeToSell ? 'alert-info' : 'alert-critical'}`}
                style={
                  withdrawal.safeToSell
                    ? {
                        background: 'var(--primary-light)',
                        borderColor: 'var(--primary)',
                        color: 'var(--primary-dark)'
                      }
                    : undefined
                }
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                  {withdrawal.safeToSell ? (
                    <CheckCircle2 size={18} color="#14532D" style={{ flexShrink: 0, marginTop: 2 }} />
                  ) : (
                    <AlertTriangle size={18} color="#DC2626" style={{ flexShrink: 0, marginTop: 2 }} />
                  )}
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.86rem' }}>
                      Antibiotic Withdrawal Safety:{' '}
                      {withdrawal.safeToSell
                        ? 'Safe to Sell'
                        : `Hold Until ${withdrawal.clearDate}`}
                    </div>
                    <div style={{ fontSize: '0.76rem', marginTop: 2 }}>
                      {withdrawal.reason}
                    </div>
                    {withdrawal.lastTreatment && (
                      <div style={{ fontSize: '0.73rem', opacity: 0.9, marginTop: 2 }}>
                        Last Treatment: {withdrawal.lastTreatment}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="list-stack" style={{ gap: 6 }}>
                {biosecurity.factors.map((f) => (
                  <div key={f.label} className="row-item" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{f.label}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--muted)', marginTop: 2 }}>
                        {f.tip}
                      </div>
                    </div>
                    <Badge tone={f.points >= Math.round(f.maxPoints * 0.8) ? 'ok' : f.points >= Math.round(f.maxPoints * 0.5) ? 'warn' : 'danger'}>
                      {f.points}/{f.maxPoints}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card
            title={
              <>
                <Activity size={18} color="var(--danger)" />
                {t('triageTitle', lang)}
              </>
            }
          >
            <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 8 }}>
              {lang === 'hi'
                ? 'दिखने वाले लक्षण चुनें (100% ऑफलाइन बीमारी पहचान):'
                : 'Tap observed symptoms for instant offline Gavran diagnosis & first-aid steps:'}
            </div>
            <div className="chip-row" style={{ marginBottom: 12 }}>
              {SYMPTOM_CATALOG.map((sym) => (
                <button
                  key={sym.id}
                  type="button"
                  className={`chip-btn ${selectedSymptoms.includes(sym.id) ? 'selected' : ''}`}
                  onClick={() => toggleSymptom(sym.id)}
                >
                  {lang === 'hi' ? sym.hi : sym.en}
                </button>
              ))}
            </div>

            {diagnoses.length > 0 && (
              <div className="list-stack">
                {diagnoses.map((d) => (
                  <div key={d.diseaseEn} className={`alert-item alert-${d.urgency}`}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>
                        {lang === 'hi' ? d.diseaseHi : d.diseaseEn}
                      </div>
                      <div style={{ fontSize: '0.78rem', marginTop: 3 }}>
                        {lang === 'hi' ? d.actionHi : d.actionEn}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {mortBreakdown.length > 0 && (
            <Card title={lang === 'hi' ? 'किस बीमारी / कारण से कितनी मृत्यु' : 'Mortality by Disease / Cause'}>
              <HorizontalBreakdown
                items={mortBreakdown.map((m) => ({
                  label: lang === 'hi' ? m.labelHi : m.labelEn,
                  value: m.count
                }))}
                unit=" birds"
              />
            </Card>
          )}

          <Card
            title={
              <>
                <Syringe size={18} color="var(--primary)" />
                {t('vaccinesTitle', lang)}
              </>
            }
          >
            <div className="list-stack">
              {sortedHealth.length === 0 ? (
                <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                  Add a flock batch on Home to auto-generate the complete Gavran vaccination schedule.
                </div>
              ) : (
                sortedHealth.map((ev) => {
                  const batch = batches.find((b) => b.id === ev.batch_id);
                  const isOverdue = ev.status === 'pending' && ev.scheduled_date < today;
                  const isDueToday = ev.status === 'pending' && ev.scheduled_date === today;
                  const msg = `Vaccine Alert (${batch?.name || 'Batch'}): ${ev.name} • Dose: ${ev.dose} • Due: ${ev.scheduled_date}`;
                  return (
                    <div key={ev.id} className="row-item" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                        <div>
                          <div style={{ fontWeight: 700 }}>{ev.name}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                            {batch?.name || 'Batch'} • {ev.scheduled_date} • {ev.dose} ({ev.route || 'Water'})
                            {ev.lot_number ? ` • Lot: ${ev.lot_number}` : ''}
                          </div>
                        </div>
                        <Badge tone={ev.status === 'done' ? 'ok' : isOverdue ? 'danger' : isDueToday ? 'warn' : 'info'}>
                          {ev.status === 'done' ? `Done (${ev.done_date})` : isOverdue ? 'OVERDUE' : isDueToday ? 'TODAY' : 'Upcoming'}
                        </Badge>
                      </div>
                      {ev.status === 'pending' && (
                        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                          <button className="btn btn-primary btn-sm" onClick={() => markVaccineDone(ev)}>
                            Mark Done
                          </button>
                          <a href={buildWhatsAppUrl('', msg)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
                            <MessageCircle size={14} /> WhatsApp
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </>
      )}

      {sub === 'iot' && (
        <>
          {currentClimate && (
            <Card
              title={
                <>
                  <Thermometer size={18} color="var(--primary)" />
                  Live Shed Gauges ({currentClimate.shed})
                </>
              }
              right={<Badge tone={liveConnected ? 'ok' : 'info'}>{liveConnected ? 'Cloud Connected' : 'Local'}</Badge>}
            >
              <div className="kpi-grid">
                <div className="kpi-box">
                  <div className="kpi-label">Temperature</div>
                  <div className="kpi-value" style={{ color: currentClimate.temp_c > 33 ? 'var(--danger)' : 'var(--primary)' }}>
                    {currentClimate.temp_c}°C
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${Math.min(100, (currentClimate.temp_c / 45) * 100)}%`, background: currentClimate.temp_c > 33 ? 'var(--danger)' : 'var(--primary)' }} />
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Humidity / NH3</div>
                  <div className="kpi-value">{currentClimate.humidity}%</div>
                  <div className="kpi-sub">Ammonia: {currentClimate.ammonia_ppm} ppm</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Water Tank</div>
                  <div className="kpi-value">{currentClimate.water_level_pct}%</div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${currentClimate.water_level_pct}%`, background: '#0369A1' }} />
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Feed Hopper</div>
                  <div className="kpi-value">{currentClimate.hopper_feed_pct}%</div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${currentClimate.hopper_feed_pct}%`, background: '#B45309' }} />
                  </div>
                </div>
              </div>
            </Card>
          )}

          <Card
            title={
              <>
                <Power size={18} color="var(--primary)" />
                {t('iotMonitor', lang)}
              </>
            }
            right={
              relays.length === 0 && (
                <button className="btn btn-primary btn-sm" onClick={setupDefaultAutomation}>
                  + Setup Shed Relays
                </button>
              )
            }
          >
            {relays.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginBottom: 12 }}>
                Tap &ldquo;+ Setup Shed Relays&rdquo; to create Fogger, Water Motor, Auto Feeder, Heater, and Exhaust Fan controls for ESP32/Wi-Fi relays.
              </div>
            ) : (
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
            )}

            {cameras.map((cam) => (
              <div key={cam.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch', marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Camera size={16} color="var(--primary)" /> {cam.name}
                  </div>
                  <Badge tone={cam.stream_url ? 'ok' : 'info'}>{cam.stream_url ? 'Live' : 'No URL'}</Badge>
                </div>
                {cam.stream_url && (
                  <img
                    src={cam.stream_url}
                    alt={cam.name}
                    style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 8, marginTop: 8, background: '#111' }}
                  />
                )}
              </div>
            ))}

            <form onSubmit={handleAddDevice} className="form-grid" style={{ paddingTop: 10, borderTop: '1px solid var(--border)', marginBottom: 12 }}>
              <div className="field"><label>Add Camera / Machine</label><input value={newDevName} onChange={(e) => setNewDevName(e.target.value)} placeholder="e.g. Gate IP Cam / Shed 2 Fogger" required /></div>
              <div className="field"><label>Type</label>
                <select value={newDevType} onChange={(e) => setNewDevType(e.target.value as IotDevice['device_type'])}>
                  <option value="camera">IP Camera / Old Phone CCTV</option>
                  <option value="fogger">Fogger / Sprinkler (फवारा)</option>
                  <option value="water_pump">Water Motor / Drinker</option>
                  <option value="feeder">Auto Feeder (चारा)</option>
                  <option value="heater">Brooder Heater</option>
                  <option value="fan">Exhaust Fan</option>
                </select>
              </div>
              {newDevType === 'camera' ? (
                <div className="field form-full"><label>Camera MJPEG / Snapshot URL</label><input value={newStreamUrl} onChange={(e) => setNewStreamUrl(e.target.value)} placeholder="http://192.168.x.x:8080/video" /></div>
              ) : (
                <div className="field form-full"><label>Auto Rule JSON</label><input value={newDevRule} onChange={(e) => setNewDevRule(e.target.value)} placeholder='{"tempAbove": 33}' /></div>
              )}
              <div className="form-full"><button type="submit" className="btn btn-secondary" style={{ width: '100%' }}>+ Add Camera / Relay</button></div>
            </form>

            <form onSubmit={handleLogIot} className="form-grid">
              <div className="field"><label>Shed</label><input value={shed} onChange={(e) => setShed(e.target.value)} /></div>
              <div className="field"><label>Temp (°C)</label><input type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} /></div>
              <div className="field"><label>Humidity (%)</label><input type="number" value={humidity} onChange={(e) => setHumidity(e.target.value)} /></div>
              <div className="field"><label>Water Tank (%)</label><input type="number" value={waterPct} onChange={(e) => setWaterPct(e.target.value)} /></div>
              <div className="field"><label>Hopper Feed (%)</label><input type="number" value={feedPct} onChange={(e) => setFeedPct(e.target.value)} /></div>
              <div className="field"><label>Ammonia (ppm)</label><input type="number" value={ammonia} onChange={(e) => setAmmonia(e.target.value)} /></div>
              <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Log Shed Sensor Reading</button></div>
            </form>
          </Card>

          <Card
            title={
              <>
                <Sparkles size={18} color="var(--primary)" />
                Automation Presets ({shed || 'Shed 1'})
              </>
            }
            right={presetMsg && <Badge tone="ok">{presetMsg}</Badge>}
          >
            <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 10 }}>
              1-tap apply proven Gavran shed rules to automatic relays on {shed || 'Shed 1'}:
            </div>
            <div className="list-stack" style={{ gap: 8 }}>
              {AUTOMATION_PRESETS.map((preset) => {
                const isActive = relays.some(
                  (d) =>
                    d.shed === (shed.trim() || 'Shed 1') &&
                    d.device_type === preset.deviceType &&
                    d.state === 'auto' &&
                    d.auto_rule === preset.autoRuleJson
                );
                return (
                  <div key={preset.id} className="row-item" style={{ flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 220px' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{preset.name}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{preset.description}</div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--primary-dark)', marginTop: 2 }}>
                        Rule: <code>{preset.autoRuleJson}</code>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => applyAutomationPreset(preset)}
                    >
                      {isActive ? (
                        <>
                          <Check size={14} /> Active (AUTO)
                        </>
                      ) : (
                        '1-Tap Apply'
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card
            title={
              <>
                <Cpu size={18} color="var(--primary)" />
                {t('esp32Firmware', lang)} (.ino)
              </>
            }
            right={<Badge tone="info">Free DIY Hardware</Badge>}
          >
            <div className="list-stack" style={{ gap: 10 }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                Flash onto any ESP32 + DHT22 + 4-channel relay board. Polls your server every 10s with automatic offline hysteresis fail-safe.
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Target Shed Name</label>
                  <input value={espShed} onChange={(e) => setEspShed(e.target.value)} placeholder="Shed 1" />
                </div>
                <div className="field">
                  <label>Security PIN (X-Farm-Key)</label>
                  <input
                    type="password"
                    value={espPin}
                    onChange={(e) => setEspPin(e.target.value)}
                    placeholder="Optional farm PIN"
                  />
                </div>
                <div className="field form-full">
                  <label>Server / Worker Base URL</label>
                  <input
                    value={espServerUrl}
                    onChange={(e) => setEspServerUrl(e.target.value)}
                    placeholder="https://gavran-farm-api.workers.dev"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: '1 1 220px' }}
                  onClick={async () => {
                    const ok = await copyTextToClipboard(firmwareCode);
                    if (ok) {
                      setCopiedEsp32(true);
                      setTimeout(() => setCopiedEsp32(false), 2500);
                    }
                  }}
                >
                  {copiedEsp32 ? <Check size={16} /> : <Copy size={16} />}
                  {copiedEsp32 ? 'Copied ESP32 Firmware (.ino)!' : 'Copy Free ESP32 Hardware Firmware (.ino)'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => downloadEsp32Ino(firmwareCode)}
                >
                  <Download size={16} /> Download .ino
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowEspCode((v) => !v)}
                >
                  {showEspCode ? 'Hide Code' : 'Preview Code'}
                </button>
              </div>

              {showEspCode && (
                <pre className="esp-code" style={{ maxHeight: 280, overflowY: 'auto' }}>
                  <code>{firmwareCode}</code>
                </pre>
              )}
            </div>
          </Card>
        </>
      )}

      {sub === 'gate' && (
        <>
          <Card
            title={
              <>
                <ShieldCheck size={18} color="var(--primary)" />
                {t('visitorTitle', lang)}
              </>
            }
          >
            <form onSubmit={handleAddVisitor} className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field"><label>Person / Driver Name *</label><input value={vName} onChange={(e) => setVName(e.target.value)} required placeholder="Visitor name" /></div>
              <div className="field"><label>Phone</label><input value={vPhone} onChange={(e) => setVPhone(e.target.value)} placeholder="Mobile" /></div>
              <div className="field"><label>Type</label>
                <select value={vType} onChange={(e) => setVType(e.target.value as VisitorLog['visitor_type'])}>
                  <option value="buyer">Buyer / Trader</option>
                  <option value="feed_truck">Feed Truck</option>
                  <option value="chick_van">Chick Van</option>
                  <option value="vet">Vet / Doctor</option>
                  <option value="worker">Worker / Staff</option>
                  <option value="guest">Guest</option>
                </select>
              </div>
              <div className="field"><label>Vehicle No</label><input value={vVehicle} onChange={(e) => setVVehicle(e.target.value)} placeholder="Optional" /></div>
              <div className="field form-full"><label>Items Brought In / Out</label><input value={vItems} onChange={(e) => setVItems(e.target.value)} placeholder="e.g. 20 feed bags in, 40 birds crate out" /></div>
              <div className="form-full chip-row">
                <button type="button" className={`chip-btn ${vFootbath ? 'selected' : ''}`} onClick={() => setVFootbath(!vFootbath)}>
                  Footbath Done
                </button>
                <button type="button" className={`chip-btn ${vSpray ? 'selected' : ''}`} onClick={() => setVSpray(!vSpray)}>
                  Sanitizer Spray Done
                </button>
                <button type="button" className={`chip-btn ${vOtherFarm ? 'selected' : ''}`} onClick={() => setVOtherFarm(!vOtherFarm)}>
                  Visited Other Farm (48h Risk)
                </button>
              </div>
              <div className="form-full">
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Log Gate Entry
                </button>
              </div>
            </form>

            <div className="list-stack">
              {visitorLogs.filter((v) => !v.deleted).slice().reverse().map((v) => (
                <div key={v.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{v.person_name} ({v.visitor_type}) {v.vehicle_no ? `• ${v.vehicle_no}` : ''}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                        In: {v.entry_time.slice(0, 16).replace('T', ' ')} {v.exit_time ? `• Out: ${v.exit_time.slice(11, 16)}` : '• Inside'}
                      </div>
                      {v.items_carried && <div style={{ fontSize: '0.76rem' }}>Items: {v.items_carried}</div>}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      {v.visited_other_farm_48h ? (
                        <Badge tone="danger"><ShieldAlert size={12} /> 48h Risk</Badge>
                      ) : (
                        <Badge tone={v.footbath_done && v.sanitizer_spray_done ? 'ok' : 'warn'}>
                          {v.footbath_done && v.sanitizer_spray_done ? 'Sanitized' : 'Incomplete'}
                        </Badge>
                      )}
                      {!v.exit_time && (
                        <button className="btn btn-secondary btn-sm" onClick={() => markVisitorExit(v)}>Mark Exit</button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title={
              <>
                <Package size={18} color="var(--primary)" />
                {t('inventoryTitle', lang)}
              </>
            }
          >
            <form onSubmit={handleAddStock} className="form-grid" style={{ marginBottom: 12 }}>
              <div className="field form-full"><label>Item Name</label><input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Starter Feed / Maize Seed" required /></div>
              <div className="field"><label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as InventoryItem['category'])}>
                  <option value="feed">Feed / दाना</option>
                  <option value="vaccine">Vaccine / टीका</option>
                  <option value="medicine">Medicine / दवा</option>
                  <option value="hydroponic_seed">Hydroponic Seed</option>
                  <option value="litter">Litter / Chuna</option>
                </select>
              </div>
              <div className="field"><label>Qty &amp; Unit</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} />
                  <input value={unit} onChange={(e) => setUnit(e.target.value)} style={{ width: 68 }} />
                </div>
              </div>
              <div className="field"><label>Alert Below</label><input type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} /></div>
              <div className="field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="btn btn-primary">+ Add Stock</button></div>
            </form>

            <div className="list-stack">
              {inventory.filter((i) => !i.deleted).map((item) => (
                <div key={item.id} className="row-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{item.item_name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{item.category} • Min: {item.min_threshold} {item.unit}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge tone={item.quantity <= item.min_threshold ? 'danger' : 'ok'}>{item.quantity} {item.unit}</Badge>
                    <button className="btn btn-secondary btn-sm" onClick={() => adjustStock(item, 50)}>+50</button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      {modalConfig && (
        <ActionModal config={modalConfig} onClose={() => setModalConfig(null)} />
      )}
    </div>
  );
}

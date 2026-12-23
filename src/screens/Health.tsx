import { useEffect, useState } from 'react';
import { Activity, MessageCircle, Package, ShieldAlert, ShieldCheck, Syringe } from 'lucide-react';
import type {
  Batch,
  DailyLog,
  HealthEvent,
  InventoryItem,
  Language,
  VisitorLog
} from '../types';
import { t } from '../lib/i18n';
import {
  SYMPTOM_CATALOG,
  buildWhatsAppUrl,
  computeMortalityByCause,
  diagnoseSymptoms,
  todayISO
} from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card } from '../ui';
import { HorizontalBreakdown } from '../components/Charts';
import { ActionModal, type ActionModalConfig } from '../components/ActionModal';

export function Health({
  lang,
  initialSub,
  batches,
  logs,
  healthEvents,
  inventory,
  visitorLogs,
  onRefresh
}: {
  lang: Language;
  initialSub?: string;
  batches: Batch[];
  logs: DailyLog[];
  healthEvents: HealthEvent[];
  inventory: InventoryItem[];
  visitorLogs: VisitorLog[];
  onRefresh: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'triage' | 'vaccines' | 'gate'>(
    initialSub === 'gate' ? 'gate' : initialSub === 'vaccines' ? 'vaccines' : 'triage'
  );

  useEffect(() => {
    if (initialSub === 'gate' || initialSub === 'vaccines' || initialSub === 'triage') {
      setSub(initialSub);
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
        { key: 'lot', label: 'Vaccine Batch / Lot Number', defaultValue: ev.lot_number || '', placeholder: 'Optional lot code' },
        { key: 'birds', label: 'Birds Vaccinated Count', type: 'number', defaultValue: String(ev.birds_treated || 0) },
        { key: 'cost', label: 'Vaccine / Medicine Cost (₹)', type: 'number', defaultValue: String(ev.cost || 0) }
      ],
      onConfirm: async (vals) => {
        const deviceId = await getDeviceId();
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
    if (!itemName.trim()) return;
    const deviceId = await getDeviceId();
    await putRecord('inventory', {
      id: `inv_${Date.now()}`,
      item_name: itemName.trim(),
      category,
      unit,
      quantity: Number(qty) || 0,
      min_threshold: Number(threshold) || 10,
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
    await putRecord('inventory', {
      ...item,
      quantity: Math.max(0, item.quantity + delta),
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

  const diagnoses = diagnoseSymptoms(selectedSymptoms);
  const mortBreakdown = computeMortalityByCause(logs);
  const today = todayISO();
  const sortedHealth = [...healthEvents]
    .filter((h) => !h.deleted)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return a.scheduled_date.localeCompare(b.scheduled_date);
    });

  return (
    <div className="list-stack" style={{ gap: 13 }}>
      <div className="subtabs">
        <button className={`subtab-btn ${sub === 'triage' ? 'active' : ''}`} onClick={() => setSub('triage')}>
          {lang === 'hi' ? 'बीमारी पहचान' : 'Disease Check'}
        </button>
        <button className={`subtab-btn ${sub === 'vaccines' ? 'active' : ''}`} onClick={() => setSub('vaccines')}>
          {lang === 'hi' ? 'टीका व स्टॉक' : 'Vaccines & Stock'}
        </button>
        <button className={`subtab-btn ${sub === 'gate' ? 'active' : ''}`} onClick={() => setSub('gate')}>
          {lang === 'hi' ? 'गेट / विज़िटर' : 'Visitor Gate'}
        </button>
      </div>

      {sub === 'triage' && (
        <>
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
                ? 'दिखने वाले लक्षण चुनें (100% ऑफलाइन बीमारी पहचान व प्राथमिक उपचार):'
                : 'Tap observed bird symptoms for instant offline Gavran diagnosis & emergency protocol:'}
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

          <Card title={lang === 'hi' ? 'किस बीमारी / कारण से कितनी मृत्यु' : 'Mortality Breakdown by Disease / Cause'}>
            {mortBreakdown.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>No mortality logged yet.</div>
            ) : (
              <HorizontalBreakdown
                items={mortBreakdown.map((m) => ({
                  label: lang === 'hi' ? m.labelHi : m.labelEn,
                  value: m.count
                }))}
                unit=" birds"
              />
            )}
          </Card>
        </>
      )}

      {sub === 'vaccines' && (
        <>
          <Card
            title={
              <>
                <Syringe size={18} color="var(--primary)" />
                {t('vaccinesTitle', lang)}
              </>
            }
          >
            <div className="list-stack">
              {sortedHealth.map((ev) => {
                const batch = batches.find((b) => b.id === ev.batch_id);
                const isOverdue = ev.status === 'pending' && ev.scheduled_date < today;
                const isDueToday = ev.status === 'pending' && ev.scheduled_date === today;
                const msg = `Vaccine Alert (${batch?.name || 'Batch'}): ${ev.name} • Dose: ${ev.dose} (${ev.route || ''}) • Due: ${ev.scheduled_date}`;
                return (
                  <div key={ev.id} className="row-item" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{ev.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                          {batch?.name || 'Batch'} • {ev.scheduled_date} • {ev.dose} ({ev.route || 'Water'})
                          {ev.lot_number ? ` • Lot: ${ev.lot_number}` : ''}
                          {ev.birds_treated > 0 ? ` • ${ev.birds_treated} birds` : ''}
                        </div>
                      </div>
                      <Badge tone={ev.status === 'done' ? 'ok' : isOverdue ? 'danger' : isDueToday ? 'warn' : 'info'}>
                        {ev.status === 'done' ? `Done (${ev.done_date})` : isOverdue ? 'OVERDUE' : isDueToday ? 'TODAY' : 'Upcoming'}
                      </Badge>
                    </div>
                    {ev.status === 'pending' && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                        <button className="btn btn-primary btn-sm" onClick={() => markVaccineDone(ev)}>
                          Mark Done + Lot #
                        </button>
                        <a href={buildWhatsAppUrl('', msg)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
                          <MessageCircle size={14} /> WhatsApp
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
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
              <div className="field form-full"><label>Item Name</label><input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Maize Seed / Lasota Vaccine / Grower Feed" required /></div>
              <div className="field"><label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as InventoryItem['category'])}>
                  <option value="feed">Feed / दाना</option>
                  <option value="vaccine">Vaccine / टीका</option>
                  <option value="medicine">Medicine / दवा</option>
                  <option value="hydroponic_seed">Hydroponic Seed / बीज</option>
                  <option value="litter">Litter / भूसी-चूना</option>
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

      {sub === 'gate' && (
        <Card
          title={
            <>
              <ShieldCheck size={18} color="var(--primary)" />
              {t('visitorTitle', lang)}
            </>
          }
        >
          <form onSubmit={handleAddVisitor} className="form-grid" style={{ marginBottom: 14 }}>
            <div className="field"><label>Person / Driver Name</label><input value={vName} onChange={(e) => setVName(e.target.value)} required placeholder="कौन आया?" /></div>
            <div className="field"><label>Phone</label><input value={vPhone} onChange={(e) => setVPhone(e.target.value)} placeholder="Mobile" /></div>
            <div className="field"><label>Type / कौन है</label>
              <select value={vType} onChange={(e) => setVType(e.target.value as VisitorLog['visitor_type'])}>
                <option value="buyer">Buyer / खरीदार</option>
                <option value="feed_truck">Feed Truck / दाना गाड़ी</option>
                <option value="chick_van">Chick Van / चूजा गाड़ी</option>
                <option value="vet">Vet / डॉक्टर</option>
                <option value="worker">Worker / स्टाफ</option>
                <option value="guest">Guest / अन्य</option>
              </select>
            </div>
            <div className="field"><label>Vehicle No / गाड़ी नंबर</label><input value={vVehicle} onChange={(e) => setVVehicle(e.target.value)} placeholder="MH12AB1234" /></div>
            <div className="field form-full"><label>Items Brought In / Out (क्या अंदर या बाहर गया)</label><input value={vItems} onChange={(e) => setVItems(e.target.value)} placeholder="e.g. 20 feed bags in, 40 birds crate out" /></div>
            <div className="form-full chip-row">
              <button type="button" className={`chip-btn ${vFootbath ? 'selected' : ''}`} onClick={() => setVFootbath(!vFootbath)}>
                Footbath Done (चूना/पोटेशियम)
              </button>
              <button type="button" className={`chip-btn ${vSpray ? 'selected' : ''}`} onClick={() => setVSpray(!vSpray)}>
                Vehicle/Hands Sanitized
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
                      In: {v.entry_time.slice(0, 16).replace('T', ' ')} {v.exit_time ? `• Out: ${v.exit_time.slice(11, 16)}` : '• Still Inside'}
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
      )}

      {modalConfig && (
        <ActionModal config={modalConfig} onClose={() => setModalConfig(null)} />
      )}
    </div>
  );
}

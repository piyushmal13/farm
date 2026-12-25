import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Calculator, Camera, Egg, Film, Hash, MessageCircle, PhoneCall, PlusCircle, Scale, Sprout } from 'lucide-react';
import type {
  Batch,
  DailyLog,
  EggLog,
  EggSummary,
  HydroponicCall,
  HydroponicTray,
  IncubatorBatch,
  InventoryItem,
  Language,
  MediaItem,
  MortalityCause
} from '../types';
import { t } from '../lib/i18n';
import {
  MORTALITY_CAUSES,
  addDaysISO,
  buildWhatsAppUrl,
  daysBetween,
  formatINR,
  todayISO
} from '../lib/poultry';
import {
  FEED_INGREDIENTS,
  STAGE_TARGETS,
  calculateRation,
  calculateShedSpaceAndEquipment,
  type FeedStage
} from '../lib/nutrition';
import { postEntries, getDeviceId, getMediaBlob, putRecord, saveMediaBlob } from '../lib/idb';
import { submitOnce, Badge, Card } from '../ui';
import { ActionModal, type ActionModalConfig } from '../components/ActionModal';

const PhotoCounterModal = lazy(() =>
  import('../components/PhotoCounterModal').then((m) => ({ default: m.PhotoCounterModal }))
);

const STAGE_PRESETS: Record<FeedStage, { ageDays: number; weights: Record<string, number> }> = {
  Starter: {
    ageDays: 21,
    weights: {
      maize: 45,
      sbm: 22,
      gnc: 4,
      rice_polish: 10,
      shell_grit: 1,
      mineral_premix: 1.5,
      hydroponic_sprouts: 12,
      azolla: 4.5
    }
  },
  Grower: {
    ageDays: 42,
    weights: {
      maize: 50,
      sbm: 12,
      gnc: 0,
      rice_polish: 15,
      shell_grit: 2,
      mineral_premix: 1,
      hydroponic_sprouts: 15,
      azolla: 5
    }
  },
  Finisher: {
    ageDays: 75,
    weights: {
      maize: 55,
      sbm: 18,
      gnc: 0,
      rice_polish: 8,
      shell_grit: 2,
      mineral_premix: 1,
      hydroponic_sprouts: 12,
      azolla: 4
    }
  },
  Layer: {
    ageDays: 150,
    weights: {
      maize: 44,
      sbm: 15,
      gnc: 0,
      rice_polish: 12,
      shell_grit: 8,
      mineral_premix: 1,
      hydroponic_sprouts: 15,
      azolla: 5
    }
  }
};

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1080;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function Entry({
  metrics,
  lang,
  initialSub,
  batches,
  logs,
  eggLogs,
  incubatorBatches,
  eggSummary,
  inventory,
  hydroTrays,
  hydroCalls,
  mediaItems,
  onRefresh
}: {
  lang: Language;
  initialSub?: string;
  batches: Batch[];
  metrics: import('../types').BatchMetrics[];
  logs: DailyLog[];
  eggLogs: EggLog[];
  incubatorBatches: IncubatorBatch[];
  eggSummary: EggSummary;
  inventory: InventoryItem[];
  hydroTrays: HydroponicTray[];
  hydroCalls: HydroponicCall[];
  mediaItems: MediaItem[];
  onRefresh: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'flock' | 'hydro' | 'story'>(
    initialSub === 'hydro' ? 'hydro' : initialSub === 'story' ? 'story' : 'flock'
  );

  useEffect(() => {
    if (initialSub === 'hydro' || initialSub === 'story' || initialSub === 'flock') {
      setSub(initialSub);
    }
  }, [initialSub]);

  const activeBatches = batches.filter(b => !b.deleted && b.status === 'active');
  const [batchId, setBatchId] = useState(activeBatches[0]?.id || '');
  const [date, setDate] = useState(todayISO());
  const [mortality, setMortality] = useState('0');
  const [mortCause, setMortCause] = useState<MortalityCause>('');
  const [feedKg, setFeedKg] = useState('');
  const [feedId, setFeedId] = useState('');
  const feedItems = inventory.filter(i => !i.deleted && i.category === 'feed' && /^kgs?$/i.test(i.unit.trim()));
  const [feedType, setFeedType] = useState<DailyLog['feed_type']>('starter');
  const [greenFodderKg, setGreenFodderKg] = useState('');
  const [waterLiters, setWaterLiters] = useState('');
  const [avgWeightG, setAvgWeightG] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  // Egg Ledger state
  const [eggsLaid, setEggsLaid] = useState('0');
  const [eggsCracked, setEggsCracked] = useState('0');
  const [eggsSold, setEggsSold] = useState('0');
  const [eggsHome, setEggsHome] = useState('0');
  const [eggsInc, setEggsInc] = useState('0');
  const [incName, setIncName] = useState('');
  const [incEggs, setIncEggs] = useState('60');

  // Hydroponic state
  const [rackTray, setRackTray] = useState('Rack A - Tray 2');
  const [crop, setCrop] = useState<HydroponicTray['crop']>('Maize');
  const [seedKg, setSeedKg] = useState('2');
  const [callName, setCallName] = useState('');
  const [callPhone, setCallPhone] = useState('');
  const [callType, setCallType] = useState<HydroponicCall['call_type']>('buy_fodder');
  const [callQty, setCallQty] = useState('20');
  const [callRate, setCallRate] = useState('12');
  const [callNote, setCallNote] = useState('');

  // Gavran Feed Formulator & Shed Space Calculator state
  const activeAliveStats = useMemo(() => {
    const active = metrics.filter(m => m.batch.status === 'active');
    return {
      birds: active.reduce((n, m) => n + m.aliveBirds, 0),
      ageDays: active[0]?.ageDays ?? 0
    };
  }, [metrics]);

  const [formulatorStage, setFormulatorStage] = useState<FeedStage>('Grower');
  const [calcBirdsStr, setCalcBirdsStr] = useState(() => String(activeAliveStats.birds));
  const [calcAgeStr, setCalcAgeStr] = useState(() => String(activeAliveStats.ageDays));
  const [commercialPriceStr, setCommercialPriceStr] = useState('42');
  const [weightsKg, setWeightsKg] = useState<Record<string, number>>(
    () => ({ ...STAGE_PRESETS.Grower.weights })
  );

  // Media Story + Photo Counter state
  const [mediaCategory, setMediaCategory] = useState<MediaItem['category']>('story');
  const [caption, setCaption] = useState('');
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [inspectingMedia, setInspectingMedia] = useState<MediaItem | null>(null);
  const [modalConfig, setModalConfig] = useState<ActionModalConfig | null>(null);

  useEffect(() => {
    if (!batchId && activeBatches[0]?.id) setBatchId(activeBatches[0].id);
  }, [activeBatches, batchId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map: Record<string, string> = {};
      for (const m of mediaItems) {
        if (m.deleted) continue;
        const url = await getMediaBlob(m.id);
        if (url) map[m.id] = url;
      }
      if (!cancelled) setMediaUrls(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [mediaItems]);

  async function handleSaveLog(e: React.FormEvent) {
    e.preventDefault();
    const targetBatch = batchId || activeBatches[0]?.id || 'general';
    const available = metrics.find(m => m.batch.id === targetBatch)?.aliveBirds ?? 0;
    if (!Number.isSafeInteger(Number(mortality)) || Number(mortality) < 0 || Number(mortality) > available)
      return alert('Check mortality. Birds available: ' + available);
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const usedFeed = Number(feedKg) || 0;

    const stock = feedItems.find(i => i.id === feedId);
    if ([feedKg, greenFodderKg, waterLiters, avgWeightG].some(v => Number(v) < 0 || !Number.isFinite(Number(v))))
      return alert('Enter non-negative quantities.');
    if (usedFeed > 0 && feedId !== 'untracked' && (!stock || stock.quantity < usedFeed))
      return alert('Select feed stock with enough kg or explicitly log untracked feed.');
    await postEntries([['daily_logs', {
      id: `log_${Date.now()}`,
      batch_id: targetBatch,
      date,
      mortality: Number(mortality) || 0,
      mortality_cause: Number(mortality) > 0 ? mortCause : '',
      suspected_disease: mortCause ? MORTALITY_CAUSES.find((c) => c.value === mortCause)?.en || '' : '',
      feed_kg: usedFeed,
      feed_type: feedType,
      green_fodder_kg: Number(greenFodderKg) || 0,
      water_liters: Number(waterLiters) || 0,
      avg_weight_g: Number(avgWeightG) || 0,
      eggs_collected: 0,
      eggs_cracked: 0,
      temp_c: null,
      humidity: null,
      symptoms: symptoms.trim(),
      notes: [notes.trim(), usedFeed && ('Feed: ' + (stock?.item_name || 'untracked'))].filter(Boolean).join(' • '),
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    }]], undefined, stock && usedFeed > 0 ? { id: stock.id, kg: usedFeed, device: deviceId } : undefined);
    setFeedKg('');
    setGreenFodderKg('');
    setWaterLiters('');
    setAvgWeightG('');
    setSavedMsg(lang === 'hi' ? 'लॉग सेव!' : 'Saved!');
    setTimeout(() => setSavedMsg(''), 2500);
    setMortality('0');
    setSymptoms('');
    setNotes('');
    await onRefresh();
  }

  async function handleSaveEggs(e: React.FormEvent) {
    e.preventDefault();
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const counts = [eggsLaid, eggsCracked, eggsSold, eggsHome, eggsInc].map(Number);
    if (counts.some(n => !Number.isSafeInteger(n) || n < 0) ||
        counts.slice(1).reduce((s,n) => s+n, 0) > eggSummary.eggStock + counts[0])
      return alert('Check whole egg counts. Uses exceed available stock or a count is invalid.');
    await putRecord('egg_logs', {
      id: `egg_${Date.now()}`,
      date,
      batch_id: batchId,
      shed: batches.find((b) => b.id === batchId)?.shed || 'Shed 1',
      laid_count: Number(eggsLaid) || 0,
      cracked_count: Number(eggsCracked) || 0,
      sold_count: Number(eggsSold) || 0,
      home_use_count: Number(eggsHome) || 0,
      incubator_set_count: Number(eggsInc) || 0,
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    setEggsLaid('0');
    setEggsCracked('0');
    setEggsSold('0');
    setEggsHome('0');
    setEggsInc('0');
    await onRefresh();
  }

  async function handleCreateIncubator(e: React.FormEvent) {
    e.preventDefault();
    if (!incName.trim() || !Number.isSafeInteger(Number(incEggs)) || Number(incEggs) <= 0)
      return alert('Enter a name and a positive whole egg count.');
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    await putRecord('incubator_batches', {
      id: `inc_${Date.now()}`,
      name: incName.trim(),
      set_date: date,
      eggs_set: Number(incEggs) || 0,
      fertile_day7: 0,
      candled_day18: 0,
      chicks_hatched: 0,
      temp_c: 37.5,
      humidity: 55,
      status: 'incubating',
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    setIncName('');
    await onRefresh();
  }

  function updateIncubatorHatch(inc: IncubatorBatch) {
    setModalConfig({
      title: `Record Hatch: ${inc.name}`,
      subtitle: `${inc.eggs_set} eggs were set on ${inc.set_date}`,
      confirmLabel: 'Save Hatch Count',
      fields: [
        { key: 'hatched', label: 'Chicks Hatched Count', type: 'number', defaultValue: String(inc.chicks_hatched || inc.eggs_set) }
      ],
      onConfirm: async (vals) => {
        const deviceId = await getDeviceId();
        if (!vals.hatched || !Number.isSafeInteger(Number(vals.hatched)) || Number(vals.hatched) < 0 || Number(vals.hatched) > inc.eggs_set)
          throw Error('Hatch count must be between 0 and ' + inc.eggs_set);
        await putRecord('incubator_batches', {
          ...inc,
          chicks_hatched: Number(vals.hatched) || 0,
          status: 'hatched',
          updated_at: new Date().toISOString(),
          device_id: deviceId
        });
        await onRefresh();
      }
    });
  }

  async function handleAddHydroTray(e: React.FormEvent) {
    e.preventDefault();
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const days = crop === 'Azolla' ? 5 : 8;
    await putRecord('hydroponic_trays', {
      id: `hydro_${Date.now()}`,
      rack_tray: rackTray.trim() || 'Rack A',
      crop,
      soak_date: date,
      seed_kg: Number(seedKg) || 1,
      expected_harvest_date: addDaysISO(date, days),
      actual_harvest_kg: 0,
      moisture_ok: 1,
      mold_alert: 0,
      status: 'soaking',
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });
    await onRefresh();
  }

  function harvestHydroTray(tray: HydroponicTray) {
    setModalConfig({
      title: `Harvest ${tray.rack_tray}`,
      subtitle: `${tray.crop} (${tray.seed_kg}kg seed -> ~${tray.seed_kg * 7}kg expected)`,
      confirmLabel: 'Save Harvest Weight',
      fields: [
        { key: 'kg', label: 'Actual Harvest Weight (kg)', type: 'number', defaultValue: String(tray.seed_kg * 7) }
      ],
      onConfirm: async (vals) => {
        const deviceId = await getDeviceId();
        await putRecord('hydroponic_trays', {
          ...tray,
          actual_harvest_kg: Number(vals.kg) || 0,
          status: 'harvested',
          updated_at: new Date().toISOString(),
          device_id: deviceId
        });
        await onRefresh();
      }
    });
  }

  async function toggleTrayMold(tray: HydroponicTray) {
    const deviceId = await getDeviceId();
    await putRecord('hydroponic_trays', {
      ...tray,
      mold_alert: tray.mold_alert ? 0 : 1,
      updated_at: new Date().toISOString(),
      device_id: deviceId
    });
    await onRefresh();
  }

  async function handleAddHydroCall(e: React.FormEvent) {
    e.preventDefault();
    if (!callName.trim()) return;
    const deviceId = await getDeviceId();
    await putRecord('hydroponic_calls', {
      id: `hcall_${Date.now()}`,
      date: todayISO(),
      caller_name: callName.trim(),
      phone: callPhone.trim(),
      call_type: callType,
      qty_kg: Number(callQty) || 0,
      rate: Number(callRate) || 0,
      status: 'open',
      notes: callNote.trim(),
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    });
    setCallName('');
    setCallPhone('');
    setCallNote('');
    await onRefresh();
  }

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const id = `media_${Date.now()}`;
    const isVideo = file.type.startsWith('video/');

    const dataUrl = isVideo ? await readFileAsDataUrl(file) : await compressImageToDataUrl(file);
    await saveMediaBlob(id, dataUrl);

    const newItem: MediaItem = {
      id,
      batch_id: batchId,
      date,
      category: mediaCategory,
      media_type: isVideo ? 'video' : 'image',
      mime_type: isVideo ? file.type || 'video/mp4' : 'image/jpeg',
      filename: file.name,
      caption: caption.trim() || `${mediaCategory} • ${date}`,
      counted_objects: 0,
      count_label: '',
      markers_json: '[]',
      drive_url: '',
      size_bytes: dataUrl.length,
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    };
    await putRecord('media_items', newItem);
    setCaption('');
    e.target.value = '';
    await onRefresh();
    if (!isVideo) {
      setInspectingMedia(newItem);
    }
  }

  async function savePhotoCount(count: number, label: string, markersJson: string) {
    if (!inspectingMedia) return;
    const targetMedia = inspectingMedia;
    const deviceId = await getDeviceId();
    await putRecord('media_items', {
      ...targetMedia,
      counted_objects: count,
      count_label: label,
      markers_json: markersJson,
      updated_at: new Date().toISOString(),
      device_id: deviceId
    });
    setInspectingMedia(null);
    await onRefresh();

    if (label === 'eggs' && count > 0) {
      setModalConfig({
        title: `Add ${count} Eggs to Today's Ledger?`,
        subtitle: `Verified from "${targetMedia.caption}"`,
        confirmLabel: `Add ${count} Eggs`,
        onConfirm: async () => {
          const dId = await getDeviceId();
          await putRecord('egg_logs', {
            id: `egg_photo_${Date.now()}`,
            date: todayISO(),
            batch_id: targetMedia.batch_id || batchId,
            shed: 'Shed 1',
            laid_count: count,
            cracked_count: 0,
            sold_count: 0,
            home_use_count: 0,
            incubator_set_count: 0,
            notes: `Verified from Photo Counter (${targetMedia.caption})`,
            updated_at: new Date().toISOString(),
            device_id: dId,
            deleted: 0
          });
          await onRefresh();
        }
      });
    }
  }

  const storyItems = mediaItems.filter((m) => !m.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const totalCountedPhotos = storyItems.filter((m) => m.counted_objects > 0).length;

  const calcBirds = Math.max(0, Number(calcBirdsStr) || 0);
  const calcAgeDays = Math.max(0, Number(calcAgeStr) || 0);
  const commercialPrice = Math.max(0, Number(commercialPriceStr) || 0);
  const ration = calculateRation(weightsKg, calcBirds, formulatorStage, commercialPrice);
  const shedPlan = calculateShedSpaceAndEquipment(calcBirds, calcAgeDays);
  const stageMeta = STAGE_TARGETS[formulatorStage];

  function updateIngredientKg(id: string, value: string) {
    const num = Math.max(0, Number(value) || 0);
    setWeightsKg((prev) => ({ ...prev, [id]: num }));
  }

  function applyStagePreset(stage: FeedStage) {
    setFormulatorStage(stage);
    setWeightsKg({ ...STAGE_PRESETS[stage].weights });
    setCalcAgeStr(String(STAGE_PRESETS[stage].ageDays));
  }

  return (
    <div className="list-stack" style={{ gap: 13 }}>
      <div className="subtabs">
        <button className={`subtab-btn ${sub === 'flock' ? 'active' : ''}`} onClick={() => setSub('flock')}>
          {lang === 'hi' ? 'दैनिक व अंडे' : 'Flock & Eggs'}
        </button>
        <button className={`subtab-btn ${sub === 'hydro' ? 'active' : ''}`} onClick={() => setSub('hydro')}>
          {lang === 'hi' ? 'हाइड्रोपोनिक' : 'Hydroponics'}
        </button>
        <button className={`subtab-btn ${sub === 'story' ? 'active' : ''}`} onClick={() => setSub('story')}>
          {lang === 'hi' ? `फोटो/गिनती (${storyItems.length})` : `Media (${storyItems.length})`}
        </button>
      </div>

      {sub === 'flock' && (
        <>
          <Card
            title={
              <>
                <PlusCircle size={18} color="var(--primary)" />
                {t('dailyLogTitle', lang)}
              </>
            }
            right={savedMsg && <Badge tone="ok">{savedMsg}</Badge>}
          >
            <form onSubmit={submitOnce(handleSaveLog)} className="form-grid">
              <div className="field">
                <label>Batch / बैच</label>
                <select value={batchId || 'general'} onChange={(e) => setBatchId(e.target.value)}>
                  {activeBatches.length === 0 && <option value="general">General Farm</option>}
                  {activeBatches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Date / तारीख</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="field">
                <label>Mortality / मृत्यु संख्या</label>
                <input type="number" min="0" value={mortality} onChange={(e) => setMortality(e.target.value)} />
              </div>
              <div className="field">
                <label>Cause / मृत्यु का कारण (Disease)</label>
                <select value={mortCause} onChange={(e) => setMortCause(e.target.value as MortalityCause)}>
                  {MORTALITY_CAUSES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {lang === 'hi' ? c.hi : c.en}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Commercial Feed (kg)</label>
                <input type="number" step="0.1" value={feedKg} onChange={(e) => setFeedKg(e.target.value)} />
              </div>
              <div className="field">
                {Number(feedKg) > 0 && <>
                  <label>Deduct from inventory</label>
                  <select required value={feedId} onChange={e => setFeedId(e.target.value)}>
                    <option value="">Select stock</option>
                    {feedItems.map(i => <option key={i.id} value={i.id}>{i.item_name} • {i.quantity} kg</option>)}
                    <option value="untracked">Untracked feed • log only</option>
                  </select>
                </>}
                <label>Feed Type</label>
                <select value={feedType} onChange={(e) => setFeedType(e.target.value as DailyLog['feed_type'])}>
                  <option value="starter">Starter</option>
                  <option value="grower">Grower</option>
                  <option value="finisher">Finisher</option>
                  <option value="layer">Layer</option>
                  <option value="azolla_mix">Azolla Mix</option>
                  <option value="hydroponic_mix">Hydroponic Mix</option>
                </select>
              </div>
              <div className="field">
                <label>Hydroponic / Green Fodder (kg)</label>
                <input type="number" step="0.1" value={greenFodderKg} onChange={(e) => setGreenFodderKg(e.target.value)} />
              </div>
              <div className="field">
                <label>Water (L) / Avg Wt (g)</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" value={waterLiters} onChange={(e) => setWaterLiters(e.target.value)} placeholder="L" />
                  <input type="number" value={avgWeightG} onChange={(e) => setAvgWeightG(e.target.value)} placeholder="Wt(g)" />
                </div>
              </div>
              <div className="field form-full">
                <label>Symptoms / Notes / लक्षण</label>
                <input value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="e.g. sneezing, loose stool, normal..." />
              </div>
              <div className="form-full">
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  {t('saveEntry', lang)}
                </button>
              </div>
            </form>
          </Card>

          <Card
            title={
              <>
                <Egg size={18} color="var(--warn)" />
                {t('eggLedgerTitle', lang)}
              </>
            }
            right={<Badge tone="warn">Stock: {eggSummary.eggStock} ({Math.floor(eggSummary.eggStock / 30)}T+{eggSummary.eggStock % 30})</Badge>}
          >
            <div className="kpi-grid" style={{ marginBottom: 10 }}>
              <div className="kpi-box"><div className="kpi-label">Total Laid</div><strong>{eggSummary.totalLaid}</strong></div>
              <div className="kpi-box"><div className="kpi-label">Sold</div><strong>{eggSummary.totalSold}</strong></div>
              <div className="kpi-box"><div className="kpi-label">Incubator</div><strong>{eggSummary.totalIncubatorSet}</strong></div>
              <div className="kpi-box"><div className="kpi-label">Cracked / Home</div><strong>{eggSummary.totalCracked} / {eggSummary.totalHomeUse}</strong></div>
            </div>

            <form onSubmit={submitOnce(handleSaveEggs)} className="form-grid" style={{ marginBottom: 12 }}>
              <div className="field"><label>Eggs Laid / आज मिले</label><input type="number" min="0" value={eggsLaid} onChange={(e) => setEggsLaid(e.target.value)} /></div>
              <div className="field"><label>Cracked / टूटे</label><input type="number" min="0" value={eggsCracked} onChange={(e) => setEggsCracked(e.target.value)} /></div>
              <div className="field"><label>Sold / बेचे</label><input type="number" min="0" value={eggsSold} onChange={(e) => setEggsSold(e.target.value)} /></div>
              <div className="field"><label>Home / Incubator Set</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" min="0" value={eggsHome} onChange={(e) => setEggsHome(e.target.value)} placeholder="Home" />
                  <input type="number" min="0" value={eggsInc} onChange={(e) => setEggsInc(e.target.value)} placeholder="Inc" />
                </div>
              </div>
              <div className="form-full">
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save Egg-by-Egg Entry</button>
              </div>
            </form>

            <form onSubmit={handleCreateIncubator} className="form-grid" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div className="field"><label>New Incubator Batch (21 Days)</label><input value={incName} onChange={(e) => setIncName(e.target.value)} placeholder="e.g. Hatch #3" required /></div>
              <div className="field"><label>Eggs Set</label><input type="number" value={incEggs} onChange={(e) => setIncEggs(e.target.value)} /></div>
              <div className="form-full"><button type="submit" className="btn btn-secondary" style={{ width: '100%' }}>+ Start 21-Day Incubator Cycle</button></div>
            </form>

            <div className="list-stack" style={{ marginTop: 10 }}>
              {incubatorBatches.filter((i) => !i.deleted).map((inc) => {
                const day = daysBetween(inc.set_date);
                const hatchPct = inc.eggs_set > 0 ? Math.round((inc.chicks_hatched / inc.eggs_set) * 100) : 0;
                return (
                  <div key={inc.id} className="row-item">
                    <div>
                      <div style={{ fontWeight: 700 }}>{inc.name} • Day {Math.min(21, day)}/21</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                        Set: {inc.eggs_set} eggs ({inc.set_date}) {inc.status === 'hatched' ? `• Hatched: ${inc.chicks_hatched} (${hatchPct}%)` : ''}
                      </div>
                    </div>
                    {inc.status === 'incubating' ? (
                      <button className="btn btn-primary btn-sm" onClick={() => updateIncubatorHatch(inc)}>Record Hatch</button>
                    ) : (
                      <Badge tone="ok">{hatchPct}% Hatch</Badge>
                    )}
                  </div>
                );
              })}
            </div>

            {eggLogs.filter((e) => !e.deleted).slice(-5).reverse().map((e) => (
              <div key={e.id} className="row-item" style={{ marginTop: 6 }}>
                <div style={{ fontSize: '0.78rem' }}>
                  <strong>{e.date}</strong> • +{e.laid_count} laid • -{e.sold_count} sold • -{e.cracked_count} cracked
                </div>
                <Badge tone="info">Inc {e.incubator_set_count}</Badge>
              </div>
            ))}
          </Card>

          <Card title={lang === 'hi' ? 'हाल के दैनिक लॉग' : 'Recent Flock Logs'}>
            <div className="list-stack">
              {logs.filter((l) => !l.deleted).slice(-8).reverse().map((l) => (
                <div key={l.id} className="row-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{l.date} • Feed {l.feed_kg}kg • Green {l.green_fodder_kg}kg</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                      Mort: {l.mortality} {l.suspected_disease ? `(${l.suspected_disease})` : ''} {l.avg_weight_g ? `• Wt ${l.avg_weight_g}g` : ''}
                    </div>
                  </div>
                  {l.symptoms && <Badge tone="danger">{l.symptoms}</Badge>}
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      {sub === 'hydro' && (
        <>
          <Card
            title={
              <>
                <Sprout size={18} color="var(--primary)" />
                {t('hydroTitle', lang)}
              </>
            }
          >
            <form onSubmit={handleAddHydroTray} className="form-grid" style={{ marginBottom: 12 }}>
              <div className="field"><label>Tray / Rack ID</label><input value={rackTray} onChange={(e) => setRackTray(e.target.value)} required /></div>
              <div className="field"><label>Crop / चारा फसल</label>
                <select value={crop} onChange={(e) => setCrop(e.target.value as HydroponicTray['crop'])}>
                  <option value="Maize">Maize / मक्का (8d)</option>
                  <option value="Wheat">Wheat / गेहूँ (8d)</option>
                  <option value="Barley">Barley / जौ (8d)</option>
                  <option value="Azolla">Azolla / अज़ोला (5d)</option>
                </select>
              </div>
              <div className="field"><label>Seed Weight (kg)</label><input type="number" step="0.5" value={seedKg} onChange={(e) => setSeedKg(e.target.value)} /></div>
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary">+ Soak / Start Tray</button>
              </div>
            </form>

            <div className="list-stack">
              {hydroTrays.filter((h) => !h.deleted).sort((a, b) => b.soak_date.localeCompare(a.soak_date)).map((tray) => {
                const age = daysBetween(tray.soak_date);
                const maxD = tray.crop === 'Azolla' ? 5 : 8;
                const ready = tray.status !== 'harvested' && (age >= maxD || tray.expected_harvest_date <= todayISO());
                return (
                  <div key={tray.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{tray.rack_tray} • {tray.crop} ({tray.seed_kg}kg seed)</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                          Day {Math.min(maxD, age)}/{maxD} • Harvest: {tray.expected_harvest_date}
                          {tray.actual_harvest_kg > 0 ? ` • Yield: ${tray.actual_harvest_kg}kg` : ''}
                        </div>
                      </div>
                      <Badge tone={tray.mold_alert ? 'danger' : tray.status === 'harvested' ? 'ok' : ready ? 'warn' : 'info'}>
                        {tray.mold_alert ? 'MOLD' : tray.status === 'harvested' ? `${tray.actual_harvest_kg}kg` : ready ? 'READY' : `Day ${age}`}
                      </Badge>
                    </div>
                    {tray.status !== 'harvested' && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                        <button className="btn btn-primary btn-sm" onClick={() => harvestHydroTray(tray)}>Harvest &amp; Weigh</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => toggleTrayMold(tray)}>
                          {tray.mold_alert ? 'Clear Mold Flag' : 'Flag Mold'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title={lang === 'hi' ? 'हाइड्रोपोनिक कॉल्स व ऑर्डर पूछताछ' : 'Hydroponic Calls, Inquiries & Seed Leads'}>
            <form onSubmit={handleAddHydroCall} className="form-grid" style={{ marginBottom: 12 }}>
              <div className="field"><label>Caller / Party Name</label><input value={callName} onChange={(e) => setCallName(e.target.value)} required /></div>
              <div className="field"><label>Phone</label><input value={callPhone} onChange={(e) => setCallPhone(e.target.value)} placeholder="10-digit" /></div>
              <div className="field"><label>Call Type</label>
                <select value={callType} onChange={(e) => setCallType(e.target.value as HydroponicCall['call_type'])}>
                  <option value="buy_fodder">Buyer Wants Hydroponic Fodder</option>
                  <option value="buy_seed">Ordering Maize/Wheat Seed</option>
                  <option value="sell_hydroponic">Selling Hydroponic Setup/Trays</option>
                  <option value="training_inquiry">Farm Visit / Training Call</option>
                </select>
              </div>
              <div className="field"><label>Qty (kg) &amp; Rate (₹)</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" value={callQty} onChange={(e) => setCallQty(e.target.value)} />
                  <input type="number" value={callRate} onChange={(e) => setCallRate(e.target.value)} />
                </div>
              </div>
              <div className="field form-full"><label>Call Notes</label><input value={callNote} onChange={(e) => setCallNote(e.target.value)} placeholder="Callback time, delivery details..." /></div>
              <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>+ Log Hydroponic Call</button></div>
            </form>

            <div className="list-stack">
              {hydroCalls.filter((c) => !c.deleted).slice().reverse().map((c) => (
                <div key={c.id} className="row-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{c.caller_name} • {c.qty_kg}kg ({formatINR(c.qty_kg * c.rate)})</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{c.date} • {c.call_type} • {c.notes}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    {c.phone && (
                      <>
                        <a href={`tel:${c.phone}`} className="btn btn-secondary btn-sm"><PhoneCall size={14} /></a>
                        <a href={buildWhatsAppUrl(c.phone, `Namaste ${c.caller_name} ji, Gavran Farm Hydroponic update.`)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm"><MessageCircle size={14} /></a>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title={
              <>
                <Scale size={18} color="var(--primary)" />
                {lang === 'hi' ? 'गावरान दाना फॉर्मूला व शेड कैलकुलेटर' : 'Gavran Feed Formulator & Shed Space Calculator'}
              </>
            }
            right={
              <Badge
                tone={
                  ration.status === 'balanced'
                    ? 'ok'
                    : ration.status === 'low_protein'
                      ? 'danger'
                      : 'warn'
                }
              >
                {ration.status === 'balanced'
                  ? 'Balanced Ration'
                  : ration.status === 'low_protein'
                    ? 'Low Protein (CP)'
                    : 'Low Energy (ME)'}
              </Badge>
            }
          >
            <div className="list-stack" style={{ gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div className="chip-row">
                  {(['Starter', 'Grower', 'Finisher', 'Layer'] as FeedStage[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`chip-btn ${formulatorStage === st ? 'selected' : ''}`}
                      onClick={() => setFormulatorStage(st)}
                    >
                      {st} ({STAGE_TARGETS[st].ageWeeks})
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyStagePreset(formulatorStage)}
                >
                  Load {formulatorStage} Mix
                </button>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label>Flock Size (Birds)</label>
                  <input
                    type="number"
                    min="0"
                    value={calcBirdsStr}
                    onChange={(e) => setCalcBirdsStr(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Bird Age (Days)</label>
                  <input
                    type="number"
                    min="0"
                    value={calcAgeStr}
                    onChange={(e) => setCalcAgeStr(e.target.value)}
                  />
                </div>
                <div className="field form-full">
                  <label>Commercial Feed Price Comparison (₹/kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={commercialPriceStr}
                    onChange={(e) => setCommercialPriceStr(e.target.value)}
                  />
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-box">
                  <div className="kpi-label">Crude Protein (CP)</div>
                  <div
                    className="kpi-value"
                    style={{ color: ration.status === 'low_protein' ? 'var(--danger)' : 'var(--primary)' }}
                  >
                    {ration.cpPct.toFixed(1)}%
                  </div>
                  <div className="kpi-sub">
                    Target {stageMeta.cpRangePct[0]}–{stageMeta.cpRangePct[1]}%
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Energy (ME)</div>
                  <div
                    className="kpi-value"
                    style={{ color: ration.status === 'low_energy' ? 'var(--accent)' : 'var(--primary)' }}
                  >
                    {ration.meKcal} kcal
                  </div>
                  <div className="kpi-sub">Target {ration.targetMeKcal} kcal/kg</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Mix Cost / kg</div>
                  <div className="kpi-value">₹{ration.costPerKg.toFixed(2)}</div>
                  <div className="kpi-sub">
                    {formatINR(ration.dailyBatchCost)}/day ({ration.totalKg.toFixed(1)}kg batch)
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Daily ₹ Savings</div>
                  <div
                    className="kpi-value"
                    style={{ color: ration.dailySavingsInr >= 0 ? 'var(--primary)' : 'var(--danger)' }}
                  >
                    {formatINR(ration.dailySavingsInr)}
                  </div>
                  <div className="kpi-sub">{ration.greenSharePct.toFixed(1)}% green fodder</div>
                </div>
              </div>

              <div className="list-stack" style={{ gap: 8 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--muted)' }}>
                  Adjust Ingredient Weights (kg per batch mix):
                </div>
                {FEED_INGREDIENTS.map((ing) => {
                  const val = weightsKg[ing.id] ?? 0;
                  const sharePct = ration.totalKg > 0 ? (val / ration.totalKg) * 100 : 0;
                  const overMax = sharePct > ing.maxPct + 0.1;
                  return (
                    <div
                      key={ing.id}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        background: 'var(--surface)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <div>
                          <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>{ing.name}</span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--muted)', marginLeft: 6 }}>
                            ₹{ing.pricePerKg}/kg • {ing.cpPct}% CP
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {overMax && <Badge tone="warn">Max {ing.maxPct}%</Badge>}
                          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--muted)' }}>
                            {sharePct.toFixed(0)}%
                          </span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input
                          type="range"
                          min="0"
                          max={ing.category === 'mineral' ? 15 : 80}
                          step="0.5"
                          value={val}
                          aria-label={`${ing.name} kg slider`}
                          onChange={(e) => updateIngredientKg(ing.id, e.target.value)}
                          style={{ flex: 1, accentColor: 'var(--primary)' }}
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={val}
                          aria-label={`${ing.name} kg`}
                          onChange={(e) => updateIngredientKg(ing.id, e.target.value)}
                          style={{
                            width: 74,
                            minHeight: 38,
                            padding: '6px 8px',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            fontSize: '0.88rem',
                            textAlign: 'right'
                          }}
                        />
                        <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>kg</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--border)',
                  paddingTop: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontWeight: 800, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Calculator size={16} color="var(--primary)" />
                    Shed Space &amp; Equipment ({calcBirds} birds)
                  </span>
                  <Badge tone="info">{shedPlan.stageLabel}</Badge>
                </div>
                <div className="kpi-grid">
                  <div className="kpi-box">
                    <div className="kpi-label">Shed Sq.ft</div>
                    <div className="kpi-value">{shedPlan.requiredSqFt}</div>
                    <div className="kpi-sub">Deep-litter floor</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Drinkers</div>
                    <div className="kpi-value">{shedPlan.drinkersNeeded}</div>
                    <div className="kpi-sub">Bell / Nipple</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Feeders</div>
                    <div className="kpi-value">{shedPlan.feedersNeeded}</div>
                    <div className="kpi-sub">Hanging / Linear</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Brooder Bulbs</div>
                    <div className="kpi-value">{shedPlan.brooderBulbsNeeded}</div>
                    <div className="kpi-sub">{calcAgeDays <= 21 ? '0-3w heating' : 'Not needed'}</div>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </>
      )}

      {sub === 'story' && (
        <Card
          title={
            <>
              <Camera size={18} color="var(--primary)" />
              {t('mediaStoryTitle', lang)}
            </>
          }
          right={<Badge tone="ok">{storyItems.length} Media • {totalCountedPhotos} Counted</Badge>}
        >
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field">
              <label>Category / श्रेणी</label>
              <select value={mediaCategory} onChange={(e) => setMediaCategory(e.target.value as MediaItem['category'])}>
                <option value="story">Daily Flock Story</option>
                <option value="eggs">Egg Tray Count</option>
                <option value="hydroponic">Hydroponic Fodder</option>
                <option value="health">Health / Symptom</option>
                <option value="visitor">Gate Visitor / Vehicle</option>
                <option value="sale">Sale / Weighing</option>
              </select>
            </div>
            <div className="field">
              <label>Caption / विवरण</label>
              <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. Morning egg trays" />
            </div>
            <div className="form-full" style={{ display: 'flex', gap: 8 }}>
              <label className="btn btn-primary" style={{ flex: 1 }}>
                <Camera size={16} /> Photo + Count
                <input type="file" accept="image/*" capture="environment" hidden onChange={handleMediaUpload} />
              </label>
              <label className="btn btn-secondary" style={{ flex: 1 }}>
                <Film size={16} /> Video
                <input type="file" accept="video/*" capture="environment" hidden onChange={handleMediaUpload} />
              </label>
            </div>
          </div>

          <div className="media-grid">
            {storyItems.map((m) => (
              <div key={m.id} className="media-card">
                {mediaUrls[m.id] ? (
                  m.media_type === 'video' ? (
                    <video src={mediaUrls[m.id]} controls playsInline />
                  ) : (
                    <img src={mediaUrls[m.id]} alt={m.caption} onClick={() => setInspectingMedia(m)} style={{ cursor: 'pointer' }} />
                  )
                ) : (
                  <div style={{ height: 120, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
                    Media synced offline
                  </div>
                )}
                <div className="media-meta">
                  <div style={{ fontWeight: 700 }}>{m.caption}</div>
                  <div style={{ color: 'var(--muted)', marginBottom: 4 }}>{m.date} • {m.category}</div>
                  {m.media_type === 'image' && mediaUrls[m.id] && (
                    <button className="btn btn-secondary btn-sm" style={{ width: '100%' }} onClick={() => setInspectingMedia(m)}>
                      <Hash size={13} />
                      {m.counted_objects > 0 ? `Counted: ${m.counted_objects} ${m.count_label}` : 'Tap to Count Objects'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {inspectingMedia && mediaUrls[inspectingMedia.id] && (
        <Suspense
          fallback={
            <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Loading photo counter">
              <div className="modal-card" style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                Loading photo counter...
              </div>
            </div>
          }
        >
          <PhotoCounterModal
            item={inspectingMedia}
            imageUrl={mediaUrls[inspectingMedia.id]}
            onClose={() => setInspectingMedia(null)}
            onSaveCount={savePhotoCount}
          />
        </Suspense>
      )}

      {modalConfig && (
        <ActionModal config={modalConfig} onClose={() => setModalConfig(null)} />
      )}
    </div>
  );
}

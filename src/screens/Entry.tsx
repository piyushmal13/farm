import { useEffect, useState } from 'react';
import { Camera, Film, PlusCircle } from 'lucide-react';
import type { Batch, DailyLog, InventoryItem, Language, MediaItem } from '../types';
import { t } from '../lib/i18n';
import { todayISO } from '../lib/poultry';
import { getDeviceId, getMediaBlob, putRecord, saveMediaBlob } from '../lib/idb';
import { Badge, Card } from '../ui';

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
        resolve(canvas.toDataURL('image/jpeg', 0.78));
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
  lang,
  batches,
  logs,
  inventory,
  mediaItems,
  onRefresh
}: {
  lang: Language;
  batches: Batch[];
  logs: DailyLog[];
  inventory: InventoryItem[];
  mediaItems: MediaItem[];
  onRefresh: () => Promise<void>;
}) {
  const activeBatches = batches.filter((b) => !b.deleted);
  const [batchId, setBatchId] = useState(activeBatches[0]?.id || '');
  const [date, setDate] = useState(todayISO());
  const [mortality, setMortality] = useState('0');
  const [feedKg, setFeedKg] = useState('5');
  const [feedType, setFeedType] = useState<DailyLog['feed_type']>('starter');
  const [greenFodderKg, setGreenFodderKg] = useState('1');
  const [waterLiters, setWaterLiters] = useState('12');
  const [avgWeightG, setAvgWeightG] = useState('');
  const [eggs, setEggs] = useState('0');
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  // Media story state
  const [mediaCategory, setMediaCategory] = useState<MediaItem['category']>('story');
  const [caption, setCaption] = useState('');
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});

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
    if (!batchId) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const usedFeed = Number(feedKg) || 0;

    await putRecord('daily_logs', {
      id: `log_${Date.now()}`,
      batch_id: batchId,
      date,
      mortality: Number(mortality) || 0,
      feed_kg: usedFeed,
      feed_type: feedType,
      green_fodder_kg: Number(greenFodderKg) || 0,
      water_liters: Number(waterLiters) || 0,
      avg_weight_g: Number(avgWeightG) || 0,
      eggs_collected: Number(eggs) || 0,
      temp_c: null,
      humidity: null,
      symptoms: symptoms.trim(),
      notes: notes.trim(),
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });

    // Deduct from matching feed inventory if present
    if (usedFeed > 0) {
      const feedStock = inventory.find((i) => !i.deleted && i.category === 'feed');
      if (feedStock) {
        await putRecord('inventory', {
          ...feedStock,
          quantity: Math.max(0, feedStock.quantity - usedFeed),
          updated_at: now,
          device_id: deviceId
        });
      }
    }

    setSavedMsg(lang === 'hi' ? 'दैनिक लॉग सेव हो गया!' : 'Daily log saved!');
    setTimeout(() => setSavedMsg(''), 2500);
    setMortality('0');
    setSymptoms('');
    setNotes('');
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

    await putRecord('media_items', {
      id,
      batch_id: batchId,
      date,
      category: mediaCategory,
      media_type: isVideo ? 'video' : 'image',
      mime_type: isVideo ? file.type || 'video/mp4' : 'image/jpeg',
      filename: file.name,
      caption: caption.trim() || file.name,
      drive_url: '',
      size_bytes: dataUrl.length,
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    });

    setCaption('');
    e.target.value = '';
    await onRefresh();
  }

  const recentLogs = logs
    .filter((l) => !l.deleted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  const storyItems = mediaItems
    .filter((m) => !m.deleted)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <Card
        title={
          <>
            <PlusCircle size={18} color="var(--primary)" />
            {t('dailyLogTitle', lang)}
          </>
        }
        right={savedMsg && <Badge tone="ok">{savedMsg}</Badge>}
      >
        <form onSubmit={handleSaveLog} className="form-grid">
          <div className="field">
            <label>Batch / बैच</label>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)} required>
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
            <label>Mortality / मृत्यु</label>
            <input type="number" min="0" value={mortality} onChange={(e) => setMortality(e.target.value)} />
          </div>
          <div className="field">
            <label>Feed (kg) / दाना (किग्रा)</label>
            <input type="number" step="0.1" value={feedKg} onChange={(e) => setFeedKg(e.target.value)} />
          </div>
          <div className="field">
            <label>Feed Type / दाना प्रकार</label>
            <select value={feedType} onChange={(e) => setFeedType(e.target.value as DailyLog['feed_type'])}>
              <option value="starter">Starter</option>
              <option value="grower">Grower</option>
              <option value="finisher">Finisher</option>
              <option value="layer">Layer</option>
              <option value="azolla_mix">Azolla / Desi Mix</option>
            </select>
          </div>
          <div className="field">
            <label>Green Fodder / अजोला-हरा चारा (kg)</label>
            <input type="number" step="0.1" value={greenFodderKg} onChange={(e) => setGreenFodderKg(e.target.value)} />
          </div>
          <div className="field">
            <label>Water (L) / पानी (लीटर)</label>
            <input type="number" step="0.5" value={waterLiters} onChange={(e) => setWaterLiters(e.target.value)} />
          </div>
          <div className="field">
            <label>Avg Weight (g) / औसत वजन (ग्राम)</label>
            <input type="number" value={avgWeightG} onChange={(e) => setAvgWeightG(e.target.value)} placeholder="Optional" />
          </div>
          <div className="field">
            <label>Eggs / अंडे</label>
            <input type="number" min="0" value={eggs} onChange={(e) => setEggs(e.target.value)} />
          </div>
          <div className="field">
            <label>Symptoms / लक्षण</label>
            <input value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="e.g. sneezing, diarrhea" />
          </div>
          <div className="field form-full">
            <label>Notes / नोट्स</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any observation..." />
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
            <Camera size={18} color="var(--primary)" />
            {t('mediaStoryTitle', lang)}
          </>
        }
        right={<Badge tone="info">{storyItems.length}</Badge>}
      >
        <div className="form-grid" style={{ marginBottom: 12 }}>
          <div className="field">
            <label>Tag / श्रेणी</label>
            <select value={mediaCategory} onChange={(e) => setMediaCategory(e.target.value as MediaItem['category'])}>
              <option value="story">Daily Story / ग्रोथ</option>
              <option value="health">Health / Symptom</option>
              <option value="feed">Feed / Azolla</option>
              <option value="shed">Shed / Brooder</option>
              <option value="sale">Sale / Weighing</option>
            </select>
          </div>
          <div className="field">
            <label>Caption / विवरण</label>
            <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Day 14 weight check..." />
          </div>
          <div className="form-full" style={{ display: 'flex', gap: 8 }}>
            <label className="btn btn-primary" style={{ flex: 1 }}>
              <Camera size={16} /> Photo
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
                  <img src={mediaUrls[m.id]} alt={m.caption} />
                )
              ) : (
                <div style={{ height: 120, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
                  Media offline
                </div>
              )}
              <div className="media-meta">
                <div style={{ fontWeight: 700 }}>{m.caption}</div>
                <div style={{ color: 'var(--muted)' }}>{m.date} • {m.category}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title={lang === 'hi' ? 'हाल की एंट्री' : 'Recent Daily Logs'}>
        <div className="list-stack">
          {recentLogs.map((l) => {
            const b = batches.find((x) => x.id === l.batch_id);
            return (
              <div key={l.id} className="row-item">
                <div>
                  <div style={{ fontWeight: 700 }}>{l.date} • {b?.name || 'Batch'}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    Feed {l.feed_kg}kg ({l.feed_type}) • Green {l.green_fodder_kg}kg • Mort {l.mortality} {l.avg_weight_g ? `• Wt ${l.avg_weight_g}g` : ''}
                  </div>
                </div>
                {l.symptoms && <Badge tone="danger">{l.symptoms}</Badge>}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

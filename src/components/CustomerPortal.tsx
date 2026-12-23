import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Syringe
} from 'lucide-react';
import type {
  Batch,
  BatchMetrics,
  DailyLog,
  FarmData,
  FarmOrder,
  HealthEvent,
  MediaItem
} from '../types';
import { getDeviceId, getMediaBlob, putRecord } from '../lib/idb';
import { buildWhatsAppUrl, computeBatchMetrics, todayISO } from '../lib/poultry';
import {
  buildBatchShareUrl,
  buildCustomerTraceSummary,
  type CustomerTraceSummary
} from '../lib/qr';
import { getSyncConfig } from '../lib/sync';
import { Badge, Card } from '../ui';

export interface CustomerPortalProps {
  batchId: string;
  data: FarmData;
  metrics?: BatchMetrics;
  onCloseToFarm?: () => void;
}

type OrderChoice = 'live_gavran' | 'dressed_gavran' | 'desi_eggs';

interface PublicBatchBundle {
  batch: Batch;
  metrics?: BatchMetrics;
  summaryOverride?: Partial<CustomerTraceSummary>;
  healthEvents: HealthEvent[];
  dailyLogs: DailyLog[];
  mediaItems: MediaItem[];
  farmPhone?: string;
}

const ORDER_CHOICES: {
  id: OrderChoice;
  label: string;
  unit: string;
  defaultQty: string;
}[] = [
  { id: 'live_gavran', label: 'Live', unit: 'kg', defaultQty: '2' },
  { id: 'dressed_gavran', label: 'Cleaned', unit: 'kg', defaultQty: '2' },
  { id: 'desi_eggs', label: 'Eggs', unit: 'pcs', defaultQty: '30' }
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function resolvePublicApiBase(): { base: string; canFetchRemote: boolean } {
  const cfg = getSyncConfig();
  let queryApi = '';
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    queryApi = params.get('api') || params.get('server') || '';
  }
  const base = (queryApi || cfg.serverUrl || '').trim().replace(/\/+$/, '');
  const isStaticHost =
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('github.io') ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:');

  return {
    base,
    canFetchRemote: Boolean(base) || !isStaticHost
  };
}

function parsePublicBatchResponse(payload: unknown): PublicBatchBundle | null {
  if (!isRecord(payload)) return null;

  const nestedData = isRecord(payload.data) ? payload.data : null;
  const candidateBatch = isRecord(payload.batch)
    ? (payload.batch as unknown as Batch)
    : typeof payload.id === 'string' && typeof payload.hatch_date === 'string'
      ? (payload as unknown as Batch)
      : null;

  if (!candidateBatch || !candidateBatch.id || candidateBatch.deleted) {
    return null;
  }

  const rawHealthEvents = asArray<HealthEvent>(
    payload.health_events ?? payload.healthEvents ?? nestedData?.health_events
  );
  const publicVaccines = asArray<{ name?: unknown; done_date?: unknown }>(payload.vaccines);
  const healthEvents: HealthEvent[] =
    rawHealthEvents.length > 0
      ? rawHealthEvents
      : publicVaccines.map((v, idx) => {
          const doneDate = typeof v.done_date === 'string' ? v.done_date : '';
          return {
            id: `pub_vax_${idx}`,
            batch_id: candidateBatch.id,
            type: 'vaccine',
            name: typeof v.name === 'string' && v.name ? v.name : 'Vaccine',
            scheduled_date: doneDate,
            done_date: doneDate,
            status: 'done',
            dose: '',
            route: '',
            lot_number: '',
            birds_treated: 0,
            cost: 0,
            notes: '',
            updated_at: '',
            device_id: '',
            deleted: 0
          };
        });

  const dailyLogs = asArray<DailyLog>(
    payload.daily_logs ?? payload.dailyLogs ?? nestedData?.daily_logs
  );
  const rawMediaItems = asArray<MediaItem>(
    payload.media_items ?? payload.mediaItems ?? nestedData?.media_items
  );
  const publicMediaIds = asArray<{
    id?: unknown;
    media_type?: unknown;
    category?: unknown;
    caption?: unknown;
    date?: unknown;
  }>(payload.mediaIds);
  const mediaItems: MediaItem[] =
    rawMediaItems.length > 0
      ? rawMediaItems
      : publicMediaIds
          .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
          .map((m) => ({
            id: String(m.id),
            batch_id: candidateBatch.id,
            date: typeof m.date === 'string' ? m.date : '',
            category: (typeof m.category === 'string' ? m.category : 'story') as MediaItem['category'],
            media_type: m.media_type === 'video' ? 'video' : 'image',
            mime_type: m.media_type === 'video' ? 'video/mp4' : 'image/jpeg',
            filename: '',
            caption: typeof m.caption === 'string' ? m.caption : '',
            counted_objects: 0,
            count_label: '',
            markers_json: '[]',
            drive_url: '',
            size_bytes: 0,
            updated_at: '',
            device_id: '',
            deleted: 0
          }));
  const metrics = isRecord(payload.metrics)
    ? (payload.metrics as unknown as BatchMetrics)
    : undefined;
  const summaryOverride = isRecord(payload.summary)
    ? (payload.summary as Partial<CustomerTraceSummary>)
    : undefined;
  const farmPhone =
    typeof payload.farmPhone === 'string'
      ? payload.farmPhone
      : typeof payload.farm_phone === 'string'
        ? payload.farm_phone
        : undefined;

  return {
    batch: candidateBatch,
    metrics,
    summaryOverride,
    healthEvents,
    dailyLogs,
    mediaItems,
    farmPhone
  };
}

export function CustomerPortal({
  batchId,
  data,
  metrics,
  onCloseToFarm
}: CustomerPortalProps) {
  const localBatch = useMemo(
    () => data.batches.find((b) => !b.deleted && b.id === batchId) || null,
    [data.batches, batchId]
  );

  const [remoteBundle, setRemoteBundle] = useState<PublicBatchBundle | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const [mediaSrcMap, setMediaSrcMap] = useState<Record<string, string>>({});
  const [brokenMediaIds, setBrokenMediaIds] = useState<Record<string, boolean>>({});

  // Order form state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderType, setOrderType] = useState<OrderChoice>('live_gavran');
  const [qty, setQty] = useState('2');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderConfirmation, setOrderConfirmation] = useState<{
    waUrl: string;
    savedLocally: boolean;
    summaryLine: string;
  } | null>(null);

  const { base: serverUrl, canFetchRemote } = useMemo(() => resolvePublicApiBase(), []);

  useEffect(() => {
    setRemoteBundle(null);
    setFetchError('');
    setOrderConfirmation(null);

    if (localBatch || !batchId.trim()) {
      setLoadingRemote(false);
      return;
    }

    if (!canFetchRemote) {
      setLoadingRemote(false);
      setFetchError(
        'This batch record is not stored on this phone and no live farm server URL is configured.'
      );
      return;
    }

    const controller = new AbortController();
    let active = true;
    setLoadingRemote(true);

    const endpoint = `${serverUrl}/api/batch-public?id=${encodeURIComponent(batchId)}`;
    fetch(endpoint, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Unable to load batch details (HTTP ${res.status})`);
        }
        const json: unknown = await res.json();
        const parsed = parsePublicBatchResponse(json);
        if (!parsed) {
          throw new Error('Batch record is unavailable or has been closed.');
        }
        if (active) {
          setRemoteBundle(parsed);
          setFetchError('');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setFetchError(
          err instanceof Error ? err.message : 'Unable to connect to the farm traceability server.'
        );
      })
      .finally(() => {
        if (active) setLoadingRemote(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [batchId, localBatch, canFetchRemote, serverUrl, reloadNonce]);

  const activeBatch = localBatch || remoteBundle?.batch || null;

  const activeHealthEvents = useMemo(
    () => (localBatch ? data.health_events : remoteBundle?.healthEvents || []),
    [localBatch, data.health_events, remoteBundle]
  );

  const activeDailyLogs = useMemo(
    () => (localBatch ? data.daily_logs : remoteBundle?.dailyLogs || []),
    [localBatch, data.daily_logs, remoteBundle]
  );

  const activeMetrics = useMemo(() => {
    if (!activeBatch) return undefined;
    if (localBatch) {
      if (metrics && metrics.batch.id === localBatch.id) return metrics;
      return computeBatchMetrics(
        localBatch,
        data.daily_logs,
        data.health_events,
        data.transactions
      );
    }
    if (remoteBundle?.metrics) return remoteBundle.metrics;
    return computeBatchMetrics(activeBatch, activeDailyLogs, activeHealthEvents, []);
  }, [activeBatch, localBatch, metrics, data, remoteBundle, activeDailyLogs, activeHealthEvents]);

  const traceSummary = useMemo(() => {
    if (!activeBatch) return null;
    const computed = buildCustomerTraceSummary(
      activeBatch,
      activeMetrics,
      activeHealthEvents,
      activeDailyLogs
    );
    const override = !localBatch ? remoteBundle?.summaryOverride : undefined;
    if (!override) return computed;
    return {
      ...computed,
      breed: typeof override.breed === 'string' && override.breed ? override.breed : computed.breed,
      ageDays: typeof override.ageDays === 'number' ? override.ageDays : computed.ageDays,
      stage: override.stage ?? computed.stage,
      greenFodderPct:
        typeof override.greenFodderPct === 'number'
          ? override.greenFodderPct
          : computed.greenFodderPct,
      totalFeedKg:
        typeof override.totalFeedKg === 'number' ? override.totalFeedKg : computed.totalFeedKg,
      totalGreenFodderKg:
        typeof override.totalGreenFodderKg === 'number'
          ? override.totalGreenFodderKg
          : computed.totalGreenFodderKg,
      completedVaccines: Array.isArray(override.completedVaccines)
        ? override.completedVaccines
        : computed.completedVaccines,
      antibioticSafety: override.antibioticSafety ?? computed.antibioticSafety
    };
  }, [activeBatch, activeMetrics, activeHealthEvents, activeDailyLogs, localBatch, remoteBundle]);

  const batchMedia = useMemo(() => {
    const source = localBatch ? data.media_items : remoteBundle?.mediaItems || [];
    return source
      .filter((m) => !m.deleted && (localBatch ? m.batch_id === batchId : !m.batch_id || m.batch_id === batchId))
      .sort(
        (a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.updated_at || '').localeCompare(a.updated_at || '')
      );
  }, [localBatch, data.media_items, remoteBundle, batchId]);

  useEffect(() => {
    let cancelled = false;
    setBrokenMediaIds({});

    if (batchMedia.length === 0) {
      setMediaSrcMap({});
      return;
    }

    (async () => {
      const nextMap: Record<string, string> = {};
      for (const item of batchMedia) {
        let localBlob: string | null = null;
        try {
          localBlob = await getMediaBlob(item.id);
        } catch {
          localBlob = null;
        }
        if (localBlob) {
          nextMap[item.id] = localBlob;
        } else if (canFetchRemote) {
          nextMap[item.id] = `${serverUrl}/api/media/${encodeURIComponent(item.id)}?batchId=${encodeURIComponent(batchId)}`;
        } else if (item.drive_url) {
          nextMap[item.id] = item.drive_url;
        }
      }
      if (!cancelled) {
        setMediaSrcMap(nextMap);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [batchMedia, canFetchRemote, serverUrl]);

  function handleMediaError(item: MediaItem) {
    const currentSrc = mediaSrcMap[item.id];
    if (item.drive_url && currentSrc !== item.drive_url) {
      setMediaSrcMap((prev) => ({ ...prev, [item.id]: item.drive_url }));
      return;
    }
    setBrokenMediaIds((prev) => ({ ...prev, [item.id]: true }));
  }

  function handleOrderTypeSelect(choice: OrderChoice) {
    setOrderType(choice);
    const meta = ORDER_CHOICES.find((c) => c.id === choice);
    if (meta) {
      setQty(meta.defaultQty);
    }
    setFormError('');
  }

  async function handleOrderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBatch || !traceSummary) return;

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const numericQty = Number(qty);

    if (!cleanName) {
      setFormError('Please enter your name so the farm knows who is ordering.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      setFormError('Please enter a quantity greater than 0.');
      return;
    }

    setFormError('');
    setSubmitting(true);

    const choiceMeta = ORDER_CHOICES.find((c) => c.id === orderType) || ORDER_CHOICES[0];
    const cleanNote = deliveryNote.trim();
    let savedLocally = false;

    try {
      if (localBatch) {
        const deviceId = await getDeviceId();
        const now = new Date().toISOString();
        const newOrder: FarmOrder = {
          id: `ord_${Date.now()}`,
          order_date: todayISO(),
          delivery_date: todayISO(),
          delivery_slot: 'Customer Portal Request',
          party_id: '',
          customer_name: cleanName,
          customer_phone: cleanPhone,
          customer_type: 'home',
          item_type: orderType,
          qty: numericQty,
          unit: choiceMeta.unit,
          rate: 0,
          total_amount: 0,
          advance_paid: 0,
          status: 'pending',
          converted_tx_id: '',
          notes: `QR Portal Order | Batch: ${activeBatch.name} (${activeBatch.id})${cleanNote ? ` | ${cleanNote}` : ''}`,
          updated_at: now,
          device_id: deviceId,
          deleted: 0
        };
        await putRecord('orders', newOrder);
        savedLocally = true;
      }
    } catch {
      savedLocally = false;
    }

    const shareUrl = buildBatchShareUrl(activeBatch.id);
    const messageLines = [
      'New Gavran Farm Order Request',
      `Batch: ${activeBatch.name} (${traceSummary.breed}, Day ${traceSummary.ageDays})`,
      `Order: ${numericQty} ${choiceMeta.unit} (${choiceMeta.label})`,
      `Customer: ${cleanName}`,
      `Phone: ${cleanPhone}`
    ];
    if (cleanNote) {
      messageLines.push(`Delivery Note: ${cleanNote}`);
    }
    messageLines.push(`Traceability Link: ${shareUrl}`);

    const farmPhone =
      remoteBundle?.farmPhone ||
      (typeof window !== 'undefined' ? localStorage.getItem('gavran_farm_phone') || '' : '');
    const waUrl = buildWhatsAppUrl(farmPhone, messageLines.join('\n'));

    if (typeof window !== 'undefined') {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }

    setOrderConfirmation({
      waUrl,
      savedLocally,
      summaryLine: `${numericQty} ${choiceMeta.unit} ${choiceMeta.label} from ${activeBatch.name}`
    });
    setSubmitting(false);
  }

  const selectedChoiceMeta = ORDER_CHOICES.find((c) => c.id === orderType) || ORDER_CHOICES[0];

  return (
    <div className="app-shell" style={{ paddingBottom: 36 }}>
      <header className="topbar">
        <div>
          <div className="topbar-title">Know Your Gavran Bird</div>
          <div className="topbar-sub">
            <Sprout size={13} aria-hidden="true" />
            <span>Farm-to-Table Batch Traceability</span>
          </div>
        </div>
        {onCloseToFarm && (
          <button
            type="button"
            className="pill-btn"
            style={{ minHeight: 44 }}
            onClick={onCloseToFarm}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to Farm</span>
          </button>
        )}
      </header>

      <main className="main-content">
        {loadingRemote && !activeBatch && (
          <Card title="Loading Farm Batch Record">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--muted)' }}>
              <Loader2 size={18} className="spin" aria-hidden="true" />
              <span>Fetching verified flock, vaccination, and fodder history...</span>
            </div>
          </Card>
        )}

        {!loadingRemote && !activeBatch && fetchError && (
          <Card title="Batch Traceability Unavailable">
            <div className="list-stack">
              <div className="alert-item alert-warning" role="alert">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    Could not load batch #{batchId}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: 3 }}>
                    {fetchError}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {canFetchRemote && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 46, flex: 1 }}
                    onClick={() => setReloadNonce((n) => n + 1)}
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    Retry Loading Batch
                  </button>
                )}
                {onCloseToFarm && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 46, flex: 1 }}
                    onClick={onCloseToFarm}
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    Return to Farm App
                  </button>
                )}
              </div>
            </div>
          </Card>
        )}

        {!loadingRemote && !activeBatch && !fetchError && (
          <Card title="Batch Not Found">
            <div className="list-stack">
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>
                No flock batch matching ID &ldquo;{batchId}&rdquo; was found. Please scan the batch QR
                tag again or ask the farm owner for the updated link.
              </p>
              {onCloseToFarm && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 46 }}
                  onClick={onCloseToFarm}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  Return to Farm App
                </button>
              )}
            </div>
          </Card>
        )}

        {activeBatch && traceSummary && (
          <>
            {/* Batch Overview Banner + Core Metrics */}
            <section
              className={`trace-banner ${traceSummary.antibioticSafety.status === 'withdrawal' ? 'accent' : ''}`}
            >
              <div>
                <h1
                  style={{
                    margin: 0,
                    fontSize: 'clamp(1.25rem, 3.8vw, 1.65rem)',
                    fontWeight: 800,
                    color: 'var(--text)'
                  }}
                >
                  {activeBatch.name}
                </h1>
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 2 }}>
                  Batch ID: {activeBatch.id} | Hatched {activeBatch.hatch_date || 'N/A'}
                </div>
              </div>
              <Badge tone={activeBatch.status === 'active' ? 'ok' : 'info'}>
                {activeBatch.status === 'active'
                  ? 'Active Batch'
                  : activeBatch.status === 'sold'
                    ? 'Sold Batch'
                    : 'Closed Batch'}
              </Badge>
            </section>

            <div className="kpi-grid">
              <div className="kpi-box">
                <div className="kpi-label">Breed</div>
                <div className="kpi-value" style={{ fontSize: '1.05rem' }}>
                  {traceSummary.breed}
                </div>
                <div className="kpi-sub">Shed: {activeBatch.shed || 'Main Shed'}</div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Age</div>
                <div className="kpi-value" style={{ color: 'var(--primary-dark)' }}>
                  {traceSummary.ageDays} Days
                </div>
                <div className="kpi-sub">Stage: {traceSummary.stage}</div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Hydroponic / Green Fodder</div>
                <div className="kpi-value" style={{ color: 'var(--primary)' }}>
                  {traceSummary.greenFodderPct}%
                </div>
                <div className="kpi-sub">
                  {traceSummary.totalGreenFodderKg} kg green fodder fed
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Grain Feed Recorded</div>
                <div className="kpi-value">{traceSummary.totalFeedKg} kg</div>
                <div className="kpi-sub">Tracked from Day 1</div>
              </div>
            </div>

            {/* Vaccination & Antibiotic Withdrawal Safety Card */}
            <Card
              title={
                <>
                  <ShieldCheck size={18} color="var(--primary)" aria-hidden="true" />
                  <span>Health &amp; Food Safety Record</span>
                </>
              }
              right={
                <Badge tone={traceSummary.antibioticSafety.status === 'safe' ? 'ok' : 'danger'}>
                  {traceSummary.antibioticSafety.status === 'safe'
                    ? 'Safe to Eat'
                    : 'Withdrawal Active'}
                </Badge>
              }
            >
              <div className="list-stack">
                <div
                  className={`alert-item ${
                    traceSummary.antibioticSafety.status === 'safe'
                      ? 'alert-info'
                      : 'alert-critical'
                  }`}
                  style={
                    traceSummary.antibioticSafety.status === 'safe'
                      ? {
                          background: 'var(--primary-light)',
                          borderColor: 'var(--primary)',
                          color: 'var(--primary-dark)'
                        }
                      : undefined
                  }
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    {traceSummary.antibioticSafety.status === 'safe' ? (
                      <CheckCircle2
                        size={20}
                        color="#14532D"
                        style={{ flexShrink: 0, marginTop: 2 }}
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        size={20}
                        color="#DC2626"
                        style={{ flexShrink: 0, marginTop: 2 }}
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                        {traceSummary.antibioticSafety.status === 'safe'
                          ? 'Antibiotic Withdrawal Status: Safe to Eat'
                          : `Antibiotic Withdrawal Active (Clear Date: ${traceSummary.antibioticSafety.clearDate})`}
                      </div>
                      <div style={{ fontSize: '0.8rem', marginTop: 3 }}>
                        {traceSummary.antibioticSafety.status === 'safe'
                          ? traceSummary.antibioticSafety.clearDate
                            ? `Last medication (${traceSummary.antibioticSafety.lastMedicineName}) cleared withdrawal on ${traceSummary.antibioticSafety.clearDate}.`
                            : 'Zero active antibiotic courses recorded for this batch.'
                          : `Recent treatment (${traceSummary.antibioticSafety.lastMedicineName} on ${traceSummary.antibioticSafety.lastMedicineDate}). Recommended harvest clear date: ${traceSummary.antibioticSafety.clearDate}.`}
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3
                    style={{
                      margin: '4px 0 8px 0',
                      fontSize: '0.9rem',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    <Syringe size={16} color="var(--primary)" aria-hidden="true" />
                    <span>
                      Completed Vaccinations ({traceSummary.completedVaccines.length})
                    </span>
                  </h3>

                  {traceSummary.completedVaccines.length === 0 ? (
                    <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                      No completed vaccinations recorded yet for this batch.
                    </div>
                  ) : (
                    <div className="list-stack">
                      {traceSummary.completedVaccines.map((vax) => (
                        <div key={vax.id} className="row-item">
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{vax.name}</div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                              {vax.dose ? `Dose: ${vax.dose}` : 'Standard dose'}
                              {vax.route ? ` (${vax.route})` : ''}
                              {vax.lot_number ? ` | Lot: ${vax.lot_number}` : ''}
                            </div>
                          </div>
                          <Badge tone="ok">{vax.done_date || vax.scheduled_date}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>

            {/* Batch Photo & Video Story Gallery */}
            <Card
              title={
                <>
                  <Camera size={18} color="var(--primary)" aria-hidden="true" />
                  <span>Farm Photo &amp; Video Story</span>
                </>
              }
              right={<Badge tone="info">{batchMedia.length} Items</Badge>}
            >
              {batchMedia.length === 0 ? (
                <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                  No photos or videos have been published for this batch yet.
                </div>
              ) : (
                <div className="media-grid">
                  {batchMedia.map((item) => {
                    const src = mediaSrcMap[item.id];
                    const isBroken = Boolean(brokenMediaIds[item.id]);

                    return (
                      <article key={item.id} className="media-card">
                        {src && !isBroken ? (
                          item.media_type === 'video' ? (
                            <video
                              src={src}
                              controls
                              playsInline
                              preload="metadata"
                              style={{ width: '100%', aspectRatio: '4 / 3' }}
                              onError={() => handleMediaError(item)}
                            />
                          ) : (
                            <img
                              src={src}
                              alt={item.caption || `${activeBatch.name} farm story`}
                              width={400}
                              height={300}
                              style={{ width: '100%', aspectRatio: '4 / 3' }}
                              onError={() => handleMediaError(item)}
                            />
                          )
                        ) : (
                          <div
                            style={{
                              width: '100%',
                              aspectRatio: '4 / 3',
                              background: 'var(--surface-alt)',
                              color: 'var(--muted)',
                              display: 'grid',
                              placeItems: 'center',
                              padding: 12,
                              textAlign: 'center',
                              fontSize: '0.78rem'
                            }}
                          >
                            Media preview unavailable offline
                          </div>
                        )}
                        <div className="media-meta">
                          <div style={{ fontWeight: 700, color: 'var(--text)' }}>
                            {item.caption || activeBatch.name}
                          </div>
                          <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                            {item.date} | {item.category}
                          </div>
                          {item.counted_objects > 0 && (
                            <div style={{ marginTop: 6 }}>
                              <Badge tone="ok">
                                Verified: {item.counted_objects} {item.count_label || 'items'}
                              </Badge>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Direct 1-Tap Order Form */}
            <Card
              title={
                <>
                  <MessageCircle size={18} color="var(--primary)" aria-hidden="true" />
                  <span>Order Fresh From This Batch</span>
                </>
              }
              right={<Badge tone="ok">{activeBatch.shed || 'Direct Farm'}</Badge>}
            >
              <form onSubmit={handleOrderSubmit} className="form-grid" noValidate>
                <div className="field">
                  <label htmlFor="portal-customer-name">Customer Name *</label>
                  <input
                    id="portal-customer-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your full name"
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="portal-customer-phone">Phone / WhatsApp *</label>
                  <input
                    id="portal-customer-phone"
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    required
                  />
                </div>

                <div className="field form-full">
                  <label id="portal-order-type-label">Product Type</label>
                  <div
                    className="chip-row"
                    role="group"
                    aria-labelledby="portal-order-type-label"
                  >
                    {ORDER_CHOICES.map((choice) => {
                      const selected = orderType === choice.id;
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          className={`chip-btn ${selected ? 'selected' : ''}`}
                          style={{ minHeight: 44, flex: '1 1 90px' }}
                          aria-pressed={selected}
                          onClick={() => handleOrderTypeSelect(choice.id)}
                        >
                          {choice.label} ({choice.unit})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="portal-order-qty">
                    Quantity ({selectedChoiceMeta.unit}) *
                  </label>
                  <input
                    id="portal-order-qty"
                    type="number"
                    min={orderType === 'desi_eggs' ? '1' : '0.5'}
                    step={orderType === 'desi_eggs' ? '1' : '0.5'}
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="portal-delivery-note">Delivery Note / Address</label>
                  <input
                    id="portal-delivery-note"
                    type="text"
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    placeholder="Area, preferred time, cut note"
                  />
                </div>

                {formError && (
                  <div className="form-full">
                    <div className="alert-item alert-critical" role="alert">
                      <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>{formError}</span>
                    </div>
                  </div>
                )}

                <div className="form-full">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-whatsapp"
                    style={{ width: '100%', minHeight: 48 }}
                  >
                    <MessageCircle size={18} aria-hidden="true" />
                    <span>
                      {submitting
                        ? 'Preparing Order...'
                        : 'Order Fresh From This Batch on WhatsApp'}
                    </span>
                  </button>
                </div>
              </form>

              {orderConfirmation && (
                <div
                  className="list-stack"
                  role="status"
                  style={{
                    marginTop: 12,
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)'
                  }}
                >
                  <div
                    className="alert-item alert-info"
                    style={{
                      background: 'var(--primary-light)',
                      borderColor: 'var(--primary)',
                      color: 'var(--primary-dark)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>
                        Order Ready: {orderConfirmation.summaryLine}
                      </div>
                      <div style={{ fontSize: '0.78rem', marginTop: 2 }}>
                        {orderConfirmation.savedLocally
                          ? 'Saved to local Farm Order Book and formatted for WhatsApp.'
                          : 'Formatted for WhatsApp. Tap below if WhatsApp did not open automatically.'}
                      </div>
                    </div>
                  </div>
                  <a
                    href={orderConfirmation.waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-whatsapp"
                    style={{ width: '100%', minHeight: 46 }}
                  >
                    <MessageCircle size={17} aria-hidden="true" />
                    <span>Open WhatsApp Order Message</span>
                  </a>
                </div>
              )}
            </Card>
          </>
        )}
      </main>
    </div>
  );
}

export default CustomerPortal;

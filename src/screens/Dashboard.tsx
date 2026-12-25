import { lazy, Suspense, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  Egg,
  Eye,
  MessageCircle,
  Package,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Skull,
  Sprout,
  TrendingUp,
  X
} from 'lucide-react';
import type {
  AccountBalances,
  Batch,
  BatchMetrics,
  EggSummary,
  FarmAlert,
  FarmData,
  Language
} from '../types';
import { t } from '../lib/i18n';
import {
  buildWhatsAppUrl,
  computeDailySeries,
  computeHydroponicStats,
  copyTextToClipboard,
  formatINR,
  generateVaccineSchedule,
  todayISO
} from '../lib/poultry';
import { computeWithdrawalStatus } from '../lib/biosecurity';
import { getCompletedToday, getDailyChecklistTasks, toggleChecklistTask } from '../lib/checklist';
import { computeBatchEconomics } from '../lib/economics';
import { forecastBatchFinish } from '../lib/forecasting';
import { downloadQrCrateLabelHtml } from '../lib/marketing';
import { buildBatchShareUrl, buildCustomerTraceSummary, generateQrDataUrl } from '../lib/qr';
import { linkedCost } from '../lib/poultry';
import { getDeviceId, loadDemoPreviewData, putRecord } from '../lib/idb';
import { Badge, Card } from '../ui';
import { CashflowBarChart, GrowthCurveChart } from '../components/Charts';
import { VoiceEntryButton } from '../components/VoiceEntryButton';
import type { QuickActionKind } from '../components/QuickActionSheet';

const QuickActionSheet = lazy(() =>
  import('../components/QuickActionSheet').then((m) => ({ default: m.QuickActionSheet }))
);

export function Dashboard({
  lang,
  data,
  metricsList,
  alerts,
  balances,
  eggSummary,
  onNavigate,
  onPreviewBatch,
  onRefresh
}: {
  lang: Language;
  data: FarmData;
  metricsList: BatchMetrics[];
  alerts: FarmAlert[];
  balances: AccountBalances;
  eggSummary: EggSummary;
  onNavigate: (tab: string, sub?: string) => void;
  onPreviewBatch?: (batchId: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [quickKind, setQuickKind] = useState<QuickActionKind>(null);
  const [voiceCount, setVoiceCount] = useState<number | null>(null);
  const [completedChecklistIds, setCompletedChecklistIds] = useState<string[]>(() => getCompletedToday());
  const [showNewBatch, setShowNewBatch] = useState(false);
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('Pure Gavran / Desi');
  const [hatchDate, setHatchDate] = useState(todayISO());
  const [initialChicks, setInitialChicks] = useState('');
  const [shed, setShed] = useState('Shed 1');
  const [chickCost, setChickCost] = useState('');
  const [qrModalMetrics, setQrModalMetrics] = useState<BatchMetrics | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  useEffect(() => {
    if (!qrModalMetrics) {
      setQrDataUrl('');
      setQrLoading(false);
      setCopiedShareLink(false);
      return;
    }
    let cancelled = false;
    setQrLoading(true);
    setCopiedShareLink(false);
    const shareUrl = buildBatchShareUrl(qrModalMetrics.batch.id);
    generateQrDataUrl(shareUrl)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      })
      .finally(() => {
        if (!cancelled) setQrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [qrModalMetrics]);

  const today = todayISO();
  const activeMetrics = metricsList.filter((m) => m.batch.status === 'active');
  const totalAlive = activeMetrics.reduce((s, m) => s + m.aliveBirds, 0);
  const totalMort = activeMetrics.reduce((s, m) => s + m.totalMortality, 0);

  // Total Money Invested across whole farm (Chick costs + all Expense transactions + health costs)
  const totalChickCost = data.batches.filter((b) => !b.deleted).reduce((s, b) => s + (Number(b.chick_cost) || 0), 0);
  const totalExpenses = data.transactions
    .filter((tx) => !tx.deleted && tx.type === 'expense' && !linkedCost(tx))
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
  const totalHealthCost = data.health_events
    .filter((h) => !h.deleted)
    .reduce((s, h) => s + (Number(h.cost) || 0), 0);
  const totalInvested = totalChickCost + totalExpenses + totalHealthCost;

  const totalSales = data.transactions
    .filter((tx) => !tx.deleted && tx.type === 'income')
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
  const netProfit = totalSales - totalInvested;

  const pendingOrders = data.orders.filter(
    (o) => !o.deleted && (o.status === 'pending' || o.status === 'packed' || o.status === 'out_for_delivery')
  );
  const hydroStats = computeHydroponicStats(data);
  const series = computeDailySeries(data, 7);
  const hasAnyData = data.batches.filter((b) => !b.deleted).length > 0 || data.transactions.filter((tx) => !tx.deleted).length > 0;

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const batch: Batch = {
      id: `batch_${Date.now()}`,
      name: name.trim(),
      breed: breed.trim() || 'Gavran',
      hatch_date: hatchDate,
      initial_chicks: Number(initialChicks) || 0,
      shed: shed.trim() || 'Shed 1',
      chick_cost: Number(chickCost) || 0,
      target_sale_days: 85,
      status: 'active',
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    };
    await putRecord('batches', batch);
    for (const v of generateVaccineSchedule(batch, deviceId)) {
      await putRecord('health_events', v);
    }
    setName('');
    setInitialChicks('');
    setChickCost('');
    setShowNewBatch(false);
    await onRefresh();
  }

  async function handleLoadDemo() {
    await loadDemoPreviewData();
    await onRefresh();
  }

  const dailySummaryText = [
    `*${t('appTitle', lang)} — ${today}*`,
    `Alive Birds: ${totalAlive} (Total Died: ${totalMort})`,
    `Eggs Stock: ${eggSummary.eggStock} (Today +${eggSummary.todayLaid})`,
    `Invested: ${formatINR(totalInvested)} | Sales: ${formatINR(totalSales)} | Net: ${formatINR(netProfit)}`,
    `Udhar Pending: ${formatINR(balances.totalReceivable)} | Orders Due: ${pendingOrders.length}`,
    ...activeMetrics.map(
      (m) => `• ${m.batch.name}: Day ${m.ageDays}, ${m.aliveBirds} birds, Wt ${m.latestWeightG}g`
    )
  ].join('\n');

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Big Worker-Friendly 6 Action Tiles */}
      <div className="action-grid">
        <button className="action-tile" onClick={() => setQuickKind('eggs')}>
          <span className="action-tile-icon" style={{ background: '#FEF3C7', color: '#B45309' }}>
            <Egg size={20} />
          </span>
          <span className="action-tile-label">{lang === 'hi' ? '+ अंडे लिखें' : 'Log Eggs'}</span>
        </button>

        <button className="action-tile" onClick={() => setQuickKind('dead')}>
          <span className="action-tile-icon" style={{ background: '#FEE2E2', color: '#DC2626' }}>
            <Skull size={20} />
          </span>
          <span className="action-tile-label">{lang === 'hi' ? 'मृत्यु लिखें' : 'Log Dead'}</span>
        </button>

        <button className="action-tile" onClick={() => setQuickKind('feed_cost')}>
          <span className="action-tile-icon" style={{ background: '#DCFCE7', color: '#15803D' }}>
            <Coins size={20} />
          </span>
          <span className="action-tile-label">{lang === 'hi' ? 'दाना / पैसा लगा' : 'Feed & Cost'}</span>
        </button>

        <button className="action-tile" onClick={() => setQuickKind('sell')}>
          <span className="action-tile-icon" style={{ background: '#E0F2FE', color: '#0369A1' }}>
            <ShoppingBag size={20} />
          </span>
          <span className="action-tile-label">{lang === 'hi' ? 'बिक्री / ऑर्डर' : 'Sell Birds/Eggs'}</span>
        </button>

        <button className="action-tile" onClick={() => onNavigate('flock', 'story')}>
          <span className="action-tile-icon" style={{ background: '#DCFCE7', color: '#14532D' }}>
            <Camera size={20} />
          </span>
          <span className="action-tile-label">{lang === 'hi' ? 'फोटो व गिनती' : 'Daily Photo'}</span>
        </button>

        <button className="action-tile" onClick={() => onNavigate('health', 'gate')}>
          <span className="action-tile-icon" style={{ background: '#E9F0E6', color: '#102316' }}>
            <ShieldCheck size={20} />
          </span>
          <span className="action-tile-label">{lang === 'hi' ? 'गेट व IoT' : 'Gate & IoT'}</span>
        </button>
      </div>

      <VoiceEntryButton
        onParsed={(res) => {
          const mappedKind: QuickActionKind = res.kind === 'feed' ? 'feed_cost' : res.kind;
          setVoiceCount(res.count > 0 ? res.count : null);
          setQuickKind(mappedKind);
        }}
      />

      {/* Hero Summary */}
      <div className="hero-summary">
        <div className="hero-stat">
          <div className="hero-stat-label">{t('aliveBirds', lang)}</div>
          <div className="hero-stat-value" style={{ color: 'var(--primary)' }}>{totalAlive}</div>
          <div className="hero-stat-sub">Died: {totalMort} • {activeMetrics.length} batches</div>
        </div>
        <div className="hero-stat">
          <div className="hero-stat-label">{t('eggStock', lang)}</div>
          <div className="hero-stat-value" style={{ color: 'var(--accent)' }}>{eggSummary.eggStock}</div>
          <div className="hero-stat-sub">Today +{eggSummary.todayLaid} • {Math.floor(eggSummary.eggStock / 30)} trays</div>
        </div>
        <div className="hero-stat">
          <div className="hero-stat-label">{t('invested', lang)} vs {t('salesEarned', lang)}</div>
          <div className="hero-stat-value" style={{ color: netProfit >= 0 ? 'var(--primary)' : 'var(--danger)' }}>
            {formatINR(netProfit)}
          </div>
          <div className="hero-stat-sub">In: {formatINR(totalSales)} • Out: {formatINR(totalInvested)}</div>
        </div>
      </div>

      {/* Clean First-Time Onboarding Card when empty (Zero Fake Data!) */}
      {!hasAnyData && (
        <Card
          title={lang === 'hi' ? 'अपना असली फार्म शुरू करें (कोई फेक डेटा नहीं)' : 'Start Your Real Farm (Zero Fake Data)'}
        >
          <p style={{ fontSize: '0.84rem', color: 'var(--muted)', margin: '0 0 12px 0' }}>
            {lang === 'hi'
              ? 'अपने पहले मुर्गी बैच की असली संख्या और लगा हुआ पैसा डालें। टीकाकरण शेड्यूल और मुनाफा अपने-आप बन जाएगा।'
              : 'Add your first real flock batch below. Vaccination schedule, feed tracking, and P&L will calculate automatically.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setShowNewBatch(true)}>
              <Plus size={16} /> Add First Flock Batch
            </button>
            <button className="btn btn-secondary" onClick={handleLoadDemo}>
              Load Demo Preview
            </button>
          </div>
        </Card>
      )}

      {/* New Batch Form */}
      {showNewBatch && (
        <Card title={lang === 'hi' ? 'नया बैच जोड़ें' : 'Add Flock / Batch'}>
          <form onSubmit={handleCreateBatch} className="form-grid">
            <div className="field form-full">
              <label>Batch Name / बैच का नाम *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shed 1 Gavran Lot" required autoFocus />
            </div>
            <div className="field">
              <label>Breed / नस्ल</label>
              <input value={breed} onChange={(e) => setBreed(e.target.value)} />
            </div>
            <div className="field">
              <label>Hatch / Start Date *</label>
              <input type="date" value={hatchDate} onChange={(e) => setHatchDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Chicks Count *</label>
              <input type="number" min="1" value={initialChicks} onChange={(e) => setInitialChicks(e.target.value)} placeholder="e.g. 200" required />
            </div>
            <div className="field">
              <label>Chicks Cost (₹) • record payment in Money</label>
              <input type="number" step="0.01" min="0" value={chickCost} onChange={(e) => setChickCost(e.target.value)} placeholder="e.g. 7000" />
            </div>
            <div className="field form-full">
              <label>Shed Name</label>
              <input value={shed} onChange={(e) => setShed(e.target.value)} />
            </div>
            <div className="form-full" style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Save Batch + Auto Vaccines</button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowNewBatch(false)}>Cancel</button>
            </div>
          </form>
        </Card>
      )}

      {/* Alerts only if any exist */}
      {alerts.length > 0 && (
        <Card
          title={
            <>
              <AlertTriangle size={18} color="var(--accent)" />
              {t('guardrails', lang)}
            </>
          }
          right={<Badge tone="warn">{alerts.length}</Badge>}
        >
          <div className="list-stack">
            {alerts.map((a) => (
              <div key={a.id} className={`alert-item alert-${a.severity}`}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                    {lang === 'hi' ? a.titleHi : a.titleEn}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                    {lang === 'hi' ? a.detailHi : a.detailEn}
                  </div>
                </div>
                {a.actionTab && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate(a.actionTab === 'entry' ? 'flock' : a.actionTab === 'sales' ? 'orders' : a.actionTab === 'iot' ? 'health' : a.actionTab!)}
                  >
                    Open
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Active Batches with Growth Progress Bar */}
      {metricsList.length > 0 && (
        <Card
          title={
            <>
              <TrendingUp size={18} color="var(--primary)" />
              {t('activeBatches', lang)}
            </>
          }
          right={
            <button className="btn btn-primary btn-sm" onClick={() => setShowNewBatch(!showNewBatch)}>
              <Plus size={15} /> {t('newBatch', lang)}
            </button>
          }
        >
          <div className="list-stack">
            {metricsList.map((m) => {
              const cyclePct = Math.min(100, Math.round((m.ageDays / (m.batch.target_sale_days || 85)) * 100));
              const econ = computeBatchEconomics(m);
              const forecast = forecastBatchFinish(m);
              return (
                <div key={m.batch.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{m.batch.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                        Day {m.ageDays} ({m.stage}) • {m.batch.shed} • {m.aliveBirds}/{m.batch.initial_chicks} alive
                      </div>
                    </div>
                    <Badge tone={m.netProfit >= 0 ? 'ok' : 'warn'}>{formatINR(m.netProfit)}</Badge>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${cyclePct}%` }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--muted)', marginTop: 4 }}>
                    <span>Wt: {m.latestWeightG}g (target {m.targetWeightG}g)</span>
                    <span>Feed: {m.totalFeedKg.toFixed(1)}kg • Invested: {formatINR(m.totalExpense)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', color: 'var(--primary-dark, var(--primary))', marginTop: 3, fontWeight: 600 }}>
                    <span>Optimal Sale: {forecast.optimalSaleDate}</span>
                    <span>Feed Needed: {forecast.feedNeededKg.toFixed(1)}kg</span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 8,
                      paddingTop: 8,
                      borderTop: '1px solid var(--border)'
                    }}
                  >
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                      <span>
                        Break-Even:{' '}
                        <strong style={{ color: 'var(--text)' }}>
                          {econ.breakEvenPerKg > 0 ? `${formatINR(econ.breakEvenPerKg)}/kg` : '—'}
                        </strong>
                      </span>
                      <span style={{ margin: '0 6px' }}>•</span>
                      <span>
                        Proj. Profit:{' '}
                        <strong style={{ color: econ.projectedProfit >= 0 ? 'var(--primary-dark)' : 'var(--danger)' }}>
                          {formatINR(econ.projectedProfit)}
                        </strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setQrModalMetrics(m)}
                    >
                      <QrCode size={14} />
                      {lang === 'hi' ? 'QR व ग्राहक पेज' : 'QR & Customer Page'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {activeMetrics[0] && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--muted)', marginBottom: 6 }}>
                {activeMetrics[0].batch.name} — {lang === 'hi' ? 'वज़न और वृद्धि ग्राफ' : 'Growth Curve'}
              </div>
              <GrowthCurveChart
                ageDays={activeMetrics[0].ageDays}
                actualWeightG={activeMetrics[0].latestWeightG}
                targetWeightG={activeMetrics[0].targetWeightG}
              />
            </div>
          )}
        </Card>
      )}

      {/* Today's Farm Checklist */}
      {metricsList.length > 0 && (() => {
        const primaryAge = activeMetrics[0]?.ageDays ?? metricsList[0]?.ageDays ?? 0;
        const hasHydro = data.hydroponic_trays.some((tr) => !tr.deleted);
        const tasks = getDailyChecklistTasks(primaryAge, hasHydro);
        const doneCount = tasks.filter((task) => completedChecklistIds.includes(task.id)).length;
        return (
          <Card
            title={
              <>
                <CheckCircle2 size={18} color="var(--primary)" />
                {lang === 'hi' ? 'आज की फार्म चेकलिस्ट' : "Today's Farm Checklist"}
              </>
            }
            right={<Badge tone={doneCount === tasks.length ? 'ok' : 'info'}>{doneCount}/{tasks.length}</Badge>}
          >
            <div className="checklist-list">
              {tasks.map((task) => {
                const checked = completedChecklistIds.includes(task.id);
                return (
                  <label key={task.id} className={`checklist-row${checked ? ' done' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setCompletedChecklistIds(toggleChecklistTask(task.id))}
                    />
                    <span className="checklist-content">
                      <span className="checklist-title">{lang === 'hi' ? task.titleHi : task.titleEn}</span>
                      <span className="checklist-sub">{lang === 'hi' ? task.detailHi : task.detailEn}</span>
                    </span>
                    <Badge tone="info">{task.slot}</Badge>
                  </label>
                );
              })}
            </div>
          </Card>
        );
      })()}

      {/* 7-Day Visual Pulse & Hydroponics/Orders Summary */}
      {hasAnyData && (
        <>
          <Card title={lang === 'hi' ? '7-दिन का बिज़नेस व अंडे ग्राफ' : '7-Day Income, Expense & Eggs'}>
            <CashflowBarChart data={series} />
          </Card>

          <div className="kpi-grid">
            <div className="kpi-box" onClick={() => onNavigate('orders', 'orders')} style={{ cursor: 'pointer' }}>
              <div className="kpi-label"><Package size={13} style={{ verticalAlign: 'middle' }} /> Pending Orders</div>
              <div className="kpi-value">{pendingOrders.length}</div>
              <div className="kpi-sub">Udhar: {formatINR(balances.totalReceivable)}</div>
            </div>
            <div className="kpi-box" onClick={() => onNavigate('flock', 'hydro')} style={{ cursor: 'pointer' }}>
              <div className="kpi-label"><Sprout size={13} style={{ verticalAlign: 'middle' }} /> Hydroponic Trays</div>
              <div className="kpi-value">{hydroStats.activeCount}</div>
              <div className="kpi-sub">Saved: {formatINR(hydroStats.estimatedSavingsInr)}</div>
            </div>
          </div>

          <a href={buildWhatsAppUrl('', dailySummaryText)} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
            <MessageCircle size={18} />
            {t('shareDailyWhatsApp', lang)}
          </a>
        </>
      )}

      {alerts.length === 0 && hasAnyData && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--primary)', fontWeight: 700, fontSize: '0.84rem', padding: '0 4px' }}>
          <CheckCircle2 size={16} />
          {t('allClear', lang)}
        </div>
      )}

      {quickKind && (
        <Suspense
          fallback={
            <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Loading quick action">
              <div className="modal-card" style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                Loading...
              </div>
            </div>
          }
        >
          <QuickActionSheet
            kind={quickKind}
            lang={lang}
            batches={data.batches}
            parties={data.parties}
            inventory={data.inventory}
            initialCount={voiceCount}
            onClose={() => {
              setQuickKind(null);
              setVoiceCount(null);
            }}
            onSaved={onRefresh}
          />
        </Suspense>
      )}

      {qrModalMetrics && (() => {
        const shareUrl = buildBatchShareUrl(qrModalMetrics.batch.id);
        const batchHealth = data.health_events.filter(
          (h) => !h.deleted && h.batch_id === qrModalMetrics.batch.id
        );
        const traceSummary = buildCustomerTraceSummary(
          qrModalMetrics.batch,
          qrModalMetrics,
          data.health_events,
          data.daily_logs
        );
        const withdrawalCheck = computeWithdrawalStatus(batchHealth);
        const withdrawalSafe =
          traceSummary.antibioticSafety.status === 'safe' && withdrawalCheck.safeToSell;

        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="QR and Customer Page">
            <div className="modal-card">
              <div className="card-header">
                <div>
                  <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                    {lang === 'hi' ? 'QR कोड व ग्राहक पेज' : 'QR & Customer Page'}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: 2 }}>
                    {qrModalMetrics.batch.name} • Day {qrModalMetrics.ageDays} ({traceSummary.breed})
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setQrModalMetrics(null)}
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>
              </div>

              <div className={`qr-card ${withdrawalSafe ? '' : 'accent'}`}>
                {qrLoading ? (
                  <div style={{ padding: '44px 12px', color: 'var(--muted)', fontSize: '0.84rem' }}>
                    Generating scannable QR code...
                  </div>
                ) : qrDataUrl ? (
                  <img src={qrDataUrl} alt={`Batch QR for ${qrModalMetrics.batch.name}`} />
                ) : (
                  <div style={{ padding: '24px 12px', color: 'var(--danger)', fontSize: '0.84rem' }}>
                    Unable to render QR image
                  </div>
                )}

                <Badge tone={withdrawalSafe ? 'ok' : 'danger'}>
                  {withdrawalSafe ? 'Antibiotic Withdrawal Safe' : 'Withdrawal Hold Active'}
                </Badge>

                <div
                  style={{
                    width: '100%',
                    fontSize: '0.74rem',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    background: 'var(--surface-alt)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    wordBreak: 'break-all',
                    color: 'var(--text)'
                  }}
                >
                  {shareUrl}
                </div>
              </div>

              <div className="list-stack" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%' }}
                  onClick={async () => {
                    const ok = await copyTextToClipboard(shareUrl);
                    if (ok) {
                      setCopiedShareLink(true);
                      setTimeout(() => setCopiedShareLink(false), 2500);
                    }
                  }}
                >
                  {copiedShareLink ? <Check size={16} /> : <Copy size={16} />}
                  {copiedShareLink ? 'Copied Share Link!' : 'Copy Share Link'}
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%' }}
                  disabled={!qrDataUrl}
                  onClick={() =>
                    downloadQrCrateLabelHtml({
                      batchName: qrModalMetrics.batch.name,
                      breed: traceSummary.breed,
                      hatchDate: qrModalMetrics.batch.hatch_date,
                      ageDays: qrModalMetrics.ageDays,
                      qrDataUrl,
                      shareUrl,
                      withdrawalSafe
                    })
                  }
                >
                  <Download size={16} />
                  Download Printable Crate Tag
                </button>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => {
                    const targetId = qrModalMetrics.batch.id;
                    setQrModalMetrics(null);
                    onPreviewBatch?.(targetId);
                  }}
                >
                  <Eye size={16} />
                  Preview Customer View
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

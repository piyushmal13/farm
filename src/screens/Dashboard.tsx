import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Egg,
  MessageCircle,
  Plus,
  ShieldCheck,
  ShoppingBag,
  TrendingUp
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
  formatINR,
  generateVaccineSchedule,
  todayISO
} from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card, KpiBox } from '../ui';
import { CashflowBarChart } from '../components/Charts';

export function Dashboard({
  lang,
  data,
  metricsList,
  alerts,
  balances,
  eggSummary,
  onNavigate,
  onRefresh
}: {
  lang: Language;
  data: FarmData;
  metricsList: BatchMetrics[];
  alerts: FarmAlert[];
  balances: AccountBalances;
  eggSummary: EggSummary;
  onNavigate: (tab: string, sub?: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [showNewBatch, setShowNewBatch] = useState(false);
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('Pure Gavran / Desi');
  const [hatchDate, setHatchDate] = useState(todayISO());
  const [initialChicks, setInitialChicks] = useState('200');
  const [shed, setShed] = useState('Shed 1');
  const [chickCost, setChickCost] = useState('7000');

  const today = todayISO();
  const activeMetrics = metricsList.filter((m) => m.batch.status === 'active');
  const totalAlive = activeMetrics.reduce((s, m) => s + m.aliveBirds, 0);
  const totalInitial = activeMetrics.reduce((s, m) => s + m.batch.initial_chicks, 0);
  const totalMort = activeMetrics.reduce((s, m) => s + m.totalMortality, 0);
  const overallMortPct = totalInitial > 0 ? (totalMort / totalInitial) * 100 : 0;
  const totalProfit = metricsList.reduce((s, m) => s + m.netProfit, 0);

  const pendingOrders = data.orders.filter(
    (o) => !o.deleted && (o.status === 'pending' || o.status === 'packed' || o.status === 'out_for_delivery')
  );
  const hydroStats = computeHydroponicStats(data);
  const series = computeDailySeries(data, 10);

  const todayTxIn = data.transactions
    .filter((tx) => !tx.deleted && tx.date === today && (tx.type === 'income' || tx.type === 'payment_in'))
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
  const todayTxOut = data.transactions
    .filter((tx) => !tx.deleted && tx.date === today && (tx.type === 'expense' || tx.type === 'payment_out'))
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
  const todayMort = data.daily_logs
    .filter((l) => !l.deleted && l.date === today)
    .reduce((s, l) => s + (Number(l.mortality) || 0), 0);
  const todayVisitors = data.visitor_logs.filter((v) => !v.deleted && v.entry_time.startsWith(today)).length;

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
    setShowNewBatch(false);
    await onRefresh();
  }

  const dailySummaryText = [
    `*${t('appTitle', lang)} — ${today}*`,
    `Alive Birds: ${totalAlive} (Mort today: ${todayMort}, Overall: ${overallMortPct.toFixed(1)}%)`,
    `Eggs: Laid today ${eggSummary.todayLaid}, Stock ${eggSummary.eggStock} (${Math.floor(eggSummary.eggStock / 30)} trays + ${eggSummary.eggStock % 30})`,
    `Cash+UPI+Bank: ${formatINR(balances.total)} | Udhar: ${formatINR(balances.totalReceivable)}`,
    `Pending Orders: ${pendingOrders.length} | Hydro Trays Active: ${hydroStats.activeCount}`,
    ...activeMetrics.map(
      (m) => `• ${m.batch.name}: Day ${m.ageDays}, ${m.aliveBirds} birds, Wt ${m.latestWeightG}g, FCR ${m.fcr.toFixed(2)}`
    )
  ].join('\n');

  return (
    <div className="list-stack" style={{ gap: 13 }}>
      <div className="quick-actions">
        <button className="quick-tile" onClick={() => onNavigate('entry', 'flock')}>
          <Egg size={18} color="#b45309" />
          <span>{lang === 'hi' ? '+ अंडे' : '+ Eggs'}</span>
        </button>
        <button className="quick-tile" onClick={() => onNavigate('entry', 'flock')}>
          <ClipboardList size={18} color="#14532d" />
          <span>{lang === 'hi' ? '+ लॉग' : '+ Log'}</span>
        </button>
        <button className="quick-tile" onClick={() => onNavigate('sales', 'orders')}>
          <ShoppingBag size={18} color="#0369a1" />
          <span>{lang === 'hi' ? '+ ऑर्डर' : '+ Order'}</span>
        </button>
        <button className="quick-tile" onClick={() => onNavigate('health', 'gate')}>
          <ShieldCheck size={18} color="#b91c1c" />
          <span>{lang === 'hi' ? '+ गेट' : '+ Visitor'}</span>
        </button>
        <button className="quick-tile" onClick={() => onNavigate('entry', 'story')}>
          <Camera size={18} color="#16a34a" />
          <span>{lang === 'hi' ? '+ फोटो' : '+ Photo'}</span>
        </button>
      </div>

      <div className="kpi-grid">
        <KpiBox
          label={t('aliveBirds', lang)}
          value={String(totalAlive)}
          sub={`Mort: ${overallMortPct.toFixed(1)}% (${totalMort})`}
          tone="ok"
        />
        <KpiBox
          label={t('eggStock', lang)}
          value={String(eggSummary.eggStock)}
          sub={`${Math.floor(eggSummary.eggStock / 30)} trays • Today +${eggSummary.todayLaid}`}
          tone="warn"
        />
        <KpiBox
          label={t('cashBank', lang)}
          value={formatINR(balances.total)}
          sub={`Udhar: ${formatINR(balances.totalReceivable)}`}
        />
        <KpiBox
          label={t('netProfit', lang)}
          value={formatINR(totalProfit)}
          sub={`${pendingOrders.length} ${t('pendingOrders', lang)}`}
          tone={totalProfit >= 0 ? 'ok' : 'danger'}
        />
      </div>

      <Card
        title={lang === 'hi' ? 'आज का बिज़नेस स्नैपशॉट (Auto Day Book)' : "Today's Automated Day Book"}
        right={<Badge tone="info">{today}</Badge>}
      >
        <div className="kpi-grid">
          <div>
            <div className="kpi-label">{lang === 'hi' ? 'आज आया (Cash/Sale)' : 'Today Inflow'}</div>
            <strong style={{ color: 'var(--primary)' }}>{formatINR(todayTxIn)}</strong>
          </div>
          <div>
            <div className="kpi-label">{lang === 'hi' ? 'आज गया (Expense)' : 'Today Outflow'}</div>
            <strong style={{ color: 'var(--danger)' }}>{formatINR(todayTxOut)}</strong>
          </div>
          <div>
            <div className="kpi-label">{lang === 'hi' ? 'मृत्यु / गेट एंट्री' : 'Mort / Visitors'}</div>
            <strong>{todayMort} birds • {todayVisitors} gate</strong>
          </div>
          <div>
            <div className="kpi-label">{lang === 'hi' ? 'हाइड्रोपोनिक बचत' : 'Hydro Feed Saved'}</div>
            <strong style={{ color: 'var(--primary)' }}>{formatINR(hydroStats.estimatedSavingsInr)}</strong>
          </div>
        </div>
      </Card>

      <Card title={lang === 'hi' ? '10-दिन का आय-खर्च व अंडे ग्राफ' : '10-Day Cashflow & Egg Production'}>
        <CashflowBarChart data={series} />
      </Card>

      <a href={buildWhatsAppUrl('', dailySummaryText)} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
        <MessageCircle size={18} />
        {t('shareDailyWhatsApp', lang)}
      </a>

      <Card
        title={
          <>
            <AlertTriangle size={18} color="var(--warn)" />
            {t('guardrails', lang)}
          </>
        }
        right={<Badge tone={alerts.length ? 'warn' : 'ok'}>{alerts.length}</Badge>}
      >
        {alerts.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--primary)', fontWeight: 700 }}>
            <CheckCircle2 size={18} />
            {t('allClear', lang)}
          </div>
        ) : (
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
                  <button className="btn btn-secondary btn-sm" onClick={() => onNavigate(a.actionTab!)}>
                    Open
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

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
        {showNewBatch && (
          <form onSubmit={handleCreateBatch} className="form-grid" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
            <div className="field form-full">
              <label>Batch Name / बैच का नाम</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Batch #2 Gavran" required />
            </div>
            <div className="field">
              <label>Breed / नस्ल</label>
              <input value={breed} onChange={(e) => setBreed(e.target.value)} />
            </div>
            <div className="field">
              <label>Hatch Date / चूजे आने की तारीख</label>
              <input type="date" value={hatchDate} onChange={(e) => setHatchDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Chicks Count / चूजों की संख्या</label>
              <input type="number" value={initialChicks} onChange={(e) => setInitialChicks(e.target.value)} required />
            </div>
            <div className="field">
              <label>Shed / शेड</label>
              <input value={shed} onChange={(e) => setShed(e.target.value)} />
            </div>
            <div className="field form-full">
              <label>Chick Cost (₹) / चूजों की कुल कीमत</label>
              <input type="number" value={chickCost} onChange={(e) => setChickCost(e.target.value)} />
            </div>
            <div className="form-full" style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary">Save Batch + Auto Vaccines</button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowNewBatch(false)}>Cancel</button>
            </div>
          </form>
        )}

        <div className="list-stack">
          {metricsList.map((m) => (
            <div key={m.batch.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{m.batch.name}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                    {m.batch.breed} • {m.batch.shed} • Day {m.ageDays} ({m.stage})
                  </div>
                </div>
                <Badge tone={m.batch.status === 'active' ? 'ok' : 'info'}>{m.batch.status}</Badge>
              </div>
              <div className="kpi-grid" style={{ marginTop: 8 }}>
                <div>
                  <div className="kpi-label">Alive</div>
                  <strong>{m.aliveBirds}</strong> / {m.batch.initial_chicks}
                </div>
                <div>
                  <div className="kpi-label">Weight vs Target</div>
                  <strong>{m.latestWeightG}g</strong> / {m.targetWeightG}g
                </div>
                <div>
                  <div className="kpi-label">Feed / FCR</div>
                  <strong>{m.totalFeedKg.toFixed(1)}kg</strong> ({m.fcr.toFixed(2)})
                </div>
                <div>
                  <div className="kpi-label">Cost/Bird • P&amp;L</div>
                  <strong>{formatINR(m.costPerBird)}</strong> •{' '}
                  <span style={{ color: m.netProfit >= 0 ? 'var(--primary)' : 'var(--danger)' }}>
                    {formatINR(m.netProfit)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

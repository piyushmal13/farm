import { useState } from 'react';
import { AlertTriangle, CheckCircle2, MessageCircle, Plus, TrendingUp } from 'lucide-react';
import type { AccountBalances, Batch, BatchMetrics, FarmAlert, Language } from '../types';
import { t } from '../lib/i18n';
import { buildWhatsAppUrl, formatINR, generateVaccineSchedule, todayISO } from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card, KpiBox } from '../ui';

export function Dashboard({
  lang,
  metricsList,
  alerts,
  balances,
  onNavigate,
  onRefresh
}: {
  lang: Language;
  metricsList: BatchMetrics[];
  alerts: FarmAlert[];
  balances: AccountBalances;
  onNavigate: (tab: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [showNewBatch, setShowNewBatch] = useState(false);
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('Pure Gavran / Desi');
  const [hatchDate, setHatchDate] = useState(todayISO());
  const [initialChicks, setInitialChicks] = useState('200');
  const [shed, setShed] = useState('Shed 1');
  const [chickCost, setChickCost] = useState('7000');

  const activeMetrics = metricsList.filter((m) => m.batch.status === 'active');
  const totalAlive = activeMetrics.reduce((s, m) => s + m.aliveBirds, 0);
  const totalInitial = activeMetrics.reduce((s, m) => s + m.batch.initial_chicks, 0);
  const totalMort = activeMetrics.reduce((s, m) => s + m.totalMortality, 0);
  const overallMortPct = totalInitial > 0 ? (totalMort / totalInitial) * 100 : 0;
  const totalProfit = metricsList.reduce((s, m) => s + m.netProfit, 0);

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
      status: 'active',
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    };
    await putRecord('batches', batch);
    const vaccines = generateVaccineSchedule(batch, deviceId);
    for (const v of vaccines) {
      await putRecord('health_events', v);
    }
    setName('');
    setShowNewBatch(false);
    await onRefresh();
  }

  const dailySummaryText = [
    `*${t('appTitle', lang)} — ${todayISO()}*`,
    `Alive Birds: ${totalAlive} (Mortality: ${overallMortPct.toFixed(1)}%)`,
    `Cash+UPI+Bank: ${formatINR(balances.total)}`,
    `Udhar Receivable: ${formatINR(balances.totalReceivable)}`,
    ...activeMetrics.map(
      (m) => `• ${m.batch.name}: Day ${m.ageDays}, ${m.aliveBirds} birds, Wt ${m.latestWeightG}g, FCR ${m.fcr.toFixed(2)}`
    ),
    alerts.length > 0 ? `Alerts (${alerts.length}): ${alerts[0].titleEn}` : 'Status: All Clear'
  ].join('\n');

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div className="kpi-grid">
        <KpiBox
          label={t('aliveBirds', lang)}
          value={String(totalAlive)}
          sub={`${activeMetrics.length} ${lang === 'hi' ? 'सक्रिय बैच' : 'active batches'}`}
          tone="ok"
        />
        <KpiBox
          label={t('mortality', lang)}
          value={`${overallMortPct.toFixed(1)}%`}
          sub={`${totalMort} / ${totalInitial}`}
          tone={overallMortPct > 5 ? 'danger' : 'ok'}
        />
        <KpiBox
          label={t('cashBank', lang)}
          value={formatINR(balances.total)}
          sub={`${t('receivable', lang)}: ${formatINR(balances.totalReceivable)}`}
        />
        <KpiBox
          label={t('netProfit', lang)}
          value={formatINR(totalProfit)}
          tone={totalProfit >= 0 ? 'ok' : 'danger'}
        />
      </div>

      <a
        href={buildWhatsAppUrl('', dailySummaryText)}
        target="_blank"
        rel="noreferrer"
        className="btn btn-whatsapp"
      >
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--primary)', fontWeight: 600 }}>
            <CheckCircle2 size={18} />
            {t('allClear', lang)}
          </div>
        ) : (
          <div className="list-stack">
            {alerts.map((a) => (
              <div key={a.id} className={`alert-item alert-${a.severity}`}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {lang === 'hi' ? a.titleHi : a.titleEn}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    {lang === 'hi' ? a.detailHi : a.detailEn}
                  </div>
                </div>
                {a.actionTab && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate(a.actionTab!)}
                  >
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
              <label>Chick Purchase Cost (₹) / चूजों की कुल कीमत</label>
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
                  <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{m.batch.name}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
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
                  <div className="kpi-label">Avg Wt vs Target</div>
                  <strong>{m.latestWeightG}g</strong> / {m.targetWeightG}g
                </div>
                <div>
                  <div className="kpi-label">Feed / FCR</div>
                  <strong>{m.totalFeedKg.toFixed(1)}kg</strong> ({m.fcr.toFixed(2)})
                </div>
                <div>
                  <div className="kpi-label">Cost/Bird • P&L</div>
                  <strong>{formatINR(m.costPerBird)}</strong> • <span style={{ color: m.netProfit >= 0 ? 'var(--primary)' : 'var(--danger)' }}>{formatINR(m.netProfit)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

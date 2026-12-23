import { useState } from 'react';
import { BookOpen, Download, Wallet } from 'lucide-react';
import type {
  AccountBalances,
  Batch,
  BatchMetrics,
  EggSummary,
  FarmData,
  Language,
  Party,
  Transaction
} from '../types';
import { t } from '../lib/i18n';
import { computeHydroponicStats, formatINR, todayISO } from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { exportRowsToCsv } from '../lib/sync';
import { Badge, Card, KpiBox } from '../ui';

export function Money({
  lang,
  data,
  metricsList,
  eggSummary,
  batches,
  parties,
  transactions,
  balances,
  onRefresh
}: {
  lang: Language;
  data: FarmData;
  metricsList: BatchMetrics[];
  eggSummary: EggSummary;
  batches: Batch[];
  parties: Party[];
  transactions: Transaction[];
  balances: AccountBalances;
  onRefresh: () => Promise<void>;
}) {
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState('Feed Purchase');
  const [batchId, setBatchId] = useState('');
  const [partyId, setPartyId] = useState('');
  const [account, setAccount] = useState<Transaction['account']>('cash');
  const [amount, setAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount) || 0;
    if (amt <= 0) return;
    const deviceId = await getDeviceId();
    const paid = paidAmount === '' ? amt : Number(paidAmount) || 0;
    await putRecord('transactions', {
      id: `tx_${Date.now()}`,
      date,
      type: 'expense',
      category,
      batch_id: batchId,
      party_id: partyId,
      order_id: '',
      account,
      amount: amt,
      paid_amount: paid,
      quantity: 0,
      unit: '',
      rate: 0,
      description: desc.trim() || category,
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    });
    setAmount('');
    setPaidAmount('');
    setDesc('');
    await onRefresh();
  }

  function downloadCsv() {
    const rows = transactions.filter((tx) => !tx.deleted);
    const csv = exportRowsToCsv(rows);
    if (!csv) return;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gavran-trade-book-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalBirdsIn = metricsList.reduce((s, m) => s + m.batch.initial_chicks, 0);
  const totalBirdsDied = metricsList.reduce((s, m) => s + m.totalMortality, 0);
  const totalBirdsAlive = metricsList.reduce((s, m) => s + m.aliveBirds, 0);
  const totalFeedKg = metricsList.reduce((s, m) => s + m.totalFeedKg, 0);
  const hydroStats = computeHydroponicStats(data);

  const visibleTx = transactions
    .filter((tx) => !tx.deleted)
    .filter((tx) => {
      if (filterType === 'all') return true;
      if (filterType === 'income') return tx.type === 'income' || tx.type === 'payment_in';
      return tx.type === 'expense' || tx.type === 'payment_out';
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));

  return (
    <div className="list-stack" style={{ gap: 13 }}>
      <div className="kpi-grid">
        <KpiBox label="Cash / नकद" value={formatINR(balances.cash)} />
        <KpiBox label="UPI" value={formatINR(balances.upi)} />
        <KpiBox label="Bank" value={formatINR(balances.bank)} />
        <KpiBox
          label="Udhar Lena / Dena"
          value={formatINR(balances.totalReceivable)}
          sub={`Dena: ${formatINR(balances.totalPayable)}`}
        />
      </div>

      <Card title={lang === 'hi' ? 'संपूर्ण स्टॉक व बिज़नेस मिलान (In / Out / Alive)' : 'Complete Farm Stock & Flow Reconciliation'}>
        <div className="list-stack">
          <div className="row-item">
            <div>
              <div style={{ fontWeight: 700 }}>Birds Movement (मुर्गी हिसाब)</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                Chicks In: {totalBirdsIn} • Died: {totalBirdsDied}
              </div>
            </div>
            <Badge tone="ok">Alive: {totalBirdsAlive}</Badge>
          </div>
          <div className="row-item">
            <div>
              <div style={{ fontWeight: 700 }}>Egg Lifecycle (अंडे हिसाब)</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                Laid: {eggSummary.totalLaid} • Sold: {eggSummary.totalSold} • Cracked: {eggSummary.totalCracked} • Inc: {eggSummary.totalIncubatorSet}
              </div>
            </div>
            <Badge tone="warn">Stock: {eggSummary.eggStock}</Badge>
          </div>
          <div className="row-item">
            <div>
              <div style={{ fontWeight: 700 }}>Feed &amp; Hydroponics (दाना व चारा)</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                Commercial Fed: {totalFeedKg.toFixed(1)}kg • Hydroponic Harvest: {hydroStats.totalHarvestKg.toFixed(1)}kg
              </div>
            </div>
            <Badge tone="ok">Saved {formatINR(hydroStats.estimatedSavingsInr)}</Badge>
          </div>
        </div>
      </Card>

      <Card
        title={
          <>
            <Wallet size={18} color="var(--primary)" />
            {t('addExpense', lang)}
          </>
        }
      >
        <form onSubmit={handleAddExpense} className="form-grid">
          <div className="field"><label>Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Feed Purchase">Feed / दाना</option>
              <option value="Hydroponic Seed">Hydroponic Maize/Wheat Seed</option>
              <option value="Medicine / Vaccine">Medicine / Vaccine</option>
              <option value="Labour / Salary">Labour / मजदूरी</option>
              <option value="Electricity / Gas">Electricity / Brooder Gas</option>
              <option value="Litter / Chuna">Litter / Chuna / Sanitizer</option>
              <option value="IoT / Hardware">IoT / Fogger / Camera Upgrade</option>
              <option value="Transport">Transport / Delivery Fuel</option>
            </select>
          </div>
          <div className="field"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label>Amount (₹)</label><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
          <div className="field"><label>Paid Now (₹)</label><input type="number" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} placeholder="Full if blank" /></div>
          <div className="field"><label>Account</label>
            <select value={account} onChange={(e) => setAccount(e.target.value as Transaction['account'])}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank">Bank</option>
            </select>
          </div>
          <div className="field"><label>Batch (Optional)</label>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">General Farm</option>
              {batches.filter((b) => !b.deleted).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Supplier (Optional)</label>
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="">Direct Cash</option>
              {parties.filter((p) => !p.deleted).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Description</label><input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. 5 bags grower" /></div>
          <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Record Expense</button></div>
        </form>
      </Card>

      <Card
        title={
          <>
            <BookOpen size={18} color="var(--primary)" />
            {t('tradeBook', lang)}
          </>
        }
        right={
          <div style={{ display: 'flex', gap: 6 }}>
            <select value={filterType} onChange={(e) => setFilterType(e.target.value as 'all' | 'income' | 'expense')} style={{ padding: '4px 8px', borderRadius: 8 }}>
              <option value="all">All</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
            <button className="btn btn-secondary btn-sm" onClick={downloadCsv} title="Export CSV">
              <Download size={14} /> CSV
            </button>
          </div>
        }
      >
        <div className="list-stack">
          {visibleTx.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>No transactions yet.</div>
          ) : (
            visibleTx.map((tx) => {
              const isCredit = tx.type === 'income' || tx.type === 'payment_in';
              return (
                <div key={tx.id} className="row-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{tx.description || tx.category}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                      {tx.date} • {tx.account.toUpperCase()} • Paid {formatINR(tx.paid_amount)}
                    </div>
                  </div>
                  <Badge tone={isCredit ? 'ok' : 'danger'}>
                    {isCredit ? '+' : '-'}{formatINR(tx.amount)}
                  </Badge>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}

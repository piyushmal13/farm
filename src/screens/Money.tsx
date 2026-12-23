import { useState } from 'react';
import { BookOpen, Wallet } from 'lucide-react';
import type { AccountBalances, Batch, Language, Party, Transaction } from '../types';
import { t } from '../lib/i18n';
import { formatINR, todayISO } from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card, KpiBox } from '../ui';

export function Money({
  lang,
  batches,
  parties,
  transactions,
  balances,
  onRefresh
}: {
  lang: Language;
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

  const visibleTx = transactions
    .filter((tx) => !tx.deleted)
    .filter((tx) => {
      if (filterType === 'all') return true;
      if (filterType === 'income') return tx.type === 'income' || tx.type === 'payment_in';
      return tx.type === 'expense' || tx.type === 'payment_out';
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div className="kpi-grid">
        <KpiBox label="Cash / नकद" value={formatINR(balances.cash)} />
        <KpiBox label="UPI" value={formatINR(balances.upi)} />
        <KpiBox label="Bank" value={formatINR(balances.bank)} />
        <KpiBox
          label="Udhar / Payable"
          value={formatINR(balances.totalReceivable)}
          sub={`Dena: ${formatINR(balances.totalPayable)}`}
        />
      </div>

      <Card
        title={
          <>
            <Wallet size={18} color="var(--primary)" />
            {t('addExpense', lang)}
          </>
        }
      >
        <form onSubmit={handleAddExpense} className="form-grid">
          <div className="field">
            <label>Category / श्रेणी</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Feed Purchase">Feed / दाना</option>
              <option value="Medicine / Vaccine">Medicine / Vaccine</option>
              <option value="Labour / Salary">Labour / मजदूरी</option>
              <option value="Electricity / Gas">Electricity / Brooder Gas</option>
              <option value="Litter / Chuna">Litter / Chuna / Shed</option>
              <option value="Transport">Transport / किराया</option>
            </select>
          </div>
          <div className="field">
            <label>Date / तारीख</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field">
            <label>Amount (₹) / कुल बिल</label>
            <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="field">
            <label>Paid Now (₹) / अभी दिया</label>
            <input type="number" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} placeholder="Full if blank" />
          </div>
          <div className="field">
            <label>Account</label>
            <select value={account} onChange={(e) => setAccount(e.target.value as Transaction['account'])}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank">Bank</option>
            </select>
          </div>
          <div className="field">
            <label>Batch (Optional)</label>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">General Farm</option>
              {batches.filter((b) => !b.deleted).map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Supplier (Optional)</label>
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="">Direct Cash</option>
              {parties.filter((p) => !p.deleted).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Note / विवरण</label>
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. 5 bags grower" />
          </div>
          <div className="form-full">
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Record Expense
            </button>
          </div>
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
          <select value={filterType} onChange={(e) => setFilterType(e.target.value as 'all' | 'income' | 'expense')} style={{ padding: '4px 8px', borderRadius: 8 }}>
            <option value="all">All</option>
            <option value="income">Income / Jama</option>
            <option value="expense">Expense / Kharch</option>
          </select>
        }
      >
        <div className="list-stack">
          {visibleTx.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: '0.86rem' }}>No transactions yet.</div>
          ) : (
            visibleTx.map((tx) => {
              const isCredit = tx.type === 'income' || tx.type === 'payment_in';
              return (
                <div key={tx.id} className="row-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{tx.description || tx.category}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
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

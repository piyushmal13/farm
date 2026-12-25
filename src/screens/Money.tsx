import { submitOnce } from '../ui';
import { useState } from 'react';
import { BookOpen, Check, Cloud, Copy, Download, Printer, RefreshCw, Shield, Smartphone, Upload, Users, Wallet } from 'lucide-react';
import type {
  AccountBalances,
  Batch,
  BatchMetrics,
  EggSummary,
  FarmData,
  Language,
  Party,
  StaffAttendance,
  Transaction
} from '../types';
import { t } from '../lib/i18n';
import { unpostedCosts, heldAdvances, linkedCost, validPayment, roundMoney, soldBirds, computeHydroponicStats, formatINR, todayISO } from '../lib/poultry';
import { openPrintableBatchReport } from '../lib/economics';
import { clearAllLocalData, getDeviceId, loadDemoPreviewData, postEntries, type NewRow } from '../lib/idb';
import {
  exportFullBackupJson,
  exportRowsToCsv,
  getSyncConfig,
  importFullBackupJson,
  saveSyncConfig,
  syncWithCloudOrServer,
  syncWithGoogleSheets
} from '../lib/sync';
import { Badge, Card, KpiBox } from '../ui';
import { ActionModal, type ActionModalConfig } from '../components/ActionModal';

const APPS_SCRIPT_SNIPPET = `const TABLES=['batches','daily_logs','egg_logs','incubator_batches','health_events','inventory','parties','orders','transactions','staff_attendance','hydroponic_trays','hydroponic_calls','visitor_logs','iot_devices','iot_readings','media_items'];
function doGet(e){const ss=SpreadsheetApp.getActiveSpreadsheet(),s=(e&&e.parameter&&e.parameter.since)||'',d={};TABLES.forEach(n=>{const sh=ss.getSheetByName(n);if(!sh){d[n]=[];return;}const v=sh.getDataRange().getValues();if(v.length<2){d[n]=[];return;}const h=v[0],r=[];for(let i=1;i<v.length;i++){const o={};for(let c=0;c<h.length;c++)o[h[c]]=v[i][c];if(!s||String(o.updated_at||'')>s)r.push(o);}d[n]=r;});return ContentService.createTextOutput(JSON.stringify({ok:true,serverTime:new Date().toISOString(),data:d})).setMimeType(ContentService.MimeType.JSON);}
function doPost(e){const p=JSON.parse(e.postData.contents);if(p.action==='upload_media'&&p.dataUrl){const fs=DriveApp.getFoldersByName('Gavran Farm Media'),f=fs.hasNext()?fs.next():DriveApp.createFolder('Gavran Farm Media'),b=Utilities.newBlob(Utilities.base64Decode(p.dataUrl.split(',').pop()),p.mimeType||'image/jpeg',p.filename||p.id+'.jpg'),fl=f.createFile(b);fl.setSharing(DriveApp.Access.ANYONE_WITH_LINK,DriveApp.Permission.VIEW);return ContentService.createTextOutput(JSON.stringify({ok:true,drive_url:fl.getUrl()})).setMimeType(ContentService.MimeType.JSON);}const ss=SpreadsheetApp.getActiveSpreadsheet(),data=p.data||p;let applied=0;TABLES.forEach(n=>{const inc=Array.isArray(data[n])?data[n]:[];if(!inc.length)return;let sh=ss.getSheetByName(n);const hd=Object.keys(inc[0]);if(!sh){sh=ss.insertSheet(n);sh.appendRow(hd);}const ex=sh.getDataRange().getValues(),shH=ex.length?ex[0]:hd,idI=shH.indexOf('id'),upI=shH.indexOf('updated_at'),mp={};for(let i=1;i<ex.length;i++)mp[ex[i][idI]]={r:i+1,u:String(ex[i][upI]||'')};inc.forEach(it=>{const row=shH.map(h=>it[h]===undefined?'':it[h]),f=mp[it.id];if(f){if(f.u>=String(it.updated_at||''))return;sh.getRange(f.r,1,1,shH.length).setValues([row]);}else sh.appendRow(row);applied++;});});return ContentService.createTextOutput(JSON.stringify({ok:true,applied,serverTime:new Date().toISOString()})).setMimeType(ContentService.MimeType.JSON);}`;

export function Money({
  lang,
  data,
  metricsList,
  eggSummary,
  batches,
  parties,
  transactions,
  staffAttendance,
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
  staffAttendance: StaffAttendance[];
  balances: AccountBalances;
  onRefresh: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'book' | 'staff' | 'cloud'>('book');

  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState('Feed Purchase');
  const [batchId, setBatchId] = useState('');
  const [partyId, setPartyId] = useState('');
  const [account, setAccount] = useState<Transaction['account']>('cash');
  const [amount, setAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [desc, setDesc] = useState('');
  const costs = unpostedCosts(data);
  const [sourceId, setSourceId] = useState('');
  const source = costs.find(c => c.id === sourceId);
  const [query, setQuery] = useState('');
  const [handled, setHandled] = useState('');
  const [wageAccount, setWageAccount] = useState<Transaction['account']>('cash');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [reportBatchId, setReportBatchId] = useState('');

  // Staff attendance
  const [workerName, setWorkerName] = useState('');
  const [workerStatus, setWorkerStatus] = useState<StaffAttendance['status']>('present');
  const [wageAmt, setWageAmt] = useState('400');
  const [advPaid, setAdvPaid] = useState('0');

  // Cloud Sync
  const cfg = getSyncConfig();
  const [serverUrl, setServerUrl] = useState(cfg.serverUrl);
  const [farmPin, setFarmPin] = useState(cfg.farmPin);
  const [googleSyncUrl, setGoogleSyncUrl] = useState(cfg.googleSyncUrl);
  const [syncStatus, setSyncStatus] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [modalConfig, setModalConfig] = useState<ActionModalConfig | null>(null);

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (sourceId && !source) return alert('This cost was already posted. Refresh the book.');
    const amt = source?.amount ?? (Number(amount) || 0);
    if (!date || amt <= 0) return alert('Enter a date and positive bill amount.');
    const deviceId = await getDeviceId();
    const paid = paidAmount === '' ? amt : Number(paidAmount) || 0;
    if (!validPayment(amt, paid, partyId)) return alert('Check payment. Select a supplier for unpaid amounts.');
    await postEntries([['transactions', {
      id: source?.id ?? `tx_${deviceId}_${Date.now()}`,
      date,
      type: 'expense',
      category: source?.category ?? category,
      batch_id: source?.batch ?? batchId,
      party_id: partyId,
      order_id: '',
      account,
      amount: amt,
      paid_amount: paid,
      quantity: 0,
      unit: '',
      rate: 0,
      description: [source?.label, desc.trim() || (source ? "" : category), handled.trim() && 'Paid by ' + handled.trim()].filter(Boolean).join(' • '),
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    }]]);
    setSourceId('');
    setHandled('');
    setAmount('');
    setPaidAmount('');
    setDesc('');
    await onRefresh();
  }

  async function handleAddAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!workerName.trim()) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const wage = roundMoney(workerStatus === 'absent' ? 0 : workerStatus === 'half' ? (Number(wageAmt) || 0) / 2 : Number(wageAmt) || 0);
    const adv = Number(advPaid) || 0;

    const name = workerName.trim();
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    if (!date || wage < 0 || adv < 0 || adv > wage || (workerStatus !== 'absent' && wage <= 0))
      return alert('Check wage and payment. Pay up to the earned wage for this day.');
    if (staffAttendance.some(a => !a.deleted && a.date === date && a.worker_name.trim().toLowerCase().replace(/\s+/g, ' ') === key))
      return alert('Attendance already recorded for this worker and date.');
    const rows: NewRow[] = [];
    const worker = parties.find(p => !p.deleted && p.role === 'worker' && p.name.trim().toLowerCase().replace(/\s+/g, ' ') === key);
    const workerId = worker?.id ?? 'worker_' + deviceId + '_' + Date.now();
    if (!worker) rows.push(['parties', {
      id: workerId, name, role: 'worker', phone: '', village: '', address: '', preferred_items: '',
      regular_rate: 0, credit_limit: 0, opening_balance: 0, last_visit_date: date, next_followup_date: '',
      notes: '', updated_at: now, device_id: deviceId, deleted: 0
    }]);
    const attendanceId = 'att_' + workerId + '_' + date;
    rows.push(['staff_attendance', {
      id: attendanceId,
      date,
      worker_name: workerName.trim(),
      party_id: workerId,
      status: workerStatus,
      wage_amount: wage,
      advance_paid: adv,
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    }]);

    if (wage > 0) {
      rows.push(['transactions', {
        id: 'tx_' + attendanceId,
        date,
        type: 'expense',
        category: 'Labour / Salary',
        batch_id: '',
        party_id: workerId,
        order_id: '',
        account: wageAccount,
        amount: wage,
        paid_amount: adv,
        quantity: 0,
        unit: '',
        rate: 0,
        description: `Daily wage: ${workerName.trim()}`,
        updated_at: now,
        device_id: deviceId,
        deleted: 0
      }]);
    }
    await postEntries(rows);
    setWorkerName('');
    setAdvPaid('0');
    await onRefresh();
  }

  function downloadCsv() {
    const rows = visibleTx.map(tx => ({ ...tx, party: partyName(tx), batch: batchName(tx),
      birds_sold: soldBirds(tx), money_in: Math.max(0, movement(tx)), money_out: Math.max(0, -movement(tx)) }));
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

  async function handleCloudSync() {
    saveSyncConfig({ serverUrl, farmPin, googleSyncUrl });
    setSyncStatus('Syncing...');
    const res = await syncWithCloudOrServer(serverUrl);
    if (res.ok) {
      setSyncStatus(`Cloud OK! Pushed ${res.pushed}, Pulled ${res.pulled}`);
      await onRefresh();
    } else {
      setSyncStatus(res.error || 'Sync failed');
    }
  }

  async function handleGoogleSync() {
    saveSyncConfig({ serverUrl, farmPin, googleSyncUrl });
    setSyncStatus('Syncing Google Sheet + Drive...');
    const res = await syncWithGoogleSheets();
    if (res.ok) {
      setSyncStatus(`Google OK! Pushed ${res.pushed}, Pulled ${res.pulled}`);
      await onRefresh();
    } else {
      setSyncStatus(res.error || 'Google Sync failed');
    }
  }

  async function copyAppsScript() {
    await navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2500);
  }

  async function handleExport() {
    const json = await exportFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gavran-farm-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const count = await importFullBackupJson(text);
    setSyncStatus(`Restored ${count} records!`);
    await onRefresh();
  }

  function handleResetAll() {
    setModalConfig({
      title: 'Clear All Farm Data?',
      subtitle: 'Download a JSON backup first if needed. This resets the app to zero.',
      confirmLabel: 'Clear All Data',
      danger: true,
      onConfirm: async () => {
        await clearAllLocalData();
        localStorage.removeItem('gavran_seeded_v2');
        await onRefresh();
      }
    });
  }

  const totalChickCost = data.batches.filter((b) => !b.deleted).reduce((s, b) => s + (Number(b.chick_cost) || 0), 0);
  const totalExpenses = transactions.filter((tx) => !tx.deleted && tx.type === 'expense' && !linkedCost(tx)).reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
  const totalInvested = totalChickCost + totalExpenses + data.health_events.reduce((s,h) => s + (h.deleted ? 0 : Number(h.cost) || 0), 0);
  const totalSales = transactions.filter((tx) => !tx.deleted && tx.type === 'income').reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

  const totalBirdsIn = metricsList.reduce((s, m) => s + m.batch.initial_chicks, 0);
  const totalBirdsDied = metricsList.reduce((s, m) => s + m.totalMortality, 0);
  const totalBirdsAlive = metricsList.reduce((s, m) => s + m.aliveBirds, 0);
  const totalFeedKg = metricsList.reduce((s, m) => s + m.totalFeedKg, 0);
  const hydroStats = computeHydroponicStats(data);

  const partyName = (tx: Transaction) => parties.find(p => p.id === tx.party_id)?.name || tx.party_id || 'Walk-in / unassigned';
  const batchName = (tx: Transaction) => batches.find(b => b.id === tx.batch_id)?.name || tx.batch_id || 'General';
  const movement = (tx: Transaction) => (tx.type === 'income' || tx.type === 'payment_in' ? 1 : -1) *
    Number(tx.type.startsWith('payment_') ? tx.amount : tx.paid_amount);
  const visibleTx = transactions
    .filter(tx => !query.trim() || [partyName(tx), batchName(tx), tx.id, tx.order_id, tx.category, tx.description, tx.date, tx.account]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .filter((tx) => !tx.deleted)
    .filter((tx) => {
      if (filterType === 'all') return true;
      if (filterType === 'income') return tx.type === 'income' || tx.type === 'payment_in';
      return tx.type === 'expense' || tx.type === 'payment_out';
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));

  const recentAttendance = staffAttendance
    .filter((a) => !a.deleted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);

  const selectedReportMetrics =
    metricsList.find((m) => m.batch.id === reportBatchId) || metricsList[0];

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div className="subtabs">
        <button className={`subtab-btn ${sub === 'book' ? 'active' : ''}`} onClick={() => setSub('book')}>
          {lang === 'hi' ? 'ट्रेड बुक / निवेश' : 'Trade Book'}
        </button>
        <button className={`subtab-btn ${sub === 'staff' ? 'active' : ''}`} onClick={() => setSub('staff')}>
          {lang === 'hi' ? 'स्टाफ हाज़िरी' : 'Staff Hajri'}
        </button>
        <button className={`subtab-btn ${sub === 'cloud' ? 'active' : ''}`} onClick={() => setSub('cloud')}>
          {lang === 'hi' ? 'क्लाउड व APK' : 'Cloud & APK'}
        </button>
      </div>

      {sub === 'book' && (
        <>
          <div className="kpi-grid">
            <KpiBox label={t('invested', lang)} value={formatINR(totalInvested)} sub={`Chicks: ${formatINR(totalChickCost)}`} tone="warn" />
            <KpiBox label={t('salesEarned', lang)} value={formatINR(totalSales)} tone="ok" />
            <KpiBox label="Cash / UPI / Bank" value={formatINR(balances.total)} sub={`Cash ${formatINR(balances.cash)} • UPI ${formatINR(balances.upi)} • Bank ${formatINR(balances.bank)}`} />
            <KpiBox label="Udhar Lena / Dena" value={formatINR(balances.totalReceivable)} sub={`Dena: ${formatINR(balances.totalPayable)}`} />
          </div>

          <Card title={lang === 'hi' ? 'पूरा फार्म हिसाब-किताब मिलान' : 'Farm In / Out Stock Reconciliation'}>
            <div className="list-stack">
              <div className="row-item">
                <div>
                  <div style={{ fontWeight: 700 }}>Birds Movement</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>In: {totalBirdsIn} • Died: {totalBirdsDied} • Sold: {transactions.reduce((s,t) => s + soldBirds(t), 0)}</div>
                </div>
                <Badge tone="ok">Alive: {totalBirdsAlive}</Badge>
              </div>
              <div className="row-item">
                <div>
                  <div style={{ fontWeight: 700 }}>Egg Lifecycle</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Laid: {eggSummary.totalLaid} • Sold: {eggSummary.totalSold} • Cracked: {eggSummary.totalCracked}</div>
                </div>
                <Badge tone="warn">Stock: {eggSummary.eggStock}</Badge>
              </div>
              <div className="row-item">
                <div>
                  <div style={{ fontWeight: 700 }}>Feed &amp; Hydroponics</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Commercial: {totalFeedKg.toFixed(1)}kg • Hydroponic: {hydroStats.totalHarvestKg.toFixed(1)}kg</div>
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
            <form onSubmit={submitOnce(handleAddExpense)} className="form-grid">
              {costs.length > 0 && <div className="field form-full">
                <label>Existing cost or new expense</label>
                <select value={sourceId} onChange={e => { setSourceId(e.target.value); setPaidAmount(''); }}>
                  <option value="">New expense</option>
                  {costs.map(c => <option key={c.id} value={c.id}>{c.label} • {formatINR(c.amount)}</option>)}
                </select>
                <small>Chick and health costs already count toward profit. Select one to record its payment only if it is missing from the book.</small>
              </div>}
              <div className="field"><label>Category</label>
                <select disabled={!!source} value={source?.category ?? category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="Feed Purchase">Feed / दाना</option>
                  <option value="Chicks Purchase">Chicks / चूज़े</option>
                  <option value="Hydroponic Setup / Seed">Hydroponic Setup / Seed</option>
                  <option value="Medicine / Vaccine">Medicine / Vaccine</option>
                  <option value="Shed / IoT Hardware">Shed / IoT / Camera</option>
                  <option value="Labour / Salary">Labour / मजदूरी</option>
                  <option value="Electricity / Gas">Electricity / Brooder Gas</option>
                  <option value="Transport">Transport / Delivery</option>
                </select>
              </div>
              <div className="field"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field"><label>Amount (₹) *</label><input type="number" min="0" step="0.01" readOnly={!!source} value={source?.amount ?? amount} onChange={(e) => setAmount(e.target.value)} required /></div>
              <div className="field"><label>Paid Now (₹)</label><input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} placeholder="Full if blank" /></div>
              <div className="field"><label>Account</label>
                <select value={account} onChange={(e) => setAccount(e.target.value as Transaction['account'])}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank</option>
                </select>
              </div>
              <div className="field"><label>Batch (Optional)</label>
                <select disabled={!!source} value={source?.batch ?? batchId} onChange={(e) => setBatchId(e.target.value)}>
                  <option value="">General Farm</option>
                  {batches.filter((b) => !b.deleted).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div className="field"><label>Supplier (required for credit)</label>
                <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
                  <option value="">Unassigned</option>
                  {parties.filter((p) => !p.deleted).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="field"><label>Paid by / staff name</label><input value={handled} onChange={e => setHandled(e.target.value)} /></div>
              <div className="field"><label>Note</label><input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Details..." /></div>
              <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save Investment / Expense</button></div>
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
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <select value={filterType} onChange={(e) => setFilterType(e.target.value as 'all' | 'income' | 'expense')} style={{ padding: '6px 8px', borderRadius: 8 }}>
                  <option value="all">All</option>
                  <option value="income">Sales / In</option>
                  <option value="expense">Invested / Out</option>
                </select>
                <button className="btn btn-secondary btn-sm" onClick={downloadCsv}>
                  <Download size={14} /> CSV
                </button>
              </div>
            }
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                paddingBottom: 10,
                marginBottom: 10,
                borderBottom: '1px solid var(--border)'
              }}
            >
              {metricsList.length > 1 ? (
                <select
                  value={selectedReportMetrics?.batch.id || ''}
                  onChange={(e) => setReportBatchId(e.target.value)}
                  style={{
                    flex: '1 1 160px',
                    minHeight: 38,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: '#fff'
                  }}
                >
                  {metricsList.map((m) => (
                    <option key={m.batch.id} value={m.batch.id}>
                      {m.batch.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                  {selectedReportMetrics
                    ? `Batch Report: ${selectedReportMetrics.batch.name}`
                    : 'Add a batch on Home to generate Batch P&L Report'}
                </span>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!selectedReportMetrics}
                onClick={() =>
                  selectedReportMetrics &&
                  openPrintableBatchReport(selectedReportMetrics, transactions)
                }
              >
                <Printer size={14} />
                Print / Save Batch P&amp;L Report
              </button>
            </div>

            <div className="list-stack">
              <div className="field"><label>Find a payment • {visibleTx.length} entries</label>
                <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Party, date, order, account or note" />
              </div>
              <small>Advances held for open orders (excluded from settled dues) • {formatINR(heldAdvances(transactions).reduce((s,t) => s + t.amount, 0))}</small>
              <strong>Net movement {formatINR(visibleTx.reduce((s,tx) => s + movement(tx), 0))}</strong>
              {visibleTx.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
                  No matching entries.
                </div>
              ) : (
                visibleTx.map((tx) => {
                  const isCredit = tx.type === 'income' || tx.type === 'payment_in';
                  return (
                    <div key={tx.id} className="row-item">
                      <div>
                        <strong>{partyName(tx)} • {tx.category}</strong>
                        <div style={{ overflowWrap: 'anywhere' }}>{tx.description} • {batchName(tx)}</div>
                        <small style={{ overflowWrap: 'anywhere' }}>{tx.order_id || tx.id}</small>
                        <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                          {tx.date} • {tx.account?.toUpperCase()} • {isCredit ? 'Received' : 'Paid'} {formatINR(Math.abs(movement(tx)))}
                          {!tx.type.startsWith('payment_') && <> • Bill {formatINR(tx.amount)} • Unpaid at entry {formatINR(tx.amount - tx.paid_amount)}</>}
                        </div>
                      </div>
                      <Badge tone={isCredit ? 'ok' : 'danger'}>
                        {isCredit ? '+' : '-'}{formatINR(Math.abs(movement(tx)))}
                      </Badge>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </>
      )}

      {sub === 'staff' && (
        <Card
          title={
            <>
              <Users size={18} color="var(--primary)" />
              {lang === 'hi' ? 'स्टाफ हाज़िरी व मज़दूरी' : 'Worker Daily Attendance (Hajri) & Wages'}
            </>
          }
        >
          <form onSubmit={submitOnce(handleAddAttendance)} className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field"><label>Work date</label><input required type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
            <div className="field"><label>Payment account</label><select value={wageAccount} onChange={e => setWageAccount(e.target.value as Transaction['account'])}>
              <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank</option>
            </select></div>
            <div className="field"><label>Worker Name *</label><input value={workerName} onChange={(e) => setWorkerName(e.target.value)} required placeholder="Name" /></div>
            <div className="field"><label>Status</label>
              <select value={workerStatus} onChange={(e) => setWorkerStatus(e.target.value as StaffAttendance['status'])}>
                <option value="present">Present (Full Day)</option>
                <option value="half">Half Day</option>
                <option value="absent">Absent</option>
              </select>
            </div>
            <div className="field"><label>Daily Wage (₹)</label><input type="number" min="0" step="0.01" value={wageAmt} onChange={(e) => setWageAmt(e.target.value)} /></div>
            <div className="field"><label>Paid against this wage (₹)</label><input type="number" min="0" step="0.01" value={advPaid} onChange={(e) => setAdvPaid(e.target.value)} /></div>
            <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save Daily Attendance</button></div>
          </form>

          <div className="list-stack">
            {recentAttendance.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>No attendance entries yet.</div>
            ) : (
              recentAttendance.map((a) => (
                <div key={a.id} className="row-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{a.worker_name} ({a.status})</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{a.date} • Wage {formatINR(a.wage_amount)}</div>
                  </div>
                  <Badge tone={a.status === 'present' ? 'ok' : a.status === 'half' ? 'warn' : 'danger'}>
                    Paid {formatINR(a.advance_paid)}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {sub === 'cloud' && (
        <>
          <Card
            title={
              <>
                <Cloud size={18} color="var(--primary)" />
                100% Free Cloud Sync (Google Sheet + Cloudflare Worker)
              </>
            }
            right={syncStatus && <Badge tone="info">{syncStatus}</Badge>}
          >
            <div className="list-stack" style={{ gap: 12 }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                <strong>Zero Local Server Setup (Recommended):</strong> Create a blank Google Sheet → Extensions → Apps Script → Copy &amp; paste our script → Deploy as Web App (Anyone) → Paste URL below. Both Android &amp; iPhone stay 100% synced forever!
              </div>

              <button type="button" className="btn btn-secondary" onClick={copyAppsScript}>
                {copiedScript ? <Check size={16} /> : <Copy size={16} />}
                {copiedScript ? 'Copied Google Apps Script!' : '1-Tap Copy Google Apps Script Code'}
              </button>

              <div className="field">
                <label>Google Apps Script Web App URL</label>
                <input
                  value={googleSyncUrl}
                  onChange={(e) => setGoogleSyncUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                />
              </div>
              <button className="btn btn-primary" onClick={handleGoogleSync}>
                <Cloud size={16} /> Sync Now with Free Google Sheet + Drive
              </button>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div className="field" style={{ marginBottom: 8 }}>
                  <label>Cloudflare Worker / Netlify Backend URL (Optional)</label>
                  <input
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="https://gavran-farm-api.yourname.workers.dev"
                  />
                </div>
                <div className="field" style={{ marginBottom: 8 }}>
                  <label><Shield size={12} style={{ verticalAlign: 'middle' }} /> Security PIN (X-Farm-Key)</label>
                  <input
                    type="password"
                    value={farmPin}
                    onChange={(e) => setFarmPin(e.target.value)}
                    placeholder="Secret PIN"
                  />
                </div>
                <button className="btn btn-secondary" style={{ width: '100%' }} onClick={handleCloudSync}>
                  <RefreshCw size={16} /> {t('syncNow', lang)} (Cloud API)
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary" style={{ flex: 1 }} onClick={handleExport}>
                  <Download size={15} /> {t('exportBackup', lang)}
                </button>
                <label className="btn btn-secondary" style={{ flex: 1 }}>
                  <Upload size={15} /> {t('importBackup', lang)}
                  <input type="file" accept="application/json" hidden onChange={handleImport} />
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={async () => { await loadDemoPreviewData(); await onRefresh(); }}>
                  Load Demo Preview
                </button>
                <button className="btn btn-danger btn-sm" style={{ flex: 1 }} onClick={handleResetAll}>
                  Clear All Data (Start Fresh)
                </button>
              </div>
            </div>
          </Card>

          <Card
            title={
              <>
                <Smartphone size={18} color="var(--primary)" />
                Android APK &amp; iPhone (iOS) Install Links
              </>
            }
          >
            <div className="list-stack">
              <a
                href="https://github.com/piyushmal13/farm/releases/latest/download/gavran-farm-os.apk"
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary"
              >
                <Download size={16} /> Download Latest Android APK
              </a>
              <a
                href="https://piyushmal13.github.io/farm/"
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                Open iPhone / Web App (GitHub Pages)
              </a>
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

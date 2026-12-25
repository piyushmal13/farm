import type { BatchMetrics, PartyLedger, Transaction } from '../types';
import { linkedCost, daysBetween, formatINR, todayISO } from './poultry';

export const TARGET_DAY85_WEIGHT_G = 1350;

export interface BatchEconomics {
  breakEvenPerKg: number;
  breakEvenPerBird: number;
  projectedLiveMassKg: number;
  projectedRevenue: number;
  projectedProfit: number;
  costPerBird: number;
  chickCostSharePct: number;
}

export interface OverdueParty {
  name: string;
  amount: number;
  daysOld: number;
}

export interface CreditAgingSummary {
  bucket0to7: number;
  bucket8to30: number;
  bucket30plus: number;
  overdueParties: OverdueParty[];
}

const REPORT_FILENAME = 'gavran-pnl-report.html';
const EPSILON = 1e-6;

function safeDaysOld(dateStr: string | undefined, referenceDate: string): number {
  if (!dateStr) return 0;
  const normalized = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return 0;
  const parsed = Date.parse(`${normalized}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return 0;
  return daysBetween(normalized, referenceDate);
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatINRDecimal(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Number(amount) || 0);
  return `${sign}₹${abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Computes unit economics, current break-even rates (from latestWeightG),
 * and Day-85 target harvest projections (at 1350g/bird) for a batch.
 */
export function computeBatchEconomics(
  metrics: BatchMetrics,
  marketRatePerKg = 340
): BatchEconomics {
  const aliveBirds = Math.max(0, Number(metrics.aliveBirds) || 0);
  const latestWeightG = Math.max(0, Number(metrics.latestWeightG) || 0);
  const totalExpense = Math.max(0, Number(metrics.totalExpense) || 0);
  const chickCost = Math.max(0, Number(metrics.batch?.chick_cost) || 0);
  const rate = Math.max(0, Number(marketRatePerKg) || 0);

  const currentLiveMassKg = (aliveBirds * latestWeightG) / 1000;
  const projectedWeightPerBirdG = Math.max(latestWeightG, TARGET_DAY85_WEIGHT_G);
  const projectedLiveMassKg = (aliveBirds * projectedWeightPerBirdG) / 1000;

  const costPerBird = aliveBirds > 0 ? totalExpense / aliveBirds : 0;
  const breakEvenPerBird = costPerBird;
  const breakEvenPerKg = currentLiveMassKg > 0 ? totalExpense / currentLiveMassKg : 0;

  const projectedRevenue = projectedLiveMassKg * rate;
  const projectedProfit = projectedRevenue - totalExpense;
  const chickCostSharePct = totalExpense > 0 ? Math.min(100, (chickCost / totalExpense) * 100) : 0;

  return {
    breakEvenPerKg,
    breakEvenPerBird,
    projectedLiveMassKg,
    projectedRevenue,
    projectedProfit,
    costPerBird,
    chickCostSharePct
  };
}

/**
 * Groups positive receivable balances (balance > 0) into 0–7, 8–30, and 30+ day
 * aging buckets using FIFO settlement against credit-creating transactions.
 */
export function computeCreditAging(
  ledgers: PartyLedger[],
  transactions: Transaction[]
): CreditAgingSummary {
  const today = todayISO();
  let bucket0to7 = 0;
  let bucket8to30 = 0;
  let bucket30plus = 0;
  const overdueParties: OverdueParty[] = [];

  const activeTxByParty = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.deleted || !tx.party_id) continue;
    const list = activeTxByParty.get(tx.party_id);
    if (list) list.push(tx);
    else activeTxByParty.set(tx.party_id, [tx]);
  }

  const addToBucket = (daysOld: number, amount: number) => {
    if (daysOld <= 7) bucket0to7 += amount;
    else if (daysOld <= 30) bucket8to30 += amount;
    else bucket30plus += amount;
  };

  for (const ledger of ledgers) {
    if (!ledger.party || ledger.party.deleted) continue;
    const balance = Number(ledger.balance) || 0;
    if (balance <= EPSILON) continue;

    const partyTx = activeTxByParty.get(ledger.party.id) || [];
    const creditEntries: { date: string; amount: number }[] = [];
    let latestTxDate = '';

    for (const tx of partyTx) {
      if (tx.date && tx.date > latestTxDate) latestTxDate = tx.date;
      if (tx.type === 'income') {
        const unpaid = Math.max(0, (Number(tx.amount) || 0) - (Number(tx.paid_amount) || 0));
        if (unpaid > EPSILON) creditEntries.push({ date: tx.date, amount: unpaid });
      } else if (tx.type === 'payment_out') {
        const amt = Math.max(0, Number(tx.amount) || 0);
        if (amt > EPSILON) creditEntries.push({ date: tx.date, amount: amt });
      }
    }

    // Under FIFO settlement, any remaining receivable sits on the newest credit charges first.
    creditEntries.sort((a, b) => b.date.localeCompare(a.date));

    let remaining = balance;
    let oldestUnpaidDays = 0;
    let hasAgedChunk = false;

    for (const entry of creditEntries) {
      if (remaining <= EPSILON) break;
      const alloc = Math.min(remaining, entry.amount);
      const age = safeDaysOld(entry.date, today);
      addToBucket(age, alloc);
      if (!hasAgedChunk || age > oldestUnpaidDays) {
        oldestUnpaidDays = age;
        hasAgedChunk = true;
      }
      remaining -= alloc;
    }

    if (remaining > EPSILON) {
      const openingBalance = Number(ledger.party.opening_balance) || 0;
      const fallbackDate =
        openingBalance > EPSILON
          ? ledger.party.last_visit_date || latestTxDate || ledger.party.updated_at || today
          : latestTxDate || ledger.party.last_visit_date || ledger.party.updated_at || today;
      const fallbackAge = safeDaysOld(fallbackDate, today);
      addToBucket(fallbackAge, remaining);
      if (!hasAgedChunk || fallbackAge > oldestUnpaidDays) {
        oldestUnpaidDays = fallbackAge;
      }
    }

    overdueParties.push({
      name: ledger.party.name,
      amount: balance,
      daysOld: oldestUnpaidDays
    });
  }

  overdueParties.sort((a, b) => b.daysOld - a.daysOld || b.amount - a.amount);

  return {
    bucket0to7,
    bucket8to30,
    bucket30plus,
    overdueParties
  };
}

/**
 * Builds a self-contained, print-ready HTML Profit & Loss + Cashflow Statement for a batch.
 */
export function buildPrintableBatchReportHtml(
  metrics: BatchMetrics,
  transactions: Transaction[]
): string {
  const generatedOn = todayISO();
  const econ = computeBatchEconomics(metrics);
  const batchId = metrics.batch.id;
  const orderIds = new Set(transactions.filter(t => !t.deleted && t.type === 'income' && t.batch_id === batchId && t.order_id).map(t => t.order_id));
  const batchTx = transactions
    .filter((tx) => !tx.deleted && (tx.batch_id === batchId ||
      (tx.id === 'advance_' + tx.order_id && orderIds.has(tx.order_id))))
    .sort((a, b) => a.date.localeCompare(b.date) || a.updated_at.localeCompare(b.updated_at));

  const incomeByCategory = new Map<string, number>();
  const expenseByCategory = new Map<string, number>();

  let txIncomeTotal = 0;
  let txExpenseTotal = 0;
  let salesCashIn = 0;
  let collectionsIn = 0;
  let expensesCashOut = 0;
  let settlementsOut = 0;
  let unpaidReceivables = 0;
  let unpaidPayables = 0;

  const accountNet: Record<Transaction['account'], number> = {
    cash: 0,
    upi: 0,
    bank: 0
  };

  for (const tx of batchTx) {
    const amt = Number(tx.amount) || 0;
    const paid = Number(tx.paid_amount) || 0;
    const category = tx.category || tx.type;
    const acct: Transaction['account'] =
      tx.account === 'upi' || tx.account === 'bank' ? tx.account : 'cash';

    if (tx.type === 'income') {
      txIncomeTotal += amt;
      incomeByCategory.set(category, (incomeByCategory.get(category) || 0) + amt);
      salesCashIn += paid;
      unpaidReceivables += Math.max(0, amt - paid);
      accountNet[acct] += paid;
    } else if (tx.type === 'payment_in') {
      collectionsIn += amt;
      accountNet[acct] += amt;
    } else if (tx.type === 'expense') {
      if (!linkedCost(tx)) {
        txExpenseTotal += amt;
        expenseByCategory.set(category, (expenseByCategory.get(category) || 0) + amt);
      }
      expensesCashOut += paid;
      unpaidPayables += Math.max(0, amt - paid);
      accountNet[acct] -= paid;
    } else if (tx.type === 'payment_out') {
      settlementsOut += amt;
      accountNet[acct] -= amt;
    }
  }

  const chickCost = Math.max(0, Number(metrics.batch.chick_cost) || 0);
  const impliedHealthCost = Math.max(0, metrics.totalExpense - chickCost - txExpenseTotal);
  const impliedOtherRevenue = Math.max(0, metrics.totalRevenue - txIncomeTotal);

  const totalCashInflow = salesCashIn + collectionsIn;
  const totalCashOutflow = expensesCashOut + settlementsOut;
  const netCashflow = totalCashInflow - totalCashOutflow;

  const revenueRows = Array.from(incomeByCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .map(
      ([cat, amt]) =>
        `<tr><td>${escapeHtml(cat)}</td><td class="num pos">${escapeHtml(formatINR(amt))}</td></tr>`
    );
  if (impliedOtherRevenue > EPSILON) {
    revenueRows.push(
      `<tr><td>Other Batch Income</td><td class="num pos">${escapeHtml(formatINR(impliedOtherRevenue))}</td></tr>`
    );
  }
  if (revenueRows.length === 0) {
    revenueRows.push('<tr><td colspan="2" class="muted">No revenue recorded for this batch yet.</td></tr>');
  }

  const expenseRows: string[] = [];
  if (chickCost > 0) {
    expenseRows.push(
      `<tr><td>Day-Old Chicks (${escapeHtml(metrics.batch.initial_chicks)} birds)</td><td class="num">${escapeHtml(formatINR(chickCost))}</td></tr>`
    );
  }
  for (const [cat, amt] of Array.from(expenseByCategory.entries()).sort((a, b) => b[1] - a[1])) {
    expenseRows.push(
      `<tr><td>${escapeHtml(cat)}</td><td class="num">${escapeHtml(formatINR(amt))}</td></tr>`
    );
  }
  if (impliedHealthCost > EPSILON) {
    expenseRows.push(
      `<tr><td>Vaccines &amp; Health Events</td><td class="num">${escapeHtml(formatINR(impliedHealthCost))}</td></tr>`
    );
  }
  if (expenseRows.length === 0) {
    expenseRows.push('<tr><td colspan="2" class="muted">No expenses recorded for this batch yet.</td></tr>');
  }

  const ledgerRows =
    batchTx.length === 0
      ? '<tr><td colspan="6" class="muted">No batch transactions recorded yet.</td></tr>'
      : batchTx
          .map((tx) => {
            const isIn = tx.type === 'income' || tx.type === 'payment_in';
            const cashAmt =
              tx.type === 'payment_in' || tx.type === 'payment_out'
                ? Number(tx.amount) || 0
                : Number(tx.paid_amount) || 0;
            return `<tr>
              <td>${escapeHtml(tx.date)}</td>
              <td><span class="pill ${isIn ? 'pill-ok' : 'pill-warn'}">${escapeHtml(tx.type)}</span></td>
              <td>${escapeHtml(tx.description || tx.category)}</td>
              <td>${escapeHtml((tx.account || 'cash').toUpperCase())}</td>
              <td class="num ${isIn ? 'pos' : 'neg'}">${isIn ? '+' : '-'}${escapeHtml(formatINR(Number(tx.amount) || 0))}</td>
              <td class="num">${isIn ? '+' : '-'}${escapeHtml(formatINR(cashAmt))}</td>
            </tr>`;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Gavran Farm OS — ${escapeHtml(metrics.batch.name)} P&amp;L &amp; Cashflow</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif;
      font-variant-numeric: tabular-nums;
      color: #0F2417;
      background: #F5F8F4;
      line-height: 1.45;
    }
    .sheet {
      max-width: 860px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #D4E0D0;
      border-radius: 12px;
      padding: 24px;
    }
    .toolbar {
      max-width: 860px;
      margin: 0 auto 12px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .btn-print {
      background: #15803D;
      color: #FFFFFF;
      border: none;
      border-radius: 8px;
      padding: 10px 16px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
      border-bottom: 2px solid #14532D;
      padding-bottom: 14px;
      margin-bottom: 18px;
    }
    .brand { font-size: 20px; font-weight: 800; color: #14532D; }
    .sub { font-size: 13px; color: #4E6154; margin-top: 2px; }
    .meta { text-align: right; font-size: 12px; color: #4E6154; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #D4E0D0;
      background: #F8FBF7;
      border-radius: 8px;
      padding: 10px 12px;
    }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #4E6154; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 800; margin-top: 2px; }
    .kpi-sub { font-size: 11px; color: #4E6154; margin-top: 2px; }
    .cols {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 16px;
      margin-bottom: 18px;
    }
    h2 {
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #14532D;
      border-bottom: 1px solid #D4E0D0;
      padding-bottom: 6px;
      margin: 0 0 10px 0;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 7px 8px; border-bottom: 1px solid #E6EFE4; text-align: left; }
    th { font-size: 11px; text-transform: uppercase; color: #4E6154; background: #F5F8F4; }
    .num { text-align: right; font-weight: 600; white-space: nowrap; }
    .total-row td { font-weight: 800; border-top: 2px solid #D4E0D0; border-bottom: none; background: #F8FBF7; }
    .pos { color: #15803D; }
    .neg { color: #DC2626; }
    .muted { color: #4E6154; font-style: italic; }
    .pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }
    .pill-ok { background: #DCFCE7; color: #14532D; }
    .pill-warn { background: #FEE2E2; color: #991B1B; }
    .section { margin-bottom: 18px; }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: 100%; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div style="font-size:13px;color:#4E6154;">Print-ready Financial Statement • ${escapeHtml(REPORT_FILENAME)}</div>
    <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">Gavran Farm OS — Profit &amp; Loss + Cashflow Statement</div>
        <div class="sub">
          Batch: <strong>${escapeHtml(metrics.batch.name)}</strong> • ${escapeHtml(metrics.batch.breed)} • ${escapeHtml(metrics.batch.shed)}
        </div>
      </div>
      <div class="meta">
        <div>Hatch Date: <strong>${escapeHtml(metrics.batch.hatch_date)}</strong></div>
        <div>Age: <strong>Day ${escapeHtml(metrics.ageDays)}</strong> (${escapeHtml(metrics.stage)}) • Status: <strong>${escapeHtml(metrics.batch.status.toUpperCase())}</strong></div>
        <div>Generated: ${escapeHtml(generatedOn)}</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Flock Survival</div>
        <div class="kpi-val">${escapeHtml(metrics.aliveBirds)} / ${escapeHtml(metrics.batch.initial_chicks)}</div>
        <div class="kpi-sub">Mortality: ${escapeHtml(metrics.totalMortality)} (${escapeHtml(metrics.mortalityPct.toFixed(1))}%)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Weight &amp; FCR</div>
        <div class="kpi-val">${escapeHtml(metrics.latestWeightG)}g</div>
        <div class="kpi-sub">Target: ${escapeHtml(metrics.targetWeightG)}g • FCR: ${metrics.fcr > 0 ? escapeHtml(metrics.fcr.toFixed(2)) : '—'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Net P&amp;L</div>
        <div class="kpi-val ${metrics.netProfit >= 0 ? 'pos' : 'neg'}">${escapeHtml(formatINR(metrics.netProfit))}</div>
        <div class="kpi-sub">ROI: ${escapeHtml(metrics.roiPct.toFixed(1))}% • Rev: ${escapeHtml(formatINR(metrics.totalRevenue))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Net Cashflow</div>
        <div class="kpi-val ${netCashflow >= 0 ? 'pos' : 'neg'}">${escapeHtml(formatINR(netCashflow))}</div>
        <div class="kpi-sub">In: ${escapeHtml(formatINR(totalCashInflow))} • Out: ${escapeHtml(formatINR(totalCashOutflow))}</div>
      </div>
    </div>

    <div class="cols">
      <div class="section">
        <h2>Profit &amp; Loss Statement (Accrual)</h2>
        <table>
          <thead><tr><th>Income / Revenue</th><th class="num">Amount</th></tr></thead>
          <tbody>
            ${revenueRows.join('')}
            <tr class="total-row"><td>Total Revenue</td><td class="num pos">${escapeHtml(formatINR(metrics.totalRevenue))}</td></tr>
          </tbody>
        </table>
        <table style="margin-top:10px;">
          <thead><tr><th>Expenses &amp; Chick Cost</th><th class="num">Amount</th></tr></thead>
          <tbody>
            ${expenseRows.join('')}
            <tr class="total-row"><td>Total Expenses</td><td class="num neg">${escapeHtml(formatINR(metrics.totalExpense))}</td></tr>
            <tr class="total-row"><td>Net Profit / (Loss)</td><td class="num ${metrics.netProfit >= 0 ? 'pos' : 'neg'}">${escapeHtml(formatINR(metrics.netProfit))}</td></tr>
          </tbody>
        </table>
      </div>

      <div class="section">
        <h2>Recorded batch payments</h2>
        <p>Includes linked advances. General party settlements and costs without a payment entry are excluded. See the party ledger for current dues.</p>
        <table>
          <thead><tr><th>Cash Movement</th><th class="num">Amount</th></tr></thead>
          <tbody>
            <tr><td>Cash Received from Sales</td><td class="num pos">+${escapeHtml(formatINR(salesCashIn))}</td></tr>
            <tr><td>Credit / Udhar Collections (Payment In)</td><td class="num pos">+${escapeHtml(formatINR(collectionsIn))}</td></tr>
            <tr class="total-row"><td>Total Cash Inflows</td><td class="num pos">${escapeHtml(formatINR(totalCashInflow))}</td></tr>

            <tr><td>Expenses Paid Now</td><td class="num neg">-${escapeHtml(formatINR(expensesCashOut))}</td></tr>
            <tr><td>Supplier Settlements (Payment Out)</td><td class="num neg">-${escapeHtml(formatINR(settlementsOut))}</td></tr>

            <tr class="total-row"><td>Total Cash Outflows</td><td class="num neg">${escapeHtml(formatINR(totalCashOutflow))}</td></tr>
            <tr class="total-row"><td>Net Cashflow</td><td class="num ${netCashflow >= 0 ? 'pos' : 'neg'}">${escapeHtml(formatINR(netCashflow))}</td></tr>
          </tbody>
        </table>
        <table style="margin-top:10px;">
          <thead><tr><th>Account &amp; Credit Split</th><th class="num">Balance</th></tr></thead>
          <tbody>
            <tr><td>Transaction Net — Cash / UPI / Bank</td><td class="num">${escapeHtml(formatINR(accountNet.cash))} / ${escapeHtml(formatINR(accountNet.upi))} / ${escapeHtml(formatINR(accountNet.bank))}</td></tr>
            <tr><td>Sales credit at billing, before collections</td><td class="num">${escapeHtml(formatINR(unpaidReceivables))}</td></tr>
            <tr><td>Expense credit at entry, before settlements</td><td class="num">${escapeHtml(formatINR(unpaidPayables))}</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="section">
      <h2>Unit Economics &amp; Day-85 Forecast (1350g @ ₹340/kg)</h2>
      <table>
        <tbody>
          <tr>
            <td>Current Cost per Alive Bird</td>
            <td class="num">${escapeHtml(formatINRDecimal(econ.costPerBird))}</td>
            <td>Current Break-Even Rate</td>
            <td class="num">${escapeHtml(formatINRDecimal(econ.breakEvenPerKg))} / kg</td>
          </tr>
          <tr>
            <td>Break-Even per Bird</td>
            <td class="num">${escapeHtml(formatINRDecimal(econ.breakEvenPerBird))}</td>
            <td>Chick Cost Share of Expense</td>
            <td class="num">${escapeHtml(econ.chickCostSharePct.toFixed(1))}%</td>
          </tr>
          <tr>
            <td>Projected Day-85 Live Mass</td>
            <td class="num">${escapeHtml(econ.projectedLiveMassKg.toFixed(1))} kg</td>
            <td>Projected Day-85 Revenue</td>
            <td class="num pos">${escapeHtml(formatINR(econ.projectedRevenue))}</td>
          </tr>
          <tr class="total-row">
            <td>Feed &amp; Fodder Logged</td>
            <td class="num">${escapeHtml(metrics.totalFeedKg.toFixed(1))} kg feed + ${escapeHtml(metrics.totalGreenFodderKg.toFixed(1))} kg green</td>
            <td>Projected Day-85 Profit</td>
            <td class="num ${econ.projectedProfit >= 0 ? 'pos' : 'neg'}">${escapeHtml(formatINR(econ.projectedProfit))}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Batch Transaction Ledger (${escapeHtml(batchTx.length)} entries)</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th>Particulars</th>
            <th>Acct</th>
            <th class="num">Billed</th>
            <th class="num">Cashflow</th>
          </tr>
        </thead>
        <tbody>
          ${ledgerRows}
        </tbody>
      </table>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates a print-ready HTML Profit & Loss + Cashflow Statement Blob and
 * triggers a download / opens it (`gavran-pnl-report.html`) across Android, iOS, and Desktop.
 */
export function openPrintableBatchReport(
  metrics: BatchMetrics,
  transactions: Transaction[]
): void {
  const html = buildPrintableBatchReportHtml(metrics, transactions);
  if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  if (typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = url;
    link.download = REPORT_FILENAME;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body?.appendChild(link);
    link.click();
    link.remove();
  }

  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    try {
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      // Ignore popup restrictions; file download has already been triggered above.
    }
  }

  if (typeof setTimeout === 'function') {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

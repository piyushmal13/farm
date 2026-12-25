// Node 22.18+ • node --test tests/accounts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validPayment, computeAccountBalances, computePartyLedgers, computeBatchMetrics,
  formatINR, auditFarmMistakes, heldAdvances, openBills, soldBirds, unpostedCosts
} from '../src/lib/poultry.ts';

const buyer = { id: 'p', name: 'Buyer', opening_balance: 0 };
const batch = { id: 'b', name: 'A', initial_chicks: 20, chick_cost: 200, hatch_date: '2026-12-01' };
const sale = { id: 'invoice', type: 'income', date: '2026-12-02', category: 'Order: live_gavran',
  description: '[birds=8] order', quantity: 15, unit: 'kg', party_id: 'p', batch_id: 'b',
  order_id: 'o', amount: 5250, paid_amount: 5000, account: 'bank' };
const advance = { ...sale, id: 'advance_o', type: 'payment_in', account: 'upi', amount: 150.25, paid_amount: 150.25 };
const receipt = { ...advance, id: 'payment', description: '[bill=invoice] received', amount: 99.75, paid_amount: 99.75 };
const ledger = rows => computePartyLedgers([buyer], rows)[0];

test('credit requires a party, payment cannot exceed bill or have fractional paise', () => {
  assert.ok(validPayment(1,1,''));
  assert.ok(validPayment(1,0,'p'));
  for (const paid of [-1, 1.01, 0.001, NaN, Infinity]) assert.equal(validPayment(1,paid,'p'), false);
  assert.equal(validPayment(1,0,''),false);
  assert.equal(formatINR(1000.25),'₹1,000.25');
});

test('open advances enter cashflow once without creating supplier debt', () => {
  assert.equal(ledger([advance]).balance,0);
  assert.equal(heldAdvances([advance]).length,1);
  assert.equal(computeAccountBalances([advance],[]).upi,150.25);
  const rows = [advance,sale];
  assert.equal(heldAdvances(rows).length,0);
  assert.equal(ledger(rows).balance,99.75);
  assert.equal(openBills(rows,ledger(rows))[0].remaining,99.75);
  rows.push(receipt,{ ...sale, deleted:1 });
  assert.equal(ledger(rows).balance,0);
  assert.deepEqual(computeAccountBalances(rows,[ledger(rows)]),
    {cash:0,upi:250,bank:5000,total:5250,totalPayable:0,totalReceivable:0});
});

test('partial wages and later settlement separate expense and cash', () => {
  const wage = { ...sale,type:'expense',amount:400,paid_amount:125.50,order_id:'' };
  const paid = { ...receipt,type:'payment_out',amount:274.50,paid_amount:274.50,order_id:'' };
  assert.equal(ledger([wage]).balance,-274.5);
  assert.equal(ledger([wage,paid]).balance,0);
  assert.equal(computeAccountBalances([wage,paid],[]).total,-400);
});

test('pieces and weight are distinct and deleted records do not remove birds', () => {
  assert.equal(soldBirds({...sale,description:'legacy'}),0);
  assert.equal(soldBirds({...sale,category:'Bird Sale (Piece)',quantity:3}),3);
  const m = computeBatchMetrics(batch,[{batch_id:'b',mortality:2}],[],[sale,{...sale,deleted:1},advance]);
  assert.equal(m.aliveBirds,10);
  assert.equal(m.totalRevenue,5250);
});

test('posting a batch cost records payment without doubling P&L', () => {
  const cost = {...sale,id:'cost_batch_b',type:'expense',amount:200,paid_amount:100};
  const d = {batches:[batch],health_events:[],transactions:[]};
  assert.equal(unpostedCosts(d).length,1);
  d.transactions.push(cost);
  assert.equal(unpostedCosts(d).length,0);
  assert.equal(computeBatchMetrics(batch,[],[],[cost]).totalExpense,200);
  assert.equal(computeAccountBalances([cost],[]).total,-100);
});

test('review queue flags imported shortages, invalid payments and missing bills', () => {
  const data = {batches:[batch], parties:[], daily_logs:[], staff_attendance:[], health_events:[],
    inventory:[],incubator_batches:[],hydroponic_trays:[],visitor_logs:[],iot_readings:[],
    transactions:[{...sale,paid_amount:6000,description:'legacy'}],
    egg_logs:[{sold_count:2}],orders:[{id:'other',status:'delivered',converted_tx_id:'absent'}]};
  const ids = auditFarmMistakes(data,[computeBatchMetrics(batch,[{batch_id:'b',mortality:22}],[],[])],[]).map(a=>a.id);
  for(const id of ['costs','money_invoice','head_invoice','flock_b','egg_deficit','invoice_other']) assert.ok(ids.includes(id),id);
});

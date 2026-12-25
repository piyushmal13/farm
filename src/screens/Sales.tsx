import { useEffect, useState } from 'react';
import { Check, CheckCircle, ClipboardCheck, Clock, Copy, Megaphone, MessageCircle, PhoneCall, ShoppingBag, Users } from 'lucide-react';
import type { BatchMetrics, Batch, FarmOrder, Language, OrderStatus, Party, PartyLedger, PartyRole, Transaction } from '../types';
import { t } from '../lib/i18n';
import { openBills, roundMoney, validPayment, birdSale, buildSmsUrl, buildWhatsAppUrl, copyTextToClipboard, formatINR, todayISO } from '../lib/poultry';
import { computeCreditAging } from '../lib/economics';
import { MARKETING_TEMPLATES } from '../lib/marketing';
import { buildBatchShareUrl } from '../lib/qr';
import { postEntries, type NewRow, getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card, submitOnce } from '../ui';
import { ActionModal, type ActionModalConfig } from '../components/ActionModal';

const accounts = ['cash', 'upi', 'bank'].map(value => ({ value, label: value.toUpperCase() }));
const method = { key: 'account', label: 'Payment account', defaultValue: 'cash', options: accounts };

export function Sales({
  metrics, eggStock,
  lang,
  initialSub,
  batches,
  parties,
  orders,
  ledgers,
  transactions,
  onRefresh
}: {
  metrics: BatchMetrics[];
  eggStock: number;
  lang: Language;
  initialSub?: string;
  batches: Batch[];
  parties: Party[];
  orders: FarmOrder[];
  ledgers: PartyLedger[];
  transactions: Transaction[];
  onRefresh: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'orders' | 'dispatch' | 'crm'>(
    initialSub === 'crm' ? 'crm' : initialSub === 'dispatch' ? 'dispatch' : 'orders'
  );

  useEffect(() => {
    if (initialSub === 'crm' || initialSub === 'dispatch' || initialSub === 'orders') {
      setSub(initialSub);
    }
  }, [initialSub]);

  const activeBatches = batches.filter(b => !b.deleted && b.status === 'active');
  const [heads, setHeads] = useState('');
  const [advanceAccount, setAdvanceAccount] = useState<Transaction['account']>('cash');
  function enoughBirds(id: string, count: number) {
    return Number.isSafeInteger(count) && count > 0 &&
      count <= (metrics.find(m => m.batch.id === id && m.batch.status === 'active')?.aliveBirds ?? 0);
  }
  const activeParties = parties.filter((p) => !p.deleted);

  // Order Book state
  const [orderPartyId, setOrderPartyId] = useState('');
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custType, setCustType] = useState<FarmOrder['customer_type']>('hotel');
  const [orderItem, setOrderItem] = useState<FarmOrder['item_type']>('live_gavran');
  const [orderQty, setOrderQty] = useState('15');
  const [orderUnit, setOrderUnit] = useState('kg');
  const [orderRate, setOrderRate] = useState('350');
  const [deliveryDate, setDeliveryDate] = useState(todayISO());
  const [deliverySlot, setDeliverySlot] = useState('Morning 7-10 AM');
  const [advancePaid, setAdvancePaid] = useState('0');
  const [orderNote, setOrderNote] = useState('');

  // Quick Direct Sale state
  const [date, setDate] = useState(todayISO());
  const [batchId, setBatchId] = useState(activeBatches[0]?.id || '');
  const [partyId, setPartyId] = useState('');
  const [category, setCategory] = useState('Bird Sale (Live)');
  const [qty, setQty] = useState('25');
  const [unit, setUnit] = useState('kg');
  const [rate, setRate] = useState('340');
  const [paidAmount, setPaidAmount] = useState('');
  const [account, setAccount] = useState<Transaction['account']>('cash');

  // CRM Party state
  const [showNewParty, setShowNewParty] = useState(false);
  const [pName, setPName] = useState('');
  const [pRole, setPRole] = useState<PartyRole>('buyer_hotel');
  const [pPhone, setPPhone] = useState('');
  const [pVillage, setPVillage] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pItems, setPItems] = useState('Desi Murgi + Eggs');
  const [pRate, setPRate] = useState('350');
  const [marketingPartyId, setMarketingPartyId] = useState('');
  const [marketingBatchId, setMarketingBatchId] = useState(() => activeBatches[0]?.id || '');
  const [copiedTplId, setCopiedTplId] = useState<string | null>(null);
  const [modalConfig, setModalConfig] = useState<ActionModalConfig | null>(null);

  function handleSelectOrderParty(id: string) {
    setOrderPartyId(id);
    if (!id) { setCustName(''); setCustPhone(''); }
    const p = activeParties.find((x) => x.id === id);
    if (p) {
      setCustName(p.name);
      setCustPhone(p.phone);
      setCustType(p.role === 'buyer_hotel' ? 'hotel' : p.role === 'buyer_mandi' ? 'mandi' : 'home');
      if (p.regular_rate > 0) setOrderRate(String(p.regular_rate));
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!custName.trim()) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const total = orderTotal;
    const advance = Number(advancePaid);
    if (!(Number(orderQty) > 0 && Number(orderRate) > 0) || !validPayment(total, advance, 'order') ||
        (orderUnit === 'pcs' && !Number.isSafeInteger(Number(orderQty))))
      return alert('Check quantity, rate and advance. Pieces must be whole and advance cannot exceed the bill.');
    const rows: NewRow[] = [];

    // If new hotel/home buyer not in CRM yet, auto-save into CRM too!
    let finalPartyId = orderPartyId;
    if (!finalPartyId) {
      const existing = activeParties.find((p) => custPhone.trim() && p.phone === custPhone.trim() && p.name === custName.trim());
      if (existing) {
        finalPartyId = existing.id;
      } else {
        const newParty: Party = {
          id: `party_${Date.now()}`,
          name: custName.trim(),
          role: custType === 'hotel' ? 'buyer_hotel' : custType === 'mandi' ? 'buyer_mandi' : 'buyer_retail',
          phone: custPhone.trim(),
          village: '',
          address: '',
          preferred_items: orderItem,
          regular_rate: Number(orderRate) || 0,
          credit_limit: 10000,
          opening_balance: 0,
          last_visit_date: todayISO(),
          next_followup_date: '',
          notes: 'Auto-added from Order Book',
          updated_at: now,
          device_id: deviceId,
          deleted: 0
        };
        rows.push(['parties', newParty]);
        finalPartyId = newParty.id;
      }
    }

    const orderId = `ord_${deviceId}_${Date.now()}`;
    rows.push(['orders', {
      id: orderId,
      order_date: todayISO(),
      delivery_date: deliveryDate,
      delivery_slot: deliverySlot,
      party_id: finalPartyId,
      customer_name: custName.trim(),
      customer_phone: custPhone.trim(),
      customer_type: custType,
      item_type: orderItem,
      qty: Number(orderQty) || 0,
      unit: orderUnit,
      rate: Number(orderRate) || 0,
      total_amount: total,
      advance_paid: Number(advancePaid) || 0,
      status: 'pending',
      converted_tx_id: '',
      notes: orderNote.trim(),
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    }]);
    if (advance > 0) rows.push(['transactions', {
      id: 'advance_' + orderId, order_id: orderId, date: todayISO(), type: 'payment_in',
      category: 'Order advance', party_id: finalPartyId, batch_id: '', account: advanceAccount,
      amount: advance, paid_amount: advance, quantity: 0, rate: 0, unit: '',
      description: 'Advance • ' + custName.trim() + ' • ' + orderItem,
      updated_at: now, device_id: deviceId, deleted: 0
    }]);
    await postEntries(rows);

    setCustName('');
    setCustPhone('');
    setOrderPartyId('');
    setAdvancePaid('0');
    setOrderNote('');
    await onRefresh();
  }

  async function updateOrderStatus(ord: FarmOrder, nextStatus: OrderStatus) {
    if (nextStatus === 'delivered' && !ord.converted_tx_id) {
      const bird = birdSale('Order: ' + ord.item_type);
      const pieces = /^(pcs?|pieces?|birds?)$/i.test(ord.unit);
      const deposit = transactions.find(t => !t.deleted && t.id === 'advance_' + ord.id);
      if (transactions.some(t => !t.deleted && t.order_id === ord.id && t.type === 'income'))
        return alert('An invoice already exists. Review the Trade Book.');
      setModalConfig({
        title: `Deliver & Bill: ${ord.customer_name}`,
        subtitle: `Total Bill: ${formatINR(ord.total_amount)} (Advance: ${formatINR(ord.advance_paid)})`,
        confirmLabel: 'Confirm Delivery & Bill',
        fields: [
          method,
          ...(!deposit && ord.advance_paid > 0 ? [{ ...method, key: 'legacy', label: 'Confirm original advance account', defaultValue: '',
            options: [{ value: '', label: 'Select original account' }, ...accounts] }] : []),
          { key: 'batch', label: 'Source batch', defaultValue: '', options: [
            { value: '', label: bird ? 'Select batch' : 'General' },
            ...activeBatches.map(b => ({ value: b.id, label: b.name }))
          ] },
          ...(bird && !pieces ? [{ key: 'heads', label: 'Birds sold (headcount)', type: 'number' as const }] : []),
          { key: 'reference', label: 'Payment reference / handled by' },
          {
            key: 'paid',
            label: 'Received on delivery (₹)',
            type: 'number',
            defaultValue: String(roundMoney(Math.max(0, ord.total_amount - ord.advance_paid)))
          }
        ],
        onConfirm: async (vals) => {
          const deviceId = await getDeviceId();
          const now = new Date().toISOString();
          const count = pieces ? Number(ord.qty) : Number(vals.heads);
          if (bird && !enoughBirds(vals.batch, count)) throw Error('Select a batch with enough birds and enter a whole count.');
          if (ord.item_type === 'desi_eggs' && (!Number.isSafeInteger(ord.qty) || ord.qty <= 0 || ord.qty > eggStock))
            throw Error('Check egg quantity and stock.');
          const receipt = Number(vals.paid);
          const advance = Number(ord.advance_paid);
          if (!vals.paid || receipt < 0 || receipt !== roundMoney(receipt) ||
              !validPayment(ord.total_amount, roundMoney(receipt + advance), ord.party_id) ||
              (deposit && (deposit.amount !== advance || deposit.party_id !== ord.party_id)))
            throw Error('Check advance, buyer and amount received. Credit requires a saved buyer.');
          // Legacy orders did not record a separate advance.
          if (advance < 0 || advance !== roundMoney(advance) || (!deposit && advance > 0 && !vals.legacy))
            throw Error('Verify the original advance amount and account.');
          const paid = receipt;
          const txId = 'tx_ord_' + ord.id;
          const rows: NewRow[] = [['transactions', {
            id: txId,
            date: todayISO(),
            type: 'income',
            category: `Order: ${ord.item_type}`,
            batch_id: vals.batch,
            party_id: ord.party_id,
            order_id: ord.id,
            account: vals.account as Transaction['account'],
            amount: ord.total_amount,
            paid_amount: paid,
            quantity: ord.qty,
            unit: ord.unit,
            rate: ord.rate,
            description: (bird ? `[birds=${count}] ` : '') + `Order #${ord.id.slice(-4)} (${ord.customer_name}) ${vals.reference}`,
            updated_at: now,
            device_id: deviceId,
            deleted: 0
          }]];
          if (!deposit && advance > 0) rows.push(['transactions', {
            id: 'advance_' + ord.id, order_id: ord.id, date: ord.order_date, type: 'payment_in',
            category: 'Order advance', party_id: ord.party_id, batch_id: '', account: vals.legacy as Transaction['account'],
            amount: advance, paid_amount: advance, quantity: 0, rate: 0, unit: '',
            description: 'Prior advance • ' + ord.customer_name, updated_at: now, device_id: deviceId, deleted: 0
          }]);
          if (ord.item_type === 'desi_eggs') {
            rows.push(['egg_logs', {
              id: 'egg_ord_' + ord.id,
              date: todayISO(),
              batch_id: vals.batch,
              shed: activeBatches.find(b => b.id === vals.batch)?.shed || '',
              laid_count: 0,
              cracked_count: 0,
              sold_count: Math.round(ord.qty),
              home_use_count: 0,
              incubator_set_count: 0,
              notes: `Sold via Order to ${ord.customer_name}`,
              updated_at: now,
              device_id: deviceId,
              deleted: 0
            }]);
          }
          await postEntries(rows, {
            ...ord,
            status: 'delivered',
            converted_tx_id: txId,
            device_id: deviceId
          });
          await onRefresh();
        }
      });
      return;
    }

    const deviceId = await getDeviceId();
    await postEntries([], {
      ...ord,
      status: nextStatus,
      device_id: deviceId
    });
    await onRefresh();
  }

  const totalAmount = roundMoney(Number(qty) * Number(rate));

  async function handleRecordSale(e: React.FormEvent) {
    e.preventDefault();
    const bird = birdSale(category);
    const count = unit === 'pcs' ? Number(qty) : Number(heads);
    if (bird && !enoughBirds(batchId, count)) return alert('Select a batch with enough birds and enter a whole count.');
    if (category.includes('Egg') && (!Number.isSafeInteger(count) || count > eggStock))
      return alert('Check egg count. Available: ' + eggStock);
    const deviceId = await getDeviceId();
    const paid = paidAmount === '' ? totalAmount : Number(paidAmount) || 0;
    if (!date || Number(qty) <= 0 || Number(rate) <= 0 || !validPayment(totalAmount, paid, partyId))
      return alert('Check date, quantity and payment. Select a buyer for credit.');
    const now = new Date().toISOString();
    const rows: NewRow[] = [['transactions', {
      id: `tx_${deviceId}_${Date.now()}`,
      date,
      type: 'income',
      category,
      batch_id: batchId,
      party_id: partyId,
      order_id: '',
      account,
      amount: totalAmount,
      paid_amount: paid,
      quantity: Number(qty) || 0,
      unit,
      rate: Number(rate) || 0,
      description: (bird ? `[birds=${count}] ` : '') + `${category}: ${qty} ${unit} @ ₹${rate}`,
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    }]];
    if (category.includes('Egg')) {
      rows.push(['egg_logs', {
        id: `egg_sale_${Date.now()}`,
        date,
        batch_id: batchId,
        shed: activeBatches.find(b => b.id === batchId)?.shed || '',
        laid_count: 0,
        cracked_count: 0,
        sold_count: Math.round(Number(qty) || 0),
        home_use_count: 0,
        incubator_set_count: 0,
        notes: 'Direct egg sale',
        updated_at: now,
        device_id: deviceId,
        deleted: 0
      }]);
    }
    await postEntries(rows);
    setHeads('');
    setPaidAmount('');
    await onRefresh();
  }

  async function handleAddParty(e: React.FormEvent) {
    e.preventDefault();
    if (!pName.trim()) return;
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    const party: Party = {
      id: `party_${Date.now()}`,
      name: pName.trim(),
      role: pRole,
      phone: pPhone.trim(),
      village: pVillage.trim(),
      address: pAddress.trim(),
      preferred_items: pItems.trim(),
      regular_rate: Number(pRate) || 0,
      credit_limit: 15000,
      opening_balance: 0,
      last_visit_date: todayISO(),
      next_followup_date: '',
      notes: '',
      updated_at: now,
      device_id: deviceId,
      deleted: 0
    };
    await putRecord('parties', party);
    setPartyId(party.id);
    setPName('');
    setPPhone('');
    setPVillage('');
    setPAddress('');
    setShowNewParty(false);
    await onRefresh();
  }

  function settlePayment(ledger: PartyLedger) {
    const bills = openBills(transactions, ledger);
    setModalConfig({
      title: `Khata Settlement: ${ledger.party.name}`,
      subtitle: `Current pending: ${formatINR(Math.abs(ledger.balance))} (${ledger.balance > 0 ? 'Receivable' : 'Payable'})`,
      confirmLabel: 'Save Settlement',
      fields: [
        method,
        { key: 'bill', label: 'Apply to bill (excludes unallocated payments)', defaultValue: '', options: [
          { value: '', label: 'General party balance' },
          ...bills.map(({bill, remaining}) => ({ value: bill.id, label: [bill.date, bill.category, bill.id.slice(-6), formatINR(remaining)].join(' • ') }))
        ] },
        { key: 'reference', label: 'Purpose / handled by' },
        {
          key: 'amt',
          label: `${ledger.balance > 0 ? 'Received from' : 'Paid to'} party (₹)`,
          type: 'number',
          defaultValue: String(Math.abs(ledger.balance))
        }
      ],
      onConfirm: async (vals) => {
        const amt = Number(vals.amt) || 0;
        const entry = bills.find(b => b.bill.id === vals.bill);
        if (vals.bill && (!entry || amt > entry.remaining)) throw Error('Amount exceeds the selected bill.');
        if (!validPayment(Math.abs(ledger.balance), amt, ledger.party.id) || amt <= 0)
          throw Error('Enter a positive amount within the outstanding balance.');
        const deviceId = await getDeviceId();
        await postEntries([['transactions', {
          id: `tx_${deviceId}_${Date.now()}`,
          date: todayISO(),
          type: ledger.balance > 0 ? 'payment_in' : 'payment_out',
          category: 'Khata Settlement',
          batch_id: entry?.bill.batch_id || '',
          party_id: ledger.party.id,
          order_id: entry?.bill.order_id || '',
          account: vals.account as Transaction['account'],
          amount: amt,
          paid_amount: amt,
          quantity: 0,
          unit: '',
          rate: 0,
          description: (entry ? `[bill=${entry.bill.id}] ` : '') + `Khata settlement: ${ledger.party.name} • ${vals.reference}`,
          updated_at: new Date().toISOString(),
          device_id: deviceId,
          deleted: 0
        }]]);
        await onRefresh();
      }
    });
  }

  const orderTotal = roundMoney(Number(orderQty) * Number(orderRate));
  const sortedOrders = orders
    .filter((o) => !o.deleted)
    .sort((a, b) => {
      if (a.status === 'delivered' && b.status !== 'delivered') return 1;
      if (a.status !== 'delivered' && b.status === 'delivered') return -1;
      return a.delivery_date.localeCompare(b.delivery_date);
    });
  const creditAging = computeCreditAging(ledgers, transactions);
  const overdueByPartyName = new Map(creditAging.overdueParties.map((p) => [p.name, p]));
  const selectedMarketingParty = activeParties.find((p) => p.id === marketingPartyId);
  const selectedMarketingBatch =
    activeBatches.find((b) => b.id === marketingBatchId) || activeBatches[0];
  const farmPhone =
    typeof window !== 'undefined' ? localStorage.getItem('gavran_farm_phone') || '' : '';

  return (
    <div className="list-stack" style={{ gap: 13 }}>
      <div className="subtabs">
        <button className={`subtab-btn ${sub === 'orders' ? 'active' : ''}`} onClick={() => setSub('orders')}>
          {lang === 'hi' ? `ऑर्डर (${sortedOrders.filter((o) => o.status !== 'delivered').length})` : `Orders (${sortedOrders.filter((o) => o.status !== 'delivered').length})`}
        </button>
        <button className={`subtab-btn ${sub === 'dispatch' ? 'active' : ''}`} onClick={() => setSub('dispatch')}>
          {lang === 'hi' ? 'तुरंत बिक्री' : 'Direct Sale'}
        </button>
        <button className={`subtab-btn ${sub === 'crm' ? 'active' : ''}`} onClick={() => setSub('crm')}>
          {lang === 'hi' ? 'होटल CRM / खाता' : 'CRM & Khata'}
        </button>
      </div>

      {sub === 'orders' && (
        <Card
          title={
            <>
              <ClipboardCheck size={18} color="var(--primary)" />
              {t('orderBookTitle', lang)}
            </>
          }
          right={<Badge tone="ok">{formatINR(orderTotal)}</Badge>}
        >
          <form onSubmit={submitOnce(handleCreateOrder)} className="form-grid" style={{ marginBottom: 14 }}>
            <div className="field form-full">
              <label>Saved Hotel / Buyer (or type new below)</label>
              <select value={orderPartyId} onChange={(e) => handleSelectOrderParty(e.target.value)}>
                <option value="">-- New Walk-in / Hotel / Home Order --</option>
                {activeParties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                ))}
              </select>
            </div>
            <div className="field"><label>Hotel / Customer Name *</label><input readOnly={!!orderPartyId} value={custName} onChange={(e) => setCustName(e.target.value)} required placeholder="e.g. Sai Hotel / Sharma Ji" /></div>
            <div className="field"><label>Mobile / WhatsApp (Auto-saves to CRM)</label><input readOnly={!!orderPartyId} value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="10-digit mobile" /></div>
            <div className="field"><label>Customer Type</label>
              <select value={custType} onChange={(e) => setCustType(e.target.value as FarmOrder['customer_type'])}>
                <option value="hotel">Hotel / Restaurant / Dhaba</option>
                <option value="home">Home / Retail Customer</option>
                <option value="shop">Chicken Shop</option>
                <option value="mandi">Mandi Trader</option>
              </select>
            </div>
            <div className="field"><label>Product</label>
              <select value={orderItem} onChange={(e) => {
                setOrderItem(e.target.value as FarmOrder['item_type']);
                setOrderUnit(e.target.value === 'desi_eggs' ? 'pcs' : e.target.value === 'manure' ? 'bag' : 'kg');
              }}>
                <option value="live_gavran">Live Desi Gavran (kg)</option>
                <option value="dressed_gavran">Cleaned / Dressed Gavran (kg)</option>
                <option value="desi_eggs">Desi Eggs (pcs)</option>
                <option value="kadaknath">Kadaknath (kg/pcs)</option>
                <option value="hydroponic_fodder">Hydroponic Green Fodder (kg)</option>
                <option value="manure">Organic Manure / Khad (bag)</option>
              </select>
            </div>
            <div className="field"><label>Qty &amp; Unit</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input type="number" step="0.01" value={orderQty} onChange={(e) => setOrderQty(e.target.value)} />
                <input readOnly={orderItem !== "kadaknath"} value={orderUnit} onChange={(e) => setOrderUnit(e.target.value)} style={{ width: 65 }} />
              </div>
            </div>
            <div className="field"><label>Rate (₹) &amp; Advance (₹)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input type="number" step="0.01" value={orderRate} onChange={(e) => setOrderRate(e.target.value)} placeholder="Rate" />
                <input type="number" step="0.01" value={advancePaid} onChange={(e) => setAdvancePaid(e.target.value)} placeholder="Adv" />
              </div>
            </div>
            <div className="field"><label>Advance account</label><select value={advanceAccount} onChange={e => setAdvanceAccount(e.target.value as Transaction['account'])}>
              {accounts.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select></div>
            <div className="field"><label>Delivery Date</label><input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} /></div>
            <div className="field"><label>Slot / Notes</label><input value={deliverySlot} onChange={(e) => setDeliverySlot(e.target.value)} /></div>
            <div className="form-full">
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                + Confirm Order ({formatINR(orderTotal)})
              </button>
            </div>
          </form>

          <div className="list-stack">
            {sortedOrders.map((ord) => {
              const waText = `Namaste ${ord.customer_name} ji! Your Gavran Farm order confirmed: ${ord.qty} ${ord.unit} ${ord.item_type} @ ₹${ord.rate} = ${formatINR(ord.total_amount)}. Delivery: ${ord.delivery_date} (${ord.delivery_slot}).`;
              return (
                <div key={ord.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800 }}>{ord.customer_name} ({ord.customer_type})</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                        {ord.qty} {ord.unit} {ord.item_type} • {formatINR(ord.total_amount)} • Due: {ord.delivery_date} ({ord.delivery_slot})
                      </div>
                    </div>
                    <Badge tone={ord.status === 'delivered' ? 'ok' : ord.status === 'out_for_delivery' ? 'info' : 'warn'}>
                      {ord.status}
                    </Badge>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {ord.status === 'pending' && (
                      <button className="btn btn-secondary btn-sm" onClick={() => updateOrderStatus(ord, 'packed')}>Pack</button>
                    )}
                    {(ord.status === 'pending' || ord.status === 'packed') && (
                      <button className="btn btn-secondary btn-sm" onClick={() => updateOrderStatus(ord, 'out_for_delivery')}>Dispatch</button>
                    )}
                    {ord.status !== 'delivered' && ord.status !== 'cancelled' && (
                      <button className="btn btn-primary btn-sm" onClick={() => updateOrderStatus(ord, 'delivered')}>
                        <CheckCircle size={13} /> Deliver &amp; Bill
                      </button>
                    )}
                    {ord.customer_phone && (
                      <>
                        <a href={`tel:${ord.customer_phone}`} className="btn btn-secondary btn-sm"><PhoneCall size={13} /></a>
                        <a href={buildWhatsAppUrl(ord.customer_phone, waText)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
                          <MessageCircle size={13} /> WhatsApp
                        </a>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {sub === 'dispatch' && (
        <Card
          title={
            <>
              <ShoppingBag size={18} color="var(--primary)" />
              {t('recordSale', lang)}
            </>
          }
          right={<Badge tone="ok">{formatINR(totalAmount)}</Badge>}
        >
          <form onSubmit={submitOnce(handleRecordSale)} className="form-grid">
            <div className="field"><label>Item</label>
              <select value={category} onChange={(e) => {
                setCategory(e.target.value);
                setUnit(/Egg|Piece/.test(e.target.value) ? 'pcs' : e.target.value.includes('Khad') ? 'bag' : 'kg');
              }}>
                <option value="Bird Sale (Live)">Desi Birds (Live kg)</option>
                <option value="Bird Sale (Piece)">Desi Birds (Per Piece)</option>
                <option value="Desi Egg Sale">Desi Eggs (pcs)</option>
                <option value="Manure (Khad) Sale">Manure / Khad</option>
                <option value="Hydroponic Sale">Hydroponic Fodder</option>
              </select>
            </div>
            <div className="field"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="field"><label>Batch</label>
              <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                <option value="">General</option>
                {activeBatches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="field"><label>Buyer</label>
              <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
                <option value="">Cash Walk-in</option>
                {activeParties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="field"><label>Qty &amp; Unit</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input type="number" step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} />
                <input readOnly value={unit} onChange={(e) => setUnit(e.target.value)} style={{ width: 68 }} />
              </div>
            </div>
            <div className="field"><label>Rate (₹)</label><input type="number" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
            {category === 'Bird Sale (Live)' && <div className="field"><label>Birds sold (headcount)</label>
              <input required type="number" min="1" value={heads} onChange={e => setHeads(e.target.value)} /></div>}
            <div className="field"><label>Received Now (₹)</label><input type="number" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} placeholder={`Full: ${totalAmount}`} /></div>
            <div className="field"><label>Account</label>
              <select value={account} onChange={(e) => setAccount(e.target.value as Transaction['account'])}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank">Bank</option>
              </select>
            </div>
            <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save Direct Sale ({formatINR(totalAmount)})</button></div>
          </form>
        </Card>
      )}

      {sub === 'crm' && (
        <>
          <Card
            title={
              <>
                <Users size={18} color="var(--primary)" />
                {t('partyKhata', lang)}
              </>
            }
            right={
              <button className="btn btn-primary btn-sm" onClick={() => setShowNewParty(!showNewParty)}>
                {t('addParty', lang)}
              </button>
            }
          >
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 10,
                background: 'var(--bg)',
                marginBottom: 12
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Clock size={14} color="var(--primary)" />
                  Credit Aging (Udhar Receivables)
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                  0-7d / 8-30d / 30d+
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                <div className="kpi-box" style={{ padding: 9 }}>
                  <div className="kpi-label">0–7d</div>
                  <div className="kpi-value" style={{ fontSize: '1.02rem', color: 'var(--primary)' }}>
                    {formatINR(creditAging.bucket0to7)}
                  </div>
                </div>
                <div className="kpi-box" style={{ padding: 9 }}>
                  <div className="kpi-label">8–30d</div>
                  <div className="kpi-value" style={{ fontSize: '1.02rem', color: 'var(--accent)' }}>
                    {formatINR(creditAging.bucket8to30)}
                  </div>
                </div>
                <div className="kpi-box" style={{ padding: 9 }}>
                  <div className="kpi-label">30d+</div>
                  <div className="kpi-value" style={{ fontSize: '1.02rem', color: 'var(--danger)' }}>
                    {formatINR(creditAging.bucket30plus)}
                  </div>
                </div>
              </div>
            </div>

            {showNewParty && (
              <form onSubmit={submitOnce(handleAddParty)} className="form-grid" style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
                <div className="field"><label>Hotel / Buyer Name *</label><input value={pName} onChange={(e) => setPName(e.target.value)} required /></div>
                <div className="field"><label>Role</label>
                  <select value={pRole} onChange={(e) => setPRole(e.target.value as PartyRole)}>
                    <option value="buyer_hotel">Hotel / Restaurant / Dhaba</option>
                    <option value="buyer_retail">Retail / Home Customer</option>
                    <option value="buyer_mandi">Mandi / Wholesale Trader</option>
                    <option value="supplier">Feed / Med Supplier</option>
                    <option value="hatchery">Hatchery</option>
                    <option value="worker">Worker / Staff</option>
                  </select>
                </div>
                <div className="field"><label>Phone / WhatsApp</label><input value={pPhone} onChange={(e) => setPPhone(e.target.value)} placeholder="10-digit" /></div>
                <div className="field"><label>Regular Rate (₹/kg)</label><input type="number" value={pRate} onChange={(e) => setPRate(e.target.value)} /></div>
                <div className="field"><label>Area / Village</label><input value={pVillage} onChange={(e) => setPVillage(e.target.value)} /></div>
                <div className="field"><label>Preferred Items</label><input value={pItems} onChange={(e) => setPItems(e.target.value)} /></div>
                <div className="field form-full"><label>Full Shop / Hotel Address</label><input value={pAddress} onChange={(e) => setPAddress(e.target.value)} /></div>
                <div className="form-full"><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save to CRM</button></div>
              </form>
            )}

            <div className="list-stack">
              {ledgers.map((l) => {
                const overdue = overdueByPartyName.get(l.party.name);
                const reminder = `Namaste ${l.party.name} ji, Gavran Farm ka pending Udhar hisab: ${formatINR(l.balance)}. Kripya payment bhej dein.`;
                return (
                  <div key={l.party.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 800 }}>{l.party.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                          {l.party.role} • {l.party.village || 'Local'} {l.party.regular_rate > 0 ? `• Rate ₹${l.party.regular_rate}` : ''}
                        </div>
                        {l.party.preferred_items && (
                          <div style={{ fontSize: '0.73rem', color: 'var(--muted)' }}>Prefers: {l.party.preferred_items}</div>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <Badge tone={l.balance > 0 ? 'warn' : l.balance < 0 ? 'danger' : 'ok'}>
                          {l.balance > 0 ? `Lena: ${formatINR(l.balance)}` : l.balance < 0 ? `Dena: ${formatINR(Math.abs(l.balance))}` : 'Settled'}
                        </Badge>
                        {l.balance > 0 && overdue && (
                          <Badge tone={overdue.daysOld > 30 ? 'danger' : overdue.daysOld > 7 ? 'warn' : 'info'}>
                            {overdue.daysOld}d due
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      {l.balance !== 0 && (
                        <button className="btn btn-primary btn-sm" onClick={() => settlePayment(l)}>Settle / Jama</button>
                      )}
                      {l.party.phone && (
                        <>
                          <a href={`tel:${l.party.phone}`} className="btn btn-secondary btn-sm"><PhoneCall size={13} /> Call</a>
                          <a href={buildWhatsAppUrl(l.party.phone, l.balance > 0 ? reminder : `Namaste ${l.party.name} ji, fresh Desi Gavran Murgi & Eggs available today!`)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
                            <MessageCircle size={13} /> WhatsApp
                          </a>
                          {l.balance > 0 && <a href={buildSmsUrl(l.party.phone, reminder)} className="btn btn-secondary btn-sm">SMS</a>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card
            title={
              <>
                <Megaphone size={18} color="var(--primary)" />
                WhatsApp Hotel &amp; Retail Pitch Templates
              </>
            }
            right={<Badge tone="ok">{MARKETING_TEMPLATES.length} Ready</Badge>}
          >
            <div className="list-stack" style={{ gap: 10 }}>
              <div className="form-grid">
                <div className="field">
                  <label>Send To (Optional Buyer)</label>
                  <select value={marketingPartyId} onChange={(e) => setMarketingPartyId(e.target.value)}>
                    <option value="">Pick Contact inside WhatsApp</option>
                    {activeParties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.phone ? `(${p.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Attach Batch QR Trace Link</label>
                  <select value={marketingBatchId} onChange={(e) => setMarketingBatchId(e.target.value)}>
                    {activeBatches.length === 0 ? (
                      <option value="">No active batch yet</option>
                    ) : (
                      activeBatches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {MARKETING_TEMPLATES.map((tpl) => {
                const traceUrl = selectedMarketingBatch
                  ? buildBatchShareUrl(selectedMarketingBatch.id)
                  : 'Available on request';
                let formattedMessage = tpl.messageTemplate.replace(/\{\{batchTraceUrl\}\}/g, traceUrl);
                if (selectedMarketingParty?.name) {
                  formattedMessage = formattedMessage.replace(
                    /\[(Hotel \/ Dhaba Name|Resident \/ Society Name|Customer Name|Farmer \/ Dairy Name)\]/g,
                    selectedMarketingParty.name
                  );
                }
                if (selectedMarketingParty && selectedMarketingParty.regular_rate > 0) {
                  formattedMessage = formattedMessage.replace(/\[Rate\]/g, String(selectedMarketingParty.regular_rate));
                }
                if (farmPhone) {
                  formattedMessage = formattedMessage.replace(/\[Farm Phone\]/g, farmPhone);
                }
                const targetPhone = selectedMarketingParty?.phone || '';

                return (
                  <div key={tpl.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{tpl.title}</div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--muted)' }}>{tpl.audience}</div>
                      </div>
                    </div>
                    <pre
                      style={{
                        margin: '6px 0',
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg)',
                        border: '1px solid var(--border)',
                        fontFamily: 'inherit',
                        fontSize: '0.75rem',
                        color: 'var(--text)',
                        whiteSpace: 'pre-wrap',
                        maxHeight: 120,
                        overflowY: 'auto'
                      }}
                    >
                      {formattedMessage}
                    </pre>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <a
                        href={buildWhatsAppUrl(targetPhone, formattedMessage)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-whatsapp btn-sm"
                        style={{ flex: 1 }}
                      >
                        <MessageCircle size={14} />
                        1-Tap Send WhatsApp
                      </a>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={async () => {
                          const ok = await copyTextToClipboard(formattedMessage);
                          if (ok) {
                            setCopiedTplId(tpl.id);
                            setTimeout(() => setCopiedTplId(null), 2000);
                          }
                        }}
                      >
                        {copiedTplId === tpl.id ? <Check size={14} /> : <Copy size={14} />}
                        {copiedTplId === tpl.id ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                  </div>
                );
              })}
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

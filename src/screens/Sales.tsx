import { useState } from 'react';
import { MessageCircle, ShoppingBag, Users } from 'lucide-react';
import type { Batch, Language, Party, PartyLedger, Transaction } from '../types';
import { t } from '../lib/i18n';
import { buildSmsUrl, buildWhatsAppUrl, formatINR, todayISO } from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card } from '../ui';

export function Sales({
  lang,
  batches,
  parties,
  ledgers,
  onRefresh
}: {
  lang: Language;
  batches: Batch[];
  parties: Party[];
  ledgers: PartyLedger[];
  onRefresh: () => Promise<void>;
}) {
  const activeBatches = batches.filter((b) => !b.deleted);
  const [date, setDate] = useState(todayISO());
  const [batchId, setBatchId] = useState(activeBatches[0]?.id || '');
  const [partyId, setPartyId] = useState(parties[0]?.id || '');
  const [category, setCategory] = useState('Bird Sale (Live)');
  const [qty, setQty] = useState('25');
  const [unit, setUnit] = useState('kg');
  const [rate, setRate] = useState('320');
  const [paidAmount, setPaidAmount] = useState('');
  const [account, setAccount] = useState<Transaction['account']>('cash');

  const [showNewParty, setShowNewParty] = useState(false);
  const [pName, setPName] = useState('');
  const [pRole, setPRole] = useState<Party['role']>('buyer');
  const [pPhone, setPPhone] = useState('');
  const [pVillage, setPVillage] = useState('');

  const totalAmount = (Number(qty) || 0) * (Number(rate) || 0);

  async function handleRecordSale(e: React.FormEvent) {
    e.preventDefault();
    if (totalAmount <= 0) return;
    const deviceId = await getDeviceId();
    const paid = paidAmount === '' ? totalAmount : Number(paidAmount) || 0;
    await putRecord('transactions', {
      id: `tx_${Date.now()}`,
      date,
      type: 'income',
      category,
      batch_id: batchId,
      party_id: partyId,
      account,
      amount: totalAmount,
      paid_amount: paid,
      quantity: Number(qty) || 0,
      unit,
      rate: Number(rate) || 0,
      description: `${category}: ${qty} ${unit} @ ₹${rate}`,
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    });
    setPaidAmount('');
    await onRefresh();
  }

  async function handleAddParty(e: React.FormEvent) {
    e.preventDefault();
    if (!pName.trim()) return;
    const deviceId = await getDeviceId();
    const party: Party = {
      id: `party_${Date.now()}`,
      name: pName.trim(),
      role: pRole,
      phone: pPhone.trim(),
      village: pVillage.trim(),
      opening_balance: 0,
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    };
    await putRecord('parties', party);
    setPartyId(party.id);
    setPName('');
    setPPhone('');
    setPVillage('');
    setShowNewParty(false);
    await onRefresh();
  }

  async function settlePayment(ledger: PartyLedger) {
    const amtStr = window.prompt(
      `Enter payment ${ledger.balance > 0 ? 'received from' : 'paid to'} ${ledger.party.name} (₹):`,
      String(Math.abs(Math.round(ledger.balance)))
    );
    if (!amtStr) return;
    const amt = Number(amtStr) || 0;
    if (amt <= 0) return;
    const deviceId = await getDeviceId();
    await putRecord('transactions', {
      id: `tx_${Date.now()}`,
      date: todayISO(),
      type: ledger.balance > 0 ? 'payment_in' : 'payment_out',
      category: 'Khata Settlement',
      batch_id: '',
      party_id: ledger.party.id,
      account: 'cash',
      amount: amt,
      paid_amount: amt,
      quantity: 0,
      unit: '',
      rate: 0,
      description: `Khata settlement: ${ledger.party.name}`,
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    });
    await onRefresh();
  }

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <Card
        title={
          <>
            <ShoppingBag size={18} color="var(--primary)" />
            {t('recordSale', lang)}
          </>
        }
        right={<Badge tone="ok">{formatINR(totalAmount)}</Badge>}
      >
        <form onSubmit={handleRecordSale} className="form-grid">
          <div className="field">
            <label>Item / बिक्री</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Bird Sale (Live)">Desi Birds (Live kg)</option>
              <option value="Bird Sale (Piece)">Desi Birds (Per Piece)</option>
              <option value="Desi Egg Sale">Desi Eggs</option>
              <option value="Manure (Khad) Sale">Manure / Khad</option>
            </select>
          </div>
          <div className="field">
            <label>Date / तारीख</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field">
            <label>Batch / बैच</label>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">General</option>
              {activeBatches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Buyer / खरीदार</label>
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="">Cash Walk-in</option>
              {parties.filter((p) => !p.deleted).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Qty & Unit</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="number" step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} />
              <input value={unit} onChange={(e) => setUnit(e.target.value)} style={{ width: 68 }} />
            </div>
          </div>
          <div className="field">
            <label>Rate (₹)</label>
            <input type="number" step="0.5" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <div className="field">
            <label>Received Now (₹) / प्राप्त नकद</label>
            <input
              type="number"
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
              placeholder={`Full: ${totalAmount}`}
            />
          </div>
          <div className="field">
            <label>Account</label>
            <select value={account} onChange={(e) => setAccount(e.target.value as Transaction['account'])}>
              <option value="cash">Cash / नकद</option>
              <option value="upi">UPI / PhonePe / GPay</option>
              <option value="bank">Bank</option>
            </select>
          </div>
          <div className="form-full">
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Save Sale ({formatINR(totalAmount)})
            </button>
          </div>
        </form>
      </Card>

      <Card
        title={
          <>
            <Users size={18} color="var(--primary)" />
            {t('partyKhata', lang)}
          </>
        }
        right={
          <button className="btn btn-secondary btn-sm" onClick={() => setShowNewParty(!showNewParty)}>
            {t('addParty', lang)}
          </button>
        }
      >
        {showNewParty && (
          <form onSubmit={handleAddParty} className="form-grid" style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
            <div className="field">
              <label>Name / नाम</label>
              <input value={pName} onChange={(e) => setPName(e.target.value)} required />
            </div>
            <div className="field">
              <label>Role / प्रकार</label>
              <select value={pRole} onChange={(e) => setPRole(e.target.value as Party['role'])}>
                <option value="buyer">Buyer / खरीदार</option>
                <option value="supplier">Feed/Med Supplier</option>
                <option value="hatchery">Hatchery</option>
                <option value="worker">Worker / स्टाफ</option>
              </select>
            </div>
            <div className="field">
              <label>Phone / मोबाइल</label>
              <input value={pPhone} onChange={(e) => setPPhone(e.target.value)} placeholder="10-digit number" />
            </div>
            <div className="field">
              <label>Village / Mandi</label>
              <input value={pVillage} onChange={(e) => setPVillage(e.target.value)} />
            </div>
            <div className="form-full">
              <button type="submit" className="btn btn-primary">Save Party</button>
            </div>
          </form>
        )}

        <div className="list-stack">
          {ledgers.map((l) => {
            const reminder = `Namaste ${l.party.name} ji, Gavran Farm ka pending Udhar hisab: ${formatINR(l.balance)}. Kripya payment bhej dein. Dhanyawad!`;
            return (
              <div key={l.party.id} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{l.party.name}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                      {l.party.role} • {l.party.village || 'Local'} {l.party.phone ? `• ${l.party.phone}` : ''}
                    </div>
                  </div>
                  <Badge tone={l.balance > 0 ? 'warn' : l.balance < 0 ? 'danger' : 'ok'}>
                    {l.balance > 0
                      ? `Lena: ${formatINR(l.balance)}`
                      : l.balance < 0
                        ? `Dena: ${formatINR(Math.abs(l.balance))}`
                        : 'Settled'}
                  </Badge>
                </div>
                {l.balance !== 0 && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => settlePayment(l)}>
                      Settle / Jama
                    </button>
                    {l.balance > 0 && (
                      <>
                        <a href={buildWhatsAppUrl(l.party.phone, reminder)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
                          <MessageCircle size={14} /> WhatsApp
                        </a>
                        <a href={buildSmsUrl(l.party.phone, reminder)} className="btn btn-secondary btn-sm">
                          SMS
                        </a>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

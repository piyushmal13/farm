import { useState } from 'react';
import { X } from 'lucide-react';
import type { Batch, InventoryItem, Language, MortalityCause, Party, Transaction } from '../types';
import { MORTALITY_CAUSES, formatINR, todayISO } from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';

export type QuickActionKind = 'dead' | 'eggs' | 'feed_cost' | 'sell' | null;

export function QuickActionSheet({
  kind,
  lang,
  batches,
  parties,
  inventory,
  initialCount,
  onClose,
  onSaved
}: {
  kind: QuickActionKind;
  lang: Language;
  batches: Batch[];
  parties: Party[];
  inventory: InventoryItem[];
  initialCount?: number | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const activeBatches = batches.filter((b) => !b.deleted);
  const [batchId, setBatchId] = useState(activeBatches[0]?.id || '');
  const prefillStr = initialCount && initialCount > 0 ? String(initialCount) : '';

  // Dead state
  const [deadCount, setDeadCount] = useState(kind === 'dead' && prefillStr ? prefillStr : '1');
  const [deadCause, setDeadCause] = useState<MortalityCause>('unknown');

  // Eggs state
  const [eggsLaid, setEggsLaid] = useState(kind === 'eggs' && prefillStr ? prefillStr : '');
  const [eggsCracked, setEggsCracked] = useState('0');
  const [eggsSold, setEggsSold] = useState('0');
  const [eggRate, setEggRate] = useState('12');

  // Feed / Investment state
  const [feedMode, setFeedMode] = useState<'feed_used' | 'invest'>(
    kind === 'feed_cost' && prefillStr ? 'feed_used' : 'invest'
  );
  const [feedKg, setFeedKg] = useState(kind === 'feed_cost' && prefillStr ? prefillStr : '10');
  const [investCategory, setInvestCategory] = useState('Feed Purchase');
  const [investAmount, setInvestAmount] = useState('');
  const [investNote, setInvestNote] = useState('');
  const [account, setAccount] = useState<Transaction['account']>('cash');

  // Quick Sell state
  const [sellItem, setSellItem] = useState<'eggs' | 'chicken_kg' | 'chicken_pcs'>('chicken_kg');
  const [sellQty, setSellQty] = useState(kind === 'sell' && prefillStr ? prefillStr : '');
  const [sellRate, setSellRate] = useState('350');
  const [sellPartyId, setSellPartyId] = useState('');
  const [sellPaid, setSellPaid] = useState('');
  const [busy, setBusy] = useState(false);

  if (!kind) return null;

  async function saveDead(e: React.FormEvent) {
    e.preventDefault();
    const count = Number(deadCount) || 0;
    if (count <= 0) return;
    setBusy(true);
    try {
      const deviceId = await getDeviceId();
      const now = new Date().toISOString();
      await putRecord('daily_logs', {
        id: `log_dead_${Date.now()}`,
        batch_id: batchId || activeBatches[0]?.id || 'general',
        date: todayISO(),
        mortality: count,
        mortality_cause: deadCause,
        suspected_disease: MORTALITY_CAUSES.find((c) => c.value === deadCause)?.en || '',
        feed_kg: 0,
        feed_type: 'starter',
        green_fodder_kg: 0,
        water_liters: 0,
        avg_weight_g: 0,
        eggs_collected: 0,
        eggs_cracked: 0,
        temp_c: null,
        humidity: null,
        symptoms: '',
        notes: 'Quick mortality entry',
        updated_at: now,
        device_id: deviceId,
        deleted: 0
      });
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function saveEggs(e: React.FormEvent) {
    e.preventDefault();
    const laid = Number(eggsLaid) || 0;
    const cracked = Number(eggsCracked) || 0;
    const sold = Number(eggsSold) || 0;
    if (laid <= 0 && sold <= 0 && cracked <= 0) return;
    setBusy(true);
    try {
      const deviceId = await getDeviceId();
      const now = new Date().toISOString();
      await putRecord('egg_logs', {
        id: `egg_${Date.now()}`,
        date: todayISO(),
        batch_id: batchId || activeBatches[0]?.id || '',
        shed: 'Shed 1',
        laid_count: laid,
        cracked_count: cracked,
        sold_count: sold,
        home_use_count: 0,
        incubator_set_count: 0,
        notes: 'Quick egg entry',
        updated_at: now,
        device_id: deviceId,
        deleted: 0
      });
      if (sold > 0) {
        const amt = sold * (Number(eggRate) || 0);
        if (amt > 0) {
          await putRecord('transactions', {
            id: `tx_egg_${Date.now()}`,
            date: todayISO(),
            type: 'income',
            category: 'Desi Egg Sale',
            batch_id: batchId || activeBatches[0]?.id || '',
            party_id: '',
            order_id: '',
            account: 'cash',
            amount: amt,
            paid_amount: amt,
            quantity: sold,
            unit: 'pcs',
            rate: Number(eggRate) || 0,
            description: `Sold ${sold} Desi Eggs @ ₹${eggRate}`,
            updated_at: now,
            device_id: deviceId,
            deleted: 0
          });
        }
      }
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function saveFeedOrCost(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const deviceId = await getDeviceId();
      const now = new Date().toISOString();
      if (feedMode === 'feed_used') {
        const kg = Number(feedKg) || 0;
        if (kg <= 0) return;
        await putRecord('daily_logs', {
          id: `log_feed_${Date.now()}`,
          batch_id: batchId || activeBatches[0]?.id || 'general',
          date: todayISO(),
          mortality: 0,
          mortality_cause: '',
          suspected_disease: '',
          feed_kg: kg,
          feed_type: 'grower',
          green_fodder_kg: 0,
          water_liters: 0,
          avg_weight_g: 0,
          eggs_collected: 0,
          eggs_cracked: 0,
          temp_c: null,
          humidity: null,
          symptoms: '',
          notes: 'Quick feed entry',
          updated_at: now,
          device_id: deviceId,
          deleted: 0
        });
        const stock = inventory.find((i) => !i.deleted && i.category === 'feed');
        if (stock) {
          await putRecord('inventory', {
            ...stock,
            quantity: Math.max(0, stock.quantity - kg),
            updated_at: now,
            device_id: deviceId
          });
        }
      } else {
        const amt = Number(investAmount) || 0;
        if (amt <= 0) return;
        await putRecord('transactions', {
          id: `tx_exp_${Date.now()}`,
          date: todayISO(),
          type: 'expense',
          category: investCategory,
          batch_id: batchId || '',
          party_id: '',
          order_id: '',
          account,
          amount: amt,
          paid_amount: amt,
          quantity: 0,
          unit: '',
          rate: 0,
          description: investNote.trim() || investCategory,
          updated_at: now,
          device_id: deviceId,
          deleted: 0
        });
      }
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function saveQuickSell(e: React.FormEvent) {
    e.preventDefault();
    const qty = Number(sellQty) || 0;
    const rate = Number(sellRate) || 0;
    const total = qty * rate;
    if (total <= 0) return;
    setBusy(true);
    try {
      const deviceId = await getDeviceId();
      const now = new Date().toISOString();
      const paid = sellPaid === '' ? total : Number(sellPaid) || 0;
      const unit = sellItem === 'eggs' ? 'pcs' : sellItem === 'chicken_kg' ? 'kg' : 'birds';
      const label = sellItem === 'eggs' ? 'Desi Egg Sale' : 'Desi Bird Sale';

      await putRecord('transactions', {
        id: `tx_sell_${Date.now()}`,
        date: todayISO(),
        type: 'income',
        category: label,
        batch_id: batchId || activeBatches[0]?.id || '',
        party_id: sellPartyId,
        order_id: '',
        account,
        amount: total,
        paid_amount: paid,
        quantity: qty,
        unit,
        rate,
        description: `${label}: ${qty} ${unit} @ ₹${rate}`,
        updated_at: now,
        device_id: deviceId,
        deleted: 0
      });

      if (sellItem === 'eggs') {
        await putRecord('egg_logs', {
          id: `egg_sell_${Date.now()}`,
          date: todayISO(),
          batch_id: batchId || activeBatches[0]?.id || '',
          shed: 'Shed 1',
          laid_count: 0,
          cracked_count: 0,
          sold_count: Math.round(qty),
          home_use_count: 0,
          incubator_set_count: 0,
          notes: 'Quick egg sale',
          updated_at: now,
          device_id: deviceId,
          deleted: 0
        });
      }
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="card-header">
          <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
            {kind === 'dead' && (lang === 'hi' ? 'मृत्यु दर्ज करें (2-टैप)' : 'Quick Mortality Entry')}
            {kind === 'eggs' && (lang === 'hi' ? 'अंडे दर्ज करें' : 'Quick Egg Entry')}
            {kind === 'feed_cost' && (lang === 'hi' ? 'दाना या निवेश खर्च दर्ज करें' : 'Log Feed or Investment (₹)')}
            {kind === 'sell' && (lang === 'hi' ? 'तुरंत बिक्री (मुर्गी / अंडे)' : 'Quick Sale (Birds / Eggs)')}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {kind === 'dead' && (
          <form onSubmit={saveDead} className="list-stack">
            {activeBatches.length > 1 && (
              <div className="field">
                <label>Batch</label>
                <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                  {activeBatches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label>{lang === 'hi' ? 'कितनी मुर्गियाँ मरी?' : 'How many birds died?'}</label>
              <div className="chip-row" style={{ marginBottom: 6 }}>
                {['1', '2', '3', '5', '10'].map((n) => (
                  <button key={n} type="button" className={`chip-btn ${deadCount === n ? 'selected' : ''}`} onClick={() => setDeadCount(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <input type="number" min="1" value={deadCount} onChange={(e) => setDeadCount(e.target.value)} required />
            </div>
            <div className="field">
              <label>{lang === 'hi' ? 'कारण चुनें (वैकल्पिक)' : 'Cause (Optional)'}</label>
              <div className="chip-row">
                {[
                  { v: 'unknown' as const, l: lang === 'hi' ? 'सामान्य / अज्ञात' : 'Normal / Unknown' },
                  { v: 'heat_stroke' as const, l: lang === 'hi' ? 'गर्मी / लू' : 'Heat' },
                  { v: 'brooder_cold' as const, l: lang === 'hi' ? 'ठंड' : 'Cold' },
                  { v: 'ranikhet' as const, l: lang === 'hi' ? 'रानीखेत' : 'Ranikhet' },
                  { v: 'coccidiosis' as const, l: lang === 'hi' ? 'खूनी दस्त' : 'Bloody Stool' },
                  { v: 'predator' as const, l: lang === 'hi' ? 'शिकारी / चोट' : 'Predator' }
                ].map((c) => (
                  <button key={c.v} type="button" className={`chip-btn ${deadCause === c.v ? 'selected' : ''}`} onClick={() => setDeadCause(c.v)}>
                    {c.l}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" disabled={busy} className="btn btn-danger" style={{ width: '100%' }}>
              {busy ? 'Saving...' : lang === 'hi' ? `${deadCount} मृत्यु सेव करें` : `Save ${deadCount} Mortality`}
            </button>
          </form>
        )}

        {kind === 'eggs' && (
          <form onSubmit={saveEggs} className="form-grid">
            <div className="field">
              <label>{lang === 'hi' ? 'आज कितने अंडे मिले?' : 'Eggs Collected Today'}</label>
              <input type="number" min="0" value={eggsLaid} onChange={(e) => setEggsLaid(e.target.value)} placeholder="e.g. 60" autoFocus />
            </div>
            <div className="field">
              <label>{lang === 'hi' ? 'टूटे अंडे' : 'Cracked / Broken'}</label>
              <input type="number" min="0" value={eggsCracked} onChange={(e) => setEggsCracked(e.target.value)} />
            </div>
            <div className="field">
              <label>{lang === 'hi' ? 'नकद बेचे (वैकल्पिक)' : 'Sold Today (Optional)'}</label>
              <input type="number" min="0" value={eggsSold} onChange={(e) => setEggsSold(e.target.value)} />
            </div>
            <div className="field">
              <label>{lang === 'hi' ? 'रेट प्रति अंडा (₹)' : 'Rate per Egg (₹)'}</label>
              <input type="number" step="0.5" value={eggRate} onChange={(e) => setEggRate(e.target.value)} />
            </div>
            <div className="form-full">
              <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
                {busy ? 'Saving...' : lang === 'hi' ? 'अंडे सेव करें' : 'Save Eggs'}
              </button>
            </div>
          </form>
        )}

        {kind === 'feed_cost' && (
          <form onSubmit={saveFeedOrCost} className="list-stack">
            <div className="subtabs subtabs-2">
              <button type="button" className={`subtab-btn ${feedMode === 'invest' ? 'active' : ''}`} onClick={() => setFeedMode('invest')}>
                {lang === 'hi' ? 'पैसा लगाया (निवेश/खर्च)' : 'Money Invested (₹)'}
              </button>
              <button type="button" className={`subtab-btn ${feedMode === 'feed_used' ? 'active' : ''}`} onClick={() => setFeedMode('feed_used')}>
                {lang === 'hi' ? 'आज दाना खिलाया (kg)' : 'Feed Fed Today (kg)'}
              </button>
            </div>

            {feedMode === 'invest' ? (
              <div className="form-grid">
                <div className="field">
                  <label>Category / खर्च प्रकार</label>
                  <select value={investCategory} onChange={(e) => setInvestCategory(e.target.value)}>
                    <option value="Feed Purchase">Feed / दाना खरीद</option>
                    <option value="Chicks Purchase">Chicks / चूज़े खरीद</option>
                    <option value="Medicine / Vaccine">Medicine / Vaccine</option>
                    <option value="Hydroponic Setup / Seed">Hydroponic Setup / Seed</option>
                    <option value="Shed / IoT Setup">Shed / Machine / Camera</option>
                    <option value="Labour / Salary">Worker Salary / मजदूरी</option>
                    <option value="Electricity / Transport">Light / Transport</option>
                  </select>
                </div>
                <div className="field">
                  <label>Amount (₹) *</label>
                  <input type="number" value={investAmount} onChange={(e) => setInvestAmount(e.target.value)} placeholder="e.g. 2500" required autoFocus />
                </div>
                <div className="field">
                  <label>Paid By</label>
                  <select value={account} onChange={(e) => setAccount(e.target.value as Transaction['account'])}>
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                  </select>
                </div>
                <div className="field">
                  <label>Note / विवरण</label>
                  <input value={investNote} onChange={(e) => setInvestNote(e.target.value)} placeholder="e.g. 5 bags starter" />
                </div>
              </div>
            ) : (
              <div className="field">
                <label>Feed Fed Today (kg)</label>
                <input type="number" step="0.5" value={feedKg} onChange={(e) => setFeedKg(e.target.value)} required autoFocus />
              </div>
            )}

            <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
              {busy ? 'Saving...' : 'Save Entry'}
            </button>
          </form>
        )}

        {kind === 'sell' && (
          <form onSubmit={saveQuickSell} className="form-grid">
            <div className="field form-full">
              <label>What did you sell?</label>
              <div className="chip-row">
                <button type="button" className={`chip-btn ${sellItem === 'chicken_kg' ? 'selected' : ''}`} onClick={() => { setSellItem('chicken_kg'); setSellRate('350'); }}>
                  Chicken (kg)
                </button>
                <button type="button" className={`chip-btn ${sellItem === 'chicken_pcs' ? 'selected' : ''}`} onClick={() => { setSellItem('chicken_pcs'); setSellRate('500'); }}>
                  Chicken (Piece)
                </button>
                <button type="button" className={`chip-btn ${sellItem === 'eggs' ? 'selected' : ''}`} onClick={() => { setSellItem('eggs'); setSellRate('12'); }}>
                  Desi Eggs
                </button>
              </div>
            </div>
            <div className="field">
              <label>Quantity ({sellItem === 'eggs' ? 'eggs' : sellItem === 'chicken_kg' ? 'kg' : 'birds'})</label>
              <input type="number" step="0.1" value={sellQty} onChange={(e) => setSellQty(e.target.value)} placeholder="0" required autoFocus />
            </div>
            <div className="field">
              <label>Rate (₹)</label>
              <input type="number" step="0.5" value={sellRate} onChange={(e) => setSellRate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Buyer / Hotel (Optional)</label>
              <select value={sellPartyId} onChange={(e) => setSellPartyId(e.target.value)}>
                <option value="">Walk-in Cash Customer</option>
                {parties.filter((p) => !p.deleted).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Received Now (₹) — Blank = Full</label>
              <input type="number" value={sellPaid} onChange={(e) => setSellPaid(e.target.value)} placeholder={`Full: ${((Number(sellQty) || 0) * (Number(sellRate) || 0)).toFixed(0)}`} />
            </div>
            <div className="form-full">
              <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
                Save Sale ({formatINR((Number(sellQty) || 0) * (Number(sellRate) || 0))})
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

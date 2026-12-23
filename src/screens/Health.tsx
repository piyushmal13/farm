import { useState } from 'react';
import { MessageCircle, Package, Syringe } from 'lucide-react';
import type { Batch, HealthEvent, InventoryItem, Language } from '../types';
import { t } from '../lib/i18n';
import { buildWhatsAppUrl, todayISO } from '../lib/poultry';
import { getDeviceId, putRecord } from '../lib/idb';
import { Badge, Card } from '../ui';

export function Health({
  lang,
  batches,
  healthEvents,
  inventory,
  onRefresh
}: {
  lang: Language;
  batches: Batch[];
  healthEvents: HealthEvent[];
  inventory: InventoryItem[];
  onRefresh: () => Promise<void>;
}) {
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<InventoryItem['category']>('feed');
  const [qty, setQty] = useState('50');
  const [unit, setUnit] = useState('kg');
  const [threshold, setThreshold] = useState('25');

  async function markVaccineDone(ev: HealthEvent) {
    const costStr = window.prompt('Medicine/Vaccine cost in ₹ (0 if already stocked):', String(ev.cost || 0));
    if (costStr === null) return;
    const deviceId = await getDeviceId();
    await putRecord('health_events', {
      ...ev,
      status: 'done',
      done_date: todayISO(),
      cost: Number(costStr) || 0,
      updated_at: new Date().toISOString(),
      device_id: deviceId
    });
    await onRefresh();
  }

  async function handleAddStock(e: React.FormEvent) {
    e.preventDefault();
    if (!itemName.trim()) return;
    const deviceId = await getDeviceId();
    await putRecord('inventory', {
      id: `inv_${Date.now()}`,
      item_name: itemName.trim(),
      category,
      unit,
      quantity: Number(qty) || 0,
      min_threshold: Number(threshold) || 10,
      unit_cost: 0,
      updated_at: new Date().toISOString(),
      device_id: deviceId,
      deleted: 0
    });
    setItemName('');
    await onRefresh();
  }

  async function adjustStock(item: InventoryItem, delta: number) {
    const deviceId = await getDeviceId();
    await putRecord('inventory', {
      ...item,
      quantity: Math.max(0, item.quantity + delta),
      updated_at: new Date().toISOString(),
      device_id: deviceId
    });
    await onRefresh();
  }

  const today = todayISO();
  const sortedHealth = [...healthEvents]
    .filter((h) => !h.deleted)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return a.scheduled_date.localeCompare(b.scheduled_date);
    });

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <Card
        title={
          <>
            <Syringe size={18} color="var(--primary)" />
            {t('vaccinesTitle', lang)}
          </>
        }
      >
        <div className="list-stack">
          {sortedHealth.map((ev) => {
            const batch = batches.find((b) => b.id === ev.batch_id);
            const isOverdue = ev.status === 'pending' && ev.scheduled_date < today;
            const isDueToday = ev.status === 'pending' && ev.scheduled_date === today;
            const msg = `Vaccine Alert (${batch?.name || 'Batch'}): ${ev.name} • Dose: ${ev.dose} • Due: ${ev.scheduled_date}`;
            return (
              <div key={ev.id} className="row-item" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{ev.name}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                      {batch?.name || 'Batch'} • {ev.scheduled_date} • {ev.dose}
                    </div>
                  </div>
                  <Badge tone={ev.status === 'done' ? 'ok' : isOverdue ? 'danger' : isDueToday ? 'warn' : 'info'}>
                    {ev.status === 'done' ? `Done (${ev.done_date})` : isOverdue ? 'OVERDUE' : isDueToday ? 'TODAY' : 'Upcoming'}
                  </Badge>
                </div>
                {ev.status === 'pending' && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => markVaccineDone(ev)}>
                      {t('markDone', lang)}
                    </button>
                    <a href={buildWhatsAppUrl('', msg)} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
                      <MessageCircle size={14} /> {t('sendReminder', lang)}
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card
        title={
          <>
            <Package size={18} color="var(--primary)" />
            {t('inventoryTitle', lang)}
          </>
        }
      >
        <form onSubmit={handleAddStock} className="form-grid" style={{ marginBottom: 12 }}>
          <div className="field form-full">
            <label>Item Name / दाना या दवा का नाम</label>
            <input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Grower Feed / Lasota Vaccine" required />
          </div>
          <div className="field">
            <label>Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as InventoryItem['category'])}>
              <option value="feed">Feed / दाना</option>
              <option value="medicine">Medicine / दवा</option>
              <option value="litter">Litter / भूसी-चूना</option>
              <option value="equipment">Equipment</option>
            </select>
          </div>
          <div className="field">
            <label>Qty & Unit</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} />
              <input value={unit} onChange={(e) => setUnit(e.target.value)} style={{ width: 70 }} />
            </div>
          </div>
          <div className="field">
            <label>Alert Below / न्यूनतम सीमा</label>
            <input type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">+ Add Stock</button>
          </div>
        </form>

        <div className="list-stack">
          {inventory.filter((i) => !i.deleted).map((item) => (
            <div key={item.id} className="row-item">
              <div>
                <div style={{ fontWeight: 700 }}>{item.item_name}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                  {item.category} • Min: {item.min_threshold} {item.unit}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Badge tone={item.quantity <= item.min_threshold ? 'danger' : 'ok'}>
                  {item.quantity} {item.unit}
                </Badge>
                <button className="btn btn-secondary btn-sm" onClick={() => adjustStock(item, 50)}>+50</button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

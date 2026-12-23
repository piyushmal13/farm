import type {
  AccountBalances,
  Batch,
  BatchMetrics,
  DailyLog,
  FarmAlert,
  FarmData,
  HealthEvent,
  IotReading,
  Party,
  PartyLedger,
  Transaction
} from '../types';

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(startDate: string, endDate = todayISO()): number {
  const a = new Date(`${startDate}T00:00:00Z`).getTime();
  const b = new Date(`${endDate}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((b - a) / 86400000));
}

export function formatINR(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}₹${Math.abs(Math.round(amount)).toLocaleString('en-IN')}`;
}

/**
 * Standard Gavran / Desi poultry benchmark curve:
 * - Target body weight (g)
 * - Expected daily feed (g/bird/day)
 * - Brooding target temperature (°C)
 */
export function getGavranBenchmarks(ageDays: number): {
  targetWeightG: number;
  dailyFeedGPerBird: number;
  targetTempC: number;
  stage: 'Brooding' | 'Grower' | 'Finisher / Layer';
} {
  let stage: 'Brooding' | 'Grower' | 'Finisher / Layer' = 'Finisher / Layer';
  if (ageDays <= 21) stage = 'Brooding';
  else if (ageDays <= 56) stage = 'Grower';

  let targetTempC = 24;
  if (ageDays <= 7) targetTempC = 34;
  else if (ageDays <= 14) targetTempC = 31;
  else if (ageDays <= 21) targetTempC = 28;
  else if (ageDays <= 28) targetTempC = 26;

  // Realistic Gavran / Desi growth: ~35g at hatch -> ~220g (D21) -> ~780g (D56) -> ~1350g (D84)
  let targetWeightG = 35;
  if (ageDays <= 21) {
    targetWeightG = Math.round(35 + ageDays * 8.8);
  } else if (ageDays <= 56) {
    targetWeightG = Math.round(220 + (ageDays - 21) * 16);
  } else {
    targetWeightG = Math.round(780 + (ageDays - 56) * 20);
  }

  // Daily feed intake (g/bird/day): ~12g (wk1) -> ~30g (wk3) -> ~55g (wk8) -> ~75g (wk12)
  let dailyFeedGPerBird = 12;
  if (ageDays <= 7) dailyFeedGPerBird = 12;
  else if (ageDays <= 14) dailyFeedGPerBird = 20;
  else if (ageDays <= 21) dailyFeedGPerBird = 30;
  else if (ageDays <= 35) dailyFeedGPerBird = 42;
  else if (ageDays <= 56) dailyFeedGPerBird = 55;
  else dailyFeedGPerBird = 72;

  return { targetWeightG, dailyFeedGPerBird, targetTempC, stage };
}

export const GAVRAN_VACCINE_PROTOCOL = [
  { day: 1, type: 'vaccine' as const, name: "Marek's Disease (Hatchery)", dose: '0.2 ml SC' },
  { day: 6, type: 'vaccine' as const, name: 'Ranikhet F1 / Lasota', dose: '1 drop Eye/Nostril' },
  { day: 13, type: 'vaccine' as const, name: 'IBD (Gumboro) Live', dose: '1 drop Eye / Drinking Water' },
  { day: 21, type: 'vaccine' as const, name: 'Lasota Booster (RD)', dose: 'Drinking Water' },
  { day: 28, type: 'vaccine' as const, name: 'IBD Booster (Gumboro)', dose: 'Drinking Water' },
  { day: 42, type: 'vaccine' as const, name: 'Fowl Pox (Mata)', dose: 'Wing Web Prick' },
  { day: 45, type: 'deworm' as const, name: 'Albendazole / Piperazine Deworming', dose: 'As per weight in water' },
  { day: 56, type: 'vaccine' as const, name: 'R2B (Mukteswar / Ranikhet)', dose: '0.5 ml SC (Critical for Gavran)' },
  { day: 90, type: 'deworm' as const, name: '2nd Deworming + Liver Tonic', dose: 'Water mix 3 days' }
];

export function generateVaccineSchedule(batch: Batch, deviceId: string): HealthEvent[] {
  const now = new Date().toISOString();
  return GAVRAN_VACCINE_PROTOCOL.map((v, idx) => ({
    id: `vax_${batch.id}_${idx}`,
    batch_id: batch.id,
    type: v.type,
    name: v.name,
    scheduled_date: addDaysISO(batch.hatch_date, v.day),
    done_date: v.day === 1 ? batch.hatch_date : '',
    status: v.day === 1 ? 'done' : 'pending',
    dose: v.dose,
    cost: 0,
    notes: `Day ${v.day} standard Gavran protocol`,
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  }));
}

export function computeBatchMetrics(
  batch: Batch,
  logs: DailyLog[],
  healthEvents: HealthEvent[],
  transactions: Transaction[]
): BatchMetrics {
  const batchLogs = logs
    .filter((l) => l.batch_id === batch.id && !l.deleted)
    .sort((a, b) => a.date.localeCompare(b.date));

  const ageDays = daysBetween(batch.hatch_date);
  const bench = getGavranBenchmarks(ageDays);

  const totalMortality = batchLogs.reduce((s, l) => s + (Number(l.mortality) || 0), 0);
  const aliveBirds = Math.max(0, batch.initial_chicks - totalMortality);
  const mortalityPct = batch.initial_chicks > 0 ? (totalMortality / batch.initial_chicks) * 100 : 0;

  const totalFeedKg = batchLogs.reduce((s, l) => s + (Number(l.feed_kg) || 0), 0);
  const totalGreenFodderKg = batchLogs.reduce((s, l) => s + (Number(l.green_fodder_kg) || 0), 0);
  const totalEggs = batchLogs.reduce((s, l) => s + (Number(l.eggs_collected) || 0), 0);

  const weightedLogs = batchLogs.filter((l) => Number(l.avg_weight_g) > 0);
  const latestWeightG =
    weightedLogs.length > 0 ? Number(weightedLogs[weightedLogs.length - 1].avg_weight_g) : bench.targetWeightG;

  // Approximate cumulative expected feed (kg)
  let expectedFeedKgToDate = 0;
  for (let d = 0; d <= ageDays; d++) {
    const b = getGavranBenchmarks(d);
    expectedFeedKgToDate += (b.dailyFeedGPerBird * aliveBirds) / 1000;
  }

  const totalLiveMassKg = (aliveBirds * latestWeightG) / 1000;
  const fcr = totalLiveMassKg > 0 && totalFeedKg > 0 ? totalFeedKg / totalLiveMassKg : 0;

  const batchTx = transactions.filter((tx) => tx.batch_id === batch.id && !tx.deleted);
  const healthCost = healthEvents
    .filter((h) => h.batch_id === batch.id && !h.deleted)
    .reduce((s, h) => s + (Number(h.cost) || 0), 0);

  const txExpense = batchTx
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

  const totalExpense = (Number(batch.chick_cost) || 0) + txExpense + healthCost;
  const totalRevenue = batchTx
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

  const netProfit = totalRevenue - totalExpense;
  const costPerBird = aliveBirds > 0 ? totalExpense / aliveBirds : 0;
  const roiPct = totalExpense > 0 ? (netProfit / totalExpense) * 100 : 0;

  return {
    batch,
    ageDays,
    stage: bench.stage,
    aliveBirds,
    totalMortality,
    mortalityPct,
    totalFeedKg,
    totalGreenFodderKg,
    totalEggs,
    latestWeightG,
    targetWeightG: bench.targetWeightG,
    targetTempC: bench.targetTempC,
    expectedFeedKgToDate,
    fcr,
    totalExpense,
    totalRevenue,
    netProfit,
    costPerBird,
    roiPct
  };
}

export function computePartyLedgers(parties: Party[], transactions: Transaction[]): PartyLedger[] {
  return parties
    .filter((p) => !p.deleted)
    .map((party) => {
      const pTx = transactions.filter((tx) => tx.party_id === party.id && !tx.deleted);
      let balance = Number(party.opening_balance) || 0;
      let totalBilled = 0;
      let totalPaid = 0;

      for (const tx of pTx) {
        const amt = Number(tx.amount) || 0;
        const paid = Number(tx.paid_amount) || 0;
        if (tx.type === 'income') {
          totalBilled += amt;
          totalPaid += paid;
          balance += amt - paid; // buyer owes us remaining
        } else if (tx.type === 'payment_in') {
          totalPaid += amt;
          balance -= amt;
        } else if (tx.type === 'expense') {
          totalBilled += amt;
          totalPaid += paid;
          balance -= amt - paid; // we owe supplier remaining
        } else if (tx.type === 'payment_out') {
          totalPaid += amt;
          balance += amt;
        }
      }

      return { party, totalBilled, totalPaid, balance };
    });
}

export function computeAccountBalances(transactions: Transaction[], ledgers: PartyLedger[]): AccountBalances {
  let cash = 0;
  let upi = 0;
  let bank = 0;

  for (const tx of transactions) {
    if (tx.deleted) continue;
    const cashFlow =
      tx.type === 'payment_in' || tx.type === 'payment_out'
        ? Number(tx.amount) || 0
        : Number(tx.paid_amount) || 0;
    const delta = tx.type === 'income' || tx.type === 'payment_in' ? cashFlow : -cashFlow;

    if (tx.account === 'cash') cash += delta;
    else if (tx.account === 'upi') upi += delta;
    else bank += delta;
  }

  const totalReceivable = ledgers.filter((l) => l.balance > 0).reduce((s, l) => s + l.balance, 0);
  const totalPayable = ledgers.filter((l) => l.balance < 0).reduce((s, l) => s + Math.abs(l.balance), 0);

  return {
    cash,
    upi,
    bank,
    total: cash + upi + bank,
    totalReceivable,
    totalPayable
  };
}

export function auditFarmMistakes(
  data: FarmData,
  metricsList: BatchMetrics[],
  ledgers: PartyLedger[]
): FarmAlert[] {
  const alerts: FarmAlert[] = [];
  const today = todayISO();

  // 1. Overdue or Today's Vaccines
  for (const h of data.health_events) {
    if (h.deleted || h.status !== 'pending') continue;
    if (h.scheduled_date <= today) {
      const overdueDays = daysBetween(h.scheduled_date, today);
      const batch = data.batches.find((b) => b.id === h.batch_id);
      alerts.push({
        id: `alert_vax_${h.id}`,
        severity: overdueDays > 1 ? 'critical' : 'warning',
        titleEn: overdueDays > 0 ? `Overdue: ${h.name}` : `Due Today: ${h.name}`,
        titleHi: overdueDays > 0 ? `टीका बाकी (${overdueDays} दिन लेट): ${h.name}` : `आज का टीका: ${h.name}`,
        detailEn: `${batch?.name || 'Batch'} • Dose: ${h.dose}`,
        detailHi: `${batch?.name || 'बैच'} • खुराक: ${h.dose}`,
        actionTab: 'health'
      });
    }
  }

  // 2. Mortality Spike & Brooding Temperature Check
  for (const m of metricsList) {
    if (m.batch.status !== 'active') continue;
    const recentLogs = data.daily_logs
      .filter((l) => l.batch_id === m.batch.id && !l.deleted)
      .sort((a, b) => b.date.localeCompare(a.date));

    const latest = recentLogs[0];
    if (latest && m.aliveBirds > 0) {
      const dailyPct = (latest.mortality / (m.aliveBirds + latest.mortality)) * 100;
      if (dailyPct >= 0.5 || latest.mortality >= 5) {
        alerts.push({
          id: `alert_mort_${m.batch.id}`,
          severity: 'critical',
          titleEn: `Mortality Spike in ${m.batch.name} (${latest.mortality} birds)`,
          titleHi: `${m.batch.name} में मृत्यु दर अधिक (${latest.mortality} मुर्गियाँ)`,
          detailEn: `Daily loss ${dailyPct.toFixed(1)}%. Isolate sick birds, check water sanitizer & symptoms.`,
          detailHi: `दैनिक मृत्यु ${dailyPct.toFixed(1)}%। बीमार पक्षी अलग करें और पानी/लक्षण जांचें।`,
          actionTab: 'health'
        });
      }
    }

    // Brooding temperature guardrail (Day 0–21)
    if (m.ageDays <= 21) {
      const latestIot: IotReading | undefined = data.iot_readings
        .filter((r) => !r.deleted && r.shed === m.batch.shed)
        .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0];

      if (latestIot && Math.abs(latestIot.temp_c - m.targetTempC) > 3) {
        alerts.push({
          id: `alert_temp_${m.batch.id}`,
          severity: 'critical',
          titleEn: `Brooder Temp Alert (${m.batch.shed}): ${latestIot.temp_c}°C`,
          titleHi: `ब्रूडर तापमान अलर्ट (${m.batch.shed}): ${latestIot.temp_c}°C`,
          detailEn: `Target for Day ${m.ageDays} is ${m.targetTempC}°C. Adjust heat lamp / curtains immediately!`,
          detailHi: `दिन ${m.ageDays} के लिए सही तापमान ${m.targetTempC}°C है। तुरंत हीटर/पर्दा सेट करें!`,
          actionTab: 'iot'
        });
      }
    }

    // FCR Warning (> 3.2 for older Gavran birds means feed wastage or worms)
    if (m.ageDays >= 35 && m.fcr > 3.2) {
      alerts.push({
        id: `alert_fcr_${m.batch.id}`,
        severity: 'warning',
        titleEn: `High FCR (${m.fcr.toFixed(2)}) in ${m.batch.name}`,
        titleHi: `${m.batch.name} में FCR ज़्यादा (${m.fcr.toFixed(2)})`,
        detailEn: 'Feed wastage or worms suspected. Check feeders & consider deworming + green fodder.',
        detailHi: 'दाना बर्बाद हो रहा है या पेट में कीड़े हो सकते हैं। फीडर व डिवॉर्मिंग जांचें।',
        actionTab: 'entry'
      });
    }
  }

  // 3. Low Inventory Alert
  for (const item of data.inventory) {
    if (!item.deleted && item.quantity <= item.min_threshold) {
      alerts.push({
        id: `alert_inv_${item.id}`,
        severity: 'warning',
        titleEn: `Low Stock: ${item.item_name} (${item.quantity} ${item.unit})`,
        titleHi: `स्टॉक कम: ${item.item_name} (${item.quantity} ${item.unit})`,
        detailEn: `Reorder threshold is ${item.min_threshold} ${item.unit}.`,
        detailHi: `न्यूनतम सीमा ${item.min_threshold} ${item.unit} है।`,
        actionTab: 'health'
      });
    }
  }

  // 4. High Udhar Alert
  for (const l of ledgers) {
    if (l.balance >= 5000) {
      alerts.push({
        id: `alert_udhar_${l.party.id}`,
        severity: 'info',
        titleEn: `Udhar Pending: ${l.party.name} (${formatINR(l.balance)})`,
        titleHi: `उधार बाकी: ${l.party.name} (${formatINR(l.balance)})`,
        detailEn: 'Tap to send free WhatsApp payment reminder.',
        detailHi: 'मुफ्त WhatsApp पेमेंट रिमाइंडर भेजें।',
        actionTab: 'sales'
      });
    }
  }

  return alerts;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return withCountry ? `https://wa.me/${withCountry}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  return `sms:${digits}?body=${encodeURIComponent(message)}`;
}

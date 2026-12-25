import type {
  AccountBalances,
  Batch,
  BatchMetrics,
  DailyLog,
  EggSummary,
  FarmAlert,
  FarmData,
  HealthEvent,
  IotReading,
  MortalityCause,
  Party,
  PartyLedger,
  Transaction
} from '../types';

export function todayISO(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(startDate: string, endDate = todayISO()): number {
  const a = new Date(`${startDate}T00:00:00Z`).getTime();
  const b = new Date(`${endDate}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86400000));
}

export function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function validPayment(amount: number, paid: number, party: string) {
  return Number.isSafeInteger(Math.round(amount * 100)) && amount > 0 &&
    amount === roundMoney(amount) && paid >= 0 && paid <= amount &&
    paid === roundMoney(paid) && (paid === amount || !!party);
}

export function birdSale(category: string) {
  return ['Bird Sale (Live)', 'Bird Sale (Piece)', 'Order: live_gavran', 'Order: dressed_gavran', 'Order: kadaknath'].includes(category);
}

// Weight and headcount are independent. Keep the count in a fixed prefix
// so existing SQLite, D1 and Sheets schemas preserve it during sync.
export function soldBirds(tx: Transaction) {
  if (tx.deleted || tx.type !== 'income' || !birdSale(tx.category)) return 0;
  const count = tx.category === 'Bird Sale (Piece)' || /^(pcs?|pieces?|birds?)$/i.test(tx.unit)
    ? Number(tx.quantity) : Number(/^\[birds=(\d+)\]/.exec(tx.description)?.[1]);
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

export function formatINR(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}₹${Math.abs(roundMoney(amount)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export const MORTALITY_CAUSES: { value: MortalityCause; en: string; hi: string }[] = [
  { value: '', en: 'Not Specified', hi: 'अनिर्दिष्ट' },
  { value: 'ranikhet', en: 'Ranikhet (ND)', hi: 'रानीखेत (RD)' },
  { value: 'gumboro', en: 'Gumboro (IBD)', hi: 'गम्बोरो (IBD)' },
  { value: 'coccidiosis', en: 'Coccidiosis (Bloody Droppings)', hi: 'खूनी दस्त (कॉक्सी)' },
  { value: 'crd_respiratory', en: 'CRD / Respiratory', hi: 'सांस / घरघराहट (CRD)' },
  { value: 'fowl_pox', en: 'Fowl Pox (Mata)', hi: 'चेचक / माता' },
  { value: 'heat_stroke', en: 'Heat Stress / Stroke', hi: 'लू / गर्मी' },
  { value: 'brooder_cold', en: 'Cold / Chilling / Huddling', hi: 'ठंड लगना' },
  { value: 'predator', en: 'Predator / Accident', hi: 'शिकारी / दुर्घटना' },
  { value: 'weak_chick', en: 'Weak Chick / Dehydration', hi: 'कमज़ोर चूज़ा' },
  { value: 'unknown', en: 'Unknown Sudden Death', hi: 'अचानक मृत्यु (अज्ञात)' }
];

export const SYMPTOM_CATALOG = [
  { id: 'green_diarrhea', en: 'Greenish-white watery diarrhea', hi: 'हरा-सफेद पतला दस्त' },
  { id: 'twisted_neck', en: 'Twisted neck / Paralysis', hi: 'गर्दन मुड़ना / लकवा' },
  { id: 'blood_stool', en: 'Bloody / reddish droppings', hi: 'खूनी दस्त' },
  { id: 'gasping', en: 'Gasping, sneezing, nasal discharge', hi: 'सांस फूलना / छींक / नाक बहना' },
  { id: 'swollen_eye', en: 'Swollen eyes / facial puffiness', hi: 'आंख-चेहरा सूजन' },
  { id: 'pox_scabs', en: 'Warts / scabs on comb & eyes', hi: 'कलगी-आंख पर दाने / फफोले' },
  { id: 'huddling', en: 'Chicks huddling near brooder', hi: 'चूज़े एक जगह चिपकना' },
  { id: 'panting', en: 'Open-mouth panting / wings spread', hi: 'मुंह खोलकर हांफना' },
  { id: 'ruffled_vent', en: 'Ruffled feathers / soiled white vent', hi: 'पंख फूले / पीछे सफेदी चिपकना' }
] as const;

export interface DiseaseDiagnosis {
  diseaseEn: string;
  diseaseHi: string;
  urgency: 'critical' | 'warning';
  actionEn: string;
  actionHi: string;
}

export function diagnoseSymptoms(selected: string[]): DiseaseDiagnosis[] {
  const s = new Set(selected);
  const out: DiseaseDiagnosis[] = [];

  if (s.has('green_diarrhea') || s.has('twisted_neck')) {
    out.push({
      diseaseEn: 'Ranikhet / Newcastle Disease (High Risk)',
      diseaseHi: 'रानीखेत बीमारी (गंभीर खतरा)',
      urgency: 'critical',
      actionEn: 'Isolate sick birds immediately, sanitize drinkers with Virkon/bleach, give Vitamin E+Se & electrolytes, check Lasota/R2B vaccine status & call Vet.',
      actionHi: 'बीमार पक्षी तुरंत अलग करें, बर्तन सैनिटाइज करें, विटामिन E+Se व इलेक्ट्रोलाइट दें, Lasota/R2B टीका जांचें और डॉक्टर को दिखाएं।'
    });
  }
  if (s.has('blood_stool')) {
    out.push({
      diseaseEn: 'Coccidiosis (Wet Litter Parasite)',
      diseaseHi: 'खूनी दस्त / कॉक्सीडियोसिस',
      urgency: 'critical',
      actionEn: 'Add Amprolium / Toltrazuril in water for 3–5 days, remove wet litter immediately & sprinkle dry lime (chuna).',
      actionHi: 'पानी में Amprolium/Toltrazuril 3-5 दिन दें, गीली भूसी तुरंत बदलें और सूखा चूना डालें।'
    });
  }
  if (s.has('gasping') || s.has('swollen_eye')) {
    out.push({
      diseaseEn: 'CRD / Coryza (Respiratory Infection)',
      diseaseHi: 'सांस की बीमारी / कोराइजा (CRD)',
      urgency: 'warning',
      actionEn: 'Improve shed ventilation (reduce ammonia), check dust, administer Tylosin/Enrofloxacin as advised by vet + Vitamin A/C.',
      actionHi: 'शेड में हवा/वेंटिलेशन बढ़ाएं, अमोनिया कम करें, डॉक्टर की सलाह से Tylosin व विटामिन A/C दें।'
    });
  }
  if (s.has('ruffled_vent')) {
    out.push({
      diseaseEn: 'IBD (Gumboro) or Salmonellosis',
      diseaseHi: 'गम्बोरो (IBD) या सफ़ेद दस्त',
      urgency: 'critical',
      actionEn: 'Give kidney flush + electrolytes + jaggery water, avoid heavy antibiotics if IBD suspected, check Day 13/28 IBD vaccine.',
      actionHi: 'किडनी फ्लश व गुड़-इलेक्ट्रोलाइट पानी दें, IBD की जांच करें और Day 13/28 टीका देखें।'
    });
  }
  if (s.has('pox_scabs')) {
    out.push({
      diseaseEn: 'Fowl Pox (Mosquito-borne Virus)',
      diseaseHi: 'माता / फाउल पॉक्स',
      urgency: 'warning',
      actionEn: 'Apply iodine/turmeric-glycerine on scabs, control mosquitoes (neem smoke/nets), give B-complex in water.',
      actionHi: 'दानों पर आयोडीन/हल्दी-ग्लिसरीन लगाएं, मच्छर रोकें और पानी में B-complex दें।'
    });
  }
  if (s.has('huddling')) {
    out.push({
      diseaseEn: 'Brooder Hypothermia (Too Cold)',
      diseaseHi: 'ब्रूडर में ठंड लगना',
      urgency: 'critical',
      actionEn: 'Turn ON brooder heater/bulbs immediately, close side curtains, target 32–34°C for Week 1 chicks.',
      actionHi: 'तुरंत ब्रूडर हीटर/बल्ब चालू करें, पर्दे बंद करें (पहले हफ्ते 32-34°C रखें)।'
    });
  }
  if (s.has('panting')) {
    out.push({
      diseaseEn: 'Heat Stroke / High Shed Temperature',
      diseaseHi: 'लू / अत्यधिक गर्मी',
      urgency: 'critical',
      actionEn: 'Turn ON shed foggers (फवारा), provide cool water with Vitamin C + Electrolytes, reduce daytime feed.',
      actionHi: 'शेड का फवारा (Fogger) चालू करें, ठंडे पानी में विटामिन C व इलेक्ट्रोलाइट दें।'
    });
  }

  return out;
}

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

  let targetWeightG = 35;
  if (ageDays <= 21) targetWeightG = Math.round(35 + ageDays * 8.8);
  else if (ageDays <= 56) targetWeightG = Math.round(220 + (ageDays - 21) * 16);
  else targetWeightG = Math.round(780 + (ageDays - 56) * 20);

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
  { day: 1, type: 'vaccine' as const, name: "Marek's Disease (Hatchery)", dose: '0.2 ml', route: 'SC Neck' },
  { day: 6, type: 'vaccine' as const, name: 'Ranikhet F1 / Lasota', dose: '1 drop', route: 'Eye/Nostril' },
  { day: 13, type: 'vaccine' as const, name: 'IBD (Gumboro) Live', dose: '1 drop', route: 'Eye / Water' },
  { day: 21, type: 'vaccine' as const, name: 'Lasota Booster (RD)', dose: '1 dose/bird', route: 'Drinking Water' },
  { day: 28, type: 'vaccine' as const, name: 'IBD Booster (Gumboro)', dose: '1 dose/bird', route: 'Drinking Water' },
  { day: 42, type: 'vaccine' as const, name: 'Fowl Pox (Mata)', dose: '1 prick', route: 'Wing Web' },
  { day: 45, type: 'deworm' as const, name: 'Albendazole Deworming', dose: 'As per wt', route: 'Drinking Water' },
  { day: 56, type: 'vaccine' as const, name: 'R2B (Mukteswar / Ranikhet)', dose: '0.5 ml', route: 'SC Injection' },
  { day: 90, type: 'deworm' as const, name: '2nd Deworming + Liver Tonic', dose: '3 days', route: 'Drinking Water' }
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
    route: v.route,
    lot_number: '',
    birds_treated: v.day === 1 ? batch.initial_chicks : 0,
    cost: 0,
    notes: `Day ${v.day} standard Gavran protocol`,
    updated_at: now,
    device_id: deviceId,
    deleted: 0
  }));
}

function nonNegativeFinite(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function computeBatchMetrics(
  batch: Batch,
  logs: DailyLog[],
  healthEvents: HealthEvent[],
  transactions: Transaction[]
): BatchMetrics {
  const batchLogs = logs
    .filter((l) => l.batch_id === batch.id && !l.deleted)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const ageDays = daysBetween(batch.hatch_date);
  const bench = getGavranBenchmarks(ageDays);

  const initialChicks = nonNegativeFinite(batch.initial_chicks);
  const totalMortality = batchLogs.reduce((s, l) => s + nonNegativeFinite(l.mortality), 0);
  const sold = transactions.reduce((n, tx) => n + (tx.batch_id === batch.id ? soldBirds(tx) : 0), 0);
  const aliveBirds = Math.max(0, initialChicks - totalMortality - sold);
  const mortalityPct = initialChicks > 0 ? Math.min(100, (totalMortality / initialChicks) * 100) : 0;

  const totalFeedKg = batchLogs.reduce((s, l) => s + nonNegativeFinite(l.feed_kg), 0);
  const totalGreenFodderKg = batchLogs.reduce((s, l) => s + nonNegativeFinite(l.green_fodder_kg), 0);
  const totalEggs = batchLogs.reduce((s, l) => s + nonNegativeFinite(l.eggs_collected), 0);

  const weightedLogs = batchLogs.filter((l) => nonNegativeFinite(l.avg_weight_g) > 0);
  const latestWeightG =
    weightedLogs.length > 0 ? nonNegativeFinite(weightedLogs[weightedLogs.length - 1].avg_weight_g) : bench.targetWeightG;

  let expectedFeedKgToDate = 0;
  if (aliveBirds > 0) {
    for (let d = 0; d <= ageDays; d++) {
      const b = getGavranBenchmarks(d);
      expectedFeedKgToDate += (b.dailyFeedGPerBird * aliveBirds) / 1000;
    }
  }

  const totalLiveMassKg = (aliveBirds * latestWeightG) / 1000;
  const fcr = totalLiveMassKg > 0 && totalFeedKg > 0 ? totalFeedKg / totalLiveMassKg : 0;

  const batchTx = transactions.filter((tx) => tx.batch_id === batch.id && !tx.deleted);
  const healthCost = healthEvents
    .filter((h) => h.batch_id === batch.id && !h.deleted)
    .reduce((s, h) => s + nonNegativeFinite(h.cost), 0);

  const txExpense = batchTx
    .filter((tx) => tx.type === 'expense' && !linkedCost(tx))
    .reduce((s, tx) => s + nonNegativeFinite(tx.amount), 0);

  const chickCost = nonNegativeFinite(batch.chick_cost);
  const totalExpense = chickCost + txExpense + healthCost;
  const totalRevenue = batchTx
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + nonNegativeFinite(tx.amount), 0);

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

export function computeEggSummary(data: FarmData): EggSummary {
  const today = todayISO();
  const eggLogs = data.egg_logs.filter((e) => !e.deleted);
  const dailyEggsFromLogs = data.daily_logs
    .filter((d) => !d.deleted)
    .reduce((s, d) => s + (Number(d.eggs_collected) || 0), 0);
  const dailyCrackedFromLogs = data.daily_logs
    .filter((d) => !d.deleted)
    .reduce((s, d) => s + (Number(d.eggs_cracked) || 0), 0);

  const ledgerLaid = eggLogs.reduce((s, e) => s + (Number(e.laid_count) || 0), 0);
  const totalLaid = ledgerLaid + dailyEggsFromLogs;
  const totalCracked = eggLogs.reduce((s, e) => s + (Number(e.cracked_count) || 0), 0) + dailyCrackedFromLogs;
  const totalSold = eggLogs.reduce((s, e) => s + (Number(e.sold_count) || 0), 0);
  const totalHomeUse = eggLogs.reduce((s, e) => s + (Number(e.home_use_count) || 0), 0);
  const totalIncubatorSet = eggLogs.reduce((s, e) => s + (Number(e.incubator_set_count) || 0), 0);

  const eggStock = Math.max(0, totalLaid - totalCracked - totalSold - totalHomeUse - totalIncubatorSet);
  const todayLaid =
    eggLogs.filter((e) => e.date === today).reduce((s, e) => s + (Number(e.laid_count) || 0), 0) +
    data.daily_logs.filter((d) => !d.deleted && d.date === today).reduce((s, d) => s + (Number(d.eggs_collected) || 0), 0);

  return { totalLaid, totalCracked, totalSold, totalHomeUse, totalIncubatorSet, eggStock, todayLaid };
}

export function computeMortalityByCause(logs: DailyLog[]): { cause: MortalityCause; labelEn: string; labelHi: string; count: number }[] {
  const map = new Map<MortalityCause, number>();
  for (const l of logs) {
    if (l.deleted || !l.mortality) continue;
    const cause = l.mortality_cause || '';
    map.set(cause, (map.get(cause) || 0) + Number(l.mortality));
  }
  return Array.from(map.entries())
    .map(([cause, count]) => {
      const meta = MORTALITY_CAUSES.find((m) => m.value === cause) || MORTALITY_CAUSES[0];
      return { cause, labelEn: meta.en, labelHi: meta.hi, count };
    })
    .sort((a, b) => b.count - a.count);
}

export function computeHydroponicStats(data: FarmData) {
  const trays = data.hydroponic_trays.filter((t) => !t.deleted);
  const activeTrays = trays.filter((t) => t.status !== 'harvested');
  const readyTrays = trays.filter((t) => t.status === 'ready' || (t.status !== 'harvested' && t.expected_harvest_date <= todayISO()));
  const totalHarvestKg = trays.reduce((s, t) => s + (Number(t.actual_harvest_kg) || 0), 0);
  // Rough economics: ~4kg fresh hydroponic fodder replaces ~1kg commercial feed (~₹40)
  const estimatedFeedSavedKg = totalHarvestKg * 0.25;
  const estimatedSavingsInr = estimatedFeedSavedKg * 40;
  const openCalls = data.hydroponic_calls.filter((c) => !c.deleted && (c.status === 'open' || c.status === 'scheduled')).length;

  return {
    totalTrays: trays.length,
    activeCount: activeTrays.length,
    readyCount: readyTrays.length,
    totalHarvestKg,
    estimatedFeedSavedKg,
    estimatedSavingsInr,
    openCalls
  };
}

// Source costs already enter P&L via their batch or health event.
export function linkedCost(tx: Transaction) {
  return tx.id.startsWith('cost_batch_') || tx.id.startsWith('cost_health_');
}

export function unpostedCosts(data: FarmData) {
  const posted = new Set(data.transactions.filter(t => !t.deleted).map(t => t.id));
  return [
    ...data.batches.filter(b => !b.deleted && b.chick_cost > 0).map(b => ({
      id: 'cost_batch_' + b.id, amount: Number(b.chick_cost), batch: b.id,
      label: 'Chicks • ' + b.name, category: 'Chicks Purchase'
    })),
    ...data.health_events.filter(h => !h.deleted && h.cost > 0).map(h => ({
      id: 'cost_health_' + h.id, amount: Number(h.cost), batch: h.batch_id,
      label: h.name + ' • ' + (h.done_date || h.scheduled_date), category: 'Medicine / Vaccine'
    }))
  ].filter(c => !posted.has(c.id));
}

export function openBills(transactions: Transaction[], ledger: PartyLedger) {
  const rows = transactions.filter(t => !t.deleted && t.party_id === ledger.party.id);
  const applied = new Map<string, number>();
  for (const t of rows) {
    if (t.type !== (ledger.balance > 0 ? 'payment_in' : 'payment_out')) continue;
    const billId = /^\[bill=([^\]]+)\]/.exec(t.description)?.[1];
    if (billId) applied.set(billId, (applied.get(billId) ?? 0) + Number(t.amount));
    if (t.id === 'advance_' + t.order_id) applied.set(t.id, Number(t.amount));
  }
  return rows.filter(t => t.type === (ledger.balance > 0 ? 'income' : 'expense'))
    .map(bill => ({
      bill,
      remaining: roundMoney(bill.amount - bill.paid_amount - (applied.get(bill.id) ?? 0) -
        (bill.order_id ? applied.get('advance_' + bill.order_id) ?? 0 : 0))
    })).filter(entry => entry.remaining > 0);
}

export function heldAdvances(transactions: Transaction[]) {
  const billed = new Set(transactions.filter(t => !t.deleted && t.type === 'income' && t.order_id).map(t => t.order_id));
  return transactions.filter(t => !t.deleted && t.type === 'payment_in' && t.id === 'advance_' + t.order_id && !billed.has(t.order_id));
}

export function computePartyLedgers(parties: Party[], transactions: Transaction[]): PartyLedger[] {
  const reserved = new Set(heldAdvances(transactions));
  return parties
    .filter((p) => !p.deleted)
    .map((party) => {
      const pTx = transactions.filter((tx) => tx.party_id === party.id && !tx.deleted && !reserved.has(tx));
      let balance = Number(party.opening_balance) || 0;
      let totalBilled = 0;
      let totalPaid = 0;

      for (const tx of pTx) {
        const amt = Number(tx.amount) || 0;
        const paid = Number(tx.paid_amount) || 0;
        if (tx.type === 'income') {
          totalBilled += amt;
          totalPaid += paid;
          balance += amt - paid;
        } else if (tx.type === 'payment_in') {
          totalPaid += amt;
          balance -= amt;
        } else if (tx.type === 'expense') {
          totalBilled += amt;
          totalPaid += paid;
          balance -= amt - paid;
        } else if (tx.type === 'payment_out') {
          totalPaid += amt;
          balance += amt;
        }
      }

      return { party, totalBilled: roundMoney(totalBilled), totalPaid: roundMoney(totalPaid), balance: roundMoney(balance) };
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
    else if (tx.account === 'bank') bank += delta;
  }

  const totalReceivable = ledgers.filter((l) => l.balance > 0).reduce((s, l) => s + l.balance, 0);
  const totalPayable = ledgers.filter((l) => l.balance < 0).reduce((s, l) => s + Math.abs(l.balance), 0);

  return { cash: roundMoney(cash), upi: roundMoney(upi), bank: roundMoney(bank),
    total: roundMoney(cash + upi + bank), totalReceivable: roundMoney(totalReceivable), totalPayable: roundMoney(totalPayable) };
}

export function computeDailySeries(data: FarmData, days = 10): { date: string; income: number; expense: number; eggs: number; mortality: number }[] {
  const today = todayISO();
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    const income = data.transactions
      .filter((t) => !t.deleted && t.date === d && t.type === 'income')
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const expense = data.transactions
      .filter((t) => !t.deleted && t.date === d && t.type === 'expense')
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const eggs =
      data.egg_logs.filter((e) => !e.deleted && e.date === d).reduce((s, e) => s + (Number(e.laid_count) || 0), 0) +
      data.daily_logs.filter((l) => !l.deleted && l.date === d).reduce((s, l) => s + (Number(l.eggs_collected) || 0), 0);
    const mortality = data.daily_logs
      .filter((l) => !l.deleted && l.date === d)
      .reduce((s, l) => s + (Number(l.mortality) || 0), 0);
    series.push({ date: d, income, expense, eggs, mortality });
  }
  return series;
}

export function auditFarmMistakes(
  data: FarmData,
  metricsList: BatchMetrics[],
  ledgers: PartyLedger[]
): FarmAlert[] {
  const alerts: FarmAlert[] = [];
  const today = todayISO();

  const flag = (id: string, titleEn: string, titleHi: string, detail: string, actionTab = 'money') =>
    alerts.push({ id, titleEn, titleHi, detailEn: detail, detailHi: detail, severity: 'critical', actionTab });
  const pendingCosts = unpostedCosts(data);
  if (pendingCosts.length) flag('costs', 'Verify chick and health payments', 'चूज़े और स्वास्थ्य भुगतान जाँचें',
    pendingCosts.length + ' • ' + formatINR(pendingCosts.reduce((s,c) => s+c.amount, 0)));
  const attendance = new Set<string>();
  for (const a of data.staff_attendance.filter(a => !a.deleted)) {
    const key = a.date + ' ' + a.worker_name.trim().toLowerCase().replace(/\s+/g, ' ');
    if (attendance.has(key) || a.wage_amount < 0 || a.advance_paid < 0 || a.advance_paid > a.wage_amount ||
        (!a.party_id && a.wage_amount !== a.advance_paid))
      flag('attendance_' + a.id, 'Check attendance and wage balance', 'हाज़िरी और बकाया जाँचें', key);
    attendance.add(key);
  }
  const live = data.transactions.filter(tx => !tx.deleted);
  const parties = new Set(data.parties.filter(p => !p.deleted).map(p => p.id));
  for (const tx of live) {
    const detail = [tx.date, tx.category, tx.id].join(' • ');
    if (!['income','expense','payment_in','payment_out'].includes(tx.type) ||
        !validPayment(Number(tx.amount), Number(tx.paid_amount), tx.party_id) ||
        (tx.party_id && !parties.has(tx.party_id)) ||
        (tx.type?.startsWith('payment_') && (!tx.party_id || tx.amount !== tx.paid_amount)) ||
        !['cash', 'bank', 'upi'].includes(tx.account))
      flag('money_' + tx.id, 'Check payment or missing party', 'भुगतान या पार्टी जाँचें', detail);
    if (tx.type === 'income' && birdSale(tx.category) &&
        (!soldBirds(tx) || !metricsList.some(m => m.batch.id === tx.batch_id)))
      flag('head_' + tx.id, 'Verify bird count and batch', 'पक्षी संख्या और बैच जाँचें', detail);
  }
  for (const m of metricsList) {
    const removed = m.totalMortality + live.reduce((s,t) => s + (t.batch_id === m.batch.id ? soldBirds(t) : 0), 0);
    if (removed > m.batch.initial_chicks)
      flag('flock_' + m.batch.id, 'Deaths and sales exceed flock', 'मृत और बिके पक्षी अधिक हैं', m.batch.name + ' • ' + removed + ' / ' + m.batch.initial_chicks, 'flock');
  }
  const eggs = computeEggSummary(data);
  const deficit = eggs.totalSold + eggs.totalCracked + eggs.totalHomeUse + eggs.totalIncubatorSet - eggs.totalLaid;
  if (deficit > 0) flag('egg_deficit', 'Egg stock shortfall', 'अंडों की कमी', String(deficit), 'flock');
  for (const o of data.orders.filter(o => !o.deleted)) {
    const bills = live.filter(t => t.order_id === o.id && t.type === 'income');
    const delivered = o.status === 'delivered';
    if (delivered ? bills.length !== 1 || bills[0].id !== o.converted_tx_id ||
        bills[0].amount !== o.total_amount || bills[0].party_id !== o.party_id : bills.length || o.converted_tx_id)
      flag('invoice_' + o.id, 'Check order and invoice', 'ऑर्डर और बिल जाँचें', o.customer_name + ' • ' + o.id, 'orders');
    if (!delivered && o.advance_paid > 0 && !live.some(t => t.id === 'advance_' + o.id && t.amount === o.advance_paid))
      flag('advance_' + o.id, 'Verify unposted advance', 'अग्रिम भुगतान जाँचें', o.customer_name + ' • ' + formatINR(o.advance_paid), 'orders');
  }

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
        detailEn: `${batch?.name || 'Batch'} • Dose: ${h.dose} (${h.route || 'Water'})`,
        detailHi: `${batch?.name || 'बैच'} • खुराक: ${h.dose} (${h.route || 'पानी'})`,
        actionTab: 'health'
      });
    }
  }

  // 2. Pending Hotel/Home Orders Due Today or Overdue
  const dueOrders = data.orders.filter(
    (o) => !o.deleted && (o.status === 'pending' || o.status === 'packed' || o.status === 'out_for_delivery') && o.delivery_date <= today
  );
  if (dueOrders.length > 0) {
    alerts.push({
      id: 'alert_orders_due',
      severity: 'warning',
      titleEn: `${dueOrders.length} Delivery Order(s) Due Today`,
      titleHi: `${dueOrders.length} होटल/घरेलू ऑर्डर आज डिलीवर करने हैं`,
      detailEn: dueOrders.map((o) => `${o.customer_name} (${o.qty} ${o.unit})`).slice(0, 3).join(', '),
      detailHi: dueOrders.map((o) => `${o.customer_name} (${o.qty} ${o.unit})`).slice(0, 3).join(', '),
      actionTab: 'sales'
    });
  }

  // 3. Hydroponic Trays Ready to Harvest or Mold Alert
  for (const t of data.hydroponic_trays) {
    if (t.deleted || t.status === 'harvested') continue;
    if (t.mold_alert) {
      alerts.push({
        id: `alert_hydro_mold_${t.id}`,
        severity: 'critical',
        titleEn: `Hydroponic Mold Alert: ${t.rack_tray}`,
        titleHi: `हाइड्रोपोनिक फफूंदी अलर्ट: ${t.rack_tray}`,
        detailEn: 'Do not feed moldy mat! Improve airflow & rinse with mild baking soda.',
        detailHi: 'फफूंदी वाला चारा न खिलाएं! हवा बढ़ाएं और ट्रे साफ करें।',
        actionTab: 'entry'
      });
    } else if (t.expected_harvest_date <= today || t.status === 'ready') {
      alerts.push({
        id: `alert_hydro_ready_${t.id}`,
        severity: 'info',
        titleEn: `Hydroponic Ready: ${t.rack_tray} (${t.crop})`,
        titleHi: `हाइड्रोपोनिक तैयार: ${t.rack_tray} (${t.crop})`,
        detailEn: `Harvest & feed (~${t.seed_kg * 7} kg green fodder ready)`,
        detailHi: `काटकर खिलाने के लिए तैयार (~${t.seed_kg * 7} kg हरा चारा)`,
        actionTab: 'entry'
      });
    }
  }

  // 4. Incubator Day 7 / 18 / 21 Milestones
  for (const inc of data.incubator_batches) {
    if (inc.deleted || inc.status !== 'incubating') continue;
    const d = daysBetween(inc.set_date, today);
    if (d === 7 || d === 18 || d >= 20) {
      alerts.push({
        id: `alert_inc_${inc.id}`,
        severity: d >= 20 ? 'warning' : 'info',
        titleEn: `Incubator "${inc.name}" Day ${d}: ${d >= 20 ? 'Hatch Window!' : d === 18 ? 'Lockdown & Stop Turning' : 'Day 7 Candling'}`,
        titleHi: `इनक्यूबेटर "${inc.name}" दिन ${d}: ${d >= 20 ? 'चूज़े निकलने का समय!' : d === 18 ? 'लॉकडाउन (रोलिंग बंद)' : 'कैंडलिंग जांच'}`,
        detailEn: `${inc.eggs_set} eggs set • Keep temp 37.5°C`,
        detailHi: `${inc.eggs_set} अंडे सेट • तापमान 37.5°C रखें`,
        actionTab: 'entry'
      });
    }
  }

  // 5. Biosecurity Visitor Risk
  for (const v of data.visitor_logs) {
    if (v.deleted) continue;
    if (v.entry_time.startsWith(today) && (v.visited_other_farm_48h || !v.footbath_done)) {
      alerts.push({
        id: `alert_vis_${v.id}`,
        severity: 'critical',
        titleEn: `Biosecurity Alert: Visitor ${v.person_name}`,
        titleHi: `बायोसिक्योरिटी अलर्ट: ${v.person_name}`,
        detailEn: v.visited_other_farm_48h
          ? 'Visited another poultry farm in last 48h! Sanitize shed gate immediately.'
          : 'Entered without footbath disinfection!',
        detailHi: v.visited_other_farm_48h
          ? '48 घंटे में दूसरे फार्म से आए हैं! गेट पर तुरंत दवा छिड़काव करें।'
          : 'बिना फुटबाथ/सैनिटाइज़र के प्रवेश!',
        actionTab: 'health'
      });
    }
  }

  // 6. Mortality Spike, Brooding Temp & FCR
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
          detailEn: `Daily loss ${dailyPct.toFixed(1)}%. Check disease identifier & isolate sick birds.`,
          detailHi: `दैनिक मृत्यु ${dailyPct.toFixed(1)}%। बीमारी पहचान टूल देखें और बीमार पक्षी अलग करें।`,
          actionTab: 'health'
        });
      }
    }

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
          detailEn: `Target for Day ${m.ageDays} is ${m.targetTempC}°C. Check heater/fogger.`,
          detailHi: `दिन ${m.ageDays} के लिए सही तापमान ${m.targetTempC}°C है। हीटर/फवारा जांचें।`,
          actionTab: 'iot'
        });
      }
    }

    if (m.ageDays >= 35 && m.fcr > 3.2) {
      alerts.push({
        id: `alert_fcr_${m.batch.id}`,
        severity: 'warning',
        titleEn: `High FCR (${m.fcr.toFixed(2)}) in ${m.batch.name}`,
        titleHi: `${m.batch.name} में FCR ज़्यादा (${m.fcr.toFixed(2)})`,
        detailEn: 'Check feed wastage, deworming, and add hydroponic green fodder.',
        detailHi: 'दाने की बर्बादी व डिवॉर्मिंग जांचें, हाइड्रोपोनिक चारा बढ़ाएं।',
        actionTab: 'entry'
      });
    }
  }

  // 7. Low Inventory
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

  // 8. High Udhar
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

/** Copies text using the Clipboard API with a textarea fallback for LAN / WebView contexts. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for non-HTTPS LAN / WebView contexts
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

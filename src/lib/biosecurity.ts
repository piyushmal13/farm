import type { FarmData, HealthEvent } from '../types';
import {
  addDaysISO,
  daysBetween,
  getGavranBenchmarks,
  todayISO
} from './poultry';

/**
 * Conservative meat-withdrawal periods (days) keyed by lowercase active-ingredient keyword.
 * Eggs & layer precautions:
 * - oxytetracycline: meat 10d, eggs 7d
 * - enrofloxacin: meat 14d, eggs 14d / avoid in laying hens
 * - albendazole: meat 14d, eggs 10d
 * - levamisole: meat 10d, eggs 14d
 * - doxycycline: meat 7d, avoid in laying hens
 * - tylosin: meat 5d, eggs 2d
 * - amprolium: meat 3d, eggs 2d
 * - piperazine: meat 2d, eggs 2d
 */
export const WITHDRAWAL_DAYS_BY_KEYWORD: Record<string, number> = {
  oxytetracycline: 10,
  enrofloxacin: 14,
  albendazole: 14,
  levamisole: 10,
  doxycycline: 7,
  tylosin: 5,
  amprolium: 3,
  piperazine: 2
};

interface DrugAdvisory {
  label: string;
  eggDays: number | null;
  avoidLayers: boolean;
}

const DRUG_ADVISORIES_BY_KEYWORD: Record<string, DrugAdvisory> = {
  oxytetracycline: { label: 'Oxytetracycline', eggDays: 7, avoidLayers: false },
  enrofloxacin: { label: 'Enrofloxacin', eggDays: 14, avoidLayers: true },
  albendazole: { label: 'Albendazole', eggDays: 10, avoidLayers: false },
  levamisole: { label: 'Levamisole', eggDays: 14, avoidLayers: false },
  doxycycline: { label: 'Doxycycline', eggDays: null, avoidLayers: true },
  tylosin: { label: 'Tylosin', eggDays: 2, avoidLayers: false },
  amprolium: { label: 'Amprolium', eggDays: 2, avoidLayers: false },
  piperazine: { label: 'Piperazine', eggDays: 2, avoidLayers: false }
};

export interface BiosecurityFactor {
  label: string;
  points: number;
  maxPoints: number;
  tip: string;
}

export type BiosecurityGrade = 'A' | 'B' | 'C' | 'D';

export interface BiosecurityScoreResult {
  score: number;
  grade: BiosecurityGrade;
  factors: BiosecurityFactor[];
}

export interface WithdrawalStatus {
  safeToSell: boolean;
  clearDate: string;
  lastTreatment: string;
  reason: string;
}

function parseISODatePrefix(value: string | undefined | null): string {
  if (!value) return '';
  const prefix = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(prefix)) return '';
  const parsed = new Date(`${prefix}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== prefix) {
    return '';
  }
  return prefix;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function gradeFromScore(score: number): BiosecurityGrade {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 50) return 'C';
  return 'D';
}

function scoreVaccineTimeliness(data: FarmData, today: string): BiosecurityFactor {
  const maxPoints = 30;
  const activeBatches = data.batches.filter((b) => !b.deleted && b.status === 'active');
  const inactiveBatchIds = new Set(
    data.batches.filter((b) => !b.deleted && b.status !== 'active').map((b) => b.id)
  );

  const vaccines = data.health_events.filter(
    (h) => !h.deleted && h.type === 'vaccine' && !inactiveBatchIds.has(h.batch_id)
  );

  const dueOrPast = vaccines.filter((v) => {
    if (v.status === 'done' || v.status === 'skipped') return true;
    const sched = parseISODatePrefix(v.scheduled_date);
    return sched !== '' && sched <= today;
  });

  if (dueOrPast.length === 0) {
    if (vaccines.length > 0) {
      return {
        label: 'Vaccine Timeliness',
        points: maxPoints,
        maxPoints,
        tip: 'All scheduled vaccinations are upcoming and on track.'
      };
    }
    const oldestActiveAge = activeBatches.reduce((maxAge, b) => {
      const hatch = parseISODatePrefix(b.hatch_date);
      return hatch ? Math.max(maxAge, daysBetween(hatch, today)) : maxAge;
    }, 0);

    if (activeBatches.length > 0 && oldestActiveAge >= 6) {
      return {
        label: 'Vaccine Timeliness',
        points: 10,
        maxPoints,
        tip: 'No vaccination records found for active chicks >= 6 days old; log Marek, Lasota (RD) & IBD schedules.'
      };
    }
    if (activeBatches.length > 0) {
      return {
        label: 'Vaccine Timeliness',
        points: 25,
        maxPoints,
        tip: 'Verify Day 1 Marek vaccination and prepare Day 6 Ranikhet F1 / Lasota schedule.'
      };
    }
    return {
      label: 'Vaccine Timeliness',
      points: 15,
      maxPoints,
      tip: 'Add an active flock batch to auto-generate and track Gavran vaccination timeliness.'
    };
  }

  let earnedWeight = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let lateDoneCount = 0;
  let skippedCount = 0;

  for (const v of dueOrPast) {
    const sched = parseISODatePrefix(v.scheduled_date);
    const done = parseISODatePrefix(v.done_date);

    if (v.status === 'done') {
      if (!sched || !done || done <= sched) {
        earnedWeight += 1;
      } else {
        const lateDays = daysBetween(sched, done);
        if (lateDays <= 1) {
          earnedWeight += 0.9;
        } else if (lateDays <= 3) {
          earnedWeight += 0.65;
          lateDoneCount += 1;
        } else {
          earnedWeight += 0.4;
          lateDoneCount += 1;
        }
      }
    } else if (v.status === 'skipped') {
      skippedCount += 1;
    } else if (sched === today) {
      earnedWeight += 0.5;
      dueTodayCount += 1;
    } else {
      // Overdue pending vaccine
      overdueCount += 1;
    }
  }

  const points = clamp(Math.round((earnedWeight / dueOrPast.length) * maxPoints), 0, maxPoints);

  let tip = 'All due vaccines administered on schedule.';
  if (overdueCount > 0) {
    tip = `${overdueCount} due vaccine(s) overdue; administer immediately and update lot numbers.`;
  } else if (skippedCount > 0) {
    tip = `${skippedCount} scheduled vaccine(s) skipped; consult vet to close immunity gaps.`;
  } else if (dueTodayCount > 0) {
    tip = `${dueTodayCount} vaccine(s) due today; complete cold-chain dosing before evening.`;
  } else if (lateDoneCount > 0) {
    tip = `${lateDoneCount} vaccine(s) were given late; administer upcoming boosters strictly on due date.`;
  }

  return {
    label: 'Vaccine Timeliness',
    points,
    maxPoints,
    tip
  };
}

function scoreGateBiosecurity(data: FarmData, today: string): BiosecurityFactor {
  const maxPoints = 30;
  const activeVisitors = data.visitor_logs.filter((v) => !v.deleted);

  const recentVisitors = activeVisitors.filter((v) => {
    const entryDate = parseISODatePrefix(v.entry_time);
    return entryDate !== '' && entryDate <= today && daysBetween(entryDate, today) <= 30;
  });

  // Fall back to all recorded visitor logs if none fall in the last 30 days (e.g. historical snapshots).
  const evaluated = recentVisitors.length > 0 ? recentVisitors : activeVisitors;

  if (evaluated.length === 0) {
    const hasActivity =
      data.batches.some((b) => !b.deleted && b.status === 'active') ||
      data.staff_attendance.some((s) => !s.deleted);

    return {
      label: 'Gate Footbath/Sanitizer & 48h Isolation',
      points: hasActivity ? 18 : 15,
      maxPoints,
      tip: 'Log all visitors, feed trucks, and staff at the gate with footbath, spray & 48h other-farm checks.'
    };
  }

  const total = evaluated.length;
  let footbathOk = 0;
  let sprayOk = 0;
  let isolatedOk = 0;
  let recent48hBreaches = 0;

  for (const v of evaluated) {
    if (Number(v.footbath_done) > 0) footbathOk += 1;
    if (Number(v.sanitizer_spray_done) > 0) sprayOk += 1;
    if (!Number(v.visited_other_farm_48h)) {
      isolatedOk += 1;
    } else {
      const entryDate = parseISODatePrefix(v.entry_time);
      if (!entryDate || daysBetween(entryDate, today) <= 7) {
        recent48hBreaches += 1;
      }
    }
  }

  const footbathPts = (footbathOk / total) * 10;
  const sprayPts = (sprayOk / total) * 10;
  // Penalize 48h cross-farm breaches aggressively since one breach risks Ranikhet / AI introduction.
  const isolationPts = Math.max(0, (isolatedOk / total) * 10 - recent48hBreaches * 4);
  const points = clamp(Math.round(footbathPts + sprayPts + isolationPts), 0, maxPoints);

  const missingFootbath = total - footbathOk;
  const missingSpray = total - sprayOk;
  const total48hBreaches = total - isolatedOk;

  let tip = 'All gate entries completed footbath, sanitizer spray & 48h isolation checks.';
  if (total48hBreaches > 0) {
    tip = `${total48hBreaches} visitor(s) visited another farm within 48h; enforce strict 48h downtime & gate disinfection.`;
  } else if (missingFootbath > 0 || missingSpray > 0) {
    tip = `Incomplete gate disinfection (${missingFootbath} without footbath, ${missingSpray} without spray); refresh disinfectant daily.`;
  }

  return {
    label: 'Gate Footbath/Sanitizer & 48h Isolation',
    points,
    maxPoints,
    tip
  };
}

function scoreMortalityControl(data: FarmData, today: string): BiosecurityFactor {
  const maxPoints = 25;
  const activeBatches = data.batches.filter((b) => !b.deleted && b.status === 'active');
  const activeBatchIds = new Set(activeBatches.map((b) => b.id));
  const inactiveBatchIds = new Set(
    data.batches.filter((b) => !b.deleted && b.status !== 'active').map((b) => b.id)
  );

  const validLogs = data.daily_logs.filter((l) => {
    if (l.deleted || inactiveBatchIds.has(l.batch_id)) return false;
    const d = parseISODatePrefix(l.date);
    return d !== '' && d <= today;
  });

  const windowStart = addDaysISO(today, -7);
  const logs7d = validLogs.filter((l) => l.date >= windowStart);
  const mort7d = logs7d.reduce((sum, l) => sum + Math.max(0, Number(l.mortality) || 0), 0);

  if (activeBatches.length === 0) {
    if (logs7d.length === 0) {
      return {
        label: '7-day Mortality Control',
        points: 15,
        maxPoints,
        tip: 'Add an active flock batch and daily logs to monitor 7-day mortality against the <1% target.'
      };
    }
    const points = mort7d === 0 ? maxPoints : clamp(Math.round(22 - mort7d * 4), 0, maxPoints);
    return {
      label: '7-day Mortality Control',
      points,
      maxPoints,
      tip:
        mort7d === 0
          ? 'Zero mortality recorded in the last 7 days.'
          : `${mort7d} bird death(s) logged in 7 days; attach batch count to verify <1% threshold.`
    };
  }

  const totalInitial = activeBatches.reduce(
    (sum, b) => sum + Math.max(0, Number(b.initial_chicks) || 0),
    0
  );
  const priorMortality = validLogs
    .filter((l) => activeBatchIds.has(l.batch_id) && l.date < windowStart)
    .reduce((sum, l) => sum + Math.max(0, Number(l.mortality) || 0), 0);

  const flockAtWindowStart = Math.max(0, totalInitial - priorMortality);

  if (logs7d.length === 0 && flockAtWindowStart > 0) {
    return {
      label: '7-day Mortality Control',
      points: 18,
      maxPoints,
      tip: 'No daily mortality logs in the last 7 days; record daily checks to confirm mortality remains <1%.'
    };
  }

  const mortPct = flockAtWindowStart > 0 ? (mort7d / flockAtWindowStart) * 100 : mort7d > 0 ? 5 : 0;

  let points: number;
  if (mortPct < 1) {
    points = maxPoints;
  } else if (mortPct < 2) {
    points = 18;
  } else if (mortPct < 3.5) {
    points = 10;
  } else if (mortPct < 5) {
    points = 4;
  } else {
    points = 0;
  }

  const infectiousCauses = new Set(['ranikhet', 'gumboro', 'coccidiosis', 'crd_respiratory', 'fowl_pox']);
  const hasInfectiousCause = logs7d.some(
    (l) => Number(l.mortality) > 0 && infectiousCauses.has(l.mortality_cause)
  );

  let tip: string;
  if (mortPct < 1 && !hasInfectiousCause) {
    tip = `7-day mortality is ${mortPct.toFixed(2)}% (${mort7d} birds), safely below the 1% threshold.`;
  } else if (mortPct < 1 && hasInfectiousCause) {
    tip = `7-day mortality is ${mortPct.toFixed(2)}%, but infectious cause(s) were logged; isolate sick birds immediately.`;
  } else {
    tip = `7-day mortality is ${mortPct.toFixed(2)}% (${mort7d} birds, target <1%); isolate sick birds, check litter/water & consult vet.`;
  }

  return {
    label: '7-day Mortality Control',
    points,
    maxPoints,
    tip
  };
}

function scoreShedTemp(tempC: number, ageDays: number | null): { points: number; issue: string | null } {
  const maxTempPts = 7;
  if (ageDays !== null && ageDays <= 21) {
    const target = getGavranBenchmarks(ageDays).targetTempC;
    const diff = Math.abs(tempC - target);
    if (diff <= 2.5) return { points: maxTempPts, issue: null };
    if (diff <= 4) {
      return {
        points: 4,
        issue: `brooder temp ${tempC}°C deviates from ${target}°C target`
      };
    }
    return {
      points: diff <= 6 ? 2 : 0,
      issue: `brooder temp ${tempC}°C off target (${target}°C) — check heater/curtains`
    };
  }

  // Grower / finisher / adult Gavran comfort band
  if (tempC >= 18 && tempC <= 31) return { points: maxTempPts, issue: null };
  if ((tempC >= 15 && tempC < 18) || (tempC > 31 && tempC <= 34)) {
    return {
      points: 4,
      issue: `shed temp ${tempC}°C outside optimal 18–31°C band`
    };
  }
  if ((tempC >= 12 && tempC < 15) || (tempC > 34 && tempC <= 36)) {
    return {
      points: 2,
      issue: `shed temp ${tempC}°C causing thermal stress`
    };
  }
  return {
    points: 0,
    issue: `critical shed temp ${tempC}°C — activate foggers/fans or brooder heat`
  };
}

function scoreAmmonia(ammoniaPpm: number): { points: number; issue: string | null } {
  if (ammoniaPpm <= 10) return { points: 8, issue: null };
  if (ammoniaPpm <= 15) {
    return {
      points: 6,
      issue: `ammonia ${ammoniaPpm} ppm (keep <10 ppm via cross-ventilation)`
    };
  }
  if (ammoniaPpm <= 20) {
    return {
      points: 4,
      issue: `elevated ammonia ${ammoniaPpm} ppm — turn dry litter & apply lime`
    };
  }
  if (ammoniaPpm <= 25) {
    return {
      points: 2,
      issue: `high ammonia ${ammoniaPpm} ppm — respiratory/CRD risk`
    };
  }
  return {
    points: 0,
    issue: `critical ammonia ${ammoniaPpm} ppm (>25 ppm) — remove wet litter immediately`
  };
}

function scoreShedClimate(data: FarmData, today: string): BiosecurityFactor {
  const maxPoints = 15;
  const activeBatches = data.batches.filter((b) => !b.deleted && b.status === 'active');

  const getAgeForShed = (shed: string): number | null => {
    const shedBatches = activeBatches.filter((b) => b.shed === shed);
    const pool = shedBatches.length > 0 ? shedBatches : activeBatches;
    if (pool.length === 0) return null;
    // Use youngest batch age if multiple batches share a shed so brooding heat needs take priority.
    const ages = pool
      .map((b) => parseISODatePrefix(b.hatch_date))
      .filter((d) => d !== '')
      .map((d) => daysBetween(d, today));
    return ages.length > 0 ? Math.min(...ages) : null;
  };

  const validIot = data.iot_readings
    .filter((r) => !r.deleted && Number.isFinite(Number(r.temp_c)) && Number.isFinite(Number(r.ammonia_ppm)))
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));

  if (validIot.length > 0) {
    // Take latest reading per shed so an issue in one shed is not masked.
    const latestByShed = new Map<string, (typeof validIot)[number]>();
    for (const r of validIot) {
      const key = r.shed || 'default';
      if (!latestByShed.has(key)) latestByShed.set(key, r);
    }

    const readings = Array.from(latestByShed.values());
    let totalPts = 0;
    const issues: string[] = [];

    for (const r of readings) {
      const tempEval = scoreShedTemp(Number(r.temp_c), getAgeForShed(r.shed));
      const nh3Eval = scoreAmmonia(Number(r.ammonia_ppm));
      let shedPts = tempEval.points + nh3Eval.points;

      const hum = Number(r.humidity);
      if (Number.isFinite(hum) && (hum > 80 || hum < 30)) {
        shedPts = Math.max(0, shedPts - 1);
        issues.push(`humidity ${hum}% (keep 45–75%)`);
      }
      if (tempEval.issue) issues.push(`${r.shed || 'Shed'}: ${tempEval.issue}`);
      if (nh3Eval.issue) issues.push(`${r.shed || 'Shed'}: ${nh3Eval.issue}`);

      totalPts += shedPts;
    }

    const points = clamp(Math.round(totalPts / readings.length), 0, maxPoints);
    const tip =
      issues.length === 0
        ? 'Shed temperature and ammonia (<10 ppm) are within healthy biosecurity limits.'
        : issues.slice(0, 2).join('; ') + '.';

    return {
      label: 'Shed Climate/Ammonia',
      points,
      maxPoints,
      tip
    };
  }

  // Fallback to daily log temperature if IoT sensor readings are absent.
  const latestTempLog = data.daily_logs
    .filter((l) => !l.deleted && l.temp_c !== null && Number.isFinite(Number(l.temp_c)))
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  if (latestTempLog) {
    const batch = activeBatches.find((b) => b.id === latestTempLog.batch_id);
    const tempEval = scoreShedTemp(Number(latestTempLog.temp_c), getAgeForShed(batch?.shed || ''));
    const points = clamp(tempEval.points + 4, 0, maxPoints);
    return {
      label: 'Shed Climate/Ammonia',
      points,
      maxPoints,
      tip: tempEval.issue
        ? `${tempEval.issue}; also log shed ammonia ppm (target <10 ppm).`
        : 'Temperature looks good; log shed ammonia ppm (<10 ppm target) for complete climate scoring.'
    };
  }

  return {
    label: 'Shed Climate/Ammonia',
    points: 8,
    maxPoints,
    tip: 'Log shed temperature and ammonia ppm (target <10 ppm) to monitor respiratory biosecurity.'
  };
}

/**
 * Computes an overall 0-100 farm biosecurity score across external & internal pillars:
 * - Vaccine Timeliness (30 pts)
 * - Gate Footbath/Sanitizer & 48h Isolation (30 pts)
 * - 7-day Mortality Control (25 pts)
 * - Shed Climate/Ammonia (15 pts)
 */
export function computeBiosecurityScore(data: FarmData): BiosecurityScoreResult {
  const today = todayISO();
  const factors: BiosecurityFactor[] = [
    scoreVaccineTimeliness(data, today),
    scoreGateBiosecurity(data, today),
    scoreMortalityControl(data, today),
    scoreShedClimate(data, today)
  ];

  const score = clamp(
    factors.reduce((sum, f) => sum + f.points, 0),
    0,
    100
  );

  return {
    score,
    grade: gradeFromScore(score),
    factors
  };
}

/**
 * Evaluates drug residue withdrawal status from completed health events using
 * conservative withdrawal days in `WITHDRAWAL_DAYS_BY_KEYWORD`.
 */
export function computeWithdrawalStatus(healthEvents: HealthEvent[]): WithdrawalStatus {
  const today = todayISO();
  const keywordEntries = Object.entries(WITHDRAWAL_DAYS_BY_KEYWORD);

  let governing: {
    clearDate: string;
    treatDate: string;
    days: number;
    eventName: string;
    matchedKeywords: string[];
  } | null = null;

  for (const ev of healthEvents) {
    if (ev.deleted || ev.status !== 'done' || ev.type === 'biosecurity') continue;

    const treatDate = parseISODatePrefix(ev.done_date) || parseISODatePrefix(ev.scheduled_date);
    if (!treatDate) continue;

    // For medicine/deworm check name + notes; for vaccine check name only to avoid false triggers in notes.
    const searchSpace =
      ev.type === 'vaccine'
        ? (ev.name || '').toLowerCase()
        : `${ev.name || ''} ${ev.notes || ''}`.toLowerCase();

    const matchedKeywords: string[] = [];
    let maxDays = 0;

    for (const [keyword, days] of keywordEntries) {
      if (searchSpace.includes(keyword)) {
        matchedKeywords.push(keyword);
        if (days > maxDays) maxDays = days;
      }
    }

    if (matchedKeywords.length === 0 || maxDays <= 0) continue;

    const clearDate = addDaysISO(treatDate, maxDays);
    if (
      !governing ||
      clearDate > governing.clearDate ||
      (clearDate === governing.clearDate && treatDate > governing.treatDate)
    ) {
      governing = {
        clearDate,
        treatDate,
        days: maxDays,
        eventName: ev.name || DRUG_ADVISORIES_BY_KEYWORD[matchedKeywords[0]]?.label || matchedKeywords[0],
        matchedKeywords
      };
    }
  }

  if (!governing) {
    return {
      safeToSell: true,
      clearDate: '',
      lastTreatment: '',
      reason: 'No active withdrawal period (no regulated medication events recorded).'
    };
  }

  const matchedDetails = governing.matchedKeywords
    .map((k) => DRUG_ADVISORIES_BY_KEYWORD[k])
    .filter((d): d is DrugAdvisory => Boolean(d));

  const drugLabelList = matchedDetails.map((d) => d.label).join(' + ');
  const nameLower = governing.eventName.toLowerCase();
  const hasKeywordInName = governing.matchedKeywords.some((k) => nameLower.includes(k));
  const lastTreatment = hasKeywordInName
    ? `${governing.eventName} (${governing.treatDate})`
    : `${governing.eventName} [${drugLabelList}] (${governing.treatDate})`;

  const avoidLayers = matchedDetails.some((d) => d.avoidLayers);
  const maxEggDays = matchedDetails.reduce((max, d) => (d.eggDays && d.eggDays > max ? d.eggDays : max), 0);
  const eggClearDate = maxEggDays > 0 ? addDaysISO(governing.treatDate, maxEggDays) : '';

  const safeToSell = today >= governing.clearDate;

  const advisories: string[] = [];
  if (avoidLayers) {
    advisories.push('avoid in laying hens');
  } else if (eggClearDate && eggClearDate > today) {
    advisories.push(`discard eggs until ${eggClearDate} (${maxEggDays}d egg withdrawal)`);
  }
  const advisorySuffix = advisories.length > 0 ? ` — ${advisories.join('; ')}` : '';

  if (!safeToSell) {
    const remainingDays = daysBetween(today, governing.clearDate);
    return {
      safeToSell: false,
      clearDate: governing.clearDate,
      lastTreatment,
      reason: `Withdrawal hold active until ${governing.clearDate} (${remainingDays}d left of ${governing.days}d period after ${drugLabelList} on ${governing.treatDate})${advisorySuffix}.`
    };
  }

  return {
    safeToSell: true,
    clearDate: governing.clearDate,
    lastTreatment,
    reason: `Cleared for meat sale since ${governing.clearDate} (${governing.days}d withdrawal after ${drugLabelList} on ${governing.treatDate} completed)${advisorySuffix}.`
  };
}

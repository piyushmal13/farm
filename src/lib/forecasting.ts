import type { BatchMetrics } from '../types';
import { addDaysISO, formatINR, getGavranBenchmarks, todayISO } from './poultry';

export const DEFAULT_TARGET_SALE_DAYS = 85;
export const DEFAULT_MARKET_RATE_PER_KG = 340;
export const DEFAULT_FEED_COST_PER_KG = 42;

const MIN_OPTIMIZER_HORIZON_DAYS = 140;

export interface BatchForecast {
  optimalSaleDate: string;
  daysRemaining: number;
  projectedWeightG: number;
  feedNeededKg: number;
  projectedFeedCost: number;
  profitPerDayPeak: number;
  advice: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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

/**
 * Marginal daily live-weight gain (g/bird/day) for Gavran / Desi poultry.
 * Mirrors `getGavranBenchmarks` up to Day 85 and models natural late-finisher
 * growth tapering past Day 85 so marginal FCR rises as birds approach maturity.
 */
function dailyBenchmarkGainG(day: number): number {
  if (day <= 21) return 8.8;
  if (day <= 56) return 16;
  if (day <= 85) return 20;
  if (day <= 110) return 20 * Math.max(0.15, 1 - (day - 85) * 0.034);
  return 3 * Math.exp(-(day - 110) * 0.08);
}

/**
 * Daily feed intake (g/bird/day), extending `getGavranBenchmarks` past Day 85.
 */
function dailyBenchmarkFeedG(day: number): number {
  if (day <= 85) {
    return getGavranBenchmarks(day).dailyFeedGPerBird;
  }
  return 72 + Math.min(10, (day - 85) * 0.4);
}

function buildAdvice(params: {
  ageDays: number;
  optimalDay: number;
  daysRemaining: number;
  targetDays: number;
  optimalSaleDate: string;
  projectedWeightG: number;
  profitPerDayPeak: number;
  growthScale: number;
  fcr: number;
  mortalityPct: number;
}): string {
  const {
    ageDays,
    optimalDay,
    daysRemaining,
    targetDays,
    optimalSaleDate,
    projectedWeightG,
    profitPerDayPeak,
    growthScale,
    fcr,
    mortalityPct
  } = params;

  const notes: string[] = [];

  if (daysRemaining === 0) {
    notes.push(
      `Harvest now (Day ${ageDays}): flock is at or past peak profit/day (${formatINR(profitPerDayPeak)}/day, ~${projectedWeightG} g/bird).`
    );
  } else {
    notes.push(
      `Optimal harvest on ${optimalSaleDate} (Day ${optimalDay}, in ${daysRemaining}d) at ~${projectedWeightG} g/bird for peak ${formatINR(profitPerDayPeak)}/day.`
    );
    const deltaVsTarget = optimalDay - targetDays;
    if (deltaVsTarget > 3) {
      notes.push(
        `Holding ${deltaVsTarget}d past your Day-${targetDays} target adds margin before growth slows.`
      );
    } else if (deltaVsTarget < -3) {
      notes.push(
        `Selling ${Math.abs(deltaVsTarget)}d earlier than your Day-${targetDays} target avoids late-stage feed drag.`
      );
    } else {
      notes.push(`Aligns closely with your Day-${targetDays} harvest target.`);
    }
  }

  if (fcr > 2.7) {
    notes.push(
      `Elevated FCR (${fcr.toFixed(2)}): check feeder wastage and supplement with hydroponic greens or azolla.`
    );
  } else if (growthScale < 0.9) {
    notes.push(
      `Body weight trails Gavran benchmark; boost finisher energy/protein density to hit market weight on schedule.`
    );
  }

  if (mortalityPct > 5) {
    notes.push(
      `Mortality at ${mortalityPct.toFixed(1)}%: tighten biosecurity and avoid stress before live-bird lifting.`
    );
  }

  return notes.join(' ');
}

/**
 * Projects batch growth, remaining feed requirement, feed cost, and the
 * harvest date that maximizes net profit per batch-day (`profitPerDayPeak`).
 */
export function forecastBatchFinish(
  metrics: BatchMetrics,
  targetSaleDays?: number
): BatchForecast {
  const ageDays = Math.max(0, Math.round(Number(metrics.ageDays) || 0));
  const aliveBirds = Math.max(0, Number(metrics.aliveBirds) || 0);
  const latestWeightG = Math.max(0, Number(metrics.latestWeightG) || 0);
  const totalExpense = Math.max(0, Number(metrics.totalExpense) || 0);
  const totalRevenue = Math.max(0, Number(metrics.totalRevenue) || 0);
  const fcr = Math.max(0, Number(metrics.fcr) || 0);
  const mortalityPct = Math.max(0, Number(metrics.mortalityPct) || 0);

  const batchTargetDays = Number(metrics.batch?.target_sale_days);
  const requestedTarget = Number(targetSaleDays);
  const resolvedTargetDays =
    Number.isFinite(requestedTarget) && requestedTarget > 0
      ? Math.round(requestedTarget)
      : Number.isFinite(batchTargetDays) && batchTargetDays > 0
        ? Math.round(batchTargetDays)
        : DEFAULT_TARGET_SALE_DAYS;

  const parsedHatch = parseISODatePrefix(metrics.batch?.hatch_date);
  const effectiveHatchDate = parsedHatch || addDaysISO(todayISO(), -ageDays);

  if (aliveBirds <= 0) {
    const netProfit = totalRevenue - totalExpense;
    return {
      optimalSaleDate: addDaysISO(effectiveHatchDate, ageDays),
      daysRemaining: 0,
      projectedWeightG: Math.round(latestWeightG),
      feedNeededKg: 0,
      projectedFeedCost: 0,
      profitPerDayPeak: round2(netProfit / Math.max(1, ageDays)),
      advice:
        'No active birds remaining in batch; close batch and review final mortality and P&L.'
    };
  }

  const benchAtAge = getGavranBenchmarks(ageDays).targetWeightG;
  const startingWeightG = latestWeightG > 0 ? latestWeightG : benchAtAge;
  const growthScale =
    ageDays >= 7 && latestWeightG > 0 && benchAtAge > 0
      ? clamp(latestWeightG / benchAtAge, 0.75, 1.3)
      : 1;

  let feedScale = 1;
  if (metrics.expectedFeedKgToDate > 0 && metrics.totalFeedKg > 0) {
    const ratio = metrics.totalFeedKg / metrics.expectedFeedKgToDate;
    feedScale = clamp(0.5 + 0.5 * ratio, 0.85, 1.25);
  } else if (fcr > 0) {
    feedScale = clamp(fcr / 2.6, 0.85, 1.25);
  }

  const horizonDays = Math.max(
    MIN_OPTIMIZER_HORIZON_DAYS,
    resolvedTargetDays + 30,
    ageDays + 30
  );

  let simWeightG = startingWeightG;
  let cumFeedKg = 0;

  let optimalDay = Math.max(1, ageDays);
  let bestProfitPerDay = -Infinity;
  let optimalWeightG = simWeightG;
  let optimalFeedKg = 0;

  const evaluateDay = (day: number, weightG: number, feedKg: number) => {
    const liveMassKg = (aliveBirds * weightG) / 1000;
    const projectedRev = totalRevenue + liveMassKg * DEFAULT_MARKET_RATE_PER_KG;
    const projectedCost = totalExpense + feedKg * DEFAULT_FEED_COST_PER_KG;
    const netProfit = projectedRev - projectedCost;
    const profitPerDay = netProfit / Math.max(1, day);

    if (profitPerDay > bestProfitPerDay) {
      bestProfitPerDay = profitPerDay;
      optimalDay = day;
      optimalWeightG = weightG;
      optimalFeedKg = feedKg;
    }
  };

  if (ageDays >= 1) {
    evaluateDay(ageDays, simWeightG, cumFeedKg);
  }

  for (let d = ageDays + 1; d <= horizonDays; d++) {
    simWeightG += dailyBenchmarkGainG(d) * growthScale;
    const dailyFeedKg = (aliveBirds * dailyBenchmarkFeedG(d) * feedScale) / 1000;
    cumFeedKg += dailyFeedKg;
    evaluateDay(d, simWeightG, cumFeedKg);
  }

  const daysRemaining = Math.max(0, optimalDay - ageDays);
  const optimalSaleDate = addDaysISO(effectiveHatchDate, optimalDay);
  const projectedWeightG = Math.round(optimalWeightG);
  const feedNeededKg = round2(optimalFeedKg);
  const projectedFeedCost = round2(feedNeededKg * DEFAULT_FEED_COST_PER_KG);
  const profitPerDayPeak = round2(Number.isFinite(bestProfitPerDay) ? bestProfitPerDay : 0);

  const advice = buildAdvice({
    ageDays,
    optimalDay,
    daysRemaining,
    targetDays: resolvedTargetDays,
    optimalSaleDate,
    projectedWeightG,
    profitPerDayPeak,
    growthScale,
    fcr,
    mortalityPct
  });

  return {
    optimalSaleDate,
    daysRemaining,
    projectedWeightG,
    feedNeededKg,
    projectedFeedCost,
    profitPerDayPeak,
    advice
  };
}

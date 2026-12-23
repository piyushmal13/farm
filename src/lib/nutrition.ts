export type FeedCategory = 'grain' | 'protein' | 'mineral' | 'green';

export type FeedStage = 'Starter' | 'Grower' | 'Finisher' | 'Layer';

export type RationStatus = 'balanced' | 'low_protein' | 'low_energy';

export interface FeedIngredient {
  id: string;
  name: string;
  category: FeedCategory;
  pricePerKg: number;
  cpPct: number;
  meKcal: number;
  maxPct: number;
  /** Calcium percentage on as-formulated basis where significant (e.g. Shell Grit ~38% Ca). */
  caPct?: number;
}

export interface StageTarget {
  cpPct: number;
  meKcal: number;
  dailyGramsPerBird: number;
  cpRangePct: readonly [number, number];
  meRangeKcal: readonly [number, number];
  caPct?: number;
  ageWeeks: string;
}

export interface RationResult {
  totalKg: number;
  costPerKg: number;
  dailyBatchCost: number;
  cpPct: number;
  targetCpPct: number;
  meKcal: number;
  targetMeKcal: number;
  greenSharePct: number;
  dailySavingsInr: number;
  status: RationStatus;
}

export interface ShedEquipmentResult {
  requiredSqFt: number;
  drinkersNeeded: number;
  feedersNeeded: number;
  brooderBulbsNeeded: number;
  stageLabel: string;
}

const DEFAULT_COMMERCIAL_FEED_PRICE_INR = 42;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Desi/native poultry feed ingredients with Indian market pricing (INR/kg),
 * Crude Protein (CP%), Metabolizable Energy (kcal/kg ME), and safe max inclusion %.
 * Hydroponic Maize Sprouts (Day 7-9) and Azolla are specified on DM-equivalent basis
 * for uniform ration CP/ME balancing alongside dry concentrates.
 */
export const FEED_INGREDIENTS: FeedIngredient[] = [
  {
    id: 'maize',
    name: 'Yellow Maize',
    category: 'grain',
    pricePerKg: 26,
    cpPct: 8.5,
    meKcal: 3350,
    maxPct: 65
  },
  {
    id: 'sbm',
    name: 'Soybean Meal (SBM)',
    category: 'protein',
    pricePerKg: 52,
    cpPct: 45,
    meKcal: 2350,
    maxPct: 35
  },
  {
    id: 'gnc',
    name: 'Groundnut Cake (GNC)',
    category: 'protein',
    pricePerKg: 44,
    cpPct: 42,
    meKcal: 2700,
    maxPct: 20
  },
  {
    id: 'rice_polish',
    name: 'Rice Polish',
    category: 'grain',
    pricePerKg: 20,
    cpPct: 12.5,
    meKcal: 2200,
    maxPct: 20
  },
  {
    id: 'shell_grit',
    name: 'Shell Grit',
    category: 'mineral',
    pricePerKg: 10,
    cpPct: 0,
    meKcal: 0,
    maxPct: 10,
    caPct: 38
  },
  {
    id: 'mineral_premix',
    name: 'Mineral+Vitamin Premix',
    category: 'mineral',
    pricePerKg: 180,
    cpPct: 0,
    meKcal: 0,
    maxPct: 3
  },
  {
    id: 'hydroponic_sprouts',
    name: 'Hydroponic Maize Sprouts',
    category: 'green',
    pricePerKg: 5,
    cpPct: 14,
    meKcal: 2650,
    maxPct: 25
  },
  {
    id: 'azolla',
    name: 'Fresh Azolla',
    category: 'green',
    pricePerKg: 2,
    cpPct: 22,
    meKcal: 1650,
    maxPct: 15
  }
];

/**
 * Nutrient & daily intake targets for Desi/native chickens across production stages.
 * - Starter (0-8w): 18-20% CP, 2600-2700 kcal/kg ME
 * - Grower (9-20w): 14-16% CP, 2700-2800 kcal/kg ME
 * - Finisher: 16% CP, 2800 kcal/kg ME
 * - Layer/Breeder: 14-16% CP, 2500-2700 kcal/kg ME, 3.0-3.5% Ca
 */
export const STAGE_TARGETS: Record<FeedStage, StageTarget> = {
  Starter: {
    cpPct: 19,
    meKcal: 2650,
    dailyGramsPerBird: 40,
    cpRangePct: [18, 20],
    meRangeKcal: [2600, 2700],
    ageWeeks: '0-8w'
  },
  Grower: {
    cpPct: 15,
    meKcal: 2750,
    dailyGramsPerBird: 70,
    cpRangePct: [14, 16],
    meRangeKcal: [2700, 2800],
    ageWeeks: '9-20w'
  },
  Finisher: {
    cpPct: 16,
    meKcal: 2800,
    dailyGramsPerBird: 90,
    cpRangePct: [16, 16],
    meRangeKcal: [2800, 2800],
    ageWeeks: 'Finisher'
  },
  Layer: {
    cpPct: 15,
    meKcal: 2600,
    dailyGramsPerBird: 105,
    cpRangePct: [14, 16],
    meRangeKcal: [2500, 2700],
    caPct: 3.25,
    ageWeeks: '20w+'
  }
};

/**
 * Computes ration nutrient density, cost economics, green-fodder share,
 * daily batch feed expense, and savings vs commercial feed.
 */
export function calculateRation(
  weightsKg: Record<string, number>,
  birdCount: number,
  stage: FeedStage,
  commercialFeedPricePerKg = DEFAULT_COMMERCIAL_FEED_PRICE_INR
): RationResult {
  const target = STAGE_TARGETS[stage];
  const safeBirds = Math.max(0, Number(birdCount) || 0);
  const safeCommercialPrice = Math.max(0, Number(commercialFeedPricePerKg) || 0);

  let totalKg = 0;
  let totalCost = 0;
  let weightedCp = 0;
  let weightedMe = 0;
  let greenKg = 0;

  for (const ing of FEED_INGREDIENTS) {
    const rawWeight = Number(weightsKg[ing.id]);
    const weight = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 0;
    if (weight === 0) continue;

    totalKg += weight;
    totalCost += weight * ing.pricePerKg;
    weightedCp += weight * ing.cpPct;
    weightedMe += weight * ing.meKcal;
    if (ing.category === 'green') {
      greenKg += weight;
    }
  }

  const costPerKg = totalKg > 0 ? totalCost / totalKg : 0;
  const cpPct = totalKg > 0 ? weightedCp / totalKg : 0;
  const meKcal = totalKg > 0 ? weightedMe / totalKg : 0;
  const greenSharePct = totalKg > 0 ? (greenKg / totalKg) * 100 : 0;

  const dailyFeedKg = (safeBirds * target.dailyGramsPerBird) / 1000;
  const dailyBatchCost = totalKg > 0 ? dailyFeedKg * costPerKg : 0;
  const commercialDailyCost = totalKg > 0 ? dailyFeedKg * safeCommercialPrice : 0;
  const dailySavingsInr = commercialDailyCost - dailyBatchCost;

  // Allow 0.5% CP / 50 kcal ME practical mixing tolerance for single-point Finisher targets;
  // ranged stages (Starter, Grower, Layer) require meeting the lower bound of their target range.
  const minCp = stage === 'Finisher' ? target.cpRangePct[0] - 0.5 : target.cpRangePct[0];
  const minMe = stage === 'Finisher' ? target.meRangeKcal[0] - 50 : target.meRangeKcal[0];

  let status: RationStatus = 'balanced';
  if (totalKg === 0 || cpPct < minCp) {
    status = 'low_protein';
  } else if (meKcal < minMe) {
    status = 'low_energy';
  }

  return {
    totalKg: round3(totalKg),
    costPerKg: round2(costPerKg),
    dailyBatchCost: round2(dailyBatchCost),
    cpPct: round2(cpPct),
    targetCpPct: target.cpPct,
    meKcal: Math.round(meKcal),
    targetMeKcal: target.meKcal,
    greenSharePct: round2(greenSharePct),
    dailySavingsInr: round2(dailySavingsInr),
    status
  };
}

/**
 * Estimates deep-litter shed floor area and essential equipment counts
 * (drinkers, feeders, and brooding heat bulbs) for Desi/native chickens by age.
 */
export function calculateShedSpaceAndEquipment(
  birdCount: number,
  ageDays: number
): ShedEquipmentResult {
  const safeBirds = Math.max(0, Math.floor(Number(birdCount) || 0));
  const safeAge = Math.max(0, Number(ageDays) || 0);

  let sqFtPerBird: number;
  let birdsPerDrinker: number;
  let birdsPerFeeder: number;
  let brooderBulbsNeeded = 0;
  let stageLabel: string;

  if (safeAge <= 21) {
    sqFtPerBird = 0.5;
    birdsPerDrinker = 50;
    birdsPerFeeder = 40;
    const birdsPerBulb = safeAge <= 14 ? 50 : 75;
    brooderBulbsNeeded = safeBirds > 0 ? Math.ceil(safeBirds / birdsPerBulb) : 0;
    stageLabel = 'Brooding (0-3w)';
  } else if (safeAge <= 56) {
    sqFtPerBird = 1.0;
    birdsPerDrinker = 40;
    birdsPerFeeder = 35;
    stageLabel = 'Starter (4-8w)';
  } else if (safeAge <= 140) {
    sqFtPerBird = 1.5;
    birdsPerDrinker = 35;
    birdsPerFeeder = 30;
    stageLabel = 'Grower (9-20w)';
  } else {
    sqFtPerBird = 2.0;
    birdsPerDrinker = 35;
    birdsPerFeeder = 30;
    stageLabel = 'Layer / Finisher (20w+)';
  }

  return {
    requiredSqFt: safeBirds > 0 ? Math.ceil(safeBirds * sqFtPerBird) : 0,
    drinkersNeeded: safeBirds > 0 ? Math.ceil(safeBirds / birdsPerDrinker) : 0,
    feedersNeeded: safeBirds > 0 ? Math.ceil(safeBirds / birdsPerFeeder) : 0,
    brooderBulbsNeeded,
    stageLabel
  };
}

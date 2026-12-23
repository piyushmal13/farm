import type { Batch, BatchMetrics, DailyLog, HealthEvent } from '../types';
import { addDaysISO, daysBetween, getGavranBenchmarks, todayISO } from './poultry';

const CAPACITOR_FALLBACK_BASE_URL = 'https://piyushmal13.github.io/farm/';
const DEFAULT_ANTIBIOTIC_WITHDRAWAL_DAYS = 7;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface AntibioticSafetyStatus {
  status: 'safe' | 'withdrawal';
  clearDate: string | null;
  lastMedicineName: string | null;
  lastMedicineDate: string | null;
}

export interface CustomerTraceSummary {
  breed: string;
  ageDays: number;
  stage: BatchMetrics['stage'];
  greenFodderPct: number;
  totalGreenFodderKg: number;
  totalFeedKg: number;
  completedVaccines: HealthEvent[];
  antibioticSafety: AntibioticSafetyStatus;
}

export async function generateQrDataUrl(text: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toDataURL(text, {
    width: 280,
    margin: 2,
    color: {
      dark: '#14532D',
      light: '#FFFFFF'
    }
  });
}

export function buildBatchShareUrl(batchId: string): string {
  const encodedId = encodeURIComponent(batchId);
  if (typeof window !== 'undefined') {
    const { protocol, origin, pathname } = window.location;
    const isCapacitorNative = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    );
    const isWebHttp =
      !isCapacitorNative &&
      (protocol === 'http:' || protocol === 'https:') &&
      Boolean(origin) &&
      origin !== 'null';

    if (isWebHttp) {
      return `${origin}${pathname}?batch=${encodedId}`;
    }
  }
  return `${CAPACITOR_FALLBACK_BASE_URL}?batch=${encodedId}`;
}

function parseWithdrawalDays(event: HealthEvent): number {
  const notes = event.notes || '';
  if (/no\s*withdrawal|zero\s*withdrawal/i.test(notes)) {
    return 0;
  }
  const explicitMatch =
    notes.match(/withdrawal\s*[:\-]?\s*(\d+)\s*d(?:ays?)?/i) ||
    notes.match(/(\d+)\s*days?\s*withdrawal/i);
  if (explicitMatch) {
    return Math.max(0, Number(explicitMatch[1]) || 0);
  }

  const nameAndNotes = `${event.name} ${notes}`;
  const isSupplementOnly =
    /vitamin|electrolyte|jaggery|tonic|probiotic|calcium|turmeric|haldi|herbal/i.test(nameAndNotes) &&
    !/antibiotic|flox|mycin|cillin|sulfa|amprol|toltrazuril|tetracycline|tylosin|neomycin|doxy/i.test(nameAndNotes);
  if (isSupplementOnly) {
    return 0;
  }

  return DEFAULT_ANTIBIOTIC_WITHDRAWAL_DAYS;
}

function evaluateAntibioticSafety(batchId: string, healthEvents: HealthEvent[]): AntibioticSafetyStatus {
  const today = todayISO();
  let latestClearDate: string | null = null;
  let lastMedicineName: string | null = null;
  let lastMedicineDate: string | null = null;

  for (const event of healthEvents) {
    const isMedicineOrWithdrawal =
      event.type === 'medicine' ||
      /antibiotic|withdrawal/i.test(`${event.name || ''} ${event.notes || ''}`);
    if (event.deleted || event.batch_id !== batchId || !isMedicineOrWithdrawal || event.status === 'skipped') {
      continue;
    }

    const rawDate = (event.done_date || event.scheduled_date || '').slice(0, 10);
    if (!ISO_DATE_RE.test(rawDate)) continue;
    if (event.status === 'pending' && rawDate > today) continue;

    const withdrawalDays = parseWithdrawalDays(event);
    if (withdrawalDays <= 0) continue;

    const clearDate = addDaysISO(rawDate, withdrawalDays);
    if (!latestClearDate || clearDate > latestClearDate) {
      latestClearDate = clearDate;
      lastMedicineName = event.name || 'Veterinary Medicine';
      lastMedicineDate = rawDate;
    }
  }

  if (!latestClearDate) {
    return {
      status: 'safe',
      clearDate: null,
      lastMedicineName: null,
      lastMedicineDate: null
    };
  }

  return {
    status: latestClearDate > today ? 'withdrawal' : 'safe',
    clearDate: latestClearDate,
    lastMedicineName,
    lastMedicineDate
  };
}

export function buildCustomerTraceSummary(
  batch: Batch,
  metrics?: BatchMetrics | null,
  healthEvents: HealthEvent[] = [],
  dailyLogs: DailyLog[] = []
): CustomerTraceSummary {
  const ageDays =
    metrics && typeof metrics.ageDays === 'number'
      ? metrics.ageDays
      : ISO_DATE_RE.test((batch.hatch_date || '').slice(0, 10))
        ? daysBetween(batch.hatch_date.slice(0, 10))
        : 0;
  const stage = metrics?.stage ?? getGavranBenchmarks(ageDays).stage;

  const batchLogs = dailyLogs.filter((l) => l.batch_id === batch.id && !l.deleted);
  const logsFeedKg = batchLogs.reduce((sum, l) => sum + (Number(l.feed_kg) || 0), 0);
  const logsGreenFodderKg = batchLogs.reduce((sum, l) => sum + (Number(l.green_fodder_kg) || 0), 0);

  const rawFeedKg = metrics ? Number(metrics.totalFeedKg) || 0 : logsFeedKg;
  const rawGreenFodderKg = metrics ? Number(metrics.totalGreenFodderKg) || 0 : logsGreenFodderKg;
  const totalRationKg = rawFeedKg + rawGreenFodderKg;
  const greenFodderPct =
    totalRationKg > 0 ? Math.round((rawGreenFodderKg / totalRationKg) * 100) : 0;

  const completedVaccines = healthEvents
    .filter(
      (h) =>
        !h.deleted &&
        h.batch_id === batch.id &&
        h.type === 'vaccine' &&
        h.status === 'done'
    )
    .sort((a, b) =>
      (a.done_date || a.scheduled_date || '').localeCompare(b.done_date || b.scheduled_date || '')
    );

  return {
    breed: batch.breed?.trim() || 'Pure Gavran / Desi',
    ageDays,
    stage,
    greenFodderPct,
    totalGreenFodderKg: Number(rawGreenFodderKg.toFixed(1)),
    totalFeedKg: Number(rawFeedKg.toFixed(1)),
    completedVaccines,
    antibioticSafety: evaluateAntibioticSafety(batch.id, healthEvents)
  };
}

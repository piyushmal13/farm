export type Language = 'en' | 'hi';

export interface SyncMeta {
  id: string;
  updated_at: string;
  device_id: string;
  deleted: number;
}

export interface Batch extends SyncMeta {
  name: string;
  breed: string;
  hatch_date: string;
  initial_chicks: number;
  shed: string;
  chick_cost: number;
  status: 'active' | 'sold' | 'closed';
  notes: string;
}

export interface DailyLog extends SyncMeta {
  batch_id: string;
  date: string;
  mortality: number;
  feed_kg: number;
  feed_type: 'starter' | 'grower' | 'finisher' | 'layer' | 'azolla_mix';
  green_fodder_kg: number;
  water_liters: number;
  avg_weight_g: number;
  eggs_collected: number;
  temp_c: number | null;
  humidity: number | null;
  symptoms: string;
  notes: string;
}

export interface HealthEvent extends SyncMeta {
  batch_id: string;
  type: 'vaccine' | 'medicine' | 'deworm' | 'biosecurity';
  name: string;
  scheduled_date: string;
  done_date: string;
  status: 'pending' | 'done' | 'skipped';
  dose: string;
  cost: number;
  notes: string;
}

export interface InventoryItem extends SyncMeta {
  item_name: string;
  category: 'feed' | 'medicine' | 'litter' | 'equipment';
  unit: string;
  quantity: number;
  min_threshold: number;
  unit_cost: number;
}

export interface Party extends SyncMeta {
  name: string;
  role: 'buyer' | 'supplier' | 'hatchery' | 'worker';
  phone: string;
  village: string;
  opening_balance: number;
}

export interface Transaction extends SyncMeta {
  date: string;
  type: 'income' | 'expense' | 'payment_in' | 'payment_out';
  category: string;
  batch_id: string;
  party_id: string;
  account: 'cash' | 'upi' | 'bank';
  amount: number;
  paid_amount: number;
  quantity: number;
  unit: string;
  rate: number;
  description: string;
}

export interface IotReading extends SyncMeta {
  shed: string;
  temp_c: number;
  humidity: number;
  ammonia_ppm: number;
  brooder_on: number;
  water_ok: number;
  source: 'manual' | 'sensor';
  recorded_at: string;
}

export interface MediaItem extends SyncMeta {
  batch_id: string;
  date: string;
  category: 'story' | 'health' | 'feed' | 'sale' | 'shed';
  media_type: 'image' | 'video';
  mime_type: string;
  filename: string;
  caption: string;
  drive_url: string;
  size_bytes: number;
}

export interface FarmData {
  batches: Batch[];
  daily_logs: DailyLog[];
  health_events: HealthEvent[];
  inventory: InventoryItem[];
  parties: Party[];
  transactions: Transaction[];
  iot_readings: IotReading[];
  media_items: MediaItem[];
}

export interface FarmAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  titleEn: string;
  titleHi: string;
  detailEn: string;
  detailHi: string;
  actionTab?: string;
}

export interface BatchMetrics {
  batch: Batch;
  ageDays: number;
  stage: 'Brooding' | 'Grower' | 'Finisher / Layer';
  aliveBirds: number;
  totalMortality: number;
  mortalityPct: number;
  totalFeedKg: number;
  totalGreenFodderKg: number;
  totalEggs: number;
  latestWeightG: number;
  targetWeightG: number;
  targetTempC: number;
  expectedFeedKgToDate: number;
  fcr: number;
  totalExpense: number;
  totalRevenue: number;
  netProfit: number;
  costPerBird: number;
  roiPct: number;
}

export interface PartyLedger {
  party: Party;
  totalBilled: number;
  totalPaid: number;
  balance: number; // positive = receivable from buyer, negative = payable to supplier
}

export interface AccountBalances {
  cash: number;
  upi: number;
  bank: number;
  total: number;
  totalReceivable: number;
  totalPayable: number;
}

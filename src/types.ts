export type Language = 'en' | 'hi' | 'mr';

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
  target_sale_days: number;
  status: 'active' | 'sold' | 'closed';
  notes: string;
}

export type MortalityCause =
  | ''
  | 'ranikhet'
  | 'gumboro'
  | 'coccidiosis'
  | 'crd_respiratory'
  | 'fowl_pox'
  | 'heat_stroke'
  | 'brooder_cold'
  | 'predator'
  | 'weak_chick'
  | 'unknown';

export interface DailyLog extends SyncMeta {
  batch_id: string;
  date: string;
  mortality: number;
  mortality_cause: MortalityCause;
  suspected_disease: string;
  feed_kg: number;
  feed_type: 'starter' | 'grower' | 'finisher' | 'layer' | 'azolla_mix' | 'hydroponic_mix';
  green_fodder_kg: number;
  water_liters: number;
  avg_weight_g: number;
  eggs_collected: number;
  eggs_cracked: number;
  temp_c: number | null;
  humidity: number | null;
  symptoms: string;
  notes: string;
}

export interface EggLog extends SyncMeta {
  date: string;
  batch_id: string;
  shed: string;
  laid_count: number;
  cracked_count: number;
  sold_count: number;
  home_use_count: number;
  incubator_set_count: number;
  notes: string;
}

export interface IncubatorBatch extends SyncMeta {
  name: string;
  set_date: string;
  eggs_set: number;
  fertile_day7: number;
  candled_day18: number;
  chicks_hatched: number;
  temp_c: number;
  humidity: number;
  status: 'incubating' | 'hatched' | 'closed';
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
  route: string;
  lot_number: string;
  birds_treated: number;
  cost: number;
  notes: string;
}

export interface InventoryItem extends SyncMeta {
  item_name: string;
  category: 'feed' | 'medicine' | 'vaccine' | 'hydroponic_seed' | 'litter' | 'equipment';
  unit: string;
  quantity: number;
  min_threshold: number;
  unit_cost: number;
}

export type PartyRole =
  | 'buyer_hotel'
  | 'buyer_retail'
  | 'buyer_mandi'
  | 'supplier'
  | 'hatchery'
  | 'worker'
  | 'hydroponic_lead';

export interface Party extends SyncMeta {
  name: string;
  role: PartyRole;
  phone: string;
  village: string;
  address: string;
  preferred_items: string;
  regular_rate: number;
  credit_limit: number;
  opening_balance: number;
  last_visit_date: string;
  next_followup_date: string;
  notes: string;
}

export type OrderStatus = 'pending' | 'packed' | 'out_for_delivery' | 'delivered' | 'cancelled';

export interface FarmOrder extends SyncMeta {
  order_date: string;
  delivery_date: string;
  delivery_slot: string;
  party_id: string;
  customer_name: string;
  customer_phone: string;
  customer_type: 'hotel' | 'home' | 'shop' | 'mandi';
  item_type: 'live_gavran' | 'dressed_gavran' | 'desi_eggs' | 'kadaknath' | 'hydroponic_fodder' | 'manure';
  qty: number;
  unit: string;
  rate: number;
  total_amount: number;
  advance_paid: number;
  status: OrderStatus;
  converted_tx_id: string;
  notes: string;
}

export interface Transaction extends SyncMeta {
  date: string;
  type: 'income' | 'expense' | 'payment_in' | 'payment_out';
  category: string;
  batch_id: string;
  party_id: string;
  order_id: string;
  account: 'cash' | 'upi' | 'bank';
  amount: number;
  paid_amount: number;
  quantity: number;
  unit: string;
  rate: number;
  description: string;
}

export interface HydroponicTray extends SyncMeta {
  rack_tray: string;
  crop: 'Maize' | 'Wheat' | 'Barley' | 'Azolla';
  soak_date: string;
  seed_kg: number;
  expected_harvest_date: string;
  actual_harvest_kg: number;
  moisture_ok: number;
  mold_alert: number;
  status: 'soaking' | 'germinating' | 'growing' | 'ready' | 'harvested';
  notes: string;
}

export interface HydroponicCall extends SyncMeta {
  date: string;
  caller_name: string;
  phone: string;
  call_type: 'buy_fodder' | 'buy_seed' | 'sell_hydroponic' | 'training_inquiry';
  qty_kg: number;
  rate: number;
  status: 'open' | 'scheduled' | 'completed' | 'closed';
  notes: string;
}

export interface VisitorLog extends SyncMeta {
  entry_time: string;
  exit_time: string;
  person_name: string;
  phone: string;
  visitor_type: 'buyer' | 'feed_truck' | 'chick_van' | 'vet' | 'worker' | 'guest';
  vehicle_no: string;
  items_carried: string;
  footbath_done: number;
  sanitizer_spray_done: number;
  visited_other_farm_48h: number;
  photo_media_id: string;
  notes: string;
}

export interface IotDevice extends SyncMeta {
  shed: string;
  name: string;
  device_type: 'fogger' | 'water_pump' | 'feeder' | 'heater' | 'fan' | 'light' | 'camera';
  state: 'on' | 'off' | 'auto';
  auto_rule: string; // JSON string: e.g. {"tempAbove":33,"schedule":"07:00,13:00,17:00"}
  stream_url: string;
  last_triggered_at: string;
}

export interface IotReading extends SyncMeta {
  shed: string;
  temp_c: number;
  humidity: number;
  ammonia_ppm: number;
  water_level_pct: number;
  hopper_feed_pct: number;
  brooder_on: number;
  water_ok: number;
  source: 'manual' | 'sensor';
  recorded_at: string;
}

export interface MediaItem extends SyncMeta {
  batch_id: string;
  date: string;
  category: 'story' | 'health' | 'feed' | 'sale' | 'shed' | 'hydroponic' | 'visitor' | 'eggs';
  media_type: 'image' | 'video';
  mime_type: string;
  filename: string;
  caption: string;
  counted_objects: number;
  count_label: string;
  markers_json: string;
  drive_url: string;
  size_bytes: number;
}

export interface StaffAttendance extends SyncMeta {
  date: string;
  worker_name: string;
  party_id: string;
  status: 'present' | 'half' | 'absent';
  wage_amount: number;
  advance_paid: number;
  notes: string;
}

export interface FarmData {
  batches: Batch[];
  daily_logs: DailyLog[];
  egg_logs: EggLog[];
  incubator_batches: IncubatorBatch[];
  health_events: HealthEvent[];
  inventory: InventoryItem[];
  parties: Party[];
  orders: FarmOrder[];
  transactions: Transaction[];
  staff_attendance: StaffAttendance[];
  hydroponic_trays: HydroponicTray[];
  hydroponic_calls: HydroponicCall[];
  visitor_logs: VisitorLog[];
  iot_devices: IotDevice[];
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
  balance: number;
}

export interface AccountBalances {
  cash: number;
  upi: number;
  bank: number;
  total: number;
  totalReceivable: number;
  totalPayable: number;
}

export interface EggSummary {
  totalLaid: number;
  totalCracked: number;
  totalSold: number;
  totalHomeUse: number;
  totalIncubatorSet: number;
  eggStock: number;
  todayLaid: number;
}

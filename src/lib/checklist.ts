import { getGavranBenchmarks, todayISO } from './poultry';

export type ChecklistTimeOfDay = 'morning' | 'afternoon' | 'evening';

export type ChecklistCategory =
  | 'brooding'
  | 'water'
  | 'feed'
  | 'eggs'
  | 'hydroponics'
  | 'biosecurity'
  | 'shed';

export interface ChecklistTask {
  id: string;
  slot: ChecklistTimeOfDay;
  category: ChecklistCategory;
  titleEn: string;
  titleHi: string;
  detailEn: string;
  detailHi: string;
  actionTab?: string;
}

const CHECKLIST_STORAGE_PREFIX = 'gavran_checklist_';

function getChecklistStorageKey(dateISO = todayISO()): string {
  return `${CHECKLIST_STORAGE_PREFIX}${dateISO}`;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Returns the daily farm checklist tasks grouped by morning, afternoon, and evening,
 * tailored to flock age (brooding checks <= 21 days) and hydroponic fodder operations.
 */
export function getDailyChecklistTasks(ageDays: number, hasHydroponics: boolean): ChecklistTask[] {
  const safeAgeDays = Number.isFinite(ageDays) ? Math.max(0, Math.floor(ageDays)) : 0;
  const { targetTempC } = getGavranBenchmarks(safeAgeDays);
  const isBrooding = safeAgeDays <= 21;

  const tasks: ChecklistTask[] = [];

  // Morning
  if (isBrooding) {
    tasks.push({
      id: 'morning-brooder-temp',
      slot: 'morning',
      category: 'brooding',
      titleEn: `Brooder Temp Check (${targetTempC}°C target)`,
      titleHi: `ब्रूडर तापमान जांच (${targetTempC}°C लक्ष्य)`,
      detailEn: `Verify Day ${safeAgeDays} chick spread: no huddling (cold) or panting (too hot).`,
      detailHi: `दिन ${safeAgeDays} के चूज़ों का फैलाव देखें: चिपकना (ठंड) या हांफना (गर्मी) न हो।`,
      actionTab: 'health'
    });
  }

  tasks.push(
    {
      id: 'morning-waterer-sanitize',
      slot: 'morning',
      category: 'water',
      titleEn: 'Waterer Sanitize & Fresh Fill',
      titleHi: 'पानी के बर्तन धोना व ताज़ा पानी भरना',
      detailEn: 'Scrub drinkers, flush with mild sanitizer, and refill clean drinking water.',
      detailHi: 'बर्तन रगड़कर साफ करें, हल्के सैनिटाइज़र से धोएं और स्वच्छ पानी भरें।',
      actionTab: 'health'
    },
    {
      id: 'morning-feed-mortality-walk',
      slot: 'morning',
      category: 'feed',
      titleEn: 'Morning Feed & Mortality Walk',
      titleHi: 'सुबह का दाना व मृत्यु जांच',
      detailEn: 'Check flock alertness, inspect droppings, remove any dead/sick birds, and serve morning feed.',
      detailHi: 'पक्षी की फुर्ती व बीट जांचें, बीमार/मृत पक्षी अलग करें और सुबह का दाना दें।',
      actionTab: 'flock'
    }
  );

  if (hasHydroponics) {
    tasks.push({
      id: 'morning-hydroponic-misting',
      slot: 'morning',
      category: 'hydroponics',
      titleEn: 'Hydroponic Morning Misting & Drain Check',
      titleHi: 'हाइड्रोपोनिक सुबह की धुंध (मिस्टिंग) व ड्रेन जांच',
      detailEn: 'Mist sprouting trays evenly, confirm clear drainage, and inspect for mold.',
      detailHi: 'ट्रे पर समान रूप से पानी छिड़कें, नाली खुली रखें और फफूंद की जांच करें।',
      actionTab: 'flock'
    });
  }

  // Afternoon
  tasks.push(
    {
      id: 'afternoon-egg-collection',
      slot: 'afternoon',
      category: 'eggs',
      titleEn: 'Egg Collection & Nest Box Check',
      titleHi: 'अंडे इकट्ठा करना व नेस्ट बॉक्स जांच',
      detailEn: 'Collect intact and cracked eggs from nests, store in cool trays, and log counts.',
      detailHi: 'घोंसलों से साफ़ व टूटे अंडे उठाएं, ठंडी ट्रे में रखें और गिनती दर्ज करें।',
      actionTab: 'flock'
    },
    {
      id: 'afternoon-litter-ventilation',
      slot: 'afternoon',
      category: 'shed',
      titleEn: 'Afternoon Litter & Ventilation Check',
      titleHi: 'दोपहर बिछावन (लिटर) व हवा जांच',
      detailEn: 'Turn damp litter, dust dry lime where wet, and adjust shed curtains or foggers.',
      detailHi: 'गीली भूसी पलटें, नमी पर सूखा चूना डालें और पर्दे या फवारा समायोजित करें।',
      actionTab: 'health'
    }
  );

  if (hasHydroponics) {
    tasks.push({
      id: 'afternoon-hydroponic-misting',
      slot: 'afternoon',
      category: 'hydroponics',
      titleEn: 'Hydroponic Afternoon Misting & Fodder Feed',
      titleHi: 'हाइड्रोपोनिक दोपहर मिस्टिंग व हरा चारा खिलाना',
      detailEn: 'Mist trays to keep roots moist and feed Day 7–8 ready green fodder mats.',
      detailHi: 'जड़ों में नमी के लिए छिड़काव करें और तैयार 7-8 दिन का हरा चारा दें।',
      actionTab: 'flock'
    });
  }

  // Evening
  if (isBrooding) {
    tasks.push({
      id: 'evening-brooder-guard',
      slot: 'evening',
      category: 'brooding',
      titleEn: `Evening Brooder Heater & Curtain Guard (${targetTempC}°C)`,
      titleHi: `शाम ब्रूडर हीटर व पर्दा सुरक्षा जांच (${targetTempC}°C)`,
      detailEn: 'Close draft curtains before nightfall and verify brooder heater/bulbs hold target temp.',
      detailHi: 'रात से पहले हवा रोकने के पर्दे बंद करें और हीटर/बल्ब का तापमान पक्का करें।',
      actionTab: 'health'
    });
  }

  tasks.push(
    {
      id: 'evening-gate-log',
      slot: 'evening',
      category: 'biosecurity',
      titleEn: 'Biosecurity Gate Log & Footbath Refresh',
      titleHi: 'गेट रजिस्टर व फुटबाथ जांच',
      detailEn: 'Confirm all visitors and vehicles are recorded in Gate Register and refresh footbath.',
      detailHi: 'सभी आगंतुकों व वाहनों की गेट एंट्री जांचें और फुटबाथ का घोल ताज़ा करें।',
      actionTab: 'health'
    },
    {
      id: 'evening-coop-lockup',
      slot: 'evening',
      category: 'shed',
      titleEn: 'Evening Coop Lockup & Daily Log Save',
      titleHi: 'शाम शेड बंद करना व दैनिक लॉग सेव',
      detailEn: 'Count birds inside shed, secure predator latches, and save today’s Daily Entry.',
      detailHi: 'शेड के अंदर पक्षी गिनें, जाली-ताला पक्का करें और आज का दैनिक लॉग सेव करें।',
      actionTab: 'flock'
    }
  );

  return tasks;
}

/**
 * Reads the list of checklist task IDs completed today from localStorage, keyed by todayISO().
 */
export function getCompletedToday(): string[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(getChecklistStorageKey());
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          result.push(trimmed);
        }
      }
    }
    return result;
  } catch {
    return [];
  }
}

/**
 * Toggles completion state of a checklist task ID for today in localStorage and returns the updated IDs.
 */
export function toggleChecklistTask(id: string): string[] {
  const cleanId = id.trim();
  const current = getCompletedToday();
  if (!cleanId) return current;

  const exists = current.includes(cleanId);
  const next = exists ? current.filter((item) => item !== cleanId) : [...current, cleanId];

  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(getChecklistStorageKey(), JSON.stringify(next));
    } catch {
      // Ignore storage quota or restricted mode errors
    }
  }

  return next;
}

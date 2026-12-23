import type { Language } from '../types';

const dict = {
  appTitle: { en: 'Gavran Farm OS', hi: 'गावरान फार्म OS' },
  subtitle: { en: 'Desi Poultry • Local-First', hi: 'देसी मुर्गी पालन • ऑफलाइन तैयार' },
  navHome: { en: 'Home', hi: 'होम' },
  navEntry: { en: 'Daily & Story', hi: 'एंट्री व स्टोरी' },
  navHealth: { en: 'Health', hi: 'स्वास्थ्य' },
  navSales: { en: 'Sales & Khata', hi: 'बिक्री व खाता' },
  navMoney: { en: 'Trade Book', hi: 'हिसाब-किताब' },
  navIot: { en: 'IoT & Sync', hi: 'IoT व सिंक' },

  aliveBirds: { en: 'Alive Birds', hi: 'जीवित मुर्गियाँ' },
  mortality: { en: 'Mortality', hi: 'मृत्यु दर' },
  netProfit: { en: 'Net Profit', hi: 'शुद्ध मुनाफा' },
  cashBank: { en: 'Cash + UPI + Bank', hi: 'नकद + UPI + बैंक' },
  receivable: { en: 'Udhar Receivable', hi: 'लेना बाकी (उधार)' },
  payable: { en: 'Payable', hi: 'देना बाकी' },
  guardrails: { en: 'Smart Farm Guardrails', hi: 'फार्म सुरक्षा अलर्ट' },
  allClear: { en: 'All farm parameters look healthy!', hi: 'सभी फार्म पैरामीटर सामान्य हैं!' },
  activeBatches: { en: 'Active Flocks / Batches', hi: 'सक्रिय बैच' },
  newBatch: { en: '+ New Batch', hi: '+ नया बैच' },
  shareDailyWhatsApp: { en: 'Share Daily Report on WhatsApp', hi: 'WhatsApp पर दैनिक रिपोर्ट भेजें' },

  dailyLogTitle: { en: 'Daily Flock Entry', hi: 'दैनिक बैच एंट्री' },
  mediaStoryTitle: { en: 'Farm Photo & Video Story', hi: 'फार्म फोटो व वीडियो स्टोरी' },
  saveEntry: { en: 'Save Daily Log', hi: 'दैनिक लॉग सेव करें' },
  captureMedia: { en: 'Add Photo / Video', hi: 'फोटो / वीडियो जोड़ें' },

  vaccinesTitle: { en: 'Vaccination & Biosecurity Schedule', hi: 'टीकाकरण व बायोसिक्योरिटी शेड्यूल' },
  inventoryTitle: { en: 'Feed & Medicine Stock', hi: 'दाना व दवा स्टॉक' },
  markDone: { en: 'Mark Done', hi: 'पूर्ण करें' },
  sendReminder: { en: 'WhatsApp Alert', hi: 'WhatsApp अलर्ट' },

  recordSale: { en: 'Record Bird / Egg / Manure Sale', hi: 'मुर्गी / अंडा / खाद बिक्री दर्ज करें' },
  partyKhata: { en: 'Party Khata (Buyers & Suppliers)', hi: 'पार्टी खाता (खरीदार व सप्लायर)' },
  addParty: { en: '+ Add Party', hi: '+ नई पार्टी' },

  tradeBook: { en: 'Complete Trade Book (Ledger)', hi: 'संपूर्ण ट्रेड बुक (रोज़नामचा)' },
  addExpense: { en: 'Record Expense / Payment', hi: 'खर्च / भुगतान दर्ज करें' },

  iotMonitor: { en: 'Shed Environment & IoT', hi: 'शेड तापमान व IoT मॉनिटर' },
  multiPhoneSync: { en: 'Multi-Phone Free Sync & Phone Host', hi: 'मल्टी-फोन फ्री सिंक व फोन होस्ट' },
  syncNow: { en: 'Sync Both Phones Now', hi: 'अभी सिंक करें' },
  exportBackup: { en: 'Download Full Backup (JSON)', hi: 'पूरा बैकअप डाउनलोड (JSON)' },
  importBackup: { en: 'Restore Backup (JSON)', hi: 'बैकअप रीस्टोर (JSON)' }
} as const;

export type DictKey = keyof typeof dict;

export function t(key: DictKey, lang: Language): string {
  return dict[key][lang];
}

import type { Language } from '../types';

const dict = {
  appTitle: { en: 'Gavran Farm OS', hi: 'गावरान फार्म OS' },
  subtitle: { en: 'Enterprise Desi Poultry • 100% Free Local-First', hi: 'एडवांस्ड देसी मुर्गी पालन • 100% फ्री' },
  navHome: { en: 'Home', hi: 'होम' },
  navEntry: { en: 'Daily & Hydro', hi: 'दैनिक व चारा' },
  navHealth: { en: 'Health & Gate', hi: 'स्वास्थ्य व गेट' },
  navSales: { en: 'Orders & CRM', hi: 'ऑर्डर व बिक्री' },
  navMoney: { en: 'Trade Book', hi: 'लॉग बुक' },
  navIot: { en: 'IoT & Sync', hi: 'IoT व सिंक' },

  aliveBirds: { en: 'Alive Birds', hi: 'जीवित मुर्गियाँ' },
  eggStock: { en: 'Egg Stock', hi: 'अंडे स्टॉक' },
  mortality: { en: 'Mortality', hi: 'मृत्यु दर' },
  netProfit: { en: 'Net Profit', hi: 'शुद्ध मुनाफा' },
  cashBank: { en: 'Cash + UPI + Bank', hi: 'नकद + UPI + बैंक' },
  receivable: { en: 'Udhar Receivable', hi: 'लेना बाकी (उधार)' },
  pendingOrders: { en: 'Pending Orders', hi: 'बाकी ऑर्डर' },
  guardrails: { en: 'Smart Farm Guardrails', hi: 'फार्म सुरक्षा अलर्ट' },
  allClear: { en: 'All farm systems look healthy!', hi: 'सभी फार्म सिस्टम सामान्य हैं!' },
  activeBatches: { en: 'Active Flocks / Batches', hi: 'सक्रिय बैच' },
  newBatch: { en: '+ New Batch', hi: '+ नया बैच' },
  shareDailyWhatsApp: { en: 'Share Daily Report on WhatsApp', hi: 'WhatsApp पर दैनिक रिपोर्ट भेजें' },

  dailyLogTitle: { en: 'Daily Flock & Mortality Cause Entry', hi: 'दैनिक बैच व मृत्यु कारण एंट्री' },
  eggLedgerTitle: { en: 'Egg-by-Egg Count & Hatchery', hi: 'एक-एक अंडे का हिसाब व हैचरी' },
  hydroTitle: { en: 'Hydroponic 8-Day Fodder & Calls', hi: 'हाइड्रोपोनिक चारा व कॉल्स' },
  mediaStoryTitle: { en: 'Photo/Video Story & Object Counter', hi: 'फोटो/वीडियो स्टोरी व गिनती' },
  saveEntry: { en: 'Save Daily Log', hi: 'दैनिक लॉग सेव करें' },

  triageTitle: { en: 'Disease Identifier & Mortality Analytics', hi: 'बीमारी पहचान व मृत्यु विश्लेषण' },
  vaccinesTitle: { en: 'Vaccination Cold-Chain & Schedule', hi: 'टीकाकरण व लॉट शेड्यूल' },
  visitorTitle: { en: 'Biosecurity Gate (Who Entered & Items)', hi: 'गेट रजिस्टर (कौन अंदर गया / क्या आया)' },
  inventoryTitle: { en: 'Feed, Vaccine & Seed Stock', hi: 'दाना, दवा व बीज स्टॉक' },

  orderBookTitle: { en: 'Hotel, Retail & Home Order Book', hi: 'होटल, दुकान व घरेलू ऑर्डर बुक' },
  recordSale: { en: 'Direct Sale Dispatch', hi: 'तुरंत बिक्री दर्ज करें' },
  partyKhata: { en: 'Buyer CRM & Udhar Khata', hi: 'खरीदार CRM व उधार खाता' },
  addParty: { en: '+ Add Buyer / Hotel', hi: '+ नया होटल / ग्राहक' },

  tradeBook: { en: 'Complete Business Log Book', hi: 'संपूर्ण बिज़नेस लॉग बुक (रोज़नामचा)' },
  addExpense: { en: 'Record Expense / Payment', hi: 'खर्च / भुगतान दर्ज करें' },

  iotMonitor: { en: 'Shed Automation, Cameras & Sensors', hi: 'फवारा, पानी, चारा, कैमरा व सेंसर' },
  multiPhoneSync: { en: 'Real-Time Multi-Phone Sync (Android + iOS)', hi: 'लाइव मल्टी-फोन सिंक (Android + iOS)' },
  syncNow: { en: 'Sync Phones Now', hi: 'अभी सिंक करें' },
  exportBackup: { en: 'Full Backup (JSON)', hi: 'पूरा बैकअप (JSON)' },
  importBackup: { en: 'Restore (JSON)', hi: 'रीस्टोर (JSON)' }
} as const;

export type DictKey = keyof typeof dict;

export function t(key: DictKey, lang: Language): string {
  return dict[key][lang];
}

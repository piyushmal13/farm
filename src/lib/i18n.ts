import type { Language } from '../types';

const dict = {
  appTitle: { en: 'Gavran Farm', hi: 'गावरान फार्म' },
  subtitle: { en: 'Desi Poultry, Eggs & Hydroponics', hi: 'देसी मुर्गी, अंडे व हाइड्रोपोनिक्स' },

  navHome: { en: 'Home', hi: 'होम' },
  navOrders: { en: 'Orders', hi: 'ऑर्डर' },
  navFlock: { en: 'Flock & Hydro', hi: 'बैच व चारा' },
  navHealth: { en: 'Care & IoT', hi: 'स्वास्थ्य व IoT' },
  navMoney: { en: 'Money & Sync', hi: 'हिसाब व सिंक' },

  aliveBirds: { en: 'Alive Birds', hi: 'जीवित मुर्गियाँ' },
  eggStock: { en: 'Egg Stock', hi: 'अंडे स्टॉक' },
  invested: { en: 'Total Invested', hi: 'कुल लगा पैसा' },
  salesEarned: { en: 'Total Sales', hi: 'कुल बिक्री' },
  netProfit: { en: 'Net Profit', hi: 'शुद्ध मुनाफा' },
  cashBank: { en: 'Cash + UPI + Bank', hi: 'नकद + UPI + बैंक' },
  receivable: { en: 'Udhar Receivable', hi: 'उधार लेना बाकी' },
  pendingOrders: { en: 'Pending Orders', hi: 'बाकी ऑर्डर' },
  guardrails: { en: 'Farm Alerts', hi: 'फार्म अलर्ट' },
  allClear: { en: 'Everything looks healthy today.', hi: 'आज सब सामान्य है।' },
  activeBatches: { en: 'Your Flocks / Batches', hi: 'आपके बैच' },
  newBatch: { en: '+ Add Flock', hi: '+ नया बैच' },
  shareDailyWhatsApp: { en: 'Share Daily Report on WhatsApp', hi: 'WhatsApp पर दैनिक रिपोर्ट भेजें' },

  dailyLogTitle: { en: 'Daily Flock & Mortality Entry', hi: 'दैनिक बैच व मृत्यु एंट्री' },
  eggLedgerTitle: { en: 'Egg-by-Egg Count & Hatchery', hi: 'एक-एक अंडे का हिसाब व हैचरी' },
  hydroTitle: { en: 'Hydroponic 8-Day Fodder & Calls', hi: 'हाइड्रोपोनिक चारा व कॉल्स' },
  mediaStoryTitle: { en: 'Daily Photos, Videos & Object Counter', hi: 'दैनिक फोटो, वीडियो व गिनती' },
  saveEntry: { en: 'Save Daily Entry', hi: 'दैनिक लॉग सेव करें' },

  triageTitle: { en: 'Disease Identifier & Mortality Causes', hi: 'बीमारी पहचान व मृत्यु कारण' },
  vaccinesTitle: { en: 'Vaccination Schedule', hi: 'टीकाकरण शेड्यूल' },
  visitorTitle: { en: 'Biosecurity Gate Register', hi: 'गेट रजिस्टर (कौन अंदर गया)' },
  inventoryTitle: { en: 'Feed, Vaccine & Seed Stock', hi: 'दाना, दवा व बीज स्टॉक' },

  orderBookTitle: { en: 'Hotel, Shop & Home Orders', hi: 'होटल, दुकान व घरेलू ऑर्डर' },
  recordSale: { en: 'Direct Sale Entry', hi: 'तुरंत बिक्री दर्ज करें' },
  partyKhata: { en: 'Buyers CRM & Udhar Khata', hi: 'ग्राहक व उधार खाता' },
  addParty: { en: '+ Add Buyer / Hotel', hi: '+ नया होटल / ग्राहक' },

  tradeBook: { en: 'Trade Book & Stock Reconciliation', hi: 'ट्रेड बुक व स्टॉक मिलान' },
  addExpense: { en: 'Add Investment / Expense', hi: 'खर्च / निवेश दर्ज करें' },

  iotMonitor: { en: 'Shed Sensors, Relays & Live Cameras', hi: 'शेड सेंसर, ऑटो मशीनें व लाइव कैमरा' },
  syncNow: { en: 'Sync Cloud Now', hi: 'क्लाउड सिंक करें' },
  exportBackup: { en: 'Download Backup', hi: 'बैकअप डाउनलोड' },
  importBackup: { en: 'Restore Backup', hi: 'बैकअप रीस्टोर' },

  qrTrace: { en: 'QR Batch Traceability', hi: 'QR बैच ट्रैकिंग' },
  feedFormulator: { en: 'Feed Formulator', hi: 'दाना मिश्रण फॉर्मूला' },
  biosecurityScore: { en: 'Biosecurity Score', hi: 'बायोसिक्योरिटी स्कोर' },
  breakEven: { en: 'Break-Even Analysis', hi: 'ब्रेक-ईवन (लागत वसूली)' },
  marketingKit: { en: 'Marketing Kit', hi: 'मार्केटिंग किट' },
  esp32Firmware: { en: 'ESP32 Shed Firmware', hi: 'ESP32 शेड फर्मवेयर' }
} as const;

export type DictKey = keyof typeof dict;

export function t(key: DictKey, lang: Language): string {
  return dict[key][lang];
}

import type { Language } from '../types';

const dict = {
  appTitle: { en: 'Gavran Farm', hi: 'गावरान फार्म', mr: 'गावरान फार्म' },
  subtitle: {
    en: 'Desi Poultry, Eggs & Hydroponics',
    hi: 'देसी मुर्गी, अंडे व हाइड्रोपोनिक्स',
    mr: 'गावरान कोंबडी, अंडी व हायड्रोपोनिक्स'
  },

  navHome: { en: 'Home', hi: 'होम', mr: 'होम' },
  navOrders: { en: 'Orders', hi: 'ऑर्डर', mr: 'ऑर्डर' },
  navFlock: { en: 'Flock & Hydro', hi: 'बैच व चारा', mr: 'बॅच व चारा' },
  navHealth: { en: 'Care & IoT', hi: 'स्वास्थ्य व IoT', mr: 'आरोग्य व IoT' },
  navMoney: { en: 'Money & Sync', hi: 'हिसाब व सिंक', mr: 'हिशोब व सिंक' },

  aliveBirds: { en: 'Alive Birds', hi: 'जीवित मुर्गियाँ', mr: 'जिवंत कोंबड्या' },
  eggStock: { en: 'Egg Stock', hi: 'अंडे स्टॉक', mr: 'अंडी साठा' },
  invested: { en: 'Total Invested', hi: 'कुल लगा पैसा', mr: 'एकूण गुंतवणूक' },
  salesEarned: { en: 'Total Sales', hi: 'कुल बिक्री', mr: 'एकूण विक्री' },
  netProfit: { en: 'Net Profit', hi: 'शुद्ध मुनाफा', mr: 'निव्वळ नफा' },
  cashBank: { en: 'Cash + UPI + Bank', hi: 'नकद + UPI + बैंक', mr: 'रोख + UPI + बँक' },
  receivable: { en: 'Udhar Receivable', hi: 'उधार लेना बाकी', mr: 'उधारी येणे बाकी' },
  pendingOrders: { en: 'Pending Orders', hi: 'बाकी ऑर्डर', mr: 'बाकी ऑर्डर' },
  guardrails: { en: 'Farm Alerts', hi: 'फार्म अलर्ट', mr: 'फार्म अलर्ट' },
  allClear: {
    en: 'Everything looks healthy today.',
    hi: 'आज सब सामान्य है।',
    mr: 'आज सर्व ठीक आहे.'
  },
  activeBatches: { en: 'Your Flocks / Batches', hi: 'आपके बैच', mr: 'तुमच्या बॅचेस' },
  newBatch: { en: '+ Add Flock', hi: '+ नया बैच', mr: '+ नवीन बॅच' },
  shareDailyWhatsApp: {
    en: 'Share Daily Report on WhatsApp',
    hi: 'WhatsApp पर दैनिक रिपोर्ट भेजें',
    mr: 'WhatsApp वर दैनिक रिपोर्ट पाठवा'
  },

  dailyLogTitle: {
    en: 'Daily Flock & Mortality Entry',
    hi: 'दैनिक बैच व मृत्यु एंट्री',
    mr: 'दैनिक बॅच व मरतूक नोंद'
  },
  eggLedgerTitle: {
    en: 'Egg-by-Egg Count & Hatchery',
    hi: 'एक-एक अंडे का हिसाब व हैचरी',
    mr: 'अंड्यांचा हिशोब व हॅचरी'
  },
  hydroTitle: {
    en: 'Hydroponic 8-Day Fodder & Calls',
    hi: 'हाइड्रोपोनिक चारा व कॉल्स',
    mr: 'हायड्रोपोनिक चारा व कॉल्स'
  },
  mediaStoryTitle: {
    en: 'Daily Photos, Videos & Object Counter',
    hi: 'दैनिक फोटो, वीडियो व गिनती',
    mr: 'दैनिक फोटो, व्हिडिओ व मोजणी'
  },
  saveEntry: {
    en: 'Save Daily Entry',
    hi: 'दैनिक लॉग सेव करें',
    mr: 'दैनिक नोंद सेव्ह करा'
  },

  triageTitle: {
    en: 'Disease Identifier & Mortality Causes',
    hi: 'बीमारी पहचान व मृत्यु कारण',
    mr: 'आजार ओळख व मरतूक कारणे'
  },
  vaccinesTitle: {
    en: 'Vaccination Schedule',
    hi: 'टीकाकरण शेड्यूल',
    mr: 'लसीकरण वेळापत्रक'
  },
  visitorTitle: {
    en: 'Biosecurity Gate Register',
    hi: 'गेट रजिस्टर (कौन अंदर गया)',
    mr: 'गेट रजिस्टर (कोण आत आले)'
  },
  inventoryTitle: {
    en: 'Feed, Vaccine & Seed Stock',
    hi: 'दाना, दवा व बीज स्टॉक',
    mr: 'खाद्य, लस व बियाणे साठा'
  },

  orderBookTitle: {
    en: 'Hotel, Shop & Home Orders',
    hi: 'होटल, दुकान व घरेलू ऑर्डर',
    mr: 'हॉटेल, दुकान व घरगुती ऑर्डर'
  },
  recordSale: {
    en: 'Direct Sale Entry',
    hi: 'तुरंत बिक्री दर्ज करें',
    mr: 'थेट विक्री नोंदवा'
  },
  partyKhata: {
    en: 'Buyers CRM & Udhar Khata',
    hi: 'ग्राहक व उधार खाता',
    mr: 'ग्राहक व उधार खाते'
  },
  addParty: {
    en: '+ Add Buyer / Hotel',
    hi: '+ नया होटल / ग्राहक',
    mr: '+ नवीन हॉटेल / ग्राहक'
  },

  tradeBook: {
    en: 'Trade Book & Stock Reconciliation',
    hi: 'ट्रेड बुक व स्टॉक मिलान',
    mr: 'ट्रेड बुक व साठा ताळमेळ'
  },
  addExpense: {
    en: 'Add Investment / Expense',
    hi: 'खर्च / निवेश दर्ज करें',
    mr: 'खर्च / गुंतवणूक नोंदवा'
  },

  iotMonitor: {
    en: 'Shed Sensors, Relays & Live Cameras',
    hi: 'शेड सेंसर, ऑटो मशीनें व लाइव कैमरा',
    mr: 'शेड सेन्सर, ऑटो यंत्रे व लाइव्ह कॅमेरा'
  },
  syncNow: { en: 'Sync Cloud Now', hi: 'क्लाउड सिंक करें', mr: 'क्लाउड सिंक करा' },
  exportBackup: { en: 'Download Backup', hi: 'बैकअप डाउनलोड', mr: 'बॅकअप डाउनलोड' },
  importBackup: { en: 'Restore Backup', hi: 'बैकअप रीस्टोर', mr: 'बॅकअप रिस्टोअर' },

  qrTrace: { en: 'QR Batch Traceability', hi: 'QR बैच ट्रैकिंग', mr: 'QR बॅच ट्रॅकिंग' },
  feedFormulator: { en: 'Feed Formulator', hi: 'दाना मिश्रण फॉर्मूला', mr: 'खाद्य मिश्रण फॉर्म्युला' },
  biosecurityScore: {
    en: 'Biosecurity Score',
    hi: 'बायोसिक्योरिटी स्कोर',
    mr: 'बायोसिक्युरिटी स्कोअर'
  },
  breakEven: {
    en: 'Break-Even Analysis',
    hi: 'ब्रेक-ईवन (लागत वसूली)',
    mr: 'ब्रेक-ईव्हन (खर्च भरपाई)'
  },
  marketingKit: { en: 'Marketing Kit', hi: 'मार्केटिंग किट', mr: 'मार्केटिंग किट' },
  esp32Firmware: { en: 'ESP32 Shed Firmware', hi: 'ESP32 शेड फर्मवेयर', mr: 'ESP32 शेड फर्मवेअर' }
} as const;

export type DictKey = keyof typeof dict;

export function t(key: DictKey, lang: Language): string {
  return dict[key][lang] ?? dict[key].en;
}

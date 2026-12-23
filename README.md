# Gavran Farm OS — Enterprise Desi Poultry & Hydroponics OS (100% Free Forever)

Full-stack, local-first Gavran Murgi Palan operating system built for **Android (APK + PWA)**, **iOS (Safari PWA)**, and **Phone-Hosted SQLite Server** with **zero paid APIs or subscriptions**.

## Key Modules
1. **Auto Day Book & SVG Analytics ([Dashboard.tsx](src/screens/Dashboard.tsx)):** Live KPIs, 1-tap Quick Actions (`+ Eggs`, `+ Log`, `+ Order`, `+ Visitor`, `+ Photo`), 10-day Income/Expense/Egg charts, automated daily inflow/outflow reconciliation, smart mistake-prevention guardrails, and 1-tap WhatsApp summary.
2. **Egg-by-Egg Lifecycle & 21-Day Hatchery ([Entry.tsx](src/screens/Entry.tsx)):** Tracks laid, cracked, sold, home-used, incubator-set, and exact remaining egg stock (trays + loose), plus Day 7/18/21 incubator alerts.
3. **8-Day Hydroponic Fodder & Calls Tracker ([Entry.tsx](src/screens/Entry.tsx)):** Maize/Wheat/Barley/Azolla tray cycles, mold alerts, feed-savings calculator, and incoming/outgoing hydroponic calls & seed inquiries.
4. **Photo/Video Story & Tap-to-Count Inspector ([PhotoCounterModal.tsx](src/components/PhotoCounterModal.tsx)):** Capture compressed photos/videos offline, tap objects in photos to place numbered counters (`birds`, `eggs`, `trays`), and apply verified counts straight to the Egg Ledger.
5. **Disease Identifier, Cold-Chain Vaccines & Biosecurity Gate ([Health.tsx](src/screens/Health.tsx)):** Offline Gavran symptom-to-disease triage (`Ranikhet`, `IBD`, `Coccidiosis`, `CRD`, `Fowl Pox`, `Heat/Cold`), disease-wise mortality analytics, vaccine Lot # tracking, and Gate Visitor/Vehicle disinfection register (`कौन अंदर गया, क्या अंदर गया`).
6. **Hotel, Retail & Home Order Book + CRM ([Sales.tsx](src/screens/Sales.tsx)):** On-the-spot buyer registration, order pipeline (`Pending → Packed → Dispatch → Delivered & Billed`), Call/WhatsApp/SMS triggers, and Udhar Khata ledger.
7. **Complete Business Log Book ([Money.tsx](src/screens/Money.tsx)):** Cash/UPI/Bank balances, Birds/Eggs/Feed reconciliation, and CSV export.
8. **IoT Automation Relays, Live IP Cameras & Real-Time Multi-Phone Sync ([IoT.tsx](src/screens/IoT.tsx)):** Fogger (`फवारा`), Water Pump, Auto Feeder, Brooder Heater rules (`/api/iot/poll`), IP camera viewer, real-time SSE push (`GET /api/events`) across Android & iOS phones, plus 100% free Google Sheets + Drive backup ([scripts/google-apps-script.js](scripts/google-apps-script.js)).

## Run on Your Phone (Host Server)
```bash
pnpm install
pnpm run build
pnpm start
```
Open the printed `http://<your-phone-ip>:4000` URL on your second Android or iPhone.
- **iPhone (iOS):** Safari → Share → **Add to Home Screen** (installs as offline PWA).
- **Android APK:** Built automatically on GitHub Actions via `.github/workflows/build-apk.yml`.

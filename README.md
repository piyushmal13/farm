# Gavran Farm OS — देसी मुर्गी पालन (100% Free, Local-First)

Complete Gavran / Desi Poultry Farm Management System designed for **Android (APK + PWA)**, **iOS (Safari PWA)**, and **Phone-Hosted Local Server** with **100% free lifetime multi-phone sync**.

## Core Features
- **Cycle & Batch Lifecycle:** Brooding (Day 0–21), Grower (Day 22–56), Finisher / Layer (Day 57+) with Gavran growth, feed intake, and brooding temperature benchmarks.
- **Mistake-Prevention Guardrails:** Auto-flags overdue vaccines, mortality spikes, brooding temperature mismatches, high FCR/feed wastage, low stock, and high Udhar.
- **Auto Vaccination Protocol:** Generates full Gavran schedule (Marek's, Lasota/RD F1, IBD/Gumboro, Fowl Pox, R2B Mukteswar, Deworming) from hatch date.
- **Complete Accounting & Trade Book (Khata):** Live Cash, UPI, Bank balances + Party Khata (Buyers, Feed Suppliers, Hatcheries, Workers) with Udhar tracking and Batch P&L.
- **Photo & Video Farm Story:** Capture compressed photos & videos offline in IndexedDB and sync across phones.
- **Free WhatsApp & SMS Alerts:** Zero-cost `wa.me` and `sms:` links for daily reports, vaccine reminders, and Udhar collection.
- **Bilingual (English + हिंदी):** Instant toggle in top bar.

## 1. Host on Your Own Android Phone (Termux / Linux)
```bash
pnpm install
pnpm run build
pnpm start
```
The server starts on port `4000` with built-in SQLite (`node:sqlite` WAL mode, zero native build dependencies) and prints your phone's LAN / Hotspot URL (e.g. `http://192.168.43.1:4000`).

## 2. Sync Across Both Android & iOS Phones (100% Free)
- **Option A — Direct Hotspot / Wi-Fi Sync (No Internet Needed):**
  Open the Host Phone's LAN URL on your second Android or iPhone.
  - On **iPhone (iOS)**: Open in Safari → Share → **Add to Home Screen** (installs as a full offline PWA).
  - On **Android**: Open in Chrome → **Install App**, or install the APK.
  - Tap **Sync** anytime to exchange delta updates + photos/videos.
- **Option B — Free Forever Google Sheets + Drive Cloud Sync:**
  1. Create a Google Sheet → `Extensions` → `Apps Script`.
  2. Paste [`scripts/google-apps-script.js`](scripts/google-apps-script.js) and deploy as a **Web App** (Anyone).
  3. Paste the Web App URL into **IoT & Sync → Google Sheets URL**.

## 3. Build Android APK (Free via GitHub Actions)
Every push to `main` runs `.github/workflows/build-apk.yml` and outputs `gavran-farm-os-apk` (`app-debug.apk`) in GitHub Actions Artifacts.

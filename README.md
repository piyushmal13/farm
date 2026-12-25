# Gavran Farm — Desi Poultry & Hydroponics Manager

100% Free Cloud-Synced Farm Management System for **Android APK**, **iPhone (iOS PWA)**, **Web**, and **ESP32 Shed Automation**.

## Direct App Links (Always Up-to-Date)
- **Download Android APK:** https://github.com/piyushmal13/farm/releases/latest/download/gavran-farm-os.apk
- **Live Web & iOS App (GitHub Pages):** https://piyushmal13.github.io/farm/
  - *On iPhone (iOS):* Open in Safari -> Share -> **Add to Home Screen** (runs full-screen and offline).

## 100% Free Cloud Backends (No Local Phone Server Needed)
Choose any free-forever cloud layer:
1. **Cloudflare Workers + D1 SQLite ([worker/index.ts](worker/index.ts) + [infra/terraform/main.tf](infra/terraform/main.tf)):**
   - 100,000 API requests/day + 5 GB D1 SQLite + 5M reads/day free forever.
   - Protected by `X-Farm-Key` (`FARM_SYNC_PIN`) secret.
2. **Netlify Static + Serverless Proxy ([netlify.toml](netlify.toml) + [netlify/functions/api.mjs](netlify/functions/api.mjs)):**
   - 1-click deploy on Netlify Free Tier.
3. **Google Sheets + Google Drive Apps Script ([scripts/google-apps-script.js](scripts/google-apps-script.js)):**
   - Zero-config free database + 15 GB photo/video storage on your Google account.

## Installed Engineering & Design Guardrails
- `DESIGN.md` follows Agriculture/Farm Tech color & typography tokens (`Outfit` + `DM Sans` + `Noto Sans Devanagari`), `44px+` touch targets, flat container hierarchy, zero decorative emojis, and in-app modals (zero native `alert`/`prompt`).


## Cloud deployment and two-phone setup

See [CLOUD_SETUP.md](CLOUD_SETUP.md) for required secrets, deployment, phone configuration, and current sync limitations. Cloud sync is not active until the Worker and D1 database are deployed and configured on both devices.

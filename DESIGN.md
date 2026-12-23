# Gavran Farm OS — Design Specification

## Visual Direction
- **Identity:** Practical agricultural operations tool for Indian Desi/Gavran poultry & hydroponic farms. Readable outdoors in sunlight, usable one-handed with gloves/wet hands.
- **Palette (Agriculture/Farm Tech):**
  - Ground: `#F5F8F4` (`--bg`)
  - Card Surface: `#FFFFFF` (`--surface`), Subtle Surface: `#E6EFE4` (`--surface-alt`)
  - Primary Action & Brand: `#15803D` (`--primary`), Header Forest: `#14532D`
  - Harvest Accent (Egg & Key Revenue Highlights only): `#A16207` (`--accent`)
  - Foreground Text: `#0F2417` (`--text`), Muted Text: `#4B5E52` (`--muted`)
  - Danger / Biosecurity Alert: `#DC2626` (`--danger`)
- **Typography:**
  - Headings: `Outfit` + `Noto Sans Devanagari`
  - Body & Numbers: `DM Sans` + `Noto Sans Devanagari` (`tabular-nums` for ledger amounts)
  - Fluid scaling via `clamp()` across narrow mobile (`320px+`), tablet (`600px+`), and desktop (`960px+`).
- **Layout & Accessibility Rules:**
  - Minimum `44px` touch targets with `8px` spacing between adjacent actions.
  - Zero decorative emojis in UI controls, badges, or chart legends; use geometric color tokens or semantic icons.
  - Flat hierarchy: max one bordered card layer per group; separate rows with hairline dividers instead of nested cards.
  - No native browser `alert()`, `confirm()`, or `prompt()`; all actions use in-app modals so Android APK and iOS PWA behave uniformly.

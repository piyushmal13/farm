export interface MarketingTemplate {
  id: string;
  title: string;
  audience: string;
  messageTemplate: string;
}

export interface QrCrateLabelOptions {
  batchName: string;
  breed: string;
  hatchDate: string;
  ageDays: number;
  qrDataUrl: string;
  shareUrl: string;
  withdrawalSafe: boolean;
}

export const MARKETING_TEMPLATES: MarketingTemplate[] = [
  {
    id: 'hotel-dhaba-desi-chicken',
    title: 'Hotel & Dhaba Fresh Desi Chicken Pitch',
    audience: 'Hotels, Dhabas, Restaurants & Caterers',
    messageTemplate: [
      'Namaste [Hotel / Dhaba Name] ji,',
      '',
      '*Farm-Direct Pure Gavran (Desi) Chicken* — ready for daily kitchen & bulk supply:',
      '- *Breed & Feed:* Free-range Gavran / Desi birds fed Hydroponic Green Fodder & Azolla (zero growth hormones)',
      '- *Supply Format:* Live weight or freshly dressed & cleaned kitchen cuts packed to order',
      '- *Regular Hotel Rate:* ₹[Rate]/kg (special recurring partner pricing)',
      '- *Delivery Window:* Morning 7:00 AM - 10:00 AM or evening prep slot',
      '- *Batch Trace & Vaccine Proof (Optional):* {{batchTraceUrl}}',
      '',
      'Reply with today’s kg requirement or book a 5 kg trial lot.',
      '— Gavran Farm | [Farm Phone]'
    ].join('\n')
  },
  {
    id: 'home-apartment-egg-subscription',
    title: 'Home / Apartment Weekly Desi Egg Subscription',
    audience: 'Apartments, Families & Fitness Buyers',
    messageTemplate: [
      'Namaste [Resident / Society Name] ji,',
      '',
      '*Weekly Farm-Fresh Desi Gavran Eggs Subscription* — collected fresh and delivered to your doorstep:',
      '- *Weekly Packs:* 15 Eggs (Half Tray) or 30 Eggs (Full Tray)',
      '- *Subscription Price:* ₹[Rate]/egg (₹[Tray Total] per 30-egg tray)',
      '- *Farm Standard:* Brown-shell Gavran eggs from hens raised on green hydroponic fodder & azolla — rich yolk, zero antibiotics',
      '- *Delivery Schedule:* Every [Day, e.g. Sunday / Wednesday] morning [7:00 AM - 9:30 AM]',
      '',
      'Reply *EGGS 15* or *EGGS 30* with your flat/house number to start this week’s slot.',
      '— Gavran Farm | [Farm Phone]'
    ].join('\n')
  },
  {
    id: 'sunday-festival-prebooking',
    title: 'Sunday / Festival Pre-Booking Offer',
    audience: 'Weekend Families, Party Hosts & Local Retail',
    messageTemplate: [
      'Namaste [Customer Name] ji,',
      '',
      '*Sunday / Festival Pre-Booking Open — Pure Desi Gavran Murgi & Eggs!*',
      'Fresh farm-lot stock is dressed & packed strictly against advance slots:',
      '- *Live Gavran Bird:* ₹[Live Rate]/kg (1.2 kg - 1.8 kg tender desi weight)',
      '- *Dressed & Cut (Curry / Tandoor Cut):* ₹[Dressed Rate]/kg',
      '- *Desi Eggs Add-on:* ₹[Egg Rate]/egg',
      '- *Pre-Book Cut-off:* [Saturday 7:00 PM] | *Delivery / Pickup:* [Sunday 7:30 AM - 10:30 AM]',
      '',
      'Reply with *Weight or Pieces + Cut Type + Address* to lock your slot before stock closes.',
      '— Gavran Farm | [Farm Phone]'
    ].join('\n')
  },
  {
    id: 'hydroponic-fodder-azolla-supply',
    title: 'Hydroponic Green Fodder / Azolla Supply',
    audience: 'Dairy Farms, Goat Farms, Poultry Keepers & Seed Buyers',
    messageTemplate: [
      'Namaste [Farmer / Dairy Name] ji,',
      '',
      '*Fresh 8-Day Hydroponic Green Fodder & Live Azolla Culture Available!*',
      'Lower commercial feed bills by 20-30% with clean, soil-free daily green nutrition:',
      '- *Hydroponic Maize / Wheat / Barley Mats:* ₹[Fodder Rate]/kg (fresh 8-day sprout harvest)',
      '- *Fresh Azolla / Starter Culture:* ₹[Azolla Rate]/kg (high natural protein for poultry, cattle & goats)',
      '- *Supply Terms:* [Min Qty] kg+ farm pickup or morning route drop',
      '- *Shed Inspection:* Visit our live racks anytime to check moisture & mold-free hygiene',
      '',
      'Reply with your daily kg requirement or preferred pickup time.',
      '— Gavran Farm | [Farm Phone]'
    ].join('\n')
  }
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeQrDataUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^data:image\/(?:png|jpeg|jpg|gif|webp|svg\+xml)(?:;[a-z0-9=+-]+)*,/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizeShareUrl(raw: string): { displayText: string; href: string | null } {
  const trimmed = raw.trim();
  if (!trimmed || /^(?:javascript|vbscript|data):/i.test(trimmed)) {
    return { displayText: 'Offline Batch Record', href: null };
  }
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    return { displayText: trimmed, href: trimmed };
  }
  return { displayText: trimmed, href: null };
}

function slugifyFilenamePart(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'batch';
}

/**
 * Builds a standalone, high-contrast printable HTML crate/bag label with
 * embedded QR traceability data and withdrawal-clearance status.
 */
export function buildQrCrateLabelHtml(opts: QrCrateLabelOptions): string {
  const batchName = opts.batchName.trim() || 'Gavran Batch';
  const breed = opts.breed.trim() || 'Pure Gavran / Desi';
  const hatchDate = opts.hatchDate.trim() || 'N/A';
  const ageDays = Number.isFinite(opts.ageDays) ? Math.max(0, Math.round(opts.ageDays)) : 0;
  const ageLabel = `${ageDays} ${ageDays === 1 ? 'Day' : 'Days'}`;
  const printedDate = new Date().toISOString().slice(0, 10);

  const safeBatchName = escapeHtml(batchName);
  const safeBreed = escapeHtml(breed);
  const safeHatchDate = escapeHtml(hatchDate);
  const safeAgeLabel = escapeHtml(ageLabel);
  const safePrintedDate = escapeHtml(printedDate);

  const safeQrSrc = sanitizeQrDataUrl(opts.qrDataUrl);
  const shareTarget = sanitizeShareUrl(opts.shareUrl);
  const safeShareDisplay = escapeHtml(shareTarget.displayText);
  const safeShareHtml = shareTarget.href
    ? `<a class="trace-link" href="${escapeHtml(shareTarget.href)}" target="_blank" rel="noopener noreferrer">${safeShareDisplay}</a>`
    : `<span class="trace-link">${safeShareDisplay}</span>`;

  const withdrawalTag = opts.withdrawalSafe ? 'CLEARED FOR SALE' : 'WITHDRAWAL HOLD';
  const withdrawalHeadline = opts.withdrawalSafe
    ? 'ANTIBIOTIC WITHDRAWAL SAFE'
    : 'WITHDRAWAL CHECK REQUIRED — DO NOT DISPATCH';
  const withdrawalDetail = opts.withdrawalSafe
    ? 'No active medicine or deworming withdrawal hold recorded for this lot.'
    : 'Verify recent treatment / deworming clearance days before sale or slaughter.';

  const statusIconSvg = opts.withdrawalSafe
    ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>'
    : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" aria-hidden="true"><line x1="12" y1="8" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line><polygon points="10.29 3.86 1.82 18 2 20 22 20 22.18 18 13.71 3.86 10.29 3.86"></polygon></svg>';

  const qrMarkup = safeQrSrc
    ? `<img class="qr-img" src="${escapeHtml(safeQrSrc)}" alt="Batch QR Code for ${safeBatchName}" />`
    : '<div class="qr-fallback">QR CODE<br />UNAVAILABLE</div>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Crate Label - ${safeBatchName}</title>
  <style>
    @page {
      size: auto;
      margin: 8mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 18px 12px 28px;
      background: #f3f4f6;
      color: #000000;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .no-print {
      max-width: 440px;
      margin: 0 auto 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      background: #ffffff;
      border: 2px solid #000000;
    }
    .no-print-note {
      font-size: 12px;
      font-weight: 600;
      color: #111111;
    }
    .print-btn {
      appearance: none;
      border: 2px solid #000000;
      background: #000000;
      color: #ffffff;
      font-size: 13px;
      font-weight: 800;
      padding: 9px 14px;
      cursor: pointer;
      white-space: nowrap;
      letter-spacing: 0.02em;
    }
    .print-btn:hover {
      background: #222222;
    }
    .label-sheet {
      max-width: 440px;
      width: 100%;
      margin: 0 auto;
      background: #ffffff;
      border: 3px solid #000000;
    }
    .label-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 14px;
      background: #ffffff;
      color: #000000;
      border-bottom: 3px solid #000000;
    }
    .brand-title {
      font-size: 18px;
      font-weight: 900;
      letter-spacing: 0.04em;
      line-height: 1.1;
    }
    .brand-sub {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-top: 2px;
    }
    .crate-tag {
      border: 2px solid #000000;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
      background: #ffffff;
      color: #000000;
    }
    .status-banner {
      padding: 10px 14px;
      border-bottom: 2.5px solid #000000;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      color: #000000;
    }
    .status-banner.safe {
      background: #ecfdf5;
      border-left: 8px solid #000000;
    }
    .status-banner.hold {
      background: #fef2f2;
      border-left: 8px solid #991b1b;
      border-bottom-style: dashed;
    }
    .status-icon {
      flex-shrink: 0;
      margin-top: 2px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .status-pill {
      display: inline-block;
      background: #ffffff;
      color: #000000;
      border: 2px solid #000000;
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 0.07em;
      padding: 2px 6px;
      margin-bottom: 4px;
      text-transform: uppercase;
    }
    .status-banner.hold .status-pill {
      color: #991b1b;
      border-color: #991b1b;
    }
    .status-headline {
      font-size: 14px;
      font-weight: 900;
      line-height: 1.2;
      text-transform: uppercase;
    }
    .status-detail {
      font-size: 11px;
      font-weight: 600;
      line-height: 1.3;
      margin-top: 2px;
    }
    .batch-block {
      padding: 12px 14px;
      border-bottom: 2px solid #000000;
    }
    .field-label {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .batch-name {
      font-size: 22px;
      font-weight: 900;
      line-height: 1.15;
      word-break: break-word;
    }
    .spec-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      border-bottom: 2px solid #000000;
    }
    .spec-cell {
      padding: 10px 14px;
    }
    .spec-span {
      grid-column: 1 / -1;
      border-bottom: 1.5px solid #000000;
    }
    .spec-left {
      border-right: 1.5px solid #000000;
    }
    .spec-value {
      font-size: 15px;
      font-weight: 800;
      line-height: 1.2;
      word-break: break-word;
    }
    .qr-section {
      padding: 14px;
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .qr-frame {
      flex-shrink: 0;
      border: 2.5px solid #000000;
      padding: 6px;
      background: #ffffff;
    }
    .qr-img {
      width: 148px;
      height: 148px;
      display: block;
      image-rendering: pixelated;
    }
    .qr-fallback {
      width: 148px;
      height: 148px;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      font-size: 12px;
      font-weight: 900;
      letter-spacing: 0.05em;
      border: 1.5px dashed #000000;
    }
    .qr-meta {
      min-width: 0;
      flex: 1;
    }
    .qr-title {
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      line-height: 1.25;
      margin-bottom: 5px;
    }
    .qr-desc {
      font-size: 11px;
      font-weight: 600;
      line-height: 1.35;
      margin-bottom: 8px;
    }
    .trace-box {
      border: 1.5px solid #000000;
      padding: 6px 8px;
      background: #ffffff;
    }
    .trace-caption {
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .trace-link {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10.5px;
      font-weight: 700;
      color: #000000;
      text-decoration: none;
      word-break: break-all;
      line-height: 1.3;
      display: block;
    }
    .label-footer {
      border-top: 2px dashed #000000;
      padding: 8px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    @media (max-width: 420px) {
      .qr-section {
        flex-direction: column;
        align-items: flex-start;
      }
    }
    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }
      .no-print {
        display: none !important;
      }
      .label-sheet {
        margin: 0 auto;
        max-width: 100%;
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <span class="no-print-note">Ready for 4x6 Thermal, A4 &amp; Mobile Print</span>
    <button type="button" class="print-btn" onclick="window.print()">Print / Save PDF</button>
  </div>

  <main class="label-sheet" role="region" aria-label="QR Crate and Bag Label">
    <header class="label-header">
      <div>
        <div class="brand-title">GAVRAN FARM</div>
        <div class="brand-sub">Farm-Direct Traceable Lot</div>
      </div>
      <div class="crate-tag">Crate / Bag Label</div>
    </header>

    <section class="status-banner ${opts.withdrawalSafe ? 'safe' : 'hold'}">
      <div class="status-icon">${statusIconSvg}</div>
      <div>
        <span class="status-pill">${withdrawalTag}</span>
        <div class="status-headline">${withdrawalHeadline}</div>
        <div class="status-detail">${withdrawalDetail}</div>
      </div>
    </section>

    <section class="batch-block">
      <div class="field-label">Batch / Lot Name</div>
      <div class="batch-name">${safeBatchName}</div>
    </section>

    <section class="spec-grid">
      <div class="spec-cell spec-span">
        <div class="field-label">Breed / Variety</div>
        <div class="spec-value">${safeBreed}</div>
      </div>
      <div class="spec-cell spec-left">
        <div class="field-label">Hatch Date</div>
        <div class="spec-value">${safeHatchDate}</div>
      </div>
      <div class="spec-cell">
        <div class="field-label">Bird Age</div>
        <div class="spec-value">${safeAgeLabel}</div>
      </div>
    </section>

    <section class="qr-section">
      <div class="qr-frame">${qrMarkup}</div>
      <div class="qr-meta">
        <div class="qr-title">Scan for Live Batch Trace</div>
        <div class="qr-desc">
          Verify hatch date, vaccination log, green fodder feed &amp; farm origin directly on your phone.
        </div>
        <div class="trace-box">
          <div class="trace-caption">Trace Link</div>
          ${safeShareHtml}
        </div>
      </div>
    </section>

    <footer class="label-footer">
      <span>Keep Dry • Scan Before Opening</span>
      <span>Issued ${safePrintedDate}</span>
    </footer>
  </main>
</body>
</html>`;
}

/**
 * Generates and downloads a clean, high-contrast printable HTML QR crate/bag label.
 */
export function downloadQrCrateLabelHtml(opts: QrCrateLabelOptions): void {
  const html = buildQrCrateLabelHtml(opts);
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `gavran-crate-label-${slugifyFilenamePart(opts.batchName)}.html`;
  anchor.style.display = 'none';

  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

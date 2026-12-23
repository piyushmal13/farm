/**
 * GAVRAN FARM OS - 100% FREE GOOGLE SHEETS + GOOGLE DRIVE SYNC BRIDGE (v2 - Full 15 Tables)
 *
 * Setup (2 minutes, 100% free forever):
 * 1. Open Google Sheets (sheets.google.com) -> Create a new spreadsheet named "Gavran Farm OS".
 * 2. Click Extensions -> Apps Script.
 * 3. Delete existing code, paste this entire file, and Save.
 * 4. Click Deploy -> New deployment -> Type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL and paste it in Gavran Farm OS -> IoT & Sync -> Google Cloud Sync URL.
 */

const TABLES = [
  'batches',
  'daily_logs',
  'egg_logs',
  'incubator_batches',
  'health_events',
  'inventory',
  'parties',
  'orders',
  'transactions',
  'staff_attendance',
  'hydroponic_trays',
  'hydroponic_calls',
  'visitor_logs',
  'iot_devices',
  'iot_readings',
  'media_items'
];

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const since = (e && e.parameter && e.parameter.since) || '';
  const data = {};

  TABLES.forEach((name) => {
    const sheet = ss.getSheetByName(name);
    if (!sheet) {
      data[name] = [];
      return;
    }
    const values = sheet.getDataRange().getValues();
    if (values.length < 2) {
      data[name] = [];
      return;
    }
    const headers = values[0];
    const rows = [];
    for (let i = 1; i < values.length; i++) {
      const obj = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = values[i][c];
      }
      if (!since || (obj.updated_at && String(obj.updated_at) > since)) {
        rows.push(obj);
      }
    }
    data[name] = rows;
  });

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, serverTime: new Date().toISOString(), data }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const payload = JSON.parse(e.postData.contents);

  if (payload.action === 'upload_media' && payload.dataUrl) {
    const folders = DriveApp.getFoldersByName('Gavran Farm Media');
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Gavran Farm Media');
    const parts = payload.dataUrl.split(',');
    const bytes = Utilities.base64Decode(parts.length > 1 ? parts[1] : parts[0]);
    const blob = Utilities.newBlob(bytes, payload.mimeType || 'image/jpeg', payload.filename || `${payload.id}.jpg`);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, drive_url: file.getUrl() }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const data = payload.data || payload;
  let applied = 0;

  TABLES.forEach((name) => {
    const incoming = Array.isArray(data[name]) ? data[name] : [];
    if (incoming.length === 0) return;

    let sheet = ss.getSheetByName(name);
    const headers = Object.keys(incoming[0]);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.appendRow(headers);
    }

    const existing = sheet.getDataRange().getValues();
    const sheetHeaders = existing.length > 0 ? existing[0] : headers;
    const idIndex = sheetHeaders.indexOf('id');
    const updatedIndex = sheetHeaders.indexOf('updated_at');

    const rowMap = {};
    for (let i = 1; i < existing.length; i++) {
      rowMap[existing[i][idIndex]] = { rowNum: i + 1, updated_at: String(existing[i][updatedIndex] || '') };
    }

    incoming.forEach((item) => {
      const rowValues = sheetHeaders.map((h) => (item[h] === undefined ? '' : item[h]));
      const found = rowMap[item.id];
      if (found) {
        if (found.updated_at >= String(item.updated_at || '')) return;
        sheet.getRange(found.rowNum, 1, 1, sheetHeaders.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      applied++;
    });
  });

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, applied, serverTime: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

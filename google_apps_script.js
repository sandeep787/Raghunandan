/**
 * WaterBiz Manager - Google Apps Script Backend
 * 
 * SETUP INSTRUCTIONS:
 * 1. Go to script.google.com
 * 2. Create new project, name it "WaterBiz Backend"
 * 3. Delete all existing code and paste this entire file
 * 4. Click Save (Ctrl+S)
 * 5. Click Deploy > New Deployment
 * 6. Type: Web App
 * 7. Execute as: Me
 * 8. Who has access: Anyone
 * 9. Click Deploy
 * 10. Copy the Web App URL - paste it in WaterBiz app Settings
 */

// ── Sheet names ──────────────────────────────────────────────
const SHEET_CUSTOMERS  = 'Customers';
const SHEET_DELIVERIES = 'Deliveries';
const SHEET_PAYMENTS   = 'Payments';
const SHEET_SETTINGS   = 'Settings';

// ── Column headers ───────────────────────────────────────────
const CUSTOMER_HEADERS  = ['id','name','phone','address','type','canSize','pricePerCan','notes','status','creditBalance','totalDeliveries','totalRevenue','lastDelivery','createdAt','updatedAt'];
const DELIVERY_HEADERS  = ['id','customerId','customerName','date','quantity','pricePerCan','totalAmount','paymentType','amountReceived','pendingAmount','notes','status','createdAt','updatedAt'];
const PAYMENT_HEADERS   = ['id','customerId','amount','paymentType','date','notes','type','createdAt','updatedAt'];
const SETTINGS_HEADERS  = ['key','value','updatedAt'];

// ── Main entry point ─────────────────────────────────────────
function doPost(e) {
  try {
    const body   = JSON.parse(e.postData.contents);
    const action = body.action;
    const data   = body.data;
    const userId = body.userId || 'default';

    ensureSheets(userId);

    let result;
    switch (action) {
      case 'sync_all':       result = syncAll(data, userId); break;
      case 'get_all':        result = getAll(userId); break;
      case 'add_customer':   result = addRow(SHEET_CUSTOMERS, CUSTOMER_HEADERS, data, userId); break;
      case 'update_customer':result = updateRow(SHEET_CUSTOMERS, CUSTOMER_HEADERS, data, userId); break;
      case 'delete_customer':result = deleteRow(SHEET_CUSTOMERS, data.id, userId); break;
      case 'add_delivery':   result = addRow(SHEET_DELIVERIES, DELIVERY_HEADERS, data, userId); break;
      case 'update_delivery':result = updateRow(SHEET_DELIVERIES, DELIVERY_HEADERS, data, userId); break;
      case 'delete_delivery':result = deleteRow(SHEET_DELIVERIES, data.id, userId); break;
      case 'add_payment':    result = addRow(SHEET_PAYMENTS, PAYMENT_HEADERS, data, userId); break;
      case 'save_setting':   result = saveSetting(data.key, data.value, userId); break;
      case 'ping':           result = { ok: true, msg: 'WaterBiz backend running!' }; break;
      default: result = { ok: false, error: 'Unknown action: ' + action };
    }

    return jsonResponse(result);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function doGet(e) {
  const userId = e.parameter.userId || 'default';
  ensureSheets(userId);
  const data = getAll(userId);
  return jsonResponse({ ok: true, ...data });
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// ── Ensure all sheets exist ───────────────────────────────────
function ensureSheets(userId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet(ss, SHEET_CUSTOMERS  + '_' + userId, CUSTOMER_HEADERS);
  ensureSheet(ss, SHEET_DELIVERIES + '_' + userId, DELIVERY_HEADERS);
  ensureSheet(ss, SHEET_PAYMENTS   + '_' + userId, PAYMENT_HEADERS);
  ensureSheet(ss, SHEET_SETTINGS   + '_' + userId, SETTINGS_HEADERS);
}

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#1a73e8')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ── CRUD operations ───────────────────────────────────────────
function addRow(sheetName, headers, data, userId) {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName + '_' + userId);
  if (!sheet) return { ok: false, error: 'Sheet not found' };

  const row = headers.map(h => {
    const v = data[h];
    if (v === undefined || v === null) return '';
    return typeof v === 'object' ? JSON.stringify(v) : v;
  });
  sheet.appendRow(row);
  return { ok: true, data };
}

function updateRow(sheetName, headers, data, userId) {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName + '_' + userId);
  if (!sheet) return { ok: false, error: 'Sheet not found' };

  const values = sheet.getDataRange().getValues();
  const idCol  = headers.indexOf('id');
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][idCol]) === String(data.id)) {
      const row = headers.map(h => {
        const v = data[h];
        if (v === undefined || v === null) return '';
        return typeof v === 'object' ? JSON.stringify(v) : v;
      });
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([row]);
      return { ok: true, data };
    }
  }
  // Not found — insert
  return addRow(sheetName, headers, data, userId);
}

function deleteRow(sheetName, id, userId) {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName + '_' + userId);
  if (!sheet) return { ok: false, error: 'Sheet not found' };

  const values = sheet.getDataRange().getValues();
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      return { ok: true };
    }
  }
  return { ok: false, error: 'Row not found' };
}

function getAll(userId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return {
    customers:  sheetToObjects(ss, SHEET_CUSTOMERS  + '_' + userId, CUSTOMER_HEADERS),
    deliveries: sheetToObjects(ss, SHEET_DELIVERIES + '_' + userId, DELIVERY_HEADERS),
    payments:   sheetToObjects(ss, SHEET_PAYMENTS   + '_' + userId, PAYMENT_HEADERS),
    settings:   sheetToSettings(ss, SHEET_SETTINGS  + '_' + userId)
  };
}

function sheetToObjects(ss, sheetName, headers) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  return values.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      let v = row[i];
      if (v === '' || v === null || v === undefined) { obj[h] = null; return; }
      // Try to parse numbers
      if (h.toLowerCase().includes('amount') || h.toLowerCase().includes('balance') || h.toLowerCase().includes('price') || h === 'quantity' || h === 'totalDeliveries' || h === 'totalRevenue') {
        const n = parseFloat(v);
        obj[h] = isNaN(n) ? v : n;
      } else {
        obj[h] = String(v);
      }
    });
    return obj;
  }).filter(o => o.id);
}

function sheetToSettings(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return {};
  const values = sheet.getDataRange().getValues();
  const obj = {};
  values.slice(1).forEach(row => { if (row[0]) obj[row[0]] = row[1]; });
  return obj;
}

function saveSetting(key, value, userId) {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_SETTINGS + '_' + userId);
  if (!sheet) return { ok: false };
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(key)) {
      sheet.getRange(i + 1, 1, 1, 3).setValues([[key, value, new Date().toISOString()]]);
      return { ok: true };
    }
  }
  sheet.appendRow([key, value, new Date().toISOString()]);
  return { ok: true };
}

// ── Full sync: push all local data to sheets ─────────────────
function syncAll(data, userId) {
  try {
    ensureSheets(userId);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (data.customers && data.customers.length) {
      const sheet = ss.getSheetByName(SHEET_CUSTOMERS + '_' + userId);
      const existing = sheetToObjects(ss, SHEET_CUSTOMERS + '_' + userId, CUSTOMER_HEADERS);
      const existingIds = new Set(existing.map(c => c.id));
      data.customers.forEach(c => {
        if (existingIds.has(c.id)) updateRow(SHEET_CUSTOMERS, CUSTOMER_HEADERS, c, userId);
        else addRow(SHEET_CUSTOMERS, CUSTOMER_HEADERS, c, userId);
      });
    }

    if (data.deliveries && data.deliveries.length) {
      const existing = sheetToObjects(ss, SHEET_DELIVERIES + '_' + userId, DELIVERY_HEADERS);
      const existingIds = new Set(existing.map(d => d.id));
      data.deliveries.forEach(d => {
        if (existingIds.has(d.id)) updateRow(SHEET_DELIVERIES, DELIVERY_HEADERS, d, userId);
        else addRow(SHEET_DELIVERIES, DELIVERY_HEADERS, d, userId);
      });
    }

    if (data.payments && data.payments.length) {
      const existing = sheetToObjects(ss, SHEET_PAYMENTS + '_' + userId, PAYMENT_HEADERS);
      const existingIds = new Set(existing.map(p => p.id));
      data.payments.forEach(p => {
        if (existingIds.has(p.id)) updateRow(SHEET_PAYMENTS, PAYMENT_HEADERS, p, userId);
        else addRow(SHEET_PAYMENTS, PAYMENT_HEADERS, p, userId);
      });
    }

    return { ok: true, msg: 'Sync complete' };
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

/**
 * Google Apps Script Backend for App_Emergency Equipment (No Login Required)
 * ---------------------------------------------------------------------------
 * วิธีติดตั้ง:
 * 1. สร้างไฟล์ Google Sheet ใหม่ (หรือเปิดไฟล์ที่มีอยู่)
 * 2. เมนู ส่วนขยาย (Extensions) -> Apps Script
 * 3. วางโค้ดทั้งหมดนี้ลงในไฟล์ Code.gs แล้วกด บันทึก (Ctrl+S)
 * 4. เลือกฟังก์ชัน setupSheets ด้านบน แล้วกด เรียกใช้ (Run) เพื่อสร้างทั้ง 10 แท็บอัตโนมัติ
 * 5. กด การทำให้ใช้งานได้ (Deploy) -> การทำให้ใช้งานได้รายการใหม่ (New deployment)
 *    - ประเภท: เว็บแอป (Web app)
 *    - ดำเนินการในฐานะ (Execute as): ฉัน (Me)
 *    - ผู้ที่มีสิทธิ์เข้าถึง (Who has access): ทุกคน (Anyone)
 * 6. คัดลอก Web App URL ไปใส่ในหน้า "ตั้งค่า Google Sheets" ในเว็บแอป หรือใน Vercel Environment Variable (GOOGLE_SCRIPT_URL)
 */

var DRIVE_FOLDER_NAME = 'Emergency_Equipment_Photos';

var SHEET_SCHEMAS = {
  'EMMaster_List': [
    'ID', 'Title', 'EmType', 'Location', 'Plant', 'Status', 'QRCodeImage'
  ],
  'EM02_Fire_Exit': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'Box', 'Light', 'Battery', 'Cleaning', 'Re_Charging',
    'Status', 'Damaged_item_list', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'EM03_Emergency_Light_Logs': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'Box', 'Light', 'Battery', 'Cleaning', 'Re-Charging',
    'Status', 'Damaged_item_list', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Manual Pull Station': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ไม่มีสิ่งกีดขวาง', 'สภาพอุปกรณ์', 'ป้ายชี้บ่ง', 'ความสะอาด',
    'Status', 'Damaged_item_list', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Fire Hose': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ซีล', 'วาวล์ควบคุม', 'สายฉีด', 'หัวฉีด/ข้อต่อ', 'ประตูปิดล็อค',
    'ป้ายสัญลักษณ์', 'ป้ายวิธีใช้', 'รองเท้า',
    'Status', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Shower Eye wash': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ไม่มีสิ่งกีดขวาง', 'สภาพอุปกรณ์', 'ป้ายชี้บ่ง', 'ความสะอาด',
    'Status', 'Damaged_item_list', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Chemical Absorbance': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ชุดเก็บกู้สารเคมี', 'แว่นครอบตานิรภัย', 'ถุงมือยางป้องกันสารเคมี',
    'รองเท้าบูทป้องกันสารเคมี', 'ผ้าปิดจมูกป้องการสารเคมี', 'กระบังหน้า',
    'เทปขาวแดงกั้นเขตพื้นที่', 'ป้ายสแตนสารเคมีหกรั่วไหล',
    'Status', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'SCBA': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'หน้ากาก', 'สายรัดศีรษะ 5 จุด', 'อุปกรณ์ลดแรงดัน', 'ชุดควบคุมแรงดันสวมเข้ากับหน้ากาก',
    'ถังคาร์บอนคอมโพสิต', 'แผ่นรองหลัง', 'สายรัดถังคาร์บอน', 'ชุดสะพายหลัง', 'เกจวัดแรงดัน',
    'Status', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Fire Tuck': [
    'ID', 'Title', 'Location', 'InspectDate', 'InspectorName',
    'รถน้ำดับเพลิง', 'ระบบสัญญาณไฟโคมไฟส่องสว่าง', 'ชุดถังน้ำดับเพลิง',
    'เครื่องสูบน้ำดับเพลิงและระบบท่อน้ำ', 'สายฉีดน้ำและตู้เก็บอุปกรณ์',
    'อุปกรณ์อื่นๆ', 'การทดสอบการฉีด',
    'ป้ายชี้บ่ง', 'ความสะอาด',
    'Status', 'Remark', 'PhotoEqiupment', 'Photo02', 'Photo03', 'Photo04', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'รายการตรวจชุดดับเพลิง': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ชุดดับเพลิง', 'หมวกดับเพลิง', 'หมวกผ้าคลุม', 'ถุงมือหนัง', 'รองเท้าบูทดับเพลิง',
    'Status', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Fire Monitor': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ตัวล็อกตำแหน่ง ล็อกตำแหน่งได้แน่นหนา', 'คันบังคับ แข็งแรง ควบคุมทิศทางง่าย',
    'โครงสร้างหลักไม่ชำรุด', 'หน้าแปลน', 'จุดหมุน/ข้อต่อ',
    'Status', 'Damaged_item_list', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'EM10_AED': [
    'ID', 'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'ตัวเครื่องและตู้เก็บ', 'ไฟแสดงสถานะพร้อมใช้งาน', 'แบตเตอรี่',
    'แผ่นนำไฟฟ้า (Electrode Pads)', 'ชุดอุปกรณ์ปฐมพยาบาลเสริม',
    'Status', 'Damaged_item_list', 'Remark', 'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Fire Pump': [
    'ID', 'Title', 'PlantName', 'Location', 'InspectDate', 'GPS_location',
    'สภาพเครื่องสูบน้ำดับเพลิง', 'สภาพระบบท่อและอุปกรณ์ยึดท่อ', 'สภาพห้องและการระบายอากาศภายในห้อง',
    'ระดับความดันของแบตเตอรี่', 'แบตเตอรี่1_Volt', 'แบตเตอรี่1_Amp', 'แบตเตอรี่2_Volt', 'แบตเตอรี่2_Amp',
    'ระดับน้ำกลั่นในช่องแบตเตอรี่', 'ระดับน้ำหล่อเย็น', 'ระดับน้ำมันหล่อลื่น',
    'ระดับน้ำมันเชื้อเพลิง', 'ระดับน้ำมัน_ลิตร', 'สภาพการอุดตันของตัวกรอง_strainer',
    'ทดสอบเครื่องยนต์ดีเซล_30นาที', 'จำนวนชั่วโมง_Diesel_pump', 'Diesel_เริ่ม_ชม', 'Diesel_หยุด_ชม',
    'การทำงาน_Jockey_pump', 'Jockey_เริ่ม_psi', 'Jockey_หยุด_psi',
    'ระดับน้ำในถังน้ำดับเพลิง_ทุกเดือน', 'สภาพถังน้ำดับเพลิง_ทุก6เดือน', 'เปลี่ยนถ่ายน้ำมันเครื่อง_ทุก1ปี',
    'Status', 'Remark', 'InspectorName', 'ApproverName', 'ApprovedDate',
    'PhotoEqiupment', 'Photo02', 'Photo03', 'Photo04', 'Photo05', 'Photo06', 'Photo07', 'Photo08', 'Photo09', 'Photo10',
    'PhotoAfterRepair', 'UpdatedAt'
  ],
  'Deluge Valve': [
    'ID', 'Title', 'Location', 'InspectDate', 'InspectionCycle', 'GPS_location',
    'System_pressure_psi', 'System_pressure_status', 'Supply_pressure_psi', 'Supply_pressure_status',
    'วาล์วเมนควบคุม_Control_valve', 'วาล์วสปริงเกอร์', 'สิ่งกีดขวางอุปกรณ์', 'ความสะอาดของอุปกรณ์',
    'โครงสร้างของท่อ_วาล์ว', 'หัวกระจายน้ำดับเพลิง_Sprinkler', 'Sprinkler_Remark', 'วิธีการใช้', 'ป้ายสถานะวาล์ว',
    'กดปุ่มแจ้งเหตุเพลิงไหม้_Manual_pull', 'ทำการรีเซตระบบและวาล์ว', 'Main_Drain_Test', 'Alarm_Test',
    'Water_Level_Test', 'Partial_Operational_Trip_Test', 'Full_Operational_Trip_Test',
    'Fault_Description', 'Fault_Location', 'Fault_Resolution',
    'Status', 'Remark', 'InspectorName', 'VerifierName', 'VerifiedDate', 'ApproverName', 'ApprovedDate',
    'PhotoEqiupment', 'PhotoAfterRepair', 'UpdatedAt'
  ]
};

/**
 * เรียกใช้ฟังก์ชันนี้ 1 ครั้งเพื่อสร้างชีตทั้ง 10 แท็บและหัวคอลัมน์อัตโนมัติ
 */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetNames = Object.keys(SHEET_SCHEMAS);

  sheetNames.forEach(function(name) {
    var headers = SHEET_SCHEMAS[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setBackground('#1E3A8A');
      headerRange.setFontColor('#FFFFFF');
      headerRange.setFontWeight('bold');
      sheet.setFrozenRows(1);
    } else {
      ensureSchemaHeaders_(sheet, name);
    }
  });

  // ใส่ตัวอย่างทะเบียนอุปกรณ์เริ่มต้นใน EMMaster_List ถ้ายังว่าง
  var master = ss.getSheetByName('EMMaster_List');
  if (master && master.getLastRow() <= 1) {
    var sampleMaster = [
      [1, 'FE-WH-002', 'Fire Exit', 'ภายในอาคารคลังสินค้า', 'ปกติ', ''],
      [2, 'EL-OF-001', 'Emergency Light', 'อาคารสำนักงานชั้น 1', 'ปกติ', ''],
      [3, 'MP-PR-001', 'Manual Pull Station', 'ทางเดินอาคารผลิต', 'ปกติ', ''],
      [4, 'FH-WH-001', 'Fire Hose', 'หน้าคลังสินค้า 1', 'ปกติ', ''],
      [5, 'SE-LB-001', 'Shower Eye wash', 'ห้องปฏิบัติการเคมี', 'ปกติ', ''],
      [6, 'CH-ST-001', 'Chemical Absorbance', 'คลังสารเคมี', 'ปกติ', ''],
      [7, 'SCBA-001', 'SCBA', 'ห้อง Safety', 'ปกติ', ''],
      [8, 'FT-001', 'Fire Truck', 'โรงจอดรถดับเพลิง', 'ปกติ', ''],
      [9, 'FS-001', 'FireFighting Suit', 'ห้อง Safety', 'ปกติ', '']
    ];
    master.getRange(2, 1, sampleMaster.length, 6).setValues(sampleMaster);
  }
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = params.action || 'health';
    var sheetName = params.sheet || '';

    if (action === 'health') {
      return jsonResponse_({
        ok: true,
        app: 'App_Emergency Equipment',
        sheets: Object.keys(SHEET_SCHEMAS),
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'summary') {
      return jsonResponse_({ ok: true, data: getSummary_() });
    }

    if (action === 'list') {
      if (!sheetName) return jsonResponse_({ ok: false, error: 'Missing sheet parameter' });
      return jsonResponse_({ ok: true, data: listRows_(sheetName) });
    }

    return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var action = body.action || '';
    var sheetName = body.sheet || '';

    if (action === 'setup') {
      setupSheets();
      return jsonResponse_({ ok: true, message: 'Setup completed' });
    }

    if (!sheetName) {
      return jsonResponse_({ ok: false, error: 'Missing sheet name' });
    }

    if (action === 'create') {
      var created = createRow_(sheetName, body.data || {});
      return jsonResponse_({ ok: true, data: created });
    }

    if (action === 'batchCreate') {
      var createdList = batchCreateRows_(sheetName, body.rows || []);
      return jsonResponse_({ ok: true, count: createdList.length, data: createdList });
    }

    if (action === 'update') {
      var updated = updateRow_(sheetName, body.id, body.data || {});
      return jsonResponse_({ ok: true, data: updated });
    }

    if (action === 'delete') {
      var deleted = deleteRow_(sheetName, body.id);
      return jsonResponse_({ ok: true, deleted: deleted });
    }

    return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function getOrCreateSheet_(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    var headers = SHEET_SCHEMAS[sheetName] || ['ID', 'Title', 'Location', 'InspectDate', 'Status', 'Remark', 'UpdatedAt'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#1E3A8A').setFontColor('#FFFFFF').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getHeaders_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h).trim();
  });
}

function ensureSchemaHeaders_(sheet, sheetName, extraKeys) {
  var schema = (SHEET_SCHEMAS[sheetName] || []).slice();
  if (Array.isArray(extraKeys)) {
    extraKeys.forEach(function(k) {
      if (k && schema.indexOf(k) < 0) schema.push(k);
    });
  }
  if (!schema.length) return getHeaders_(sheet);
  var existing = getHeaders_(sheet);
  var missing = schema.filter(function(col) { return existing.indexOf(col) < 0; });
  if (missing.length > 0) {
    var startCol = existing.length + 1;
    var range = sheet.getRange(1, startCol, 1, missing.length);
    range.setValues([missing]);
    range.setBackground('#1E3A8A');
    range.setFontColor('#FFFFFF');
    range.setFontWeight('bold');
    existing = existing.concat(missing);
  }
  return existing;
}

function listRows_(sheetName) {
  var sheet = getOrCreateSheet_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function(h) { return String(h).trim(); });
  var rows = [];

  for (var i = 1; i < values.length; i++) {
    var rowArr = values[i];
    var isEmpty = rowArr.every(function(cell) { return cell === '' || cell === null; });
    if (isEmpty) continue;

    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      var val = rowArr[j];
      if (val instanceof Date) {
        val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      }
      obj[headers[j]] = val;
    }
    if (!obj.ID) obj.ID = i;
    rows.push(obj);
  }
  return rows;
}

function getSummary_() {
  var result = {};
  Object.keys(SHEET_SCHEMAS).forEach(function(name) {
    if (name === 'EMMaster_List') return;
    var rows = listRows_(name);
    var abnormal = rows.filter(function(r) {
      var s = String(r.Status || '').trim();
      return s && s !== 'ปกติ';
    }).length;
    result[name] = { total: rows.length, abnormal: abnormal };
  });
  return result;
}

function processPhotos_(sheetName, data) {
  var copy = {};
  Object.keys(data).forEach(function(k) {
    var v = data[k];
    if (typeof v === 'string' && v.indexOf('data:image/') === 0) {
      copy[k] = saveBase64ToDrive_(sheetName, (data.Title || 'equip') + '_' + k, v);
    } else {
      copy[k] = v;
    }
  });
  return copy;
}

function saveBase64ToDrive_(sheetName, prefix, dataUrl) {
  try {
    var parts = dataUrl.split(',');
    var mimeMatch = parts[0].match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
    var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    var ext = mimeType.indexOf('png') >= 0 ? 'png' : 'jpg';
    var bytes = Utilities.base64Decode(parts[1]);
    var safePrefix = String(prefix).replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
    var fileName = safePrefix + '_' + Date.now() + '.' + ext;
    var blob = Utilities.newBlob(bytes, mimeType, fileName);

    var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return 'https://lh3.googleusercontent.com/d/' + file.getId();
  } catch (err) {
    // Fallback: keep short base64 only if under Google Sheets 45k char cell limit
    return dataUrl.length < 45000 ? dataUrl : '';
  }
}

function createRow_(sheetName, rawData) {
  var sheet = getOrCreateSheet_(sheetName);
  var headers = ensureSchemaHeaders_(sheet, sheetName, Object.keys(rawData || {}));
  var data = processPhotos_(sheetName, rawData);

  // Generate next numeric ID
  var nextId = 1;
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var idColIdx = headers.indexOf('ID') + 1;
    if (idColIdx > 0) {
      var ids = sheet.getRange(2, idColIdx, lastRow - 1, 1).getValues();
      ids.forEach(function(r) {
        var n = parseInt(r[0], 10);
        if (!isNaN(n) && n >= nextId) nextId = n + 1;
      });
    } else {
      nextId = lastRow;
    }
  }

  data.ID = nextId;
  data.UpdatedAt = new Date().toISOString();

  var rowValues = headers.map(function(h) {
    return data[h] !== undefined && data[h] !== null ? data[h] : '';
  });

  sheet.appendRow(rowValues);
  return data;
}

function batchCreateRows_(sheetName, rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  var sheet = getOrCreateSheet_(sheetName);
  var extraKeyMap = {};
  rawRows.forEach(function(r) {
    Object.keys(r || {}).forEach(function(k) { extraKeyMap[k] = true; });
  });
  var headers = ensureSchemaHeaders_(sheet, sheetName, Object.keys(extraKeyMap));

  var nextId = 1;
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var idColIdx = headers.indexOf('ID') + 1;
    if (idColIdx > 0) {
      var ids = sheet.getRange(2, idColIdx, lastRow - 1, 1).getValues();
      ids.forEach(function(r) {
        var n = parseInt(r[0], 10);
        if (!isNaN(n) && n >= nextId) nextId = n + 1;
      });
    } else {
      nextId = lastRow;
    }
  }

  var nowIso = new Date().toISOString();
  var createdItems = [];
  var valuesMatrix = rawRows.map(function(rawData) {
    var data = processPhotos_(sheetName, rawData || {});
    data.ID = nextId++;
    data.UpdatedAt = nowIso;
    createdItems.push(data);
    return headers.map(function(h) {
      return data[h] !== undefined && data[h] !== null ? data[h] : '';
    });
  });

  if (valuesMatrix.length > 0) {
    sheet.getRange(lastRow + 1, 1, valuesMatrix.length, headers.length).setValues(valuesMatrix);
  }
  return createdItems;
}

function updateRow_(sheetName, id, rawData) {
  var sheet = getOrCreateSheet_(sheetName);
  var headers = ensureSchemaHeaders_(sheet, sheetName, Object.keys(rawData || {}));
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) throw new Error('Record not found');

  var idColIdx = headers.indexOf('ID');
  if (idColIdx < 0) throw new Error('ID column not found');

  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var targetRowIndex = -1;
  var existingObj = {};

  for (var i = 0; i < values.length; i++) {
    if (String(values[i][idColIdx]) === String(id)) {
      targetRowIndex = i + 2;
      for (var c = 0; c < headers.length; c++) {
        existingObj[headers[c]] = values[i][c];
      }
      break;
    }
  }

  if (targetRowIndex < 0) throw new Error('Record ID ' + id + ' not found');

  var data = processPhotos_(sheetName, rawData);
  var merged = {};
  headers.forEach(function(h) {
    if (h === 'ID') {
      merged[h] = existingObj[h];
    } else if (h === 'UpdatedAt') {
      merged[h] = new Date().toISOString();
    } else if (data[h] !== undefined) {
      merged[h] = data[h];
    } else {
      merged[h] = existingObj[h];
    }
  });

  var updatedRow = headers.map(function(h) {
    return merged[h] !== undefined && merged[h] !== null ? merged[h] : '';
  });

  sheet.getRange(targetRowIndex, 1, 1, headers.length).setValues([updatedRow]);
  return merged;
}

function deleteRow_(sheetName, id) {
  var sheet = getOrCreateSheet_(sheetName);
  var headers = getHeaders_(sheet);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false;

  var idColIdx = headers.indexOf('ID');
  if (idColIdx < 0) return false;

  var ids = sheet.getRange(2, idColIdx + 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

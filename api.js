/**
 * Data Access Layer for App_Emergency Equipment
 * Supports 3 seamless modes (zero login):
 *  1. Vercel Server Proxy (/api/sheets with GOOGLE_SCRIPT_URL env var)
 *  2. Direct Google Apps Script Web App URL (saved in localStorage via Settings)
 *  3. Local Offline/Demo Mode (localStorage pre-seeded with realistic records)
 */

import { CATEGORIES, MASTER_SHEET, DEFAULT_INSPECTORS, matchesCategoryEmType } from './config.js';

const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzebrWwFLwsa9pq-gZoql5r1t4uA0ThN4TEovK9Du-Grx8qTW4-nEc9waa_G4vfJqAh/exec';

const STORAGE_KEYS = {
  SCRIPT_URL: 'em_equip_google_script_url_v1',
  FORCE_DEMO: 'em_equip_force_demo_v1',
  LOCAL_DB: 'em_equip_local_db_v1',
  PREVIEW_ALL_CHECKED: 'em_equip_preview_all_checked_v1'
};

export function isPreviewAllCheckedEnabled() {
  const val = localStorage.getItem(STORAGE_KEYS.PREVIEW_ALL_CHECKED);
  return val === null ? true : val === '1';
}

export function setPreviewAllCheckedEnabled(enabled) {
  localStorage.setItem(STORAGE_KEYS.PREVIEW_ALL_CHECKED, enabled ? '1' : '0');
}

const KPPP_PATTERN = /(boiler|bl\d|[-_]bl\b|\bbl\b|tg\d|\btg\b|water|wt\d|[-_]wt\b|ผลิตไอน้ำ|โรงไฟฟ้า|kppp|power|turbine|cooling\s*tower|substation|switchgear|^fm-|^(fhc|fa|fe)-(bg|cb|tgc)-|รอบลานกากอ้อย|รอบกองกากอ้อย|tg_control)/i;

export function inferPlant(item) {
  if (!item) return 'KSP';
  const explicit = String(item.Plant || '').trim().toUpperCase();
  if (explicit === 'KSP' || explicit === 'KPPP') return explicit;
  const hay = `${item.Title || ''} ${item.Location || ''} ${item.EmType || ''}`;
  return KPPP_PATTERN.test(hay) ? 'KPPP' : 'KSP';
}

const FALLBACK_SAMPLE_ITEMS = {
  scba: [
    { Title: 'SCBA-001', EmType: 'SCBA', Location: 'ห้อง Safety', Plant: 'KSP' },
    { Title: 'SCBA-002', EmType: 'SCBA', Location: 'ห้อง Safety', Plant: 'KSP' }
  ],
  fire_truck: [
    { Title: 'FT-001', EmType: 'Fire Truck', Location: 'โรงจอดรถดับเพลิง (KSP)', Plant: 'KSP' },
    { Title: 'FT-002', EmType: 'Fire Truck', Location: 'โรงจอดรถดับเพลิง (KPPP)', Plant: 'KPPP' }
  ],
  firefighting_suit: Array.from({ length: 11 }, (_, i) => ({
    Title: `FS-${String(i + 1).padStart(3, '0')}`,
    EmType: 'FireFighting Suit',
    Location: 'ห้อง Safety / โรงจอดรถดับเพลิง',
    Plant: 'KSP'
  })),
  fire_monitor: Array.from({ length: 16 }, (_, i) => ({
    Title: `FM-${String(i + 1).padStart(3, '0')}`,
    EmType: 'Fire Monitor',
    Location: `จุดติดตั้ง Fire Monitor #${i + 1}`,
    Plant: 'KPPP'
  })),
  fire_pump: [
    { Title: 'FP-001', EmType: 'Fire Pump', Location: 'ห้อง Fire Pump (KSP / KPPP)', Plant: 'KSP' }
  ]
};

export function buildSimulatedRecordsForCategory(cat, monthStr, masterList) {
  let items = (masterList || []).filter((m) => matchesCategoryEmType(cat, m.EmType));
  if (items.length === 0 && FALLBACK_SAMPLE_ITEMS[cat.id]) {
    items = FALLBACK_SAMPLE_ITEMS[cat.id];
  }
  const ym = monthStr || getTodayStr().slice(0, 7);

  return items.map((m, idx) => {
    const day = String((idx % 10) + 1).padStart(2, '0');
    const inspector = cat.id === 'fire_pump' ? 'กานต์เทพ' : DEFAULT_INSPECTORS[idx % DEFAULT_INSPECTORS.length];
    const rec = {
      ID: `SIM-${cat.id}-${idx + 1}`,
      _simulated: true,
      Title: m.Title,
      Location: m.Location || '-',
      Plant: inferPlant(m),
      InspectDate: `${ym}-${day}`,
      InspectorName: inspector,
      Status: 'ปกติ',
      Remark: 'ตรวจสอบเรียบร้อย อุปกรณ์พร้อมใช้งาน (ข้อมูลตัวอย่าง)'
    };

    cat.fields.forEach((f) => {
      if (f.type === 'section' || !f.key) return;
      if (rec[f.key] !== undefined) return;
      if (f.type === 'check') {
        rec[f.key] = 'ปกติ';
      } else if (f.type === 'passfail') {
        rec[f.key] = 'ผ่าน';
      } else if (f.type === 'number') {
        rec[f.key] = '1';
      } else if (f.type === 'gps') {
        rec[f.key] = '17.304521, 102.812430';
      } else if (f.key === 'Damaged_item_list') {
        rec[f.key] = 'ไม่มี';
      } else if (f.key === 'PlantName') {
        rec[f.key] = 'KSP / KPPP';
      } else if (f.key === 'แบตเตอรี่1_Volt') {
        rec[f.key] = '13.2';
      } else if (f.key === 'แบตเตอรี่1_Amp') {
        rec[f.key] = '6';
      } else if (f.key === 'แบตเตอรี่2_Volt') {
        rec[f.key] = '13.3';
      } else if (f.key === 'แบตเตอรี่2_Amp') {
        rec[f.key] = '7';
      } else if (f.key === 'ระดับน้ำมัน_ลิตร') {
        rec[f.key] = '1100';
      } else if (f.key === 'Diesel_เริ่ม_ชม') {
        rec[f.key] = '192.1';
      } else if (f.key === 'Diesel_หยุด_ชม') {
        rec[f.key] = '192.6';
      } else if (f.key === 'Jockey_เริ่ม_psi') {
        rec[f.key] = '100';
      } else if (f.key === 'Jockey_หยุด_psi') {
        rec[f.key] = '125';
      } else if (f.key === 'ApproverName' || f.key === 'ApprovedDate') {
        rec[f.key] = '';
      } else if (f.type === 'text') {
        rec[f.key] = 'ครบถ้วน / ปกติ';
      } else if (f.type === 'photo') {
        rec[f.key] = '';
      }
    });
    return rec;
  });
}

let serverProxyAvailable = null; // null = unchecked, true/false
let bundledMasterCache = null;
let mergedMasterCache = null;
const sheetRecordsCache = new Map();
const sheetKnownHeadersCache = new Map();

export function clearDataCache(sheetName = null) {
  if (sheetName) {
    sheetRecordsCache.delete(sheetName);
    if (sheetName === MASTER_SHEET.sheetName) {
      mergedMasterCache = null;
    }
  } else {
    sheetRecordsCache.clear();
    mergedMasterCache = null;
  }
}

export async function loadBundledMasterList() {
  if (bundledMasterCache) return bundledMasterCache;
  try {
    const res = await fetch('./data/master-equipment.json?v=20261231a', { cache: 'no-cache' });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json)) {
        bundledMasterCache = json;
        return bundledMasterCache;
      }
    }
  } catch {
    // Fallback if offline/missing
  }
  bundledMasterCache = [];
  return bundledMasterCache;
}

export async function getMasterEquipment(forceRefresh = false) {
  if (mergedMasterCache && !forceRefresh) {
    return mergedMasterCache;
  }
  const [bundled, remote] = await Promise.all([
    loadBundledMasterList(),
    listRecords(MASTER_SHEET.sheetName, forceRefresh).catch(() => [])
  ]);

  const seen = new Set();
  const overriddenOrigKeys = new Set();
  const merged = [];

  // Remote Google Sheets records take priority (supports user additions & edits of SharePoint rows)
  (remote || []).forEach((item) => {
    const key = `${String(item.Title || '').trim().toLowerCase()}|${String(item.Location || '').trim().toLowerCase()}`;
    seen.add(key);
    if (item.OrigKey) {
      overriddenOrigKeys.add(String(item.OrigKey).trim().toLowerCase());
    }
    merged.push({ ...item, Plant: inferPlant(item), _source: 'sheet' });
  });

  // Bundled SharePoint + Added EMMaster_List records
  (bundled || []).forEach((item) => {
    const key = `${String(item.Title || '').trim().toLowerCase()}|${String(item.Location || '').trim().toLowerCase()}`;
    if (!seen.has(key) && !overriddenOrigKeys.has(key)) {
      seen.add(key);
      merged.push({ ...item, Plant: inferPlant(item), _source: 'sharepoint' });
    }
  });

  mergedMasterCache = merged;
  return merged;
}

export function extractYearMonth(dateVal) {
  if (!dateVal) return '';
  const s = String(dateVal).trim();
  // YYYY-MM-DD or ISO string
  const iso = s.match(/^(\d{4})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}`;
  }
  // DD/MM/YYYY (including Buddhist Era years >= 2400)
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    let year = parseInt(dmy[3], 10);
    if (year > 2400) year -= 543;
    return `${year}-${dmy[2].padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }
  return '';
}

export function isRecordFixed(rec) {
  if (!rec) return false;
  const status = String(rec.Status || '').trim();
  const afterPhoto = String(rec.PhotoAfterRepair || (rec.record && rec.record.PhotoAfterRepair) || '').trim();
  return status === 'แก้ไขเสร็จ' || Boolean(afterPhoto);
}

export function getEffectiveStatus(rec) {
  if (!rec) return 'ปกติ';
  if (isRecordFixed(rec)) return 'แก้ไขเสร็จ';
  return String(rec.Status || '').trim() || 'ปกติ';
}

export function computeMonthlyCategoryStatus(cat, monthStr, records, masterList, plantFilter = 'all') {
  const normPlant = plantFilter === 'KSP' || plantFilter === 'KPPP' ? plantFilter : 'all';
  const allCatMaster = (masterList || []).filter((m) => matchesCategoryEmType(cat, m.EmType));
  const masterItems = normPlant === 'all'
    ? allCatMaster
    : allCatMaster.filter((m) => inferPlant(m) === normPlant);

  const monthRecords = (records || []).filter((r) => extractYearMonth(r.InspectDate || r.UpdatedAt) === monthStr);

  // Build master lookup purely to preserve plant/metadata when codes happen to match
  const allMasterByTitleAndLoc = new Map();
  const allMasterByTitle = new Map();
  const masterLocsByTitle = new Map();
  allCatMaster.forEach((m) => {
    const t = String(m.Title || '').trim().toLowerCase();
    const l = String(m.Location || '').trim().toLowerCase();
    if (!t) return;
    const tlKey = `${t}|${l}`;
    if (!allMasterByTitleAndLoc.has(tlKey)) allMasterByTitleAndLoc.set(tlKey, m);
    if (!allMasterByTitle.has(t)) allMasterByTitle.set(t, m);
    if (!masterLocsByTitle.has(t)) masterLocsByTitle.set(t, new Set());
    if (l) masterLocsByTitle.get(t).add(l);
  });
  const dupMasterTitles = new Set();
  masterLocsByTitle.forEach((locSet, t) => {
    if (locSet.size > 1) dupMasterTitles.add(t);
  });

  const buildCheckedEntry = (rec, extra = {}) => {
    const t = String(rec.Title || '').trim().toLowerCase();
    const l = String(rec.Location || '').trim().toLowerCase();
    const matchedMaster =
      (t && allMasterByTitleAndLoc.get(`${t}|${l}`)) ||
      (t && allMasterByTitle.get(t)) ||
      null;
    const recPlant = matchedMaster ? inferPlant(matchedMaster) : inferPlant(rec);
    return {
      master: matchedMaster,
      record: rec,
      ID: rec.ID,
      Title: rec.Title || (matchedMaster && matchedMaster.Title) || '(ไม่ระบุรหัส)',
      Location: rec.Location || (matchedMaster && matchedMaster.Location) || '',
      EmType: (matchedMaster && matchedMaster.EmType) || rec.EmType || '',
      Plant: recPlant,
      InspectDate: rec.InspectDate || '',
      InspectorName: rec.InspectorName || '',
      Status: getEffectiveStatus(rec),
      PhotoEqiupment: rec.PhotoEqiupment || '',
      Photo02: rec.Photo02 || '',
      Photo03: rec.Photo03 || '',
      Photo04: rec.Photo04 || '',
      Photo05: rec.Photo05 || '',
      Photo06: rec.Photo06 || '',
      Photo07: rec.Photo07 || '',
      Photo08: rec.Photo08 || '',
      Photo09: rec.Photo09 || '',
      Photo10: rec.Photo10 || '',
      PhotoAfterRepair: rec.PhotoAfterRepair || '',
      ...extra
    };
  };

  // Count EVERY inspection recorded in this month (matching plantFilter) without requiring exact code match
  const checkedItems = [];
  const matchedMasterRefs = new Set();

  monthRecords.forEach((rec) => {
    const entry = buildCheckedEntry(rec);
    if (normPlant !== 'all' && entry.Plant !== normPlant) return;
    if (entry.master) matchedMasterRefs.add(entry.master);
    checkedItems.push(entry);
  });

  // Carry over unresolved abnormal / under-repair items from earlier months (< monthStr)
  // An item stays pending until a newer real record (<= monthStr) marks it 'ปกติ' or 'แก้ไขเสร็จ' (or uploads PhotoAfterRepair)
  const getEquipKey = (r) => {
    const t = String((r && r.Title) || '').trim().toLowerCase();
    const l = String((r && r.Location) || '').trim().toLowerCase();
    if (!t) return l ? `loc:${l}` : `id:${r && r.ID}`;
    return dupMasterTitles.has(t) && l ? `${t}|${l}` : t;
  };
  const compareRecTime = (a, b) => {
    const da = String((a && (a.InspectDate || (a.UpdatedAt && String(a.UpdatedAt).slice(0, 10)))) || '');
    const db = String((b && (b.InspectDate || (b.UpdatedAt && String(b.UpdatedAt).slice(0, 10)))) || '');
    if (da !== db) return da.localeCompare(db);
    const ua = String((a && a.UpdatedAt) || '');
    const ub = String((b && b.UpdatedAt) || '');
    if (ua !== ub) return ua.localeCompare(ub);
    return (Number(a && a.ID) || 0) - (Number(b && b.ID) || 0);
  };

  const latestRealUpToMonth = new Map();
  (records || []).forEach((r) => {
    if (!r || r._simulated) return;
    const ym = extractYearMonth(r.InspectDate || r.UpdatedAt);
    if (!ym || !monthStr || ym > monthStr) return;
    const k = getEquipKey(r);
    const prev = latestRealUpToMonth.get(k);
    if (!prev || compareRecTime(r, prev) > 0) {
      latestRealUpToMonth.set(k, r);
    }
  });

  const carryOverAbnormalItems = [];
  latestRealUpToMonth.forEach((latestRec) => {
    const ym = extractYearMonth(latestRec.InspectDate || latestRec.UpdatedAt);
    if (!ym || ym >= monthStr) return; // Already in monthStr (or invalid)
    if (isRecordFixed(latestRec)) return;
    const effSt = getEffectiveStatus(latestRec);
    if (!effSt || effSt === 'ปกติ') return;

    const entry = buildCheckedEntry(latestRec, { _carriedOver: true, _originMonth: ym });
    if (normPlant !== 'all' && entry.Plant !== normPlant) return;
    carryOverAbnormalItems.push(entry);
  });

  // Count-based monthly tracking: checkedCount + uncheckedCount = totalMaster (no exact-code matching required)
  const checkedCount = checkedItems.length;
  const totalMaster = masterItems.length;
  const uncheckedCount = Math.max(0, totalMaster - checkedCount);

  const unmatchedMasters = masterItems.filter((m) => !matchedMasterRefs.has(m));
  const fallbackMasters = masterItems.filter((m) => matchedMasterRefs.has(m));
  const remainingMasters = [...unmatchedMasters, ...fallbackMasters].slice(0, uncheckedCount);

  const uncheckedItems = remainingMasters.map((m) => ({
    master: m,
    Title: m.Title,
    Location: m.Location || '',
    EmType: m.EmType,
    Plant: inferPlant(m),
    Status: m.Status || 'ปกติ'
  }));

  const totalTarget = totalMaster > 0 ? totalMaster : checkedCount;
  const completedMaster = Math.min(totalMaster, checkedCount);
  const progressPct = totalMaster > 0
    ? Math.min(100, Math.round((completedMaster / totalMaster) * 100))
    : checkedCount > 0 ? 100 : 0;

  const fixedCount = checkedItems.filter((c) => isRecordFixed(c)).length;
  const monthAbnormalItems = checkedItems.filter((c) => !isRecordFixed(c) && c.Status && c.Status !== 'ปกติ');
  const allAbnormalItems = [...monthAbnormalItems, ...carryOverAbnormalItems];
  const monthAbnormalCount = monthAbnormalItems.length;
  const carryOverAbnormalCount = carryOverAbnormalItems.length;
  const abnormalCount = allAbnormalItems.length;
  const repairCount = allAbnormalItems.filter((c) => String(c.Status || '').includes('ซ่อม')).length;
  const faultCount = Math.max(0, abnormalCount - repairCount);
  const normalCount = Math.max(0, checkedCount - monthAbnormalCount - fixedCount);

  return {
    masterItems,
    monthRecords,
    checkedItems,
    uncheckedItems,
    carryOverAbnormalItems,
    allAbnormalItems,
    totalMaster,
    totalTarget,
    checkedCount,
    uncheckedCount,
    normalCount,
    fixedCount,
    monthAbnormalCount,
    carryOverAbnormalCount,
    abnormalCount,
    repairCount,
    faultCount,
    progressPct
  };
}

export async function getAllCategoryRecords(forceRefresh = false) {
  const entries = await Promise.all(
    CATEGORIES.map(async (cat) => {
      try {
        const rows = await listRecords(cat.sheetName, forceRefresh);
        return [cat.sheetName, rows];
      } catch {
        return [cat.sheetName, []];
      }
    })
  );
  return Object.fromEntries(entries);
}

export function getSavedScriptUrl() {
  if (localStorage.getItem(STORAGE_KEYS.FORCE_DEMO) === '1') {
    return '';
  }
  const stored = (localStorage.getItem(STORAGE_KEYS.SCRIPT_URL) || '').trim();
  return stored || DEFAULT_SCRIPT_URL;
}

export function setSavedScriptUrl(url) {
  const cleaned = (url || '').trim();
  if (cleaned) {
    localStorage.removeItem(STORAGE_KEYS.FORCE_DEMO);
    localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, cleaned);
  } else {
    localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
    localStorage.setItem(STORAGE_KEYS.FORCE_DEMO, '1');
  }
}

export async function detectConnectionMode() {
  if (localStorage.getItem(STORAGE_KEYS.FORCE_DEMO) === '1') {
    return { mode: 'demo', label: 'โหมดทดลอง (LocalStorage)', url: '' };
  }

  const customUrl = (localStorage.getItem(STORAGE_KEYS.SCRIPT_URL) || '').trim();
  if (customUrl) {
    return { mode: 'direct', label: 'Google Sheets (เชื่อมต่อแล้ว)', url: customUrl };
  }

  if (serverProxyAvailable === null) {
    try {
      const res = await fetch('/api/sheets?action=health', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        serverProxyAvailable = Boolean(json && json.ok);
      } else {
        serverProxyAvailable = false;
      }
    } catch {
      serverProxyAvailable = false;
    }
  }

  if (serverProxyAvailable) {
    return { mode: 'vercel-proxy', label: 'Google Sheets (Vercel API)', url: '/api/sheets' };
  }

  if (DEFAULT_SCRIPT_URL) {
    return { mode: 'direct', label: 'Google Sheets (เชื่อมต่อแล้ว)', url: DEFAULT_SCRIPT_URL };
  }

  return { mode: 'demo', label: 'โหมดทดลอง (LocalStorage)', url: '' };
}

export async function testGoogleScriptUrl(url) {
  const target = (url || '').trim();
  if (!target) {
    return { ok: false, error: 'กรุณากรอก URL ของ Google Apps Script Web App' };
  }
  try {
    const sep = target.includes('?') ? '&' : '?';
    const res = await fetch(`${target}${sep}action=health`, {
      method: 'GET',
      redirect: 'follow'
    });
    const json = await res.json();
    if (json && json.ok) {
      return { ok: true, data: json };
    }
    return { ok: false, error: (json && json.error) || 'ไม่สามารถเชื่อมต่อได้' };
  } catch (err) {
    return { ok: false, error: err.message || 'ไม่สามารถเชื่อมต่อกับ URL นี้ได้' };
  }
}

function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function seedLocalDb() {
  const today = getTodayStr();
  const db = {
    [MASTER_SHEET.sheetName]: [
      { ID: 1, Title: 'FE-WH-002', EmType: 'Fire Exit', Location: 'ภายในอาคารคลังสินค้า', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 2, Title: 'FE-OF-001', EmType: 'Fire Exit', Location: 'อาคารสำนักงานชั้น 1', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 3, Title: 'EL-PR-001', EmType: 'Emergency Light', Location: 'อาคารผลิต โซน A', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 4, Title: 'MP-WH-001', EmType: 'Manual Pull Station', Location: 'ประตูทางเข้าคลังสินค้า', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 5, Title: 'FH-WH-001', EmType: 'Fire Hose', Location: 'หน้าคลังสินค้า 1', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 6, Title: 'SE-LB-001', EmType: 'Shower Eye wash', Location: 'ห้องปฏิบัติการเคมี', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 7, Title: 'CH-ST-001', EmType: 'Chemical Absorbance', Location: 'คลังสารเคมี', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 8, Title: 'SCBA-001', EmType: 'SCBA', Location: 'ห้อง Safety', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 9, Title: 'FT-001', EmType: 'Fire Truck', Location: 'โรงจอดรถดับเพลิง', Status: 'ปกติ', QRCodeImage: '' },
      { ID: 10, Title: 'FS-001', EmType: 'FireFighting Suit', Location: 'ห้อง Safety', Status: 'ปกติ', QRCodeImage: '' }
    ],
    'EM02_Fire_Exit': [
      {
        ID: 1,
        Title: 'FE-WH-002',
        Location: 'ภายในอาคารคลังสินค้า',
        GPS_location: '17.304521, 102.812430',
        InspectDate: today,
        InspectorName: 'เจ้าหน้าที่ความปลอดภัย (จป.)',
        Box: 'ปกติ',
        Light: 'ปกติ',
        Battery: 'ปกติ',
        Cleaning: 'ปกติ',
        Re_Charging: 'ปกติ',
        Status: 'ปกติ',
        Damaged_item_list: 'ไม่มี',
        Remark: 'ป้ายสว่างชัดเจน ไม่มีสิ่งกีดขวาง',
        PhotoEqiupment: '',
        UpdatedAt: new Date().toISOString()
      }
    ],
    'EM03_Emergency_Light_Logs': [
      {
        ID: 1,
        Title: 'EL-PR-001',
        Location: 'อาคารผลิต โซน A',
        GPS_location: '17.304810, 102.812900',
        InspectDate: today,
        InspectorName: 'เจ้าหน้าที่ความปลอดภัย (จป.)',
        Box: 'ปกติ',
        Light: 'ปกติ',
        Battery: 'ปกติ',
        Cleaning: 'ปกติ',
        'Re-Charging': 'ปกติ',
        Status: 'ปกติ',
        Damaged_item_list: 'ไม่มี',
        Remark: 'ทดสอบสำรองไฟผ่าน',
        PhotoEqiupment: '',
        UpdatedAt: new Date().toISOString()
      }
    ]
  };

  CATEGORIES.forEach((cat) => {
    if (!db[cat.sheetName]) {
      db[cat.sheetName] = [];
    }
  });
  return db;
}

function readLocalDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DB);
    if (!raw) {
      const seeded = seedLocalDb();
      localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(seeded));
      return seeded;
    }
    return JSON.parse(raw);
  } catch {
    const seeded = seedLocalDb();
    localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(seeded));
    return seeded;
  }
}

function writeLocalDb(db) {
  localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(db));
}

async function remoteGet(conn, params) {
  const qs = new URLSearchParams(params).toString();
  const sep = conn.url.includes('?') ? '&' : '?';
  const res = await fetch(`${conn.url}${sep}${qs}`, {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store'
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'Google Sheets API error');
  }
  return json.data;
}

async function remotePost(conn, payload) {
  // Using text/plain avoids CORS preflight on Google Apps Script Web App
  const res = await fetch(conn.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'Google Sheets API write error');
  }
  return json.data !== undefined ? json.data : json;
}

let cachedBundledDeluge = null;

async function loadBundledDeluge2568() {
  if (cachedBundledDeluge) return cachedBundledDeluge;
  try {
    const res = await fetch('./data/deluge-valve-2568.json', { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        cachedBundledDeluge = data.map((r) => ({ ...r, _bundled: true }));
        return cachedBundledDeluge;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

const EXTRA_PACK_PREFIX = '[[EM_EXTRA_JSON:';
const EXTRA_PACK_SUFFIX = ']]';

function stripExtraPack(remarkVal) {
  if (typeof remarkVal !== 'string') return '';
  const idx = remarkVal.indexOf(EXTRA_PACK_PREFIX);
  if (idx < 0) return remarkVal;
  const endIdx = remarkVal.lastIndexOf(EXTRA_PACK_SUFFIX);
  if (endIdx < idx) return remarkVal;
  return (remarkVal.slice(0, idx) + remarkVal.slice(endIdx + EXTRA_PACK_SUFFIX.length)).trim();
}

function unpackRecordExtras(row) {
  if (!row || typeof row !== 'object') return row;
  if (typeof row.Remark !== 'string') return row;
  const idx = row.Remark.indexOf(EXTRA_PACK_PREFIX);
  if (idx < 0) return row;
  const endIdx = row.Remark.lastIndexOf(EXTRA_PACK_SUFFIX);
  if (endIdx < idx) return row;
  const jsonStr = row.Remark.slice(idx + EXTRA_PACK_PREFIX.length, endIdx);
  const cleanRemark = (row.Remark.slice(0, idx) + row.Remark.slice(endIdx + EXTRA_PACK_SUFFIX.length)).trim();
  try {
    const extras = JSON.parse(jsonStr);
    if (extras && typeof extras === 'object' && !Array.isArray(extras)) {
      const merged = { ...row, Remark: cleanRemark };
      Object.keys(extras).forEach((k) => {
        if (!k || k.startsWith('_') || k === 'ID' || k === 'UpdatedAt' || k === 'Remark') return;
        if (merged[k] === undefined || merged[k] === null || merged[k] === '') {
          merged[k] = extras[k];
        }
      });
      return merged;
    }
  } catch {
    // ignore malformed extra payload
  }
  return { ...row, Remark: cleanRemark };
}

function shrinkDataUrlToLimit(dataUrl, maxChars = 30000) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return Promise.resolve(dataUrl);
  if (dataUrl.length <= maxChars) return Promise.resolve(dataUrl);
  if (typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve('');
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve('');
    img.onload = () => {
      const presets = [
        [600, 0.65],
        [480, 0.55],
        [360, 0.48],
        [280, 0.4],
        [220, 0.35],
        [180, 0.3],
        [150, 0.28]
      ];
      for (const [maxW, q] of presets) {
        let { width, height } = img;
        if (width > maxW) {
          height = Math.max(1, Math.round((height * maxW) / width));
          width = maxW;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/jpeg', q);
        if (out.length <= maxChars) {
          resolve(out);
          return;
        }
      }
      resolve('');
    };
    img.src = dataUrl;
  });
}

function findDroppedFieldsByHeaders(sentData, allowedHeaders, allowDataUrl = false) {
  if (!sentData || !allowedHeaders) return null;
  const headerSet = allowedHeaders instanceof Set
    ? allowedHeaders
    : new Set(Object.keys(allowedHeaders));
  if (headerSet.size === 0) return null;
  const dropped = {};
  let count = 0;
  Object.keys(sentData).forEach((k) => {
    if (!k || k.startsWith('_') || k === 'ID' || k === 'UpdatedAt' || k === 'Remark') return;
    const v = sentData[k];
    if (v === undefined || v === null) return;
    const strVal = String(v).trim();
    if (!strVal) return;
    if (!allowDataUrl && strVal.startsWith('data:image/') && strVal.length > 10000) return;
    if (!headerSet.has(k)) {
      dropped[k] = v;
      count += 1;
    }
  });
  return count > 0 ? dropped : null;
}

async function prepareDroppedFieldsWithPhotos(sentData, allowedHeaders, baseRemark = '') {
  const allMissing = findDroppedFieldsByHeaders(sentData, allowedHeaders, true);
  if (!allMissing) return null;
  const textFields = {};
  const dataUrlKeys = [];
  Object.keys(allMissing).forEach((k) => {
    const val = String(allMissing[k] || '');
    if (val.startsWith('data:image/') && val.length > 10000) {
      dataUrlKeys.push(k);
    } else {
      textFields[k] = allMissing[k];
    }
  });
  if (dataUrlKeys.length === 0) {
    return Object.keys(textFields).length > 0 ? textFields : null;
  }
  const baseLen = stripExtraPack(baseRemark || '').length + JSON.stringify(textFields).length + 120;
  const remaining = Math.max(0, 42000 - baseLen);
  const perPhotoBudget = Math.floor(remaining / dataUrlKeys.length);
  if (perPhotoBudget >= 2400) {
    for (const k of dataUrlKeys) {
      const shrunk = await shrinkDataUrlToLimit(String(allMissing[k]), perPhotoBudget);
      if (shrunk) textFields[k] = shrunk;
    }
  }
  return Object.keys(textFields).length > 0 ? textFields : null;
}

function packRemarkWithExtras(cleanRemark, droppedObj) {
  const base = stripExtraPack(cleanRemark || '').trim();
  const payload = `${EXTRA_PACK_PREFIX}${JSON.stringify(droppedObj)}${EXTRA_PACK_SUFFIX}`;
  return base ? `${base}\n${payload}` : payload;
}

function recordKnownHeadersFromRows(sheetName, rawRows) {
  if (Array.isArray(rawRows) && rawRows.length > 0 && rawRows[0] && typeof rawRows[0] === 'object') {
    sheetKnownHeadersCache.set(sheetName, new Set(Object.keys(rawRows[0])));
  }
}

export async function listRecords(sheetName, forceRefresh = false) {
  if (!forceRefresh && sheetRecordsCache.has(sheetName)) {
    return [...sheetRecordsCache.get(sheetName)];
  }
  const conn = await detectConnectionMode();
  let rows;
  if (conn.mode === 'demo') {
    const db = readLocalDb();
    rows = [...(db[sheetName] || [])];
  } else {
    rows = await remoteGet(conn, { action: 'list', sheet: sheetName });
    recordKnownHeadersFromRows(sheetName, rows);
  }
  if (sheetName === 'Deluge Valve' && (!rows || rows.length === 0)) {
    rows = await loadBundledDeluge2568();
  }
  const normalizedRows = (rows || []).map(unpackRecordExtras);
  sheetRecordsCache.set(sheetName, normalizedRows);
  return [...normalizedRows];
}

export async function getSummaryCounts() {
  const conn = await detectConnectionMode();
  if (conn.mode === 'demo') {
    const db = readLocalDb();
    const summary = {};
    CATEGORIES.forEach((cat) => {
      const rows = db[cat.sheetName] || [];
      const abnormal = rows.filter((r) => !isRecordFixed(r) && r.Status && r.Status !== 'ปกติ').length;
      summary[cat.sheetName] = { total: rows.length, abnormal };
    });
    return summary;
  }
  return await remoteGet(conn, { action: 'summary' });
}

export async function createRecord(sheetName, data) {
  const conn = await detectConnectionMode();
  const cleanData = { ...data };
  if (typeof cleanData.Remark === 'string') {
    cleanData.Remark = stripExtraPack(cleanData.Remark);
  }
  let created;
  if (conn.mode === 'demo') {
    const db = readLocalDb();
    const list = db[sheetName] || [];
    const maxId = list.reduce((max, item) => Math.max(max, Number(item.ID) || 0), 0);
    created = {
      ...cleanData,
      ID: maxId + 1,
      UpdatedAt: new Date().toISOString()
    };
    list.push(created);
    db[sheetName] = list;
    writeLocalDb(db);
  } else {
    let knownHeaders = sheetKnownHeadersCache.get(sheetName) || null;
    if (!knownHeaders) {
      try {
        const probeRows = await remoteGet(conn, { action: 'list', sheet: sheetName });
        recordKnownHeadersFromRows(sheetName, probeRows);
        knownHeaders = sheetKnownHeadersCache.get(sheetName) || null;
      } catch {
        // proceed and verify after create
      }
    }

    const preDropped = knownHeaders ? findDroppedFieldsByHeaders(cleanData, knownHeaders) : null;
    const payloadToSend = preDropped
      ? { ...cleanData, Remark: packRemarkWithExtras(cleanData.Remark || '', preDropped) }
      : { ...cleanData };
    if (preDropped) {
      Object.keys(preDropped).forEach((k) => {
        if (k.endsWith('Signature') && String(payloadToSend[k] || '').startsWith('data:image/')) {
          delete payloadToSend[k];
        }
      });
    }

    created = await remotePost(conn, { action: 'create', sheet: sheetName, data: payloadToSend });

    // Merge any Drive photo URLs produced by Apps Script processPhotos_ back into resolvedData
    const resolvedData = { ...cleanData };
    if (created && typeof created === 'object') {
      Object.keys(created).forEach((k) => {
        if (k.endsWith('Signature') && String(cleanData[k] || '').startsWith('data:image/') && String(cleanData[k]).length <= 10000) {
          return;
        }
        const cv = created[k];
        if (typeof cv === 'string' && cv.trim() && String(cleanData[k] || '').startsWith('data:image/')) {
          resolvedData[k] = cv.trim();
        }
      });
    }

    if (!knownHeaders && created && created.ID !== undefined && created.ID !== null) {
      try {
        const afterRows = await remoteGet(conn, { action: 'list', sheet: sheetName });
        recordKnownHeadersFromRows(sheetName, afterRows);
        knownHeaders = sheetKnownHeadersCache.get(sheetName) || null;
      } catch {
        // ignore
      }
    }

    // Persist any remaining dropped fields (especially Drive photo URLs uploaded during create)
    if (knownHeaders && created && created.ID !== undefined && created.ID !== null) {
      const postDropped = await prepareDroppedFieldsWithPhotos(resolvedData, knownHeaders, cleanData.Remark || '');
      const needsPatch =
        postDropped &&
        (!preDropped || Object.keys(postDropped).some((k) => preDropped[k] !== postDropped[k]));
      if (needsPatch) {
        try {
          const packedRemark = packRemarkWithExtras(cleanData.Remark || '', postDropped);
          const patched = await remotePost(conn, {
            action: 'update',
            sheet: sheetName,
            id: created.ID,
            data: { ...resolvedData, Remark: packedRemark }
          });
          created = unpackRecordExtras(patched);
        } catch {
          created = { ...unpackRecordExtras(created), ...postDropped };
        }
      } else {
        created = unpackRecordExtras(created);
      }
    } else {
      created = unpackRecordExtras(created);
    }
  }
  clearDataCache(sheetName);
  return created;
}

export async function updateRecord(sheetName, id, data) {
  const conn = await detectConnectionMode();
  const cleanData = { ...data };
  if (typeof cleanData.Remark === 'string') {
    cleanData.Remark = stripExtraPack(cleanData.Remark);
  }
  let updated;
  if (conn.mode === 'demo') {
    const db = readLocalDb();
    const list = db[sheetName] || [];
    const idx = list.findIndex((item) => String(item.ID) === String(id));
    if (idx < 0) throw new Error('ไม่พบข้อมูลที่ต้องการแก้ไข');
    updated = {
      ...list[idx],
      ...cleanData,
      ID: list[idx].ID,
      UpdatedAt: new Date().toISOString()
    };
    list[idx] = updated;
    db[sheetName] = list;
    writeLocalDb(db);
  } else {
    let knownHeaders = sheetKnownHeadersCache.get(sheetName) || null;
    if (!knownHeaders) {
      try {
        const probeRows = await remoteGet(conn, { action: 'list', sheet: sheetName });
        recordKnownHeadersFromRows(sheetName, probeRows);
        knownHeaders = sheetKnownHeadersCache.get(sheetName) || null;
      } catch {
        // proceed and verify after update
      }
    }

    const preDropped = knownHeaders
      ? await prepareDroppedFieldsWithPhotos(cleanData, knownHeaders, cleanData.Remark || '')
      : null;
    const payloadToSend = preDropped
      ? { ...cleanData, Remark: packRemarkWithExtras(cleanData.Remark || '', preDropped) }
      : { ...cleanData };
    if (preDropped) {
      Object.keys(preDropped).forEach((k) => {
        if (k.endsWith('Signature') && String(payloadToSend[k] || '').startsWith('data:image/')) {
          delete payloadToSend[k];
        }
      });
    }

    updated = await remotePost(conn, { action: 'update', sheet: sheetName, id, data: payloadToSend });
    if (updated && typeof updated === 'object') {
      sheetKnownHeadersCache.set(sheetName, new Set(Object.keys(updated)));
    }
    const postDropped = !preDropped
      ? await prepareDroppedFieldsWithPhotos(cleanData, updated, cleanData.Remark || '')
      : null;
    if (postDropped) {
      try {
        const packedRemark = packRemarkWithExtras(cleanData.Remark || '', postDropped);
        const patched = await remotePost(conn, {
          action: 'update',
          sheet: sheetName,
          id,
          data: { ...cleanData, Remark: packedRemark }
        });
        updated = unpackRecordExtras(patched);
      } catch {
        updated = { ...unpackRecordExtras(updated), ...postDropped };
      }
    } else {
      updated = unpackRecordExtras(updated);
    }
  }
  clearDataCache(sheetName);
  return updated;
}

export async function deleteRecord(sheetName, id) {
  const conn = await detectConnectionMode();
  if (conn.mode === 'demo') {
    const db = readLocalDb();
    const list = db[sheetName] || [];
    db[sheetName] = list.filter((item) => String(item.ID) !== String(id));
    writeLocalDb(db);
  } else {
    await remotePost(conn, { action: 'delete', sheet: sheetName, id });
  }
  clearDataCache(sheetName);
  return true;
}

export async function lookupMasterByCode(code) {
  const normalized = (code || '').trim().toLowerCase();
  if (!normalized) return null;
  const masterList = await getMasterEquipment();
  return masterList.find((m) => String(m.Title || '').trim().toLowerCase() === normalized) || null;
}

export function exportSheetToCsv(sheetName, rows, columns) {
  const headers = ['ID', ...columns];
  const escapeCsv = (val) => {
    const str = String(val === undefined || val === null ? '' : val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCsv).join(',')];
  rows.forEach((r) => {
    lines.push(headers.map((h) => escapeCsv(r[h])).join(','));
  });
  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sheetName}_${getTodayStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports rows to a genuine Excel (.xlsx) file via SheetJS (with automatic CSV fallback if offline).
 * fieldDefs: array of { key, label } (excluding section headers & photo blobs)
 */
export function exportSheetToExcel(filePrefix, rows, fieldDefs) {
  const cols = (fieldDefs || []).filter((f) => f && f.key && f.type !== 'section' && f.type !== 'photo');

  if (typeof window !== 'undefined' && window.XLSX) {
    const headerRow = ['ลำดับ', ...cols.map((c) => c.label || c.key)];
    const dataRows = (rows || []).map((r, idx) => [
      idx + 1,
      ...cols.map((c) => {
        const val = r[c.key];
        return val === undefined || val === null ? '' : String(val);
      })
    ]);

    const aoa = [headerRow, ...dataRows];
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headerRow.map((h, colIdx) => {
      let maxLen = String(h).length;
      dataRows.slice(0, 100).forEach((row) => {
        const len = String(row[colIdx] || '').length;
        if (len > maxLen) maxLen = len;
      });
      return { wch: Math.min(42, Math.max(10, maxLen + 4)) };
    });

    const wb = window.XLSX.utils.book_new();
    const safeSheetName = String(filePrefix || 'Report').replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Report';
    window.XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
    window.XLSX.writeFile(wb, `${filePrefix}_${getTodayStr()}.xlsx`);
    return 'xlsx';
  }

  // Fallback to UTF-8 BOM CSV if SheetJS CDN is unavailable
  exportSheetToCsv(filePrefix, rows, cols.map((c) => c.key));
  return 'csv';
}

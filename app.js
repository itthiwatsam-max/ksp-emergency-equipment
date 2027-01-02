import {
  APP_META,
  CATEGORIES,
  CHECK_CHOICES,
  PASS_FAIL_CHOICES,
  CYCLE_CHOICES,
  STATUS_CHOICES,
  MASTER_SHEET,
  getCategoryById,
  getCategoryByEmType,
  matchesCategoryEmType
} from './config.js?v=20270102a';

import {
  detectConnectionMode,
  getSavedScriptUrl,
  setSavedScriptUrl,
  testGoogleScriptUrl,
  listRecords,
  getMasterEquipment,
  getAllCategoryRecords,
  computeMonthlyCategoryStatus,
  extractYearMonth,
  isRecordFixed,
  getEffectiveStatus,
  clearDataCache,
  isPreviewAllCheckedEnabled,
  setPreviewAllCheckedEnabled,
  buildSimulatedRecordsForCategory,
  inferPlant,
  createRecord,
  updateRecord,
  deleteRecord,
  lookupMasterByCode,
  exportSheetToCsv,
  exportSheetToExcel
} from './api.js?v=20270102a';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastContainer = document.getElementById('toast-container');

function getCurrentMonthStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatThaiMonth(ym) {
  const months = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '-';
  const yearBe = parseInt(m[1], 10) + 543;
  const idx = parseInt(m[2], 10) - 1;
  return `${months[idx] || m[2]} ${yearBe}`;
}

function shiftMonth(ym, delta) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  const base = m ? new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1 + delta, 1) : new Date();
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`;
}

const state = {
  conn: { mode: 'demo', label: 'กำลังตรวจสอบ...' },
  selectedMonth: getCurrentMonthStr(),
  plantFilter: 'all', // 'all' | 'KSP' | 'KPPP'
  allRecordsBySheet: {},
  allDataLoaded: false,
  currentCategoryId: null,
  records: [],
  masterRecords: [],
  browseTab: 'unchecked', // 'unchecked' | 'checked' | 'history'
  browseLimit: 60,
  masterSearch: '',
  masterTypeFilter: 'all',
  masterLimit: 60,
  searchQuery: '',
  statusFilter: 'all',
  sortDesc: true,
  formDraft: {},
  activeQrInstance: null,
  sidebarOpen: false
};

/* ==================== HELPERS ==================== */
function escapeHtml(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractDriveFileId(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  let m = s.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  m = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  m = s.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  return '';
}

function normalizePhotoUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) return s;
  const driveId = extractDriveFileId(s);
  if (driveId) return `https://lh3.googleusercontent.com/d/${driveId}`;
  return s;
}

function getPhotoFallbackUrl(url) {
  const driveId = extractDriveFileId(url);
  return driveId ? `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200` : '';
}

const ALL_PHOTO_KEYS = ['PhotoEqiupment', 'Photo02', 'Photo03', 'Photo04', 'Photo05', 'Photo06', 'Photo07', 'Photo08', 'Photo09', 'Photo10', 'PhotoAfterRepair'];

function getRecordPhotoValues(item) {
  if (!item) return [];
  const src = item.record || item;
  const vals = [];
  ALL_PHOTO_KEYS.forEach((k) => {
    const v = String((src && src[k]) || (item && item[k]) || '').trim();
    if (v) vals.push({ key: k, url: v });
  });
  return vals;
}

function getPhotoViewLinkUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  const driveId = extractDriveFileId(s);
  if (driveId) return `https://drive.google.com/file/d/${driveId}/view`;
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function buildPhotoLinkHtml(rawUrl, label, extraClass = '') {
  const viewUrl = getPhotoViewLinkUrl(rawUrl);
  const cls = `photo-history-link${extraClass ? ' ' + extraClass : ''}`;
  if (viewUrl) {
    return `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="${cls}">🔗 ${escapeHtml(label)} ↗</a>`;
  }
  return `<button type="button" class="${cls}" data-lightbox="${escapeHtml(normalizePhotoUrl(rawUrl))}" data-caption="${escapeHtml(label)}">🔗 ${escapeHtml(label)}</button>`;
}

function buildPhotoImgTag(rawUrl, altText, extraAttrs = '') {
  const src = normalizePhotoUrl(rawUrl);
  const fb = getPhotoFallbackUrl(rawUrl);
  const fbAttrs = fb
    ? ` data-fb="${escapeHtml(fb)}" onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;}"`
    : '';
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(altText || 'รูปถ่าย')}" referrerpolicy="no-referrer"${fbAttrs}${extraAttrs ? ' ' + extraAttrs : ''} />`;
}

function buildEquipmentLatestIndex(cat, records) {
  const titleLocs = new Map();
  (state.masterRecords || []).forEach((m) => {
    if (!matchesCategoryEmType(cat, m.EmType)) return;
    const t = String(m.Title || '').trim().toLowerCase();
    const l = String(m.Location || '').trim().toLowerCase();
    if (!t) return;
    if (!titleLocs.has(t)) titleLocs.set(t, new Set());
    if (l) titleLocs.get(t).add(l);
  });
  const dupTitles = new Set();
  titleLocs.forEach((locSet, t) => {
    if (locSet.size > 1) dupTitles.add(t);
  });

  const getKey = (rec) => {
    const t = String((rec && rec.Title) || '').trim().toLowerCase();
    const l = String((rec && rec.Location) || '').trim().toLowerCase();
    if (!t) return l ? `loc:${l}` : `id:${rec && rec.ID}`;
    return dupTitles.has(t) && l ? `${t}|${l}` : t;
  };

  const compareNewness = (a, b) => {
    const da = String((a && (a.InspectDate || (a.UpdatedAt && String(a.UpdatedAt).slice(0, 10)))) || '');
    const db = String((b && (b.InspectDate || (b.UpdatedAt && String(b.UpdatedAt).slice(0, 10)))) || '');
    if (da !== db) return da.localeCompare(db);
    const ua = String((a && a.UpdatedAt) || '');
    const ub = String((b && b.UpdatedAt) || '');
    if (ua !== ub) return ua.localeCompare(ub);
    const ia = Number(a && a.ID) || 0;
    const ib = Number(b && b.ID) || 0;
    if (ia !== ib) return ia - ib;
    return String((a && a.ID) || '').localeCompare(String((b && b.ID) || ''));
  };

  const allList = Array.isArray(records) ? records : [];
  const realList = allList.filter((r) => r && !r._simulated);
  const pool = realList.length > 0 ? realList : allList;

  const latestByKey = new Map();
  pool.forEach((rec) => {
    if (!rec) return;
    const k = getKey(rec);
    const prev = latestByKey.get(k);
    if (!prev || compareNewness(rec, prev) > 0) {
      latestByKey.set(k, rec);
    }
  });

  const photoFields = (cat && cat.fields ? cat.fields : []).filter((f) => f.type === 'photo');

  return {
    getKey,
    getLatestFor(rec) {
      return rec ? latestByKey.get(getKey(rec)) || null : null;
    },
    isLatest(rec) {
      if (!rec) return true;
      const latest = latestByKey.get(getKey(rec));
      return !latest || String(latest.ID) === String(rec.ID);
    },
    getOlderPhotoRecords(rec) {
      if (!rec || !photoFields.length) return [];
      const key = getKey(rec);
      return pool
        .filter((r) => r && String(r.ID) !== String(rec.ID) && getKey(r) === key && compareNewness(r, rec) <= 0)
        .sort((a, b) => compareNewness(b, a))
        .map((r) => {
          const photos = photoFields
            .filter((f) => String(r[f.key] || '').trim())
            .map((f) => ({
              key: f.key,
              label: f.label,
              rawUrl: String(r[f.key]).trim()
            }));
          return photos.length ? { record: r, photos } : null;
        })
        .filter(Boolean);
    }
  };
}

function fieldId(key) {
  return 'fld_' + encodeURIComponent(String(key)).replace(/%/g, '_');
}

function getTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDefaultInspectDateForMonth(monthStr) {
  const today = getTodayIso();
  if (!monthStr || today.startsWith(monthStr)) return today;
  return `${monthStr}-01`;
}

function showToast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2800);
}

function getStatusBadgeHtml(status) {
  const val = String(status || '').trim();
  if (!val) return '<span class="status-badge neutral">ยังไม่ระบุ</span>';
  if (val === 'ปกติ' || val === 'ใช้งานได้' || val === 'ผ่าน') return `<span class="status-badge normal">${escapeHtml(val)}</span>`;
  if (val === 'แก้ไขเสร็จ' || val.includes('แก้ไขเสร็จ')) return `<span class="status-badge fixed">${escapeHtml(val)}</span>`;
  if (val.includes('ซ่อม')) return `<span class="status-badge repair">${escapeHtml(val)}</span>`;
  if (val.includes('ไม่มี') || val === 'N/A') return `<span class="status-badge neutral">${escapeHtml(val)}</span>`;
  return `<span class="status-badge abnormal">${escapeHtml(val)}</span>`;
}

function compressImageFile(file, maxWidth = 800, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function requestGpsCoordinates() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('เบราว์เซอร์ไม่รองรับ GPS'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        resolve(`${lat}, ${lng}`);
      },
      (err) => reject(new Error(err.message || 'ไม่สามารถดึงพิกัด GPS ได้')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  });
}

function navigate(hash) {
  state.sidebarOpen = false;
  if (window.location.hash === hash) {
    handleRoute();
  } else {
    window.location.hash = hash;
  }
}

function getEffectiveRecordsForCategory(cat) {
  const realRows = state.allRecordsBySheet[cat.sheetName] || [];
  if (!isPreviewAllCheckedEnabled()) {
    return realRows;
  }
  const simRows = buildSimulatedRecordsForCategory(cat, state.selectedMonth, state.masterRecords);
  if (!realRows.length) return simRows;

  // Keep real records first; fill remaining monthly quota with simulated records
  const monthRealRows = realRows.filter((r) => extractYearMonth(r.InspectDate || r.UpdatedAt) === state.selectedMonth);
  let neededSim = Math.max(0, simRows.length - monthRealRows.length);
  if (neededSim === 0) return realRows;

  const existingMonthKeys = new Set(
    monthRealRows.map((r) => `${String(r.Title || '').trim().toLowerCase()}|${String(r.Location || '').trim().toLowerCase()}`)
  );
  const merged = [...realRows];
  simRows.forEach((s) => {
    if (neededSim <= 0) return;
    const key = `${String(s.Title || '').trim().toLowerCase()}|${String(s.Location || '').trim().toLowerCase()}`;
    if (!existingMonthKeys.has(key)) {
      merged.push(s);
      neededSim -= 1;
    }
  });
  return merged;
}

function getCategoryMonthlyStat(cat, plantOverride = null) {
  const effectiveRows = getEffectiveRecordsForCategory(cat);
  const pf = plantOverride !== null ? plantOverride : state.plantFilter;
  return computeMonthlyCategoryStatus(cat, state.selectedMonth, effectiveRows, state.masterRecords, pf);
}

function getPlantLabel(plant = state.plantFilter) {
  if (plant === 'KSP') return 'KSP (โรงงานน้ำตาล)';
  if (plant === 'KPPP') return 'KPPP (โรงไฟฟ้า)';
  return 'ทั้งหมด (KSP + KPPP)';
}

function getPlantBadgeHtml(plant) {
  const p = String(plant || '').toUpperCase();
  if (p === 'KPPP') return '<span class="plant-badge kppp">⚡ KPPP</span>';
  return '<span class="plant-badge ksp">🏭 KSP</span>';
}

function renderPlantFilterHtml(counts = null) {
  const allCnt = counts ? counts.all : state.masterRecords.length;
  const kspCnt = counts ? counts.ksp : state.masterRecords.filter((m) => inferPlant(m) === 'KSP').length;
  const kpppCnt = counts ? counts.kppp : state.masterRecords.filter((m) => inferPlant(m) === 'KPPP').length;
  return `
    <div class="plant-filter-bar" role="group" aria-label="กรองตามโรงงาน KSP / KPPP">
      <div class="plant-filter-pills">
        <button type="button" class="plant-pill ${state.plantFilter === 'all' ? 'active-all' : ''}" data-plant-filter="all">
          <span>🏢 ทั้งหมด</span>
          <span class="plant-pill-count">${allCnt.toLocaleString()}</span>
        </button>
        <button type="button" class="plant-pill ${state.plantFilter === 'KSP' ? 'active-ksp' : ''}" data-plant-filter="KSP">
          <span>🏭 KSP โรงงานน้ำตาล</span>
          <span class="plant-pill-count">${kspCnt.toLocaleString()}</span>
        </button>
        <button type="button" class="plant-pill ${state.plantFilter === 'KPPP' ? 'active-kppp' : ''}" data-plant-filter="KPPP">
          <span>⚡ KPPP โรงไฟฟ้า</span>
          <span class="plant-pill-count">${kpppCnt.toLocaleString()}</span>
        </button>
      </div>
    </div>
  `;
}

function bindPlantFilterEvents(onPlantChange) {
  appEl.querySelectorAll('[data-plant-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.plantFilter;
      if (state.plantFilter !== next) {
        state.plantFilter = next;
        state.browseLimit = 60;
        state.masterLimit = 60;
        onPlantChange();
      }
    });
  });
}

/* ==================== PRINT / PDF REPORT GENERATORS ==================== */
function loadExternalScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = Array.from(document.scripts || []).find((s) => s.src === src);
    if (existing) {
      if (existing.dataset.loaded === '1') return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('โหลดไลบรารีไม่สำเร็จ')), { once: true });
      setTimeout(() => resolve(), 1500);
      return;
    }
    const sc = document.createElement('script');
    sc.src = src;
    sc.async = true;
    sc.onload = () => {
      sc.dataset.loaded = '1';
      resolve();
    };
    sc.onerror = () => reject(new Error('ไม่สามารถโหลดไลบรารีส่งออก PDF ได้ (ตรวจสอบอินเทอร์เน็ต)'));
    document.head.appendChild(sc);
  });
}

async function ensurePdfExportLibraries() {
  if (typeof window.html2canvas !== 'function') {
    await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
  }
  if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
    await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  }
  if (typeof window.html2canvas !== 'function' || !window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
    throw new Error('ไลบรารีสร้าง PDF ยังไม่พร้อมใช้งาน กรุณารอสักครู่แล้วลองใหม่');
  }
}

function openPrintableHtml(title, bodyHtml, landscape = false, extraHead = '', onMountFn = null, isPaginated = false, extraOpts = {}) {
  // Remove any previously open preview overlay
  const prevOverlay = document.getElementById('pdf-print-overlay');
  if (prevOverlay) prevOverlay.remove();
  const prevStyle = document.getElementById('pdf-print-dynamic-style');
  if (prevStyle) prevStyle.remove();

  const origTitle = document.title;
  const origScrollY = window.scrollY || 0;
  const appRoot = document.getElementById('app');

  // Inject print + overlay styles directly into the current page (works 100% on iPhone, iPad, LINE WebView, and PC!)
  const styleEl = document.createElement('style');
  styleEl.id = 'pdf-print-dynamic-style';
  const strippedExtraCss = String(extraHead || '')
    .replace(/<style[^>]*>/gi, '')
    .replace(/<\/style>/gi, '');

  styleEl.textContent = `
    @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: ${landscape ? '7mm 9mm' : '12mm'}; }
    #pdf-print-overlay {
      position: fixed;
      inset: 0;
      z-index: 99999;
      background: #e2e8f0;
      display: flex;
      flex-direction: column;
      font-family: 'Sarabun', 'TH Sarabun New', sans-serif;
      color: #111827;
      font-size: 13px;
      line-height: 1.35;
    }
    #pdf-print-overlay * { box-sizing: border-box; }
    .pdf-print-toolbar {
      flex-shrink: 0;
      background: #ffffff;
      border-bottom: 1px solid #cbd5e1;
      padding: 10px 14px;
      padding-top: calc(10px + env(safe-area-inset-top, 0px));
      padding-left: max(14px, env(safe-area-inset-left, 0px));
      padding-right: max(14px, env(safe-area-inset-right, 0px));
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.08);
    }
    .pdf-print-toolbar-left {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .pdf-print-toolbar-hint {
      font-size: 12px;
      color: #475569;
    }
    .pdf-print-toolbar-actions {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: nowrap;
    }
    .pdf-print-btn {
      background: #159862;
      color: #fff;
      border: none;
      border-radius: 999px;
      padding: 8px 14px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .pdf-print-btn:hover { background: #107a4e; }
    .pdf-print-btn:disabled,
    .pdf-save-btn:disabled,
    .pdf-export-btn:disabled { opacity: 0.65; cursor: wait; }
    .pdf-save-btn {
      background: #2563eb;
      color: #fff;
      border: none;
      border-radius: 999px;
      padding: 8px 14px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .pdf-save-btn:hover { background: #1d4ed8; }
    .pdf-export-btn {
      background: #0f766e;
      color: #fff;
      border: none;
      border-radius: 999px;
      padding: 8px 14px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .pdf-export-btn:hover { background: #115e59; }
    .pdf-close-btn {
      background: #e2e8f0;
      color: #1e293b;
      border: none;
      border-radius: 999px;
      padding: 8px 14px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .pdf-zoom-btn {
      background: #f1f5f9;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 999px;
      padding: 7px 11px;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    #pdf-print-overlay.pdf-exporting .sig-placeholder,
    #pdf-print-overlay.pdf-exporting .no-print {
      display: none !important;
    }
    #pdf-print-overlay.pdf-exporting .dv-page,
    #pdf-print-overlay.pdf-exporting .rpt-page {
      box-shadow: none !important;
    }
    #pdf-print-overlay.pdf-exporting [contenteditable] {
      outline: none !important;
      background: transparent !important;
    }
    .pdf-zoom-btn.active {
      background: #e8f5ee;
      color: #0b5d3b;
      border-color: #159862;
    }
    .pdf-print-scroll {
      flex: 1;
      overflow: auto;
      -webkit-overflow-scrolling: touch;
      padding: 14px 12px calc(24px + env(safe-area-inset-bottom, 0px));
    }
    .pdf-zoom-stage {
      width: fit-content;
      margin: 0 auto;
    }
    .pdf-sheet-page {
      width: ${isPaginated ? 'fit-content' : landscape ? '280mm' : '195mm'};
      min-width: ${isPaginated ? '279mm' : 'auto'};
      max-width: ${isPaginated ? 'none' : landscape ? '280mm' : '100%'};
      margin: 0 auto;
      background: ${isPaginated ? 'transparent' : '#ffffff'};
      padding: ${isPaginated ? '0' : landscape ? '14px 18px' : '18px 20px'};
      box-shadow: ${isPaginated ? 'none' : '0 4px 20px rgba(0,0,0,0.08)'};
    }
    @media (max-width: 960px), (max-height: 560px) {
      .pdf-print-toolbar {
        flex-wrap: nowrap;
        padding-top: calc(5px + env(safe-area-inset-top, 0px));
        padding-bottom: 5px;
        padding-left: max(10px, env(safe-area-inset-left, 0px));
        padding-right: max(10px, env(safe-area-inset-right, 0px));
        gap: 6px;
        min-height: 38px;
      }
      .pdf-print-toolbar-left {
        flex-wrap: nowrap;
      }
      .pdf-print-toolbar-hint {
        display: none !important;
      }
      .pdf-close-btn,
      .pdf-zoom-btn,
      .pdf-save-btn,
      .pdf-export-btn,
      .pdf-print-btn {
        padding: 5px 10px;
        font-size: 11.5px;
        line-height: 1.2;
      }
      .pdf-print-scroll {
        padding: 8px 6px calc(16px + env(safe-area-inset-bottom, 0px));
      }
    }
    #pdf-print-overlay table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    #pdf-print-overlay th, #pdf-print-overlay td { border: 1px solid #1f2937; padding: 5px 7px; vertical-align: middle; }
    #pdf-print-overlay th { background: #f1f5f9; font-weight: 700; text-align: center; }
    #pdf-print-overlay .sec-row td { background: #e8f5ee; font-weight: 700; }
    #pdf-print-overlay .center { text-align: center; }
    #pdf-print-overlay .check-mark { font-size: 15px; font-weight: 700; color: #0b5d3b; }
    #pdf-print-overlay .fail-mark { font-size: 15px; font-weight: 700; color: #dc2626; }
    #pdf-print-overlay .doc-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 10px; }
    #pdf-print-overlay .doc-title { text-align: center; flex: 1; }
    #pdf-print-overlay .doc-title h1 { margin: 0; font-size: 19px; }
    #pdf-print-overlay .doc-title h2 { margin: 2px 0 0; font-size: 15px; font-weight: 600; color: #374151; }
    #pdf-print-overlay .doc-meta { font-size: 12px; min-width: 175px; text-align: left; }
    #pdf-print-overlay .remark-box { border: 1px solid #1f2937; min-height: 54px; padding: 8px 10px; margin-top: 10px; }
    #pdf-print-overlay .sign-table { margin-top: 12px; }
    #pdf-print-overlay .sign-table td { height: 34px; }
    ${strippedExtraCss}
    @media print {
      html, body {
        background: #ffffff !important;
        overflow: visible !important;
        height: auto !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body > *:not(#pdf-print-overlay) {
        display: none !important;
      }
      #pdf-print-overlay {
        position: static !important;
        inset: auto !important;
        display: block !important;
        background: #ffffff !important;
        overflow: visible !important;
        height: auto !important;
      }
      .pdf-print-toolbar, .no-print {
        display: none !important;
      }
      .pdf-print-scroll {
        overflow: visible !important;
        padding: 0 !important;
        height: auto !important;
      }
      .pdf-zoom-stage {
        width: 100% !important;
        height: auto !important;
        margin: 0 !important;
      }
      .pdf-sheet-page {
        transform: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
      }
      [contenteditable] {
        outline: none !important;
        background: transparent !important;
      }
    }
  `;
  document.head.appendChild(styleEl);

  const isMobileOrLine = /iPhone|iPad|iPod|Android|Line\//i.test(navigator.userAgent || '');
  const hintText = landscape
    ? isMobileOrLine
      ? '💡 เลื่อนดูรายงานแนวนอน • แตะช่อง <strong>Signature</strong> หน้าแรกเพื่อเซ็นชื่อทุกหน้า • กดปุ่มพิมพ์ หรือกดไอคอนแชร์ (↑) → พิมพ์/บันทึก PDF'
      : '💡 รายงานแนวนอน (A4 Landscape) • เซ็นชื่อหรือแก้ไขชื่อ/วันที่ <strong>แค่หน้าแรก</strong> ระบบจะคัดลอกไปทุกหน้าให้อัตโนมัติ'
    : '💡 ตรวจสอบข้อมูลก่อนพิมพ์หรือบันทึกเป็น PDF';

  const hasSaveHandler = typeof extraOpts.onSave === 'function';
  const overlay = document.createElement('div');
  overlay.id = 'pdf-print-overlay';
  overlay.innerHTML = `
    <div class="pdf-print-toolbar no-print">
      <div class="pdf-print-toolbar-left">
        <button type="button" class="pdf-close-btn" id="pdf-overlay-close">← กลับ</button>
        <div class="pdf-print-toolbar-hint">${hintText}</div>
      </div>
      <div class="pdf-print-toolbar-actions">
        ${hasSaveHandler ? '<button type="button" class="pdf-save-btn" id="pdf-overlay-save" title="บันทึกข้อมูลและลายเซ็นลงระบบ">💾 บันทึก</button>' : ''}
        <button type="button" class="pdf-export-btn" id="pdf-overlay-export-pdf" title="สร้างและดาวน์โหลด/แชร์เป็นไฟล์ PDF">📄 ส่งออก PDF</button>
        <button type="button" class="pdf-zoom-btn" id="pdf-overlay-zoom" title="สลับขนาดหน้ากระดาษให้พอดีจอ / 100%">🔍 พอดีจอ</button>
        <button type="button" class="pdf-print-btn" id="pdf-overlay-print" title="สั่งพิมพ์ผ่านเครื่องพิมพ์">🖨️ พิมพ์</button>
      </div>
    </div>
    <div class="pdf-print-scroll" id="pdf-print-scroll">
      <div class="pdf-zoom-stage" id="pdf-zoom-stage">
        <div class="pdf-sheet-page" id="pdf-sheet-page">
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  document.title = title;
  if (appRoot) appRoot.style.display = 'none';

  // Move any fixed modal (e.g. signature modal) out of the transformed sheet container so position:fixed always fills the viewport
  const sigModalEl = overlay.querySelector('#sig-modal-backdrop');
  if (sigModalEl && sigModalEl.parentElement !== overlay) {
    overlay.appendChild(sigModalEl);
  }

  const scrollEl = overlay.querySelector('#pdf-print-scroll');
  const stageEl = overlay.querySelector('#pdf-zoom-stage');
  const sheetEl = overlay.querySelector('#pdf-sheet-page');
  const zoomBtn = overlay.querySelector('#pdf-overlay-zoom');

  let fitToScreen = window.innerWidth <= 1024;
  let zoomRafId = 0;

  const resetZoomStyles = () => {
    sheetEl.style.transform = '';
    sheetEl.style.transformOrigin = '';
    stageEl.style.width = '';
    stageEl.style.height = '';
  };

  const applyZoom = () => {
    if (!overlay.isConnected) return;
    resetZoomStyles();
    const naturalW = sheetEl.scrollWidth || sheetEl.offsetWidth;
    const naturalH = sheetEl.scrollHeight || sheetEl.offsetHeight;
    const availW = Math.max(240, scrollEl.clientWidth - 16);
    const needsFit = naturalW > availW + 8;

    if (!needsFit) {
      zoomBtn.style.display = 'none';
      return;
    }
    zoomBtn.style.display = '';

    if (fitToScreen) {
      const scale = Math.max(0.25, Math.min(1, availW / naturalW));
      sheetEl.style.transformOrigin = 'top left';
      sheetEl.style.transform = `scale(${scale})`;
      stageEl.style.width = `${Math.ceil(naturalW * scale)}px`;
      stageEl.style.height = `${Math.ceil(naturalH * scale)}px`;
      zoomBtn.textContent = '🔍 100%';
      zoomBtn.classList.add('active');
    } else {
      zoomBtn.textContent = '🔍 พอดีจอ';
      zoomBtn.classList.remove('active');
    }
  };

  const scheduleApplyZoom = () => {
    if (zoomRafId) cancelAnimationFrame(zoomRafId);
    zoomRafId = requestAnimationFrame(() => {
      applyZoom();
    });
  };

  const onBeforePrint = () => {
    resetZoomStyles();
  };
  const onAfterPrint = () => {
    scheduleApplyZoom();
  };
  const onOrientationChange = () => {
    setTimeout(scheduleApplyZoom, 150);
  };

  let didSaveAny = false;
  const closeOverlay = () => {
    if (zoomRafId) cancelAnimationFrame(zoomRafId);
    overlay.remove();
    styleEl.remove();
    document.title = origTitle;
    if (appRoot) appRoot.style.display = '';
    window.scrollTo(0, origScrollY);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', scheduleApplyZoom);
    window.removeEventListener('orientationchange', onOrientationChange);
    window.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('afterprint', onAfterPrint);
    if (didSaveAny && typeof extraOpts.onCloseAfterSave === 'function') {
      extraOpts.onCloseAfterSave();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      const sigModal = overlay.querySelector('#sig-modal-backdrop');
      if (sigModal && sigModal.classList.contains('open')) {
        sigModal.classList.remove('open');
      } else {
        closeOverlay();
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', scheduleApplyZoom);
  window.addEventListener('orientationchange', onOrientationChange);
  window.addEventListener('beforeprint', onBeforePrint);
  window.addEventListener('afterprint', onAfterPrint);

  overlay.querySelector('#pdf-overlay-close').addEventListener('click', closeOverlay);
  zoomBtn.addEventListener('click', () => {
    fitToScreen = !fitToScreen;
    applyZoom();
  });
  overlay.querySelector('#pdf-overlay-print').addEventListener('click', () => {
    resetZoomStyles();
    window.print();
    setTimeout(scheduleApplyZoom, 300);
  });

  const saveBtn = overlay.querySelector('#pdf-overlay-save');
  if (saveBtn && hasSaveHandler) {
    saveBtn.addEventListener('click', async () => {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      const origLabel = saveBtn.textContent;
      saveBtn.disabled = true;
      saveBtn.textContent = '⏳ กำลังบันทึก...';
      try {
        const res = await extraOpts.onSave(overlay);
        if (res !== false) {
          didSaveAny = true;
        }
      } catch (err) {
        showToast(`บันทึกไม่สำเร็จ: ${err && err.message ? err.message : err}`, 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = origLabel;
      }
    });
  }

  const exportPdfBtn = overlay.querySelector('#pdf-overlay-export-pdf');
  if (exportPdfBtn) {
    exportPdfBtn.addEventListener('click', async () => {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      const origLabel = exportPdfBtn.textContent;
      exportPdfBtn.disabled = true;
      exportPdfBtn.textContent = '⏳ กำลังสร้าง PDF...';
      try {
        await ensurePdfExportLibraries();
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        overlay.classList.add('pdf-exporting');
        resetZoomStyles();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const pageNodes = Array.from(sheetEl.querySelectorAll('.dv-page, .rpt-page'));
        const targets = pageNodes.length > 0 ? pageNodes : [sheetEl];

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({
          orientation: landscape ? 'landscape' : 'portrait',
          unit: 'mm',
          format: 'a4',
          compress: true
        });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const margin = 4;
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2;

        for (let i = 0; i < targets.length; i++) {
          const el = targets[i];
          const canvas = await window.html2canvas(el, {
            scale: 2,
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            logging: false,
            scrollX: 0,
            scrollY: 0,
            windowWidth: Math.max(el.scrollWidth, el.offsetWidth, 1050)
          });
          const imgData = canvas.toDataURL('image/jpeg', 0.92);
          const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
          const drawW = canvas.width * ratio;
          const drawH = canvas.height * ratio;
          const x = (pageW - drawW) / 2;
          const y = margin;
          if (i > 0) pdf.addPage();
          pdf.addImage(imgData, 'JPEG', x, y, drawW, drawH, undefined, 'FAST');
        }

        const safeName = `${String(title || 'report').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').slice(0, 80)}.pdf`;
        const pdfBlob = pdf.output('blob');

        let exportedViaShare = false;
        if (isMobileOrLine && typeof File === 'function' && navigator.share && navigator.canShare) {
          try {
            const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' });
            if (navigator.canShare({ files: [pdfFile] })) {
              await navigator.share({ files: [pdfFile], title: safeName });
              exportedViaShare = true;
              showToast('ส่งออกไฟล์ PDF เรียบร้อยแล้ว', 'success');
            }
          } catch (shareErr) {
            if (shareErr && shareErr.name === 'AbortError') {
              exportedViaShare = true;
            }
          }
        }

        if (!exportedViaShare) {
          const blobUrl = URL.createObjectURL(pdfBlob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = safeName;
          link.rel = 'noopener';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          if (isMobileOrLine) {
            // In-app webviews (e.g. LINE on iPad/iPhone) may ignore <a download>; open blob viewer as fallback
            setTimeout(() => {
              try { window.open(blobUrl, '_blank', 'noopener'); } catch {}
            }, 250);
          }
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
          showToast(`สร้างไฟล์ ${safeName} เรียบร้อยแล้ว`, 'success');
        }
      } catch (err) {
        showToast(`ส่งออก PDF ไม่สำเร็จ: ${err && err.message ? err.message : err}`, 'error');
      } finally {
        overlay.classList.remove('pdf-exporting');
        scheduleApplyZoom();
        exportPdfBtn.disabled = false;
        exportPdfBtn.textContent = origLabel;
      }
    });
  }

  if (typeof onMountFn === 'function') {
    onMountFn(overlay);
  }

  scheduleApplyZoom();
  setTimeout(scheduleApplyZoom, 180);
}

const EN_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const EN_MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

function formatEnReportDate(dateStr, addDays = 0, separator = '-') {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr || '';
  const d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  if (addDays) d.setDate(d.getDate() + addDays);
  const dd = String(d.getDate()).padStart(2, '0');
  const mon = EN_MONTH_SHORT[d.getMonth()] || '';
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}${separator}${mon}${separator}${yy}`;
}

function getSpoonLogoHtml() {
  const logoUrl = new URL('./images/ksp-spoon-logo.png', window.location.href).href;
  return `<img src="${escapeHtml(logoUrl)}" alt="KSP Spoon Brand" style="width:44px;height:56px;object-fit:contain;display:block;" />`;
}

function cleanImportedRemark(rawRemark) {
  const txt = String(rawRemark || '').trim();
  if (!txt) return '';
  return txt
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter((p) => {
      if (!p) return false;
      if (/^นำเข้าจาก\s*PDF/i.test(p)) return false;
      if (/^(ทวนสอบ|อนุมัติ)\s*:/i.test(p)) return false;
      return true;
    })
    .join(' / ')
    .trim();
}

function formatThaiShortDate(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr || '';
  const beShort = String(parseInt(m[1], 10) + 543).slice(-2);
  return `${parseInt(m[3], 10)} / ${parseInt(m[2], 10)} / ${beShort}`;
}

function formatThaiSlashDate(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr || '';
  const beShort = String(parseInt(m[1], 10) + 543).slice(-2);
  return `${parseInt(m[3], 10)}/${parseInt(m[2], 10)}/${beShort}`;
}

function parseThaiSlashDateToIso(dateStr, fallbackIso = '') {
  const s = String(dateStr || '').trim();
  if (!s) return fallbackIso;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    let y = parseInt(iso[1], 10);
    if (y > 2400) y -= 543;
    return `${y}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = s.match(/^(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    let y = parseInt(dmy[3], 10);
    if (y < 100) {
      y = y >= 40 ? 2500 + y - 543 : 2000 + y;
    } else if (y > 2400) {
      y -= 543;
    }
    return `${y}-${mm}-${dd}`;
  }
  return fallbackIso;
}

function compactSignatureDataUrl(sourceCanvasOrImg, maxW = 300, maxH = 120) {
  try {
    const sw = sourceCanvasOrImg.width || maxW;
    const sh = sourceCanvasOrImg.height || maxH;
    const scale = Math.min(1, maxW / sw, maxH / sh);
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));
    const c = document.createElement('canvas');
    c.width = dw;
    c.height = dh;
    const cx = c.getContext('2d');
    cx.drawImage(sourceCanvasOrImg, 0, 0, dw, dh);
    return c.toDataURL('image/png');
  } catch {
    return '';
  }
}

function printDelugeValvePdf(cat, records, opts = {}) {
  const isBlank = Boolean(opts && opts.isBlank);
  const list = Array.isArray(records) && records.length ? records.map((r) => ({ ...r })) : [{}];
  const logoUrl = new URL('./images/ksp-spoon-logo.png', window.location.href).href;
  const diagramUrl = new URL('./images/deluge-valve-diagram.png', window.location.href).href;

  const chkOk = (val) => (String(val || '').trim() === 'ปกติ' || String(val || '').trim() === 'ผ่าน' ? '<span class="dv-tick">✓</span>' : '');
  const chkNg = (val) => (String(val || '').trim() === 'ผิดปกติ' || String(val || '').trim() === 'ไม่ผ่าน' ? '<span class="dv-cross">✗</span>' : '');

  const pagesHtml = list
    .map((rec, idx) => {
      const areaLabel = rec.Location || rec.Title || `Deluge valve No.${idx + 1}`;
      const inspDateStr = isBlank
        ? (rec.InspectDate ? formatThaiSlashDate(rec.InspectDate) : '')
        : formatThaiSlashDate(rec.InspectDate || getTodayIso());
      const verDateStr = isBlank
        ? (rec.VerifiedDate ? formatThaiSlashDate(rec.VerifiedDate) : '')
        : formatThaiSlashDate(rec.VerifiedDate || rec.InspectDate || getTodayIso());
      const appDateStr = isBlank
        ? (rec.ApprovedDate ? formatThaiSlashDate(rec.ApprovedDate) : '')
        : formatThaiSlashDate(rec.ApprovedDate || rec.InspectDate || getTodayIso());
      const cycle = isBlank
        ? String(rec.InspectionCycle || '').trim()
        : String(rec.InspectionCycle || 'รายปี').trim();
      const inspectorName = isBlank ? (rec.InspectorName || '') : (rec.InspectorName || 'นาย อภิสิทธิ์ เลิศศิริ');
      const verifierName = isBlank ? (rec.VerifierName || '') : (rec.VerifierName || 'นาย อิทธิวัฒน์ สามแท่น');
      const approverName = isBlank ? (rec.ApproverName || '') : (rec.ApproverName || 'นาย มิตรภาพ มีคุณ');
      const sysPsi = rec.System_pressure_psi !== undefined && rec.System_pressure_psi !== '' ? rec.System_pressure_psi : (isBlank ? '' : '........');
      const supPsi = rec.Supply_pressure_psi !== undefined && rec.Supply_pressure_psi !== '' ? rec.Supply_pressure_psi : (isBlank ? '' : '........');
      const sysStatus = rec.System_pressure_status || '';
      const supStatus = rec.Supply_pressure_status || '';

      const cycleBoxes = CYCLE_CHOICES.map((c) => {
        const checked = cycle === c;
        return `<span class="dv-cycle-opt" data-dv-cycle="${escapeHtml(c)}"><span class="dv-box">${checked ? '☑' : '☐'}</span> ${escapeHtml(c)}</span>`;
      }).join('');

      return `
        <div class="dv-page" data-page-index="${idx}">
          <div class="dv-top-title">
            <img src="${escapeHtml(logoUrl)}" alt="KSP Spoon Brand" class="dv-logo" />
            <h1>บันทึกการทดสอบระบบดับเพลิง Deluge Valve สำหรับระบบท่อเปิด</h1>
            <div class="dv-page-num">${list.length > 1 ? `Page ${idx + 1} / ${list.length}` : ''}</div>
          </div>

          <div class="dv-meta-row">
            <div class="dv-meta-left">
              <span>พื้นที่ :</span>
              <span class="dv-line-val" contenteditable="true" data-dv-field="Location">${escapeHtml(areaLabel)}</span>
            </div>
            <div class="dv-meta-right">
              <span>วันที่ :</span>
              <span class="dv-line-val" contenteditable="true" data-dv-field="InspectDate">${escapeHtml(inspDateStr)}</span>
            </div>
          </div>

          <div class="dv-cycle-row">
            <strong style="margin-right:8px;">รอบการตรวจเช็ค :</strong>
            ${cycleBoxes}
          </div>

          <div class="dv-columns">
            <!-- LEFT COLUMN: PART 1 + SIGNATURES -->
            <div class="dv-col-left">
              <div class="dv-sec-head"><span class="dv-num-circle">1</span> รายการตรวจสอบ (Inspection)</div>
              <table class="dv-table">
                <thead>
                  <tr>
                    <th style="width:28px;">No.</th>
                    <th>รายการ</th>
                    <th style="width:36px;">ปกติ</th>
                    <th style="width:42px;">ไม่ปกติ</th>
                    <th style="width:94px;">หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td class="center">1</td>
                    <td>
                      <div>การทำงานของระบบ Deluge Valve</div>
                      <div class="dv-sub-psi">- System pressure <span class="dv-inline-val" contenteditable="true" data-dv-field="System_pressure_psi">${escapeHtml(sysPsi)}</span> psi</div>
                      <div class="dv-sub-psi">- Supply pressure <span class="dv-inline-val" contenteditable="true" data-dv-field="Supply_pressure_psi">${escapeHtml(supPsi)}</span> psi</div>
                    </td>
                    <td class="center">
                      <div class="dv-psi-mark">&nbsp;</div>
                      <div class="dv-psi-mark dv-check-cell" data-dv-check-row="p1-1a" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(sysStatus)}</div>
                      <div class="dv-psi-mark dv-check-cell" data-dv-check-row="p1-1b" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(supStatus)}</div>
                    </td>
                    <td class="center">
                      <div class="dv-psi-mark">&nbsp;</div>
                      <div class="dv-psi-mark dv-check-cell" data-dv-check-row="p1-1a" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(sysStatus)}</div>
                      <div class="dv-psi-mark dv-check-cell" data-dv-check-row="p1-1b" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(supStatus)}</div>
                    </td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_1">${escapeHtml(rec.Remark_p1_1 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">2</td>
                    <td>
                      <div>วาล์วเมนควบคุม Control valve (ปกติเปิด)</div>
                      <div class="dv-sub">- ตรวจสภาพการทำงาน(หมุนได้สะดวก มีน้ำมันหล่อลื่น/ไม่ฝืด/ไม่เป็นสนิม/มีป้ายบ่งชี้สถานะติด)</div>
                    </td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-2" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['วาล์วเมนควบคุม_Control_valve'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-2" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['วาล์วเมนควบคุม_Control_valve'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_2">${escapeHtml(rec.Remark_p1_2 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">3</td>
                    <td>
                      <div>วาล์วสปริงเกอร์ (ปกติเปิด)</div>
                      <div class="dv-sub">- ตรวจสภาพการทำงาน(หมุนได้สะดวก มีน้ำมันหล่อลื่น/ไม่ฝืด/ไม่เป็นสนิม/มีป้ายบ่งชี้สถานะติด)</div>
                    </td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-3" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['วาล์วสปริงเกอร์'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-3" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['วาล์วสปริงเกอร์'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_3">${escapeHtml(rec.Remark_p1_3 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">4</td>
                    <td>สิ่งกีดขวางอุปกรณ์ระบบ Deluge Valve</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-4" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['สิ่งกีดขวางอุปกรณ์'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-4" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['สิ่งกีดขวางอุปกรณ์'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_4">${escapeHtml(rec.Remark_p1_4 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">5</td>
                    <td>ความสะอาดของอุปกรณ์ระบบ Deluge Valve</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-5" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['ความสะอาดของอุปกรณ์'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-5" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['ความสะอาดของอุปกรณ์'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_5">${escapeHtml(rec.Remark_p1_5 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">6</td>
                    <td>
                      <div>โครงสร้างของท่อ วาล์ว</div>
                      <div class="dv-sub">- ท่อไม่ผุกร่อนเป็นสนิม</div>
                    </td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-6" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['โครงสร้างของท่อ_วาล์ว'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-6" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['โครงสร้างของท่อ_วาล์ว'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_6">${escapeHtml(rec.Remark_p1_6 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">7</td>
                    <td>
                      <div>หัวกระจายน้ำดับเพลิง (Sprinkler)</div>
                      <div class="dv-sub">- ตรวจสภาพของหัว ไม่มีการรั่ว</div>
                    </td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-7" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['หัวกระจายน้ำดับเพลิง_Sprinkler'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-7" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['หัวกระจายน้ำดับเพลิง_Sprinkler'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Sprinkler_Remark">${escapeHtml(rec.Sprinkler_Remark || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">8</td>
                    <td>
                      <div>วิธีการใช้</div>
                      <div class="dv-sub">- ข้อความชัดเจน/ไม่หลุดร่อน</div>
                    </td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-8" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['วิธีการใช้'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-8" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['วิธีการใช้'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_8">${escapeHtml(rec.Remark_p1_8 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">9</td>
                    <td>
                      <div>ป้ายสถานะวาล์ว</div>
                      <div class="dv-sub">- ไม่หลุดล่อน/ข้อความชัดเจน</div>
                    </td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-9" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['ป้ายสถานะวาล์ว'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p1-9" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['ป้ายสถานะวาล์ว'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p1_9">${escapeHtml(rec.Remark_p1_9 || '')}</td>
                  </tr>
                </tbody>
              </table>

              <div class="dv-sig-grid">
                <div class="dv-sig-col">
                  <div class="dv-sig-head">Inspection</div>
                  <div class="dv-sig-line">
                    <span>Checked by:</span>
                    <span class="dv-sig-input" contenteditable="true" data-signer-name="inspection" data-sync-field="signer_inspection">${escapeHtml(inspectorName)}</span>
                  </div>
                  <div class="dv-sig-line">
                    <span>Signature:</span>
                    <div class="sig-pad-slot" data-sig-slot="inspection" title="คลิกเพื่อเซ็นชื่อหรืออัปโหลดรูปลายเซ็น (ใช้ทุกหน้า)">
                      <span class="sig-placeholder">${idx === 0 ? 'แตะเพื่อเซ็นชื่อ' : 'ซิงก์หน้าแรก'}</span>
                    </div>
                  </div>
                  <div class="dv-sig-line">
                    <span>Date:</span>
                    <span class="dv-sig-input" contenteditable="true" data-sync-field="date_inspection">${escapeHtml(inspDateStr)}</span>
                  </div>
                </div>

                <div class="dv-sig-col">
                  <div class="dv-sig-head">Verify</div>
                  <div class="dv-sig-line">
                    <span>Verified by:</span>
                    <span class="dv-sig-input" contenteditable="true" data-signer-name="verify" data-sync-field="signer_verify">${escapeHtml(verifierName)}</span>
                  </div>
                  <div class="dv-sig-line">
                    <span>Signature:</span>
                    <div class="sig-pad-slot" data-sig-slot="verify" title="คลิกเพื่อเซ็นชื่อหรืออัปโหลดรูปลายเซ็น (ใช้ทุกหน้า)">
                      <span class="sig-placeholder">${idx === 0 ? 'แตะเพื่อเซ็นชื่อ' : 'ซิงก์หน้าแรก'}</span>
                    </div>
                  </div>
                  <div class="dv-sig-line">
                    <span>Date:</span>
                    <span class="dv-sig-input" contenteditable="true" data-sync-field="date_verify">${escapeHtml(verDateStr)}</span>
                  </div>
                </div>

                <div class="dv-sig-col">
                  <div class="dv-sig-head">Approval</div>
                  <div class="dv-sig-line">
                    <span>Approved by:</span>
                    <span class="dv-sig-input" contenteditable="true" data-signer-name="approval" data-sync-field="signer_approval">${escapeHtml(approverName)}</span>
                  </div>
                  <div class="dv-sig-line">
                    <span>Signature:</span>
                    <div class="sig-pad-slot" data-sig-slot="approval" title="คลิกเพื่อเซ็นชื่อหรืออัปโหลดรูปลายเซ็น (ใช้ทุกหน้า)">
                      <span class="sig-placeholder">${idx === 0 ? 'แตะเพื่อเซ็นชื่อ' : 'ซิงก์หน้าแรก'}</span>
                    </div>
                  </div>
                  <div class="dv-sig-line">
                    <span>Date:</span>
                    <span class="dv-sig-input" contenteditable="true" data-sync-field="date_approval">${escapeHtml(appDateStr)}</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- RIGHT COLUMN: PART 2 + DV-5A DIAGRAM -->
            <div class="dv-col-right">
              <div class="dv-sec-head"><span class="dv-num-circle">2</span> รายการทดสอบ (Test)</div>
              <table class="dv-table">
                <thead>
                  <tr>
                    <th style="width:28px;">No.</th>
                    <th>รายการ</th>
                    <th style="width:36px;">ปกติ</th>
                    <th style="width:42px;">ไม่ปกติ</th>
                    <th style="width:86px;">หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td class="center">1</td>
                    <td>กดปุ่มแจ้งเหตุเพลิงไหม้ (Manual pull)</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-1" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['กดปุ่มแจ้งเหตุเพลิงไหม้_Manual_pull'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-1" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['กดปุ่มแจ้งเหตุเพลิงไหม้_Manual_pull'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_1">${escapeHtml(rec.Remark_p2_1 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">2</td>
                    <td>ทำการรีเซตระบบ และวาล์ว</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-2" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec['ทำการรีเซตระบบและวาล์ว'])}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-2" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec['ทำการรีเซตระบบและวาล์ว'])}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_2">${escapeHtml(rec.Remark_p2_2 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">3</td>
                    <td>ทำการทดสอบ Main Drain Test (D)</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-3" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec.Main_Drain_Test)}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-3" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec.Main_Drain_Test)}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_3">${escapeHtml(rec.Remark_p2_3 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">4</td>
                    <td>ทำการทดสอบ Alarm Test (G)</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-4" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec.Alarm_Test)}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-4" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec.Alarm_Test)}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_4">${escapeHtml(rec.Remark_p2_4 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">5</td>
                    <td>ทำการทดสอบ Water Level (E)</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-5" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec.Water_Level_Test)}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-5" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec.Water_Level_Test)}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_5">${escapeHtml(rec.Remark_p2_5 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">6</td>
                    <td>ทำการทดสอบ Partial Operational Trip Test (B 1-2%+D)</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-6" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec.Partial_Operational_Trip_Test)}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-6" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec.Partial_Operational_Trip_Test)}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_6">${escapeHtml(rec.Remark_p2_6 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center">7</td>
                    <td>ทำการทดสอบ Full Operational Trip Test</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-7" data-dv-check-col="ok" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${chkOk(rec.Full_Operational_Trip_Test)}</td>
                    <td class="center dv-check-cell" data-dv-check-row="p2-7" data-dv-check-col="ng" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${chkNg(rec.Full_Operational_Trip_Test)}</td>
                    <td class="dv-rmk-cell" contenteditable="true" data-dv-field="Remark_p2_7">${escapeHtml(rec.Remark_p2_7 || '')}</td>
                  </tr>
                  <tr>
                    <td class="center" style="vertical-align:top;">8</td>
                    <td colspan="4" class="dv-fault-cell">
                      <div style="font-weight:700;">ตรวจสอบหาข้อผิดพลาดและแก้ปัญหา</div>
                      <div class="dv-fault-line"><strong>8.1 ลักษณะปัญหาที่เจอ :</strong> <span contenteditable="true" data-dv-field="Fault_Description">${escapeHtml(rec.Fault_Description || '')}</span></div>
                      <div class="dv-fault-line"><strong>8.2 ตำแหน่งของข้อผิดพลาด :</strong> <span contenteditable="true" data-dv-field="Fault_Location">${escapeHtml(rec.Fault_Location || '')}</span></div>
                      <div class="dv-fault-line"><strong>8.3 การแก้ไขปัญหา :</strong> <span contenteditable="true" data-dv-field="Fault_Resolution">${escapeHtml(rec.Fault_Resolution || '')}</span></div>
                    </td>
                  </tr>
                </tbody>
              </table>

              <div class="dv-diagram-box">
                <img src="${escapeHtml(diagramUrl)}" alt="FIGURE 16 DV-5A VALVE DELUGE WET PILOT ACTUATION TRIM" />
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const extraHead = `
    <style>
      .dv-page {
        width: 279mm;
        min-height: 193mm;
        background: #ffffff;
        margin: 0 auto 16px;
        padding: 7mm 9mm;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
        display: flex;
        flex-direction: column;
        color: #111827;
        font-size: 11px;
        line-height: 1.25;
        page-break-after: always;
        break-after: page;
      }
      .dv-page:last-of-type { page-break-after: auto; break-after: auto; }
      .dv-top-title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 3px;
      }
      .dv-logo {
        width: 34px;
        height: 44px;
        object-fit: contain;
        flex-shrink: 0;
      }
      .dv-top-title h1 {
        margin: 0;
        flex: 1;
        text-align: center;
        font-size: 16.5px;
        font-weight: 700;
        color: #000;
      }
      .dv-page-num {
        width: 72px;
        text-align: right;
        font-size: 10.5px;
        color: #475569;
      }
      .dv-meta-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        font-size: 12px;
        font-weight: 700;
        margin-bottom: 4px;
      }
      .dv-meta-left, .dv-meta-right {
        display: flex;
        align-items: baseline;
        gap: 6px;
      }
      .dv-line-val {
        display: inline-block;
        min-width: 150px;
        min-height: 16px;
        vertical-align: bottom;
        border-bottom: 1px dotted #111827;
        padding: 0 6px 1px;
        color: #1d4ed8;
        font-weight: 600;
      }
      .dv-meta-right .dv-line-val { min-width: 110px; text-align: center; }
      .dv-cycle-row {
        display: flex;
        align-items: center;
        gap: 18px;
        font-size: 11.5px;
        margin-bottom: 6px;
      }
      .dv-cycle-opt {
        cursor: pointer;
        user-select: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .dv-box { font-size: 13.5px; color: #1d4ed8; }
      .dv-columns {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        flex: 1;
        align-items: stretch;
      }
      .dv-col-left, .dv-col-right {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .dv-sec-head {
        font-size: 11.5px;
        font-weight: 700;
        margin-bottom: 4px;
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .dv-num-circle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #111827;
        color: #fff;
        font-size: 10.5px;
        font-weight: 700;
      }
      .dv-table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 0 !important;
        font-size: 10.8px;
        border: 1.4px solid #000;
      }
      .dv-table th, .dv-table td {
        border: 1px solid #000;
        padding: 3.5px 5px;
        vertical-align: middle;
      }
      .dv-table th {
        background: #ffffff !important;
        color: #000;
        font-weight: 700;
        text-align: center;
      }
      .dv-sub {
        font-size: 9.6px;
        color: #334155;
        margin-top: 1px;
      }
      .dv-sub-psi {
        font-size: 10.4px;
        margin-top: 2px;
      }
      .dv-inline-val {
        display: inline-block;
        min-width: 48px;
        min-height: 13px;
        vertical-align: bottom;
        text-align: center;
        border-bottom: 1px dotted #000;
        color: #1d4ed8;
        font-weight: 700;
        padding: 0 3px;
      }
      .dv-psi-mark { height: 15px; line-height: 15px; }
      .dv-check-cell {
        cursor: pointer;
        user-select: none;
        transition: background 0.12s;
      }
      .dv-check-cell:hover { background: #eff6ff; }
      .dv-tick { color: #1d4ed8; font-weight: 700; font-size: 13px; }
      .dv-cross { color: #dc2626; font-weight: 700; font-size: 13px; }
      .dv-rmk-cell { color: #1d4ed8; font-size: 10px; font-weight: 600; }
      .dv-fault-cell {
        padding: 5px 6px !important;
        vertical-align: top !important;
        font-size: 10.4px;
      }
      .dv-fault-line {
        margin-top: 3px;
        min-height: 15px;
      }
      .dv-fault-line span {
        color: #1d4ed8;
        font-weight: 600;
      }
      .dv-sig-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 10px;
        margin-top: auto;
        padding-top: 10px;
      }
      .dv-sig-head {
        font-weight: 700;
        font-size: 11.5px;
        margin-bottom: 4px;
        color: #000;
      }
      .dv-sig-line {
        display: flex;
        align-items: flex-end;
        gap: 4px;
        margin-bottom: 5px;
        font-size: 10.5px;
      }
      .dv-sig-line > span:first-child {
        white-space: nowrap;
        font-weight: 600;
      }
      .dv-sig-input {
        flex: 1;
        min-width: 0;
        border-bottom: 1px dotted #000;
        text-align: center;
        color: #1d4ed8;
        font-weight: 600;
        min-height: 16px;
        padding: 0 2px;
      }
      .sig-pad-slot {
        flex: 1;
        border-bottom: 1px dotted #000;
        height: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        position: relative;
        transition: background 0.15s;
      }
      .rpt-check-cell { cursor: pointer; user-select: none; transition: background 0.12s; }
      .rpt-check-cell:hover { background: #eff6ff; }
      .sig-pad-slot:hover { background: #ecfdf5; }
      .sig-pad-slot img {
        max-height: 26px;
        max-width: 100%;
        object-fit: contain;
        display: block;
      }
      .sig-placeholder {
        font-size: 9.5px;
        color: #94a3b8;
        font-style: italic;
      }
      .dv-diagram-box {
        margin-top: 8px;
        border: 1px solid #475569;
        padding: 4px;
        background: #fff;
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .dv-diagram-box img {
        width: 100%;
        max-height: 295px;
        object-fit: contain;
        display: block;
      }
      .sig-modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.55);
        display: none;
        align-items: center;
        justify-content: center;
        z-index: 9999;
      }
      .sig-modal-backdrop.open { display: flex; }
      .sig-modal {
        background: #fff;
        border-radius: 14px;
        width: 440px;
        max-width: 94vw;
        padding: 16px 18px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
      }
      .sig-modal h3 { margin: 0 0 8px; font-size: 16px; }
      .sig-canvas {
        width: 100%;
        height: 160px;
        border: 1.5px dashed #94a3b8;
        border-radius: 10px;
        background: #ffffff;
        touch-action: none;
        cursor: crosshair;
      }
      .sig-modal-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
      }
      .sig-btn {
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #0f172a;
        border-radius: 999px;
        padding: 6px 13px;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .sig-btn.primary { background: #159862; border-color: #159862; color: #fff; }
      @media (max-height: 520px) {
        .sig-modal { max-height: 92vh; overflow-y: auto; padding: 10px 14px; }
        .sig-modal h3 { font-size: 14px; margin-bottom: 4px; }
        .sig-canvas { height: 105px; }
        .sig-modal-actions { margin-top: 8px; gap: 6px; }
        .sig-btn { padding: 5px 10px; font-size: 12px; }
      }
      @media print {
        .dv-page {
          width: 100%;
          height: 193mm;
          min-height: 193mm;
          margin: 0;
          padding: 0;
          box-shadow: none;
        }
        .sig-placeholder { display: none !important; }
        .sig-pad-slot:hover { background: transparent !important; }
        .dv-check-cell:hover { background: transparent !important; }
        .sig-modal-backdrop { display: none !important; }
      }
    </style>
  `;

  const bodyHtml = `
    ${pagesHtml}
    <div class="sig-modal-backdrop no-print" id="sig-modal-backdrop">
      <div class="sig-modal">
        <h3 id="sig-modal-title">✍️ ใส่ลายเซ็น</h3>
        <div style="font-size:12px;color:#475569;margin-bottom:8px;">เซ็นชื่อหรืออัปโหลดรูปเพียงครั้งเดียว ระบบจะคัดลอกใส่ให้ครบทุกหน้าอัตโนมัติ</div>
        <canvas class="sig-canvas" id="sig-canvas" width="400" height="160"></canvas>
        <div class="sig-modal-actions">
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="sig-btn" id="sig-clear-btn">ล้าง</button>
            <label class="sig-btn" style="margin:0;">
              📁 อัปโหลดรูป
              <input type="file" id="sig-file-input" accept="image/*" style="display:none;" />
            </label>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="sig-btn" id="sig-remove-btn">ลบลายเซ็น</button>
            <button type="button" class="sig-btn" id="sig-cancel-btn">ยกเลิก</button>
            <button type="button" class="sig-btn primary" id="sig-save-btn">บันทึกลายเซ็นทุกหน้า</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const SIG_FIELD_MAP = {
    inspection: 'InspectionSignature',
    verify: 'VerifySignature',
    approval: 'ApprovalSignature'
  };
  const activeSignatures = {
    inspection: '',
    verify: '',
    approval: ''
  };
  const SIG_PREFIX = 'em_equip_report_sig_v1_';
  ['inspection', 'verify', 'approval'].forEach((role) => {
    const fieldKey = SIG_FIELD_MAP[role];
    const fromRec = list.map((r) => String((r && r[fieldKey]) || '').trim()).find(Boolean) || '';
    if (fromRec) {
      activeSignatures[role] = fromRec;
    } else if (!isBlank) {
      try { activeSignatures[role] = localStorage.getItem(SIG_PREFIX + role) || ''; } catch (e) {}
    }
  });

  const onMountDeluge = (overlay) => {
    const NAME_PREFIX = 'em_equip_report_signer_v1_';
    const LABELS = { inspection: 'Inspection (ผู้ตรวจ)', verify: 'Verify (ผู้ทวนสอบ)', approval: 'Approval (ผู้อนุมัติ)' };
    let activeRole = null;
    const backdrop = overlay.querySelector('#sig-modal-backdrop');
    const titleEl = overlay.querySelector('#sig-modal-title');
    const canvas = overlay.querySelector('#sig-canvas');
    const ctx = canvas.getContext('2d');
    let drawing = false;
    let hasDrawn = false;

    overlay.querySelectorAll('.dv-page').forEach((pageEl) => {
      pageEl.querySelectorAll('[data-dv-cycle]').forEach((optEl) => {
        optEl.addEventListener('click', () => {
          const box = optEl.querySelector('.dv-box');
          const wasChecked = box && box.textContent === '☑';
          pageEl.querySelectorAll('[data-dv-cycle] .dv-box').forEach((b) => { b.textContent = '☐'; });
          if (box && !wasChecked) box.textContent = '☑';
        });
      });

      pageEl.querySelectorAll('[data-dv-check-row][data-dv-check-col]').forEach((cell) => {
        cell.addEventListener('click', () => {
          const rowKey = cell.getAttribute('data-dv-check-row');
          const col = cell.getAttribute('data-dv-check-col');
          const isSet = cell.textContent.trim().length > 0;
          pageEl.querySelectorAll(`[data-dv-check-row="${rowKey}"]`).forEach((c) => {
            c.innerHTML = '';
          });
          if (!isSet) {
            cell.innerHTML = col === 'ok' ? '<span class="dv-tick">✓</span>' : '<span class="dv-cross">✗</span>';
          }
        });
      });
    });

    const renderAllSlots = (role) => {
      const slots = overlay.querySelectorAll(`[data-sig-slot="${role}"]`);
      const fieldKey = SIG_FIELD_MAP[role];
      slots.forEach((slot, idx) => {
        const pageRec = list[idx] || {};
        const saved = activeSignatures[role] || String(pageRec[fieldKey] || '').trim();
        if (saved) {
          slot.innerHTML = buildPhotoImgTag(saved, 'Signature');
        } else {
          slot.innerHTML = `<span class="sig-placeholder">${idx === 0 ? 'แตะเพื่อเซ็นชื่อ' : 'ซิงก์หน้าแรก'}</span>`;
        }
      });
    };

    const syncFieldAcrossPages = (fieldKey, value, sourceEl) => {
      overlay.querySelectorAll(`[data-sync-field="${fieldKey}"]`).forEach((el) => {
        if (el !== sourceEl) el.textContent = value;
      });
    };

    ['inspection', 'verify', 'approval'].forEach((role) => {
      renderAllSlots(role);
      const nameEls = overlay.querySelectorAll(`[data-signer-name="${role}"]`);
      nameEls.forEach((nameEl) => {
        nameEl.addEventListener('blur', () => {
          const val = nameEl.textContent.trim();
          try { localStorage.setItem(NAME_PREFIX + role, val); } catch (e) {}
          syncFieldAcrossPages(`signer_${role}`, val, nameEl);
        });
      });
      overlay.querySelectorAll(`[data-sig-slot="${role}"]`).forEach((slot) => {
        slot.addEventListener('click', () => {
          activeRole = role;
          titleEl.textContent = `✍️ ใส่ลายเซ็น — ${LABELS[role] || role}`;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          hasDrawn = false;
          backdrop.classList.add('open');
        });
      });
    });

    overlay.querySelectorAll('[data-sync-field]').forEach((el) => {
      el.addEventListener('input', () => {
        syncFieldAcrossPages(el.getAttribute('data-sync-field'), el.textContent, el);
      });
    });

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      const pt = e.touches && e.touches[0] ? e.touches[0] : e;
      return {
        x: (pt.clientX - r.left) * (canvas.width / r.width),
        y: (pt.clientY - r.top) * (canvas.height / r.height)
      };
    };
    const startDraw = (e) => {
      drawing = true;
      hasDrawn = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1e3a8a';
      if (e.cancelable) e.preventDefault();
    };
    const moveDraw = (e) => {
      if (!drawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      if (e.cancelable) e.preventDefault();
    };
    const endDraw = () => { drawing = false; };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    window.addEventListener('mouseup', endDraw);
    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    window.addEventListener('touchend', endDraw);

    overlay.querySelector('#sig-clear-btn').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasDrawn = false;
    });
    overlay.querySelector('#sig-cancel-btn').addEventListener('click', () => {
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-remove-btn').addEventListener('click', () => {
      if (!activeRole) return;
      activeSignatures[activeRole] = '';
      const fk = SIG_FIELD_MAP[activeRole];
      list.forEach((r) => { r[fk] = ''; });
      try { localStorage.removeItem(SIG_PREFIX + activeRole); } catch (e) {}
      renderAllSlots(activeRole);
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-save-btn').addEventListener('click', () => {
      if (!activeRole) return;
      if (hasDrawn) {
        const dataUrl = compactSignatureDataUrl(canvas, 300, 120) || canvas.toDataURL('image/png');
        activeSignatures[activeRole] = dataUrl;
        const fk = SIG_FIELD_MAP[activeRole];
        list.forEach((r) => { r[fk] = dataUrl; });
        try { localStorage.setItem(SIG_PREFIX + activeRole, dataUrl); } catch (e) {}
        renderAllSlots(activeRole);
      }
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-file-input').addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f || !activeRole) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const compact = compactSignatureDataUrl(img, 300, 120) || reader.result;
          activeSignatures[activeRole] = compact;
          const fk = SIG_FIELD_MAP[activeRole];
          list.forEach((r) => { r[fk] = compact; });
          try { localStorage.setItem(SIG_PREFIX + activeRole, compact); } catch (e) {}
          renderAllSlots(activeRole);
          backdrop.classList.remove('open');
        };
        img.onerror = () => {
          activeSignatures[activeRole] = reader.result;
          try { localStorage.setItem(SIG_PREFIX + activeRole, reader.result); } catch (e) {}
          renderAllSlots(activeRole);
          backdrop.classList.remove('open');
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
      ev.target.value = '';
    });
  };

  const CHECK_ROW_FIELD_MAP = [
    ['p1-1a', 'System_pressure_status'],
    ['p1-1b', 'Supply_pressure_status'],
    ['p1-2', 'วาล์วเมนควบคุม_Control_valve'],
    ['p1-3', 'วาล์วสปริงเกอร์'],
    ['p1-4', 'สิ่งกีดขวางอุปกรณ์'],
    ['p1-5', 'ความสะอาดของอุปกรณ์'],
    ['p1-6', 'โครงสร้างของท่อ_วาล์ว'],
    ['p1-7', 'หัวกระจายน้ำดับเพลิง_Sprinkler'],
    ['p1-8', 'วิธีการใช้'],
    ['p1-9', 'ป้ายสถานะวาล์ว'],
    ['p2-1', 'กดปุ่มแจ้งเหตุเพลิงไหม้_Manual_pull'],
    ['p2-2', 'ทำการรีเซตระบบและวาล์ว'],
    ['p2-3', 'Main_Drain_Test'],
    ['p2-4', 'Alarm_Test'],
    ['p2-5', 'Water_Level_Test'],
    ['p2-6', 'Partial_Operational_Trip_Test'],
    ['p2-7', 'Full_Operational_Trip_Test']
  ];

  const cleanEditableVal = (raw) => {
    const s = String(raw || '').replace(/\u00a0/g, ' ').trim();
    return /^\.{3,}$/.test(s) ? '' : s;
  };

  const onSaveDeluge = async (overlay) => {
    const pageEls = Array.from(overlay.querySelectorAll('.dv-page'));
    let savedCount = 0;

    for (let idx = 0; idx < pageEls.length; idx++) {
      const pageEl = pageEls[idx];
      const orig = list[idx] || {};
      const isExistingReal = Boolean(orig.ID && !orig._bundled && !orig._simulated);

      const getFieldText = (key) => {
        const el = pageEl.querySelector(`[data-dv-field="${key}"]`);
        return el ? cleanEditableVal(el.textContent) : '';
      };

      const readCheck = (rowKey) => {
        const okEl = pageEl.querySelector(`[data-dv-check-row="${rowKey}"][data-dv-check-col="ok"]`);
        const ngEl = pageEl.querySelector(`[data-dv-check-row="${rowKey}"][data-dv-check-col="ng"]`);
        if (okEl && okEl.textContent.trim()) return 'ปกติ';
        if (ngEl && ngEl.textContent.trim()) return 'ผิดปกติ';
        return '';
      };

      let selectedCycle = '';
      pageEl.querySelectorAll('[data-dv-cycle]').forEach((optEl) => {
        const box = optEl.querySelector('.dv-box');
        if (box && box.textContent === '☑') {
          selectedCycle = optEl.getAttribute('data-dv-cycle') || '';
        }
      });

      const locVal = getFieldText('Location') || orig.Location || orig.Title || `Deluge valve No.${idx + 1}`;
      const inspDateRaw = getFieldText('InspectDate');
      const sigInspDateEl = pageEl.querySelector('[data-sync-field="date_inspection"]');
      const sigVerDateEl = pageEl.querySelector('[data-sync-field="date_verify"]');
      const sigAppDateEl = pageEl.querySelector('[data-sync-field="date_approval"]');
      const inspNameEl = pageEl.querySelector('[data-signer-name="inspection"]');
      const verNameEl = pageEl.querySelector('[data-signer-name="verify"]');
      const appNameEl = pageEl.querySelector('[data-signer-name="approval"]');

      const inspDateIso = parseThaiSlashDateToIso(
        inspDateRaw || (sigInspDateEl ? sigInspDateEl.textContent : ''),
        orig.InspectDate || getDefaultInspectDateForMonth(state.selectedMonth)
      );
      const verDateIso = parseThaiSlashDateToIso(sigVerDateEl ? sigVerDateEl.textContent : '', orig.VerifiedDate || '');
      const appDateIso = parseThaiSlashDateToIso(sigAppDateEl ? sigAppDateEl.textContent : '', orig.ApprovedDate || '');

      const checksObj = {};
      let hasAnyCheck = false;
      let hasAbnormal = false;
      CHECK_ROW_FIELD_MAP.forEach(([rowKey, fieldKey]) => {
        const val = readCheck(rowKey);
        checksObj[fieldKey] = val;
        if (val) hasAnyCheck = true;
        if (val === 'ผิดปกติ') hasAbnormal = true;
      });

      const sysPsi = getFieldText('System_pressure_psi');
      const supPsi = getFieldText('Supply_pressure_psi');
      const sprinklerRemark = getFieldText('Sprinkler_Remark');
      const faultDesc = getFieldText('Fault_Description');
      const faultLoc = getFieldText('Fault_Location');
      const faultRes = getFieldText('Fault_Resolution');

      const extraRemarks = {};
      let hasExtraRemark = false;
      ['Remark_p1_1', 'Remark_p1_2', 'Remark_p1_3', 'Remark_p1_4', 'Remark_p1_5', 'Remark_p1_6', 'Remark_p1_8', 'Remark_p1_9', 'Remark_p2_1', 'Remark_p2_2', 'Remark_p2_3', 'Remark_p2_4', 'Remark_p2_5', 'Remark_p2_6', 'Remark_p2_7'].forEach((rk) => {
        const v = getFieldText(rk);
        extraRemarks[rk] = v;
        if (v) hasExtraRemark = true;
      });

      const inspSig = activeSignatures.inspection || String(orig.InspectionSignature || '').trim();
      const verSig = activeSignatures.verify || String(orig.VerifySignature || '').trim();
      const appSig = activeSignatures.approval || String(orig.ApprovalSignature || '').trim();
      const hasAnySig = Boolean(inspSig || verSig || appSig);

      const hasAnyFilled = Boolean(
        hasAnyCheck ||
        sysPsi ||
        supPsi ||
        sprinklerRemark ||
        faultDesc ||
        faultLoc ||
        faultRes ||
        hasExtraRemark ||
        selectedCycle ||
        inspDateRaw ||
        hasAnySig
      );

      // On multi-page blank forms, skip completely untouched pages so we don't save empty rows
      if (!isExistingReal && pageEls.length > 1 && !hasAnyFilled) {
        continue;
      }

      const payload = {
        ...orig,
        Title: orig.Title || `DV-${String(idx + 1).padStart(3, '0')}`,
        Location: locVal,
        InspectDate: inspDateIso,
        InspectionCycle: selectedCycle || orig.InspectionCycle || 'รายปี',
        System_pressure_psi: sysPsi,
        Supply_pressure_psi: supPsi,
        ...checksObj,
        Sprinkler_Remark: sprinklerRemark,
        Fault_Description: faultDesc,
        Fault_Location: faultLoc,
        Fault_Resolution: faultRes,
        ...extraRemarks,
        Status: hasAbnormal ? 'ผิดปกติ' : (orig.Status && orig.Status !== 'ผิดปกติ' ? orig.Status : 'ปกติ'),
        InspectorName: cleanEditableVal(inspNameEl ? inspNameEl.textContent : '') || orig.InspectorName || '',
        VerifierName: cleanEditableVal(verNameEl ? verNameEl.textContent : '') || orig.VerifierName || '',
        VerifiedDate: verDateIso,
        ApproverName: cleanEditableVal(appNameEl ? appNameEl.textContent : '') || orig.ApproverName || '',
        ApprovedDate: appDateIso,
        InspectionSignature: inspSig,
        VerifySignature: verSig,
        ApprovalSignature: appSig
      };
      delete payload.master;
      delete payload._bundled;
      delete payload._simulated;

      if (isExistingReal) {
        const updated = await updateRecord(cat.sheetName, orig.ID, payload);
        list[idx] = { ...payload, ...updated, ID: orig.ID };
      } else {
        const created = await createRecord(cat.sheetName, payload);
        list[idx] = { ...payload, ...created };
      }
      savedCount += 1;
    }

    if (savedCount === 0) {
      showToast('ยังไม่ได้กรอกข้อมูลหรือเซ็นชื่อในแบบฟอร์ม', 'info');
      return false;
    }

    const freshRows = await listRecords(cat.sheetName, true);
    state.records = freshRows;
    state.allRecordsBySheet[cat.sheetName] = freshRows;
    showToast(`บันทึกข้อมูลและลายเซ็นเรียบร้อยแล้ว (${savedCount} รายการ)`, 'success');
    return true;
  };

  const docTitle = isBlank
    ? `แบบฟอร์มบันทึกการทดสอบระบบดับเพลิง Deluge Valve (${list.length} รายการ)`
    : list.length === 1
      ? `Deluge Valve - ${list[0].Location || list[0].Title || ''} (${list[0].InspectDate || ''})`
      : `บันทึกการทดสอบระบบดับเพลิง Deluge Valve (${list.length} รายการ)`;

  openPrintableHtml(docTitle, bodyHtml, true, extraHead, onMountDeluge, true, {
    onSave: onSaveDeluge,
    onCloseAfterSave: () => {
      handleRoute();
    }
  });
}

function printSingleRecordPdf(cat, record) {
  if (cat.id === 'deluge_valve') {
    printDelugeValvePdf(cat, [record]);
    return;
  }

  let currentRec = { ...record };
  const SIG_PREFIX = 'em_equip_report_sig_v1_';
  const SIG_FIELD_MAP = {
    inspection: 'InspectionSignature',
    verify: 'VerifySignature',
    approval: 'ApprovalSignature'
  };
  const activeSignatures = {
    inspection: String(currentRec.InspectionSignature || '').trim(),
    verify: String(currentRec.VerifySignature || '').trim(),
    approval: String(currentRec.ApprovalSignature || '').trim()
  };

  const singleSigStyles = `
    <style>
      .sr-check-cell { cursor: pointer; user-select: none; transition: background 0.12s; }
      .sr-check-cell:hover { background: #eff6ff; }
      .sr-inline-val {
        display: inline-block;
        min-width: 34px;
        text-align: center;
        border-bottom: 1px dotted #1f2937;
        color: #1d4ed8;
        font-weight: 700;
        padding: 0 2px;
      }
      .sr-sig-slot {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 110px;
        height: 30px;
        border-bottom: 1px dotted #1f2937;
        vertical-align: middle;
        cursor: pointer;
        margin-left: 6px;
        transition: background 0.15s;
      }
      .sr-sig-slot:hover { background: #ecfdf5; }
      .sr-sig-slot img { max-height: 28px; max-width: 130px; object-fit: contain; display: block; }
      .sig-placeholder { font-size: 10px; color: #94a3b8; font-style: italic; }
      .sr-sig-grid {
        width: 100%;
        border-collapse: collapse;
        margin-top: 12px;
        font-size: 11.5px;
      }
      .sr-sig-grid th { background: #f8fafc; text-align: center; font-weight: 700; width: 33.33%; }
      .sr-sig-grid td { vertical-align: top; padding: 6px 8px; }
      .sr-sig-row { display: flex; align-items: flex-end; gap: 5px; margin-bottom: 5px; }
      .sr-sig-row:last-child { margin-bottom: 0; }
      .sr-sig-lbl { font-weight: 600; white-space: nowrap; }
      .sr-sig-inp {
        flex: 1;
        min-width: 0;
        min-height: 16px;
        border-bottom: 1px dotted #1f2937;
        text-align: center;
        color: #1d4ed8;
        font-weight: 600;
        padding: 0 3px;
      }
      .sr-sig-row .sr-sig-slot { flex: 1; margin-left: 0; min-width: 0; }
      .sig-modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.55);
        display: none;
        align-items: center;
        justify-content: center;
        z-index: 9999;
      }
      .sig-modal-backdrop.open { display: flex; }
      .sig-modal {
        background: #fff;
        border-radius: 14px;
        width: 440px;
        max-width: 94vw;
        padding: 16px 18px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
      }
      .sig-modal h3 { margin: 0 0 8px; font-size: 16px; }
      .sig-canvas {
        width: 100%;
        height: 160px;
        border: 1.5px dashed #94a3b8;
        border-radius: 10px;
        background: #ffffff;
        touch-action: none;
        cursor: crosshair;
      }
      .sig-modal-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
      }
      .sig-btn {
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #0f172a;
        border-radius: 999px;
        padding: 6px 13px;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .sig-btn.primary { background: #159862; border-color: #159862; color: #fff; }
      @media print {
        .sig-placeholder { display: none !important; }
        .sr-sig-slot:hover, .sr-check-cell:hover { background: transparent !important; }
        .sig-modal-backdrop { display: none !important; }
      }
    </style>
  `;

  const sigModalHtml = `
    <div class="sig-modal-backdrop no-print" id="sig-modal-backdrop">
      <div class="sig-modal">
        <h3 id="sig-modal-title">✍️ ใส่ลายเซ็น</h3>
        <div style="font-size:12px;color:#475569;margin-bottom:8px;">เซ็นชื่อหรืออัปโหลดรูปลายเซ็น แล้วกดปุ่ม "💾 บันทึก" ด้านบนเพื่อบันทึกลงระบบ</div>
        <canvas class="sig-canvas" id="sig-canvas" width="400" height="160"></canvas>
        <div class="sig-modal-actions">
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="sig-btn" id="sig-clear-btn">ล้าง</button>
            <label class="sig-btn" style="margin:0;">
              📁 อัปโหลดรูป
              <input type="file" id="sig-file-input" accept="image/*" style="display:none;" />
            </label>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="sig-btn" id="sig-remove-btn">ลบลายเซ็น</button>
            <button type="button" class="sig-btn" id="sig-cancel-btn">ยกเลิก</button>
            <button type="button" class="sig-btn primary" id="sig-save-btn">ใช้ลายเซ็นนี้</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const mountSingleSigPad = (overlay) => {
    const LABELS = { inspection: 'Inspection (ผู้ตรวจสอบ)', verify: 'Verify (ผู้ทวนสอบ)', approval: 'Approval (ผู้รับรอง/อนุมัติ)' };
    let activeRole = null;
    const backdrop = overlay.querySelector('#sig-modal-backdrop');
    const titleEl = overlay.querySelector('#sig-modal-title');
    const canvas = overlay.querySelector('#sig-canvas');
    const ctx = canvas.getContext('2d');
    let drawing = false;
    let hasDrawn = false;

    const renderSlots = (role) => {
      const saved = activeSignatures[role] || '';
      overlay.querySelectorAll(`[data-sig-slot="${role}"]`).forEach((slot) => {
        if (saved) {
          slot.innerHTML = buildPhotoImgTag(saved, 'Signature');
        } else {
          slot.innerHTML = '<span class="sig-placeholder">แตะเพื่อเซ็นชื่อ</span>';
        }
      });
    };

    ['inspection', 'verify', 'approval'].forEach((role) => {
      renderSlots(role);
      overlay.querySelectorAll(`[data-sig-slot="${role}"]`).forEach((slot) => {
        slot.addEventListener('click', () => {
          activeRole = role;
          titleEl.textContent = `✍️ ใส่ลายเซ็น — ${LABELS[role] || role}`;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          hasDrawn = false;
          backdrop.classList.add('open');
        });
      });
    });

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      const pt = e.touches && e.touches[0] ? e.touches[0] : e;
      return {
        x: (pt.clientX - r.left) * (canvas.width / r.width),
        y: (pt.clientY - r.top) * (canvas.height / r.height)
      };
    };
    const startDraw = (e) => {
      drawing = true;
      hasDrawn = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1e3a8a';
      if (e.cancelable) e.preventDefault();
    };
    const moveDraw = (e) => {
      if (!drawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      if (e.cancelable) e.preventDefault();
    };
    const endDraw = () => { drawing = false; };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    window.addEventListener('mouseup', endDraw);
    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    window.addEventListener('touchend', endDraw);

    overlay.querySelector('#sig-clear-btn').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasDrawn = false;
    });
    overlay.querySelector('#sig-cancel-btn').addEventListener('click', () => {
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-remove-btn').addEventListener('click', () => {
      if (!activeRole) return;
      activeSignatures[activeRole] = '';
      renderSlots(activeRole);
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-save-btn').addEventListener('click', () => {
      if (!activeRole) return;
      if (hasDrawn) {
        const dataUrl = compactSignatureDataUrl(canvas, 300, 120) || canvas.toDataURL('image/png');
        activeSignatures[activeRole] = dataUrl;
        try { localStorage.setItem(SIG_PREFIX + activeRole, dataUrl); } catch (e) {}
        renderSlots(activeRole);
      }
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-file-input').addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f || !activeRole) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const compact = compactSignatureDataUrl(img, 300, 120) || reader.result;
          activeSignatures[activeRole] = compact;
          try { localStorage.setItem(SIG_PREFIX + activeRole, compact); } catch (e) {}
          renderSlots(activeRole);
          backdrop.classList.remove('open');
        };
        img.onerror = () => {
          activeSignatures[activeRole] = reader.result;
          renderSlots(activeRole);
          backdrop.classList.remove('open');
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
      ev.target.value = '';
    });
  };

  const cleanSrVal = (raw) => {
    const s = String(raw || '').replace(/\u00a0/g, ' ').trim();
    return s === '-' || /^\.{3,}$/.test(s) ? '' : s;
  };

  if (cat.id === 'fire_pump') {
    const latestIdxFp = buildEquipmentLatestIndex(cat, state.allRecordsBySheet[cat.sheetName] || state.records || [currentRec]);
    const isLatestFp = latestIdxFp.isLatest(currentRec);
    const fpPhotos = cat.fields.filter((f) => f.type === 'photo' && String(currentRec[f.key] || '').trim());
    const markPass = (k) => (String(currentRec[k] || '').trim() === 'ผ่าน' ? '<span class="check-mark">✓</span>' : '');
    const markFail = (k) => (String(currentRec[k] || '').trim() === 'ไม่ผ่าน' ? '<span class="fail-mark">✗</span>' : '');
    const ed = (k, fallback = '........') =>
      `<span class="sr-inline-val" contenteditable="true" data-sr-field="${escapeHtml(k)}">${escapeHtml(currentRec[k] || fallback)}</span>`;
    const fpCheckRow = (key) =>
      `<td class="center sr-check-cell" data-sr-pf-key="${escapeHtml(key)}" data-sr-pf-col="pass" title="คลิกเพื่อติ๊ก ✓ / ยกเลิก">${markPass(key)}</td>` +
      `<td class="center sr-check-cell" data-sr-pf-key="${escapeHtml(key)}" data-sr-pf-col="fail" title="คลิกเพื่อติ๊ก ✗ / ยกเลิก">${markFail(key)}</td>`;

    const battNote = `แบตเตอรี่ 1: ${ed('แบตเตอรี่1_Volt')} volt &nbsp; ${ed('แบตเตอรี่1_Amp')} amp<br/>แบตเตอรี่ 2: ${ed('แบตเตอรี่2_Volt')} volt &nbsp; ${ed('แบตเตอรี่2_Amp')} amp`;
    const fuelNote = `ระดับน้ำมัน ${ed('ระดับน้ำมัน_ลิตร')} ลิตร`;
    const dieselNote = `เริ่ม ${ed('Diesel_เริ่ม_ชม')} ชม. / หยุด ${ed('Diesel_หยุด_ชม')} ชม.`;
    const jockeyNote = `เริ่ม ${ed('Jockey_เริ่ม_psi')} psi / หยุด ${ed('Jockey_หยุด_psi')} psi`;

    const bodyHtml = `
      <div class="doc-header">
        <div style="width:90px;display:flex;align-items:center;justify-content:flex-start;">
          ${getSpoonLogoHtml()}
        </div>
        <div class="doc-title">
          <h1>แบบตรวจเช็คเครื่องสูบน้ำดับเพลิง</h1>
          <h2>Fire pump inspection sheet</h2>
        </div>
        <div class="doc-meta">
          <div>หมายเลขเอกสาร : <strong>${escapeHtml(cat.docCode || 'FM-022-15')}</strong></div>
          <div>วันที่บังคับใช้ : <strong>${escapeHtml(cat.docEffectiveDate || '27/03/68')}</strong></div>
          <div>แก้ไขครั้งที่ : <strong>${escapeHtml(cat.docRevision || '02')}</strong></div>
        </div>
      </div>

      <table>
        <tr>
          <td style="width:18%;font-weight:700;background:#f8fafc;">ชื่อโรงงาน</td>
          <td style="width:32%;" contenteditable="true" data-sr-field="PlantName">${escapeHtml(currentRec.PlantName || 'KSP / KPPP')}</td>
          <td style="width:18%;font-weight:700;background:#f8fafc;">วันที่ตรวจสอบ</td>
          <td style="width:32%;" contenteditable="true" data-sr-field="InspectDate">${escapeHtml(formatThaiShortDate(currentRec.InspectDate))}</td>
        </tr>
        <tr>
          <td style="font-weight:700;background:#f8fafc;">ชื่อพื้นที่/อาคาร</td>
          <td contenteditable="true" data-sr-field="Location">${escapeHtml(currentRec.Location || 'Fire Pump')}</td>
          <td style="font-weight:700;background:#f8fafc;">หมายเลขเครื่อง</td>
          <td contenteditable="true" data-sr-field="Title"><strong>${escapeHtml(currentRec.Title || '-')}</strong></td>
        </tr>
      </table>

      <table>
        <thead>
          <tr>
            <th style="width:52%;">รายการ</th>
            <th style="width:9%;">ผ่าน</th>
            <th style="width:9%;">ไม่ผ่าน</th>
            <th style="width:30%;">หมายเหตุ</th>
          </tr>
        </thead>
        <tbody>
          <tr class="sec-row"><td colspan="4">การตรวจสอบ (ทุกสัปดาห์)</td></tr>
          <tr><td>1. สภาพเครื่องสูบน้ำดับเพลิง</td>${fpCheckRow('สภาพเครื่องสูบน้ำดับเพลิง')}<td contenteditable="true" data-sr-field="Remark_fp_1">${escapeHtml(currentRec.Remark_fp_1 || '')}</td></tr>
          <tr><td>2. สภาพระบบท่อและอุปกรณ์ยึดท่อ</td>${fpCheckRow('สภาพระบบท่อและอุปกรณ์ยึดท่อ')}<td contenteditable="true" data-sr-field="Remark_fp_2">${escapeHtml(currentRec.Remark_fp_2 || '')}</td></tr>
          <tr><td>3. สภาพห้องและการระบายอากาศภายในห้อง</td>${fpCheckRow('สภาพห้องและการระบายอากาศภายในห้อง')}<td contenteditable="true" data-sr-field="Remark_fp_3">${escapeHtml(currentRec.Remark_fp_3 || '')}</td></tr>
          <tr><td>4. ระดับความดันของแบตเตอรี่</td>${fpCheckRow('ระดับความดันของแบตเตอรี่')}<td style="font-size:12px;">${battNote}</td></tr>
          <tr><td>5. ระดับน้ำกลั่นในช่องแบตเตอรี่</td>${fpCheckRow('ระดับน้ำกลั่นในช่องแบตเตอรี่')}<td contenteditable="true" data-sr-field="Remark_fp_5">${escapeHtml(currentRec.Remark_fp_5 || '')}</td></tr>
          <tr><td>6. ระดับน้ำหล่อเย็น</td>${fpCheckRow('ระดับน้ำหล่อเย็น')}<td contenteditable="true" data-sr-field="Remark_fp_6">${escapeHtml(currentRec.Remark_fp_6 || '')}</td></tr>
          <tr><td>7. ระดับน้ำมันหล่อลื่น</td>${fpCheckRow('ระดับน้ำมันหล่อลื่น')}<td contenteditable="true" data-sr-field="Remark_fp_7">${escapeHtml(currentRec.Remark_fp_7 || '')}</td></tr>
          <tr><td>8. ระดับน้ำมันเชื้อเพลิง (กรณีเครื่องยนต์ดีเซล)</td>${fpCheckRow('ระดับน้ำมันเชื้อเพลิง')}<td style="font-size:12px;">${fuelNote}</td></tr>
          <tr><td>9. สภาพการอุดตันของตัวกรอง (strainer) ระบบน้ำหล่อเย็น</td>${fpCheckRow('สภาพการอุดตันของตัวกรอง_strainer')}<td contenteditable="true" data-sr-field="Remark_fp_9">${escapeHtml(currentRec.Remark_fp_9 || '')}</td></tr>

          <tr class="sec-row"><td colspan="4">การทดสอบ (ทุกสัปดาห์)</td></tr>
          <tr><td>1. การทำงานของเครื่องสูบน้ำดับเพลิงแบบเครื่องยนต์ดีเซล (30 นาที)</td>${fpCheckRow('ทดสอบเครื่องยนต์ดีเซล_30นาที')}<td contenteditable="true" data-sr-field="Remark_fp_t1">${escapeHtml(currentRec.Remark_fp_t1 || '')}</td></tr>
          <tr><td>2. จำนวนชั่วโมงการทำงานของ Diesel pump</td>${fpCheckRow('จำนวนชั่วโมง_Diesel_pump')}<td style="font-size:12px;">${dieselNote}</td></tr>
          <tr><td>3. การทำงานของ Jockey pump</td>${fpCheckRow('การทำงาน_Jockey_pump')}<td style="font-size:12px;">${jockeyNote}</td></tr>

          <tr class="sec-row"><td colspan="4">การตรวจสอบ (ทุกเดือน)</td></tr>
          <tr><td>1. ระดับน้ำในถังน้ำดับเพลิง/บ่อน้ำดับเพลิง</td>${fpCheckRow('ระดับน้ำในถังน้ำดับเพลิง_ทุกเดือน')}<td contenteditable="true" data-sr-field="Remark_fp_m1">${escapeHtml(currentRec.Remark_fp_m1 || '')}</td></tr>

          <tr class="sec-row"><td colspan="4">การตรวจสอบ (ทุก 6 เดือน)</td></tr>
          <tr><td>1. สภาพถังน้ำดับเพลิง/บ่อน้ำดับเพลิง</td>${fpCheckRow('สภาพถังน้ำดับเพลิง_ทุก6เดือน')}<td contenteditable="true" data-sr-field="Remark_fp_6m">${escapeHtml(currentRec.Remark_fp_6m || '')}</td></tr>

          <tr class="sec-row"><td colspan="4">การบำรุงรักษา (ทุก 1 ปี)</td></tr>
          <tr><td>1. เปลี่ยนถ่ายน้ำมันเครื่องยนต์ (กรณีเครื่องยนต์ดีเซล)</td>${fpCheckRow('เปลี่ยนถ่ายน้ำมันเครื่อง_ทุก1ปี')}<td contenteditable="true" data-sr-field="Remark_fp_1y">${escapeHtml(currentRec.Remark_fp_1y || '')}</td></tr>
        </tbody>
      </table>

      <div class="remark-box">
        <strong>ข้อเสนอแนะเพิ่มเติม:</strong><br/>
        <div contenteditable="true" data-sr-field="Remark" style="min-height:24px;">${escapeHtml(currentRec.Remark || '')}</div>
      </div>

      <table class="sign-table">
        <tr>
          <td style="width:42%;"><strong>ผู้ตรวจสอบ :</strong> <span class="sr-sig-inp" style="display:inline-block;min-width:120px;" contenteditable="true" data-sr-field="InspectorName">${escapeHtml(currentRec.InspectorName || '')}</span></td>
          <td style="width:33%;"><strong>ลายเซ็น :</strong> <span class="sr-sig-slot" data-sig-slot="inspection" title="คลิกเพื่อเซ็นชื่อ"></span></td>
          <td style="width:25%;"><strong>วันที่ :</strong> <span class="sr-sig-inp" style="display:inline-block;min-width:75px;" contenteditable="true" data-sr-field="InspectDateSig">${escapeHtml(formatThaiShortDate(currentRec.InspectDate))}</span></td>
        </tr>
        <tr>
          <td><strong>ผู้รับรองการตรวจ :</strong> <span class="sr-sig-inp" style="display:inline-block;min-width:120px;" contenteditable="true" data-sr-field="ApproverName">${escapeHtml(currentRec.ApproverName || '')}</span></td>
          <td><strong>ลายเซ็น :</strong> <span class="sr-sig-slot" data-sig-slot="approval" title="คลิกเพื่อเซ็นชื่อ"></span></td>
          <td><strong>วันที่ :</strong> <span class="sr-sig-inp" style="display:inline-block;min-width:75px;" contenteditable="true" data-sr-field="ApprovedDate">${escapeHtml(currentRec.ApprovedDate ? formatThaiShortDate(currentRec.ApprovedDate) : '')}</span></td>
        </tr>
      </table>

      ${
        fpPhotos.length
          ? isLatestFp
            ? `<div style="margin-top:12px;display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
                ${fpPhotos
                  .map(
                    (f) => `
                  <div style="text-align:center;">
                    <div style="font-weight:700;font-size:11.5px;margin-bottom:4px;${f.key === 'PhotoAfterRepair' ? 'color:#0b5d3b;' : ''}">${escapeHtml(f.label)}</div>
                    ${buildPhotoImgTag(currentRec[f.key], f.label, 'style="max-width:220px;max-height:155px;border:1px solid #cbd5e1;border-radius:6px;"')}
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="remark-box" style="margin-top:10px;min-height:auto;">
                <strong>ลิงก์รูปถ่ายย้อนหลัง (${fpPhotos.length} รูป):</strong><br/>
                ${fpPhotos
                  .map((f) => {
                    const u = getPhotoViewLinkUrl(currentRec[f.key]);
                    return `<div>${escapeHtml(f.label)}: ${escapeHtml(u || 'แนบไว้ในระบบ')}</div>`;
                  })
                  .join('')}
              </div>`
          : ''
      }
      ${sigModalHtml}
    `;

    const onMountFp = (overlay) => {
      mountSingleSigPad(overlay);
      overlay.querySelectorAll('[data-sr-pf-key][data-sr-pf-col]').forEach((cell) => {
        cell.addEventListener('click', () => {
          const k = cell.getAttribute('data-sr-pf-key');
          const col = cell.getAttribute('data-sr-pf-col');
          const isSet = cell.textContent.trim().length > 0;
          overlay.querySelectorAll(`[data-sr-pf-key="${CSS.escape(k)}"]`).forEach((c) => { c.innerHTML = ''; });
          if (!isSet) {
            cell.innerHTML = col === 'pass' ? '<span class="check-mark">✓</span>' : '<span class="fail-mark">✗</span>';
          }
        });
      });
    };

    const onSaveFp = async (overlay) => {
      const payload = { ...currentRec };
      overlay.querySelectorAll('[data-sr-field]').forEach((el) => {
        const k = el.getAttribute('data-sr-field');
        const val = cleanSrVal(el.textContent);
        if (k === 'InspectDate' || k === 'InspectDateSig') {
          if (val) payload.InspectDate = parseThaiSlashDateToIso(val, payload.InspectDate || getTodayIso());
        } else if (k === 'ApprovedDate') {
          payload.ApprovedDate = val ? parseThaiSlashDateToIso(val, payload.ApprovedDate || '') : '';
        } else {
          payload[k] = val;
        }
      });

      let hasFail = false;
      const seenPf = new Set();
      overlay.querySelectorAll('[data-sr-pf-key]').forEach((el) => {
        const k = el.getAttribute('data-sr-pf-key');
        if (seenPf.has(k)) return;
        seenPf.add(k);
        const passEl = overlay.querySelector(`[data-sr-pf-key="${CSS.escape(k)}"][data-sr-pf-col="pass"]`);
        const failEl = overlay.querySelector(`[data-sr-pf-key="${CSS.escape(k)}"][data-sr-pf-col="fail"]`);
        if (passEl && passEl.textContent.trim()) {
          payload[k] = 'ผ่าน';
        } else if (failEl && failEl.textContent.trim()) {
          payload[k] = 'ไม่ผ่าน';
          hasFail = true;
        } else {
          payload[k] = '';
        }
      });
      if (hasFail) payload.Status = 'ผิดปกติ';
      payload.InspectionSignature = activeSignatures.inspection || '';
      payload.ApprovalSignature = activeSignatures.approval || '';
      delete payload._simulated;
      delete payload._bundled;

      const isReal = Boolean(currentRec.ID && !currentRec._simulated && !currentRec._bundled);
      if (isReal) {
        const updated = await updateRecord(cat.sheetName, currentRec.ID, payload);
        currentRec = { ...payload, ...updated, ID: currentRec.ID };
      } else {
        const created = await createRecord(cat.sheetName, payload);
        currentRec = { ...payload, ...created };
      }
      const freshRows = await listRecords(cat.sheetName, true);
      state.records = freshRows;
      state.allRecordsBySheet[cat.sheetName] = freshRows;
      showToast('บันทึกข้อมูลและลายเซ็น Fire Pump เรียบร้อยแล้ว', 'success');
      return true;
    };

    openPrintableHtml(
      `FM-022-15 Fire Pump - ${currentRec.Title || ''} (${currentRec.InspectDate || ''})`,
      bodyHtml,
      false,
      singleSigStyles,
      onMountFp,
      false,
      { onSave: onSaveFp, onCloseAfterSave: () => handleRoute() }
    );
    return;
  }

  // Generic A4 PDF / Print sheet for all other 11 categories (editable + signature pads + Save)
  const fieldRows = cat.fields
    .filter((f) => f.type !== 'photo')
    .map((f) => {
      if (f.type === 'section') {
        return `<tr class="sec-row"><td colspan="2">${escapeHtml(f.label)}</td></tr>`;
      }
      const rawVal = currentRec[f.key] || '';
      if (f.type === 'check' || f.type === 'passfail' || f.type === 'status') {
        return `
          <tr>
            <td style="width:42%;font-weight:600;background:#f8fafc;">${escapeHtml(f.label)}</td>
            <td class="sr-check-cell" data-sr-cycle-key="${escapeHtml(f.key)}" data-sr-cycle-type="${escapeHtml(f.type)}" title="คลิกเพื่อเปลี่ยนสถานะ">${escapeHtml(rawVal || '-')}</td>
          </tr>
        `;
      }
      const displayVal = f.type === 'date' && rawVal ? formatThaiSlashDate(rawVal) : rawVal;
      return `
        <tr>
          <td style="width:42%;font-weight:600;background:#f8fafc;">${escapeHtml(f.label)}</td>
          <td contenteditable="true" data-sr-field="${escapeHtml(f.key)}" data-sr-type="${escapeHtml(f.type || 'text')}">${escapeHtml(displayVal || '')}</td>
        </tr>
      `;
    })
    .join('');

  const latestIdxGen = buildEquipmentLatestIndex(cat, state.allRecordsBySheet[cat.sheetName] || state.records || [currentRec]);
  const isLatestGen = latestIdxGen.isLatest(currentRec);
  const photoHtml = cat.fields
    .filter((f) => f.type === 'photo' && currentRec[f.key])
    .map((f) => {
      if (isLatestGen) {
        return `
          <div style="display:inline-block;margin:6px;text-align:center;">
            ${buildPhotoImgTag(currentRec[f.key], f.label, 'style="max-width:240px;max-height:180px;border:1px solid #cbd5e1;border-radius:6px;"')}
            <div style="font-size:11px;color:#475569;">${escapeHtml(f.label)}</div>
          </div>
        `;
      }
      const viewUrl = getPhotoViewLinkUrl(currentRec[f.key]);
      return `
        <div style="text-align:left;font-size:12px;margin:4px 0;">
          <strong>${escapeHtml(f.label)} (ย้อนหลัง):</strong>
          ${viewUrl ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(viewUrl)}</a>` : 'แนบไว้ในระบบ'}
        </div>
      `;
    })
    .join('');

  const docMetaHtml = cat.docCode
    ? `
      <div class="doc-meta">
        <div>หมายเลขเอกสาร : <strong>${escapeHtml(cat.docCode)}</strong></div>
        ${cat.docEffectiveDate ? `<div>วันที่บังคับใช้ : <strong>${escapeHtml(cat.docEffectiveDate)}</strong></div>` : ''}
        ${cat.docRevision ? `<div>แก้ไขครั้งที่ : <strong>${escapeHtml(cat.docRevision)}</strong></div>` : ''}
      </div>
    `
    : '';

  const bodyHtml = `
    <div class="doc-header">
      <div style="width:64px;display:flex;align-items:center;justify-content:flex-start;">
        ${getSpoonLogoHtml()}
      </div>
      <div class="doc-title">
        <h1>ใบรายงานการตรวจสอบอุปกรณ์ฉุกเฉิน — ${escapeHtml(cat.shortName)}</h1>
        <h2>${escapeHtml(cat.thaiName)} (${escapeHtml(APP_META.organization)})</h2>
      </div>
      ${docMetaHtml}
    </div>
    <table>
      <tbody>${fieldRows}</tbody>
    </table>
    ${photoHtml ? `<div style="margin-top:12px;text-align:center;">${photoHtml}</div>` : ''}
    <table class="sr-sig-grid">
      <thead>
        <tr>
          <th>Inspection (ผู้ตรวจสอบ)</th>
          <th>Verify (ผู้ทวนสอบ)</th>
          <th>Approval (ผู้อนุมัติ)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <div class="sr-sig-row"><span class="sr-sig-lbl">ชื่อ:</span><span class="sr-sig-inp" contenteditable="true" data-sr-sig-field="InspectorName">${escapeHtml(currentRec.InspectorName || '')}</span></div>
            <div class="sr-sig-row"><span class="sr-sig-lbl">ลายเซ็น:</span><div class="sr-sig-slot" data-sig-slot="inspection" title="คลิกเพื่อเซ็นชื่อ"></div></div>
            <div class="sr-sig-row"><span class="sr-sig-lbl">วันที่:</span><span class="sr-sig-inp" contenteditable="true" data-sr-sig-field="InspectDate">${escapeHtml(formatThaiSlashDate(currentRec.InspectDate))}</span></div>
          </td>
          <td>
            <div class="sr-sig-row"><span class="sr-sig-lbl">ชื่อ:</span><span class="sr-sig-inp" contenteditable="true" data-sr-sig-field="VerifierName">${escapeHtml(currentRec.VerifierName || '')}</span></div>
            <div class="sr-sig-row"><span class="sr-sig-lbl">ลายเซ็น:</span><div class="sr-sig-slot" data-sig-slot="verify" title="คลิกเพื่อเซ็นชื่อ"></div></div>
            <div class="sr-sig-row"><span class="sr-sig-lbl">วันที่:</span><span class="sr-sig-inp" contenteditable="true" data-sr-sig-field="VerifiedDate">${escapeHtml(currentRec.VerifiedDate ? formatThaiSlashDate(currentRec.VerifiedDate) : '')}</span></div>
          </td>
          <td>
            <div class="sr-sig-row"><span class="sr-sig-lbl">ชื่อ:</span><span class="sr-sig-inp" contenteditable="true" data-sr-sig-field="ApproverName">${escapeHtml(currentRec.ApproverName || '')}</span></div>
            <div class="sr-sig-row"><span class="sr-sig-lbl">ลายเซ็น:</span><div class="sr-sig-slot" data-sig-slot="approval" title="คลิกเพื่อเซ็นชื่อ"></div></div>
            <div class="sr-sig-row"><span class="sr-sig-lbl">วันที่:</span><span class="sr-sig-inp" contenteditable="true" data-sr-sig-field="ApprovedDate">${escapeHtml(currentRec.ApprovedDate ? formatThaiSlashDate(currentRec.ApprovedDate) : '')}</span></div>
          </td>
        </tr>
      </tbody>
    </table>
    ${sigModalHtml}
  `;

  const onMountGen = (overlay) => {
    mountSingleSigPad(overlay);
    overlay.querySelectorAll('[data-sr-cycle-key]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const type = cell.getAttribute('data-sr-cycle-type');
        const opts = type === 'passfail' ? PASS_FAIL_CHOICES : type === 'status' ? STATUS_CHOICES : CHECK_CHOICES;
        const cur = cell.textContent.trim();
        const curIdx = opts.indexOf(cur);
        const next = opts[(curIdx + 1) % opts.length];
        cell.textContent = next;
      });
    });
  };

  const onSaveGen = async (overlay) => {
    const payload = { ...currentRec };
    overlay.querySelectorAll('[data-sr-field]').forEach((el) => {
      const k = el.getAttribute('data-sr-field');
      const ftype = el.getAttribute('data-sr-type');
      const val = cleanSrVal(el.textContent);
      if (ftype === 'date') {
        payload[k] = val ? parseThaiSlashDateToIso(val, payload[k] || '') : '';
      } else {
        payload[k] = val;
      }
    });
    overlay.querySelectorAll('[data-sr-cycle-key]').forEach((el) => {
      const k = el.getAttribute('data-sr-cycle-key');
      const val = cleanSrVal(el.textContent);
      payload[k] = val;
    });
    overlay.querySelectorAll('[data-sr-sig-field]').forEach((el) => {
      const k = el.getAttribute('data-sr-sig-field');
      const val = cleanSrVal(el.textContent);
      if (k === 'InspectDate' || k === 'VerifiedDate' || k === 'ApprovedDate') {
        if (val) payload[k] = parseThaiSlashDateToIso(val, payload[k] || '');
        else if (k !== 'InspectDate') payload[k] = '';
      } else if (val || k !== 'InspectorName') {
        payload[k] = val;
      }
    });
    payload.InspectionSignature = activeSignatures.inspection || '';
    payload.VerifySignature = activeSignatures.verify || '';
    payload.ApprovalSignature = activeSignatures.approval || '';
    delete payload._simulated;
    delete payload._bundled;

    const isReal = Boolean(currentRec.ID && !currentRec._simulated && !currentRec._bundled);
    if (isReal) {
      const updated = await updateRecord(cat.sheetName, currentRec.ID, payload);
      currentRec = { ...payload, ...updated, ID: currentRec.ID };
    } else {
      const created = await createRecord(cat.sheetName, payload);
      currentRec = { ...payload, ...created };
    }
    const freshRows = await listRecords(cat.sheetName, true);
    state.records = freshRows;
    state.allRecordsBySheet[cat.sheetName] = freshRows;
    showToast('บันทึกข้อมูลและลายเซ็นเรียบร้อยแล้ว', 'success');
    return true;
  };

  openPrintableHtml(
    `${cat.shortName} - ${currentRec.Title || ''}`,
    bodyHtml,
    false,
    singleSigStyles,
    onMountGen,
    false,
    { onSave: onSaveGen, onCloseAfterSave: () => handleRoute() }
  );
}

function printCategoryListPdf(cat, rows, subtitleText, opts = {}) {
  const safeRows = (rows || []).map((r) => (r ? { ...r } : {}));
  const isUnchecked = Boolean(opts.isUnchecked);
  const selectedMonth = opts.selectedMonth || state.selectedMonth || getTodayStr().slice(0, 7);
  const ymParts = String(selectedMonth).split('-');
  const yearStr = ymParts[0] || String(new Date().getFullYear());
  const monthIdx = Math.max(0, Math.min(11, (parseInt(ymParts[1], 10) || 1) - 1));
  const monthEn = EN_MONTH_NAMES[monthIdx] || '';

  const plantShort =
    opts.plantShort ||
    (state.plantFilter === 'KSP' ? 'KSP' : state.plantFilter === 'KPPP' ? 'KPPP' : 'KSP / KPPP');

  const reportMetaKey = `em_equip_report_meta_v1_${cat.id}_${selectedMonth}_${plantShort}`;
  let savedLocalMeta = {};
  try { savedLocalMeta = JSON.parse(localStorage.getItem(reportMetaKey) || '{}') || {}; } catch {}

  const anchorRealRow = !isUnchecked ? safeRows.find((r) => r && r.ID && !r._simulated && !r._bundled) : null;
  const firstInspectDate =
    (safeRows.find((r) => r && r.InspectDate) || {}).InspectDate ||
    `${selectedMonth}-28`;
  const inspectDateDash = savedLocalMeta.inspectDate || formatEnReportDate(firstInspectDate, 0, '-');
  const checkedDateSpace = (anchorRealRow && anchorRealRow.ReportInspectDate) || savedLocalMeta.date_inspection || formatEnReportDate(firstInspectDate, 0, ' ');
  const verifiedDateSpace = (anchorRealRow && anchorRealRow.VerifiedDate) || savedLocalMeta.date_verify || checkedDateSpace;
  const approvedDateSpace = (anchorRealRow && anchorRealRow.ApprovedDate) || savedLocalMeta.date_approval || formatEnReportDate(firstInspectDate, 1, ' ');

  const detectedInspector =
    (anchorRealRow && anchorRealRow.InspectorName) ||
    savedLocalMeta.signer_inspection ||
    (safeRows.find((r) => r && r.InspectorName) || {}).InspectorName ||
    (cat.id === 'fire_pump' ? 'กานต์เทพ' : 'นาย อภิสิทธิ์ เลิศศิริ');
  const detectedVerifier = (anchorRealRow && anchorRealRow.VerifierName) || savedLocalMeta.signer_verify || 'นาย อิทธิวัฒน์ สามแท่น';
  const detectedApprover = (anchorRealRow && anchorRealRow.ApproverName) || savedLocalMeta.signer_approval || 'นาย มิตรภาพ มีคุณ';
  const detectedRecNote = (anchorRealRow && anchorRealRow.ReportRecommendations) || savedLocalMeta.recommendations || '';

  const reportTitle = cat.reportTitle || `${cat.shortName} Inspection Report`;

  const SKIP_KEYS = new Set([
    'Title', 'Location', 'GPS_location', 'InspectDate', 'InspectorName',
    'Status', 'Damaged_item_list', 'Remark', 'PlantName', 'ApproverName', 'ApprovedDate'
  ]);

  let checkCols = [];
  if (isUnchecked) {
    checkCols = (cat.fields || []).filter((f) => f.key && f.key !== 'Title' && f.key !== 'Location');
  } else {
    checkCols = (cat.fields || []).filter(
      (f) => f.key && f.type !== 'section' && f.type !== 'photo' && f.type !== 'gps' && !SKIP_KEYS.has(f.key)
    );
  }

  const formatCellSymbol = (field, rawVal) => {
    const val = String(rawVal ?? '').trim();
    if (!val) return isUnchecked ? '-' : 'NA';
    if (field.type === 'check' || field.type === 'passfail') {
      if (val === 'ปกติ' || val === 'ผ่าน') return '<span class="rpt-ok">✓</span>';
      if (val === 'ผิดปกติ' || val === 'ไม่ผ่าน') return '<span class="rpt-ng">×</span>';
      if (val === 'ไม่มี / N/A' || val.toUpperCase() === 'N/A' || val === '-') return '<span class="rpt-na">NA</span>';
    }
    return escapeHtml(val);
  };

  const formatRemarkCell = (r) => {
    const statusStr = String(r.Status || '').trim();
    const isFixed = isRecordFixed(r);
    const isIssueStatus = !isFixed && statusStr && statusStr !== 'ปกติ';
    const hasFailedCheck = !isFixed && checkCols.some((c) => {
      const v = String(r[c.key] ?? '').trim();
      return v === 'ผิดปกติ' || v === 'ไม่ผ่าน';
    });
    const isAbnormalRow = isIssueStatus || hasFailedCheck;

    const parts = [];
    const dmg = String(r.Damaged_item_list || '').trim();
    const rmk = cleanImportedRemark(r.Remark);
    if (dmg && dmg !== 'ไม่มี' && !rmk.includes(dmg)) parts.push(dmg);
    if (rmk) {
      // Keep remark if abnormal row, decommissioned note, or real custom issue (drop generic normal boilerplate)
      const isGenericNormalNote =
        !isAbnormalRow &&
        /^(ตู้ภายนอก|หัวรับน้ำดับเพลิง|ตู้เก็บชุดเก็บกู้สารเคมี|แรงดันถังปกติ|ตรวจเช็คตามแบบฟอร์ม|อุปกรณ์ครบชุด|ทดสอบเครื่องยนต์ดีเซล)/i.test(rmk);
      if (!isGenericNormalNote) {
        parts.push(rmk);
      }
    }
    const text = parts.join(' / ').trim();
    if (!text) return { html: '', isAbnormal: false };
    return { html: escapeHtml(text), isAbnormal: isAbnormalRow };
  };

  const compactClass = checkCols.length >= 9 ? 'rpt-table-xs' : checkCols.length >= 6 ? 'rpt-table-sm' : '';

  const thHtml = isUnchecked
    ? `
      <th style="width:40px;">ลำดับ</th>
      <th style="width:118px;">รหัส</th>
      <th>ตำแหน่งที่ตั้ง</th>
      ${checkCols.map((c) => `<th>${escapeHtml(c.label.replace(/\s*\([^)]*\)/g, ''))}</th>`).join('')}
    `
    : `
      <th style="width:36px;">ลำดับ</th>
      <th style="width:108px;">รหัส</th>
      <th style="min-width:165px;">ตำแหน่งที่ตั้ง</th>
      ${checkCols.map((c) => `<th>${escapeHtml(c.label.replace(/^\d+(\.\d+)?\.\s*/, '').replace(/\s*\([^)]*\)/g, ''))}</th>`).join('')}
      <th style="min-width:95px;">หมายเหตุ</th>
    `;

  const totalCols = isUnchecked ? 3 + checkCols.length : 4 + checkCols.length;

  // Paginate rows cleanly into A4 landscape pages (18 rows per page — matching official KSP PDFs)
  const ROWS_PER_PAGE = 18;
  const pageChunks = [];
  if (safeRows.length === 0) {
    pageChunks.push({ rows: [], startIdx: 0 });
  } else {
    for (let i = 0; i < safeRows.length; i += ROWS_PER_PAGE) {
      pageChunks.push({ rows: safeRows.slice(i, i + ROWS_PER_PAGE), startIdx: i });
    }
  }
  const totalPages = pageChunks.length;
  const logoHtml = getSpoonLogoHtml();

  const renderRowTr = (r, globalIdx) => {
    if (isUnchecked) {
      return `
        <tr data-row-idx="${globalIdx}">
          <td class="center">${globalIdx + 1}</td>
          <td class="rpt-code">${escapeHtml(r.Title || '-')}</td>
          <td class="rpt-loc">${escapeHtml(r.Location || '-')}</td>
          ${checkCols.map((c) => `<td class="center">${escapeHtml(r[c.key] || '-')}</td>`).join('')}
        </tr>
      `;
    }
    const rmkObj = formatRemarkCell(r);
    const rmkCls = rmkObj.isAbnormal ? 'rpt-remark rpt-remark-ng' : 'rpt-remark rpt-remark-info';
    return `
      <tr data-row-idx="${globalIdx}">
        <td class="center">${globalIdx + 1}</td>
        <td class="rpt-code">${escapeHtml(r.Title || '-')}</td>
        <td class="rpt-loc">${escapeHtml(r.Location || '-')}</td>
        ${checkCols
          .map((c) => {
            if (c.type === 'check' || c.type === 'passfail') {
              return `<td class="center rpt-check-cell" data-row-idx="${globalIdx}" data-col-key="${escapeHtml(c.key)}" data-col-type="${escapeHtml(c.type)}" title="คลิกเพื่อเปลี่ยน ✓ / × / NA">${formatCellSymbol(c, r[c.key])}</td>`;
            }
            return `<td class="center" contenteditable="true" data-row-idx="${globalIdx}" data-col-key="${escapeHtml(c.key)}">${formatCellSymbol(c, r[c.key])}</td>`;
          })
          .join('')}
        <td class="${rmkCls}" contenteditable="true" data-row-idx="${globalIdx}" data-col-key="Remark">${rmkObj.html}</td>
      </tr>
    `;
  };

  const pagesHtml = pageChunks
    .map((chunk, pIdx) => {
      const pageNum = pIdx + 1;
      const bodyRowsHtml = chunk.rows.length
        ? chunk.rows.map((r, i) => renderRowTr(r, chunk.startIdx + i)).join('')
        : `<tr><td colspan="${totalCols}" class="center">ไม่มีข้อมูล</td></tr>`;

      return `
        <section class="rpt-page">
          <div class="rpt-top">
            <div class="rpt-logo">${logoHtml}</div>
            <div class="rpt-head-main">
              <div class="rpt-title-bar">
                <span class="rpt-title-text">${escapeHtml(reportTitle)} &nbsp;&nbsp; ${escapeHtml(yearStr)}</span>
                <span class="rpt-page-num">Page ${pageNum} / ${totalPages}</span>
              </div>
              <div class="rpt-meta-row">
                <div class="rpt-meta-item">
                  <span class="rpt-meta-label">Location:</span>
                  <span class="rpt-meta-val" contenteditable="true" data-sync-field="location">${escapeHtml(plantShort)}</span>
                </div>
                <div class="rpt-meta-item" style="justify-content:center;">
                  <span class="rpt-meta-label">Monthly:</span>
                  <span class="rpt-meta-val" contenteditable="true" data-sync-field="monthly">${escapeHtml(monthEn)}</span>
                </div>
                <div class="rpt-meta-item right">
                  <span class="rpt-meta-label">Inspect Date:</span>
                  <span class="rpt-meta-val" contenteditable="true" data-sync-field="inspectDate">${escapeHtml(inspectDateDash)}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="rpt-table-wrap">
            <table class="rpt-table ${compactClass}">
              <thead><tr>${thHtml}</tr></thead>
              <tbody>${bodyRowsHtml}</tbody>
            </table>
          </div>

          <div class="rpt-page-footer">
            <div class="rpt-rec">
              <div class="rpt-rec-label">Recommendations:</div>
              <div class="rpt-rec-line" contenteditable="true" data-sync-field="recommendations">${escapeHtml(detectedRecNote)}</div>
            </div>

            <table class="rpt-sig-table">
              <thead>
                <tr>
                  <th>Inspection</th>
                  <th>Verify</th>
                  <th>Approval</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <div class="sig-row">
                      <span class="sig-lbl">Checked by:</span>
                      <span class="sig-field" contenteditable="true" data-sync-field="signer_inspection" data-signer-name="inspection">${escapeHtml(detectedInspector)}</span>
                    </div>
                    <div class="sig-row">
                      <span class="sig-lbl">Signature:</span>
                      <div class="sig-pad-slot" data-sig-slot="inspection" title="คลิกเพื่อเซ็นชื่อหรืออัปโหลดลายเซ็น (คัดลอกอัตโนมัติทุกหน้า)">
                        <span class="sig-placeholder">${pageNum === 1 ? 'คลิกเพื่อใส่ลายเซ็น (ใช้ทุกหน้า)' : 'ซิงก์จากหน้าแรกอัตโนมัติ'}</span>
                      </div>
                    </div>
                    <div class="sig-row">
                      <span class="sig-lbl">Date:</span>
                      <span class="sig-field" contenteditable="true" data-sync-field="date_inspection">${escapeHtml(checkedDateSpace)}</span>
                    </div>
                  </td>
                  <td>
                    <div class="sig-row">
                      <span class="sig-lbl">Verified by:</span>
                      <span class="sig-field" contenteditable="true" data-sync-field="signer_verify" data-signer-name="verify">${escapeHtml(detectedVerifier)}</span>
                    </div>
                    <div class="sig-row">
                      <span class="sig-lbl">Signature:</span>
                      <div class="sig-pad-slot" data-sig-slot="verify" title="คลิกเพื่อเซ็นชื่อหรืออัปโหลดลายเซ็น (คัดลอกอัตโนมัติทุกหน้า)">
                        <span class="sig-placeholder">${pageNum === 1 ? 'คลิกเพื่อใส่ลายเซ็น (ใช้ทุกหน้า)' : 'ซิงก์จากหน้าแรกอัตโนมัติ'}</span>
                      </div>
                    </div>
                    <div class="sig-row">
                      <span class="sig-lbl">Date:</span>
                      <span class="sig-field" contenteditable="true" data-sync-field="date_verify">${escapeHtml(verifiedDateSpace)}</span>
                    </div>
                  </td>
                  <td>
                    <div class="sig-row">
                      <span class="sig-lbl">Approved by:</span>
                      <span class="sig-field" contenteditable="true" data-sync-field="signer_approval" data-signer-name="approval">${escapeHtml(detectedApprover)}</span>
                    </div>
                    <div class="sig-row">
                      <span class="sig-lbl">Signature:</span>
                      <div class="sig-pad-slot" data-sig-slot="approval" title="คลิกเพื่อเซ็นชื่อหรืออัปโหลดลายเซ็น (คัดลอกอัตโนมัติทุกหน้า)">
                        <span class="sig-placeholder">${pageNum === 1 ? 'คลิกเพื่อใส่ลายเซ็น (ใช้ทุกหน้า)' : 'ซิงก์จากหน้าแรกอัตโนมัติ'}</span>
                      </div>
                    </div>
                    <div class="sig-row">
                      <span class="sig-lbl">Date:</span>
                      <span class="sig-field" contenteditable="true" data-sync-field="date_approval">${escapeHtml(approvedDateSpace)}</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      `;
    })
    .join('');

  const extraHead = `
    <style>
      .rpt-page {
        background: #ffffff;
        width: 279mm;
        min-height: 193mm;
        margin: 0 auto 16px;
        padding: 10px 14px 10px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.12);
        display: flex;
        flex-direction: column;
        page-break-after: always;
        break-after: page;
      }
      .rpt-page:last-of-type {
        margin-bottom: 0;
        page-break-after: auto;
        break-after: auto;
      }
      .rpt-top {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        margin-bottom: 4px;
      }
      .rpt-logo { flex-shrink: 0; }
      .rpt-head-main { flex: 1; }
      .rpt-title-bar {
        position: relative;
        text-align: center;
        margin: 0 0 6px;
      }
      .rpt-title-text {
        font-size: 19px;
        font-weight: 700;
        letter-spacing: 0.2px;
        color: #000;
      }
      .rpt-page-num {
        position: absolute;
        right: 0;
        top: 4px;
        font-size: 11px;
        color: #475569;
        font-weight: 600;
      }
      .rpt-meta-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        gap: 20px;
        font-size: 12.5px;
        margin-bottom: 2px;
      }
      .rpt-meta-item {
        display: flex;
        align-items: baseline;
        gap: 6px;
        flex: 1;
      }
      .rpt-meta-item.right { justify-content: flex-end; }
      .rpt-meta-label { font-weight: 700; color: #000; white-space: nowrap; }
      .rpt-meta-val {
        color: #1d6fa5;
        font-weight: 600;
        border-bottom: 1px solid #000;
        min-width: 115px;
        padding: 0 6px 1px;
        display: inline-block;
      }
      .rpt-table-wrap { flex: 1; }
      .rpt-table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 3px;
        font-size: 11px;
      }
      .rpt-table-sm { font-size: 10px; }
      .rpt-table-xs { font-size: 9px; }
      .rpt-table th, .rpt-table td {
        border: 1px solid #000;
        padding: 2.5px 5px;
        line-height: 1.22;
      }
      .rpt-table th {
        background: #ffffff;
        color: #000;
        font-weight: 700;
        text-align: center;
        border-top: 1.6px solid #000;
        border-bottom: 1.4px solid #000;
      }
      .rpt-code { white-space: nowrap; font-weight: 600; }
      .rpt-loc { text-align: left; }
      .rpt-remark { text-align: left; font-weight: 600; }
      .rpt-remark-ng { color: #b91c1c; }
      .rpt-remark-info { color: #334155; font-weight: 400; }
      .rpt-ok { font-size: 12.5px; font-weight: 700; color: #111827; }
      .rpt-ng { font-size: 12.5px; font-weight: 700; color: #dc2626; }
      .rpt-na { font-size: 10px; color: #334155; }

      .rpt-page-footer {
        margin-top: auto;
        padding-top: 6px;
        page-break-inside: avoid;
      }
      .rpt-rec {
        font-size: 11.5px;
      }
      .rpt-rec-label { font-weight: 700; color: #000; }
      .rpt-rec-line {
        border-bottom: 1px solid #000;
        min-height: 16px;
        padding: 1px 4px;
        margin-top: 1px;
      }

      .rpt-sig-table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 8px;
        border: 1.5px solid #000;
        font-size: 11.5px;
      }
      .rpt-sig-table th {
        background: #ffffff;
        border: 1.5px solid #000;
        padding: 3px 8px;
        font-weight: 700;
        font-size: 12px;
        text-align: center;
        width: 33.33%;
      }
      .rpt-sig-table td {
        border: 1.5px solid #000;
        padding: 5px 10px 6px;
        vertical-align: top;
      }
      .sig-row {
        display: flex;
        align-items: flex-end;
        gap: 6px;
        margin-bottom: 4px;
      }
      .sig-row:last-child { margin-bottom: 0; }
      .sig-lbl {
        font-style: italic;
        font-weight: 700;
        min-width: 74px;
        text-align: right;
        white-space: nowrap;
        color: #111827;
      }
      .sig-field {
        flex: 1;
        border-bottom: 1px solid #000;
        text-align: center;
        min-height: 18px;
        padding: 0 4px 1px;
        color: #111827;
      }
      .sig-pad-slot {
        flex: 1;
        border-bottom: 1px solid #000;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        position: relative;
        transition: background 0.15s;
      }
      .rpt-check-cell { cursor: pointer; user-select: none; transition: background 0.12s; }
      .rpt-check-cell:hover { background: #eff6ff; }
      .sig-pad-slot:hover { background: #ecfdf5; }
      .sig-pad-slot img {
        max-height: 30px;
        max-width: 100%;
        object-fit: contain;
        display: block;
      }
      .sig-placeholder {
        font-size: 10px;
        color: #94a3b8;
        font-style: italic;
      }

      /* Signature Modal */
      .sig-modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.55);
        display: none;
        align-items: center;
        justify-content: center;
        z-index: 9999;
      }
      .sig-modal-backdrop.open { display: flex; }
      .sig-modal {
        background: #fff;
        border-radius: 14px;
        width: 440px;
        max-width: 94vw;
        padding: 16px 18px;
        box-shadow: 0 20px 50px rgba(0,0,0,0.25);
      }
      .sig-modal h3 { margin: 0 0 8px; font-size: 16px; }
      .sig-canvas {
        width: 100%;
        height: 160px;
        border: 1.5px dashed #94a3b8;
        border-radius: 10px;
        background: #ffffff;
        touch-action: none;
        cursor: crosshair;
      }
      .sig-modal-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
      }
      .sig-btn {
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #0f172a;
        border-radius: 999px;
        padding: 6px 13px;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .sig-btn.primary {
        background: #159862;
        border-color: #159862;
        color: #fff;
      }
      @media (max-height: 520px) {
        .sig-modal {
          max-height: 92vh;
          overflow-y: auto;
          padding: 10px 14px;
        }
        .sig-modal h3 { font-size: 14px; margin-bottom: 4px; }
        .sig-canvas { height: 105px; }
        .sig-modal-actions { margin-top: 8px; gap: 6px; }
        .sig-btn { padding: 5px 10px; font-size: 12px; }
      }
      @media print {
        .rpt-page {
          width: 100%;
          height: 193mm;
          min-height: 193mm;
          margin: 0;
          padding: 0;
          box-shadow: none;
        }
        .sig-placeholder { display: none !important; }
        .sig-pad-slot:hover { background: transparent !important; }
        .sig-modal-backdrop { display: none !important; }
      }
    </style>
  `;

  const bodyHtml = `
    ${pagesHtml}

    <div class="sig-modal-backdrop no-print" id="sig-modal-backdrop">
      <div class="sig-modal">
        <h3 id="sig-modal-title">✍️ ใส่ลายเซ็น</h3>
        <div style="font-size:12px;color:#475569;margin-bottom:8px;">เซ็นชื่อหรืออัปโหลดรูปเพียงครั้งเดียว ระบบจะคัดลอกใส่ให้ครบทุกหน้าอัตโนมัติ</div>
        <canvas class="sig-canvas" id="sig-canvas" width="400" height="160"></canvas>
        <div class="sig-modal-actions">
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="sig-btn" id="sig-clear-btn">ล้าง</button>
            <label class="sig-btn" style="margin:0;">
              📁 อัปโหลดรูป
              <input type="file" id="sig-file-input" accept="image/*" style="display:none;" />
            </label>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="sig-btn" id="sig-remove-btn">ลบลายเซ็น</button>
            <button type="button" class="sig-btn" id="sig-cancel-btn">ยกเลิก</button>
            <button type="button" class="sig-btn primary" id="sig-save-btn">บันทึกลายเซ็นทุกหน้า</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const SIG_PREFIX = 'em_equip_report_sig_v1_';
  const SIG_FIELD_MAP = {
    inspection: 'InspectionSignature',
    verify: 'VerifySignature',
    approval: 'ApprovalSignature'
  };
  const activeSignatures = { inspection: '', verify: '', approval: '' };
  ['inspection', 'verify', 'approval'].forEach((role) => {
    const fk = SIG_FIELD_MAP[role];
    const fromAnchor = anchorRealRow ? String(anchorRealRow[fk] || '').trim() : '';
    const fromLocalReport = savedLocalMeta[fk] || '';
    if (fromAnchor) {
      activeSignatures[role] = fromAnchor;
    } else if (fromLocalReport) {
      activeSignatures[role] = fromLocalReport;
    } else {
      try { activeSignatures[role] = localStorage.getItem(SIG_PREFIX + role) || ''; } catch (e) {}
    }
  });
  const dirtyRowIndices = new Set();

  const onMountReport = (overlay) => {
    const NAME_PREFIX = 'em_equip_report_signer_v1_';
    const LABELS = { inspection: 'Inspection (ผู้ตรวจ)', verify: 'Verify (ผู้ทวนสอบ)', approval: 'Approval (ผู้อนุมัติ)' };
    let activeRole = null;
    const backdrop = overlay.querySelector('#sig-modal-backdrop');
    const titleEl = overlay.querySelector('#sig-modal-title');
    const canvas = overlay.querySelector('#sig-canvas');
    const ctx = canvas.getContext('2d');
    let drawing = false;
    let hasDrawn = false;

    overlay.querySelectorAll('.rpt-check-cell[data-row-idx][data-col-key]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const rIdx = parseInt(cell.getAttribute('data-row-idx'), 10);
        const colKey = cell.getAttribute('data-col-key');
        const colType = cell.getAttribute('data-col-type');
        const row = safeRows[rIdx];
        if (!row) return;
        const okVal = colType === 'passfail' ? 'ผ่าน' : 'ปกติ';
        const ngVal = colType === 'passfail' ? 'ไม่ผ่าน' : 'ผิดปกติ';
        const cur = String(row[colKey] || '').trim();
        let nextVal = okVal;
        if (cur === okVal || cur === 'ปกติ' || cur === 'ผ่าน') {
          nextVal = ngVal;
          cell.innerHTML = '<span class="rpt-ng">×</span>';
        } else if (cur === ngVal || cur === 'ผิดปกติ' || cur === 'ไม่ผ่าน') {
          nextVal = 'ไม่มี / N/A';
          cell.innerHTML = '<span class="rpt-na">NA</span>';
        } else {
          nextVal = okVal;
          cell.innerHTML = '<span class="rpt-ok">✓</span>';
        }
        row[colKey] = nextVal;
        dirtyRowIndices.add(rIdx);
      });
    });

    overlay.querySelectorAll('[contenteditable][data-row-idx][data-col-key]').forEach((cell) => {
      cell.addEventListener('input', () => {
        const rIdx = parseInt(cell.getAttribute('data-row-idx'), 10);
        const colKey = cell.getAttribute('data-col-key');
        if (safeRows[rIdx]) {
          safeRows[rIdx][colKey] = cell.textContent.replace(/\u00a0/g, ' ').trim();
          dirtyRowIndices.add(rIdx);
        }
      });
    });

    const renderAllSlots = (role) => {
      const slots = overlay.querySelectorAll(`[data-sig-slot="${role}"]`);
      const saved = activeSignatures[role] || '';
      slots.forEach((slot, idx) => {
        if (saved) {
          slot.innerHTML = buildPhotoImgTag(saved, 'Signature');
        } else {
          slot.innerHTML = `<span class="sig-placeholder">${idx === 0 ? 'คลิกเพื่อใส่ลายเซ็น (ใช้ทุกหน้า)' : 'ซิงก์จากหน้าแรกอัตโนมัติ'}</span>`;
        }
      });
    };

    const syncFieldAcrossPages = (fieldKey, value, sourceEl) => {
      overlay.querySelectorAll(`[data-sync-field="${fieldKey}"]`).forEach((el) => {
        if (el !== sourceEl) el.textContent = value;
      });
    };

    ['inspection', 'verify', 'approval'].forEach((role) => {
      renderAllSlots(role);
      const nameEls = overlay.querySelectorAll(`[data-signer-name="${role}"]`);
      try {
        const savedName = localStorage.getItem(NAME_PREFIX + role);
        const hasSheetOrReportSigner =
          (role === 'verify' && ((anchorRealRow && anchorRealRow.VerifierName) || savedLocalMeta.signer_verify)) ||
          (role === 'approval' && ((anchorRealRow && anchorRealRow.ApproverName) || savedLocalMeta.signer_approval));
        if (savedName && role !== 'inspection' && !hasSheetOrReportSigner) {
          nameEls.forEach((el) => { el.textContent = savedName; });
        }
      } catch (e) {}
      nameEls.forEach((nameEl) => {
        nameEl.addEventListener('blur', () => {
          const val = nameEl.textContent.trim();
          try { localStorage.setItem(NAME_PREFIX + role, val); } catch (e) {}
          syncFieldAcrossPages(`signer_${role}`, val, nameEl);
        });
      });
      overlay.querySelectorAll(`[data-sig-slot="${role}"]`).forEach((slot) => {
        slot.addEventListener('click', () => {
          activeRole = role;
          titleEl.textContent = `✍️ ใส่ลายเซ็น — ${LABELS[role] || role}`;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          hasDrawn = false;
          backdrop.classList.add('open');
        });
      });
    });

    overlay.querySelectorAll('[data-sync-field]').forEach((el) => {
      el.addEventListener('input', () => {
        syncFieldAcrossPages(el.getAttribute('data-sync-field'), el.textContent, el);
      });
    });

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      const pt = e.touches && e.touches[0] ? e.touches[0] : e;
      return {
        x: (pt.clientX - r.left) * (canvas.width / r.width),
        y: (pt.clientY - r.top) * (canvas.height / r.height)
      };
    };
    const startDraw = (e) => {
      drawing = true;
      hasDrawn = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1e3a8a';
      if (e.cancelable) e.preventDefault();
    };
    const moveDraw = (e) => {
      if (!drawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      if (e.cancelable) e.preventDefault();
    };
    const endDraw = () => { drawing = false; };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    overlay.addEventListener('mouseup', endDraw);
    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    overlay.addEventListener('touchend', endDraw);

    overlay.querySelector('#sig-clear-btn').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasDrawn = false;
    });
    overlay.querySelector('#sig-cancel-btn').addEventListener('click', () => {
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-remove-btn').addEventListener('click', () => {
      if (!activeRole) return;
      activeSignatures[activeRole] = '';
      try { localStorage.removeItem(SIG_PREFIX + activeRole); } catch (e) {}
      renderAllSlots(activeRole);
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-save-btn').addEventListener('click', () => {
      if (!activeRole) return;
      if (hasDrawn) {
        const dataUrl = compactSignatureDataUrl(canvas, 300, 120) || canvas.toDataURL('image/png');
        activeSignatures[activeRole] = dataUrl;
        try { localStorage.setItem(SIG_PREFIX + activeRole, dataUrl); } catch (e) {}
        renderAllSlots(activeRole);
      }
      backdrop.classList.remove('open');
    });
    overlay.querySelector('#sig-file-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !activeRole) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const compact = compactSignatureDataUrl(img, 300, 120) || ev.target.result;
          activeSignatures[activeRole] = compact;
          try { localStorage.setItem(SIG_PREFIX + activeRole, compact); } catch (err) {}
          renderAllSlots(activeRole);
          backdrop.classList.remove('open');
        };
        img.onerror = () => {
          activeSignatures[activeRole] = ev.target.result;
          try { localStorage.setItem(SIG_PREFIX + activeRole, ev.target.result); } catch (err) {}
          renderAllSlots(activeRole);
          backdrop.classList.remove('open');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });
  };

  const onSaveReport = async (overlay) => {
    const readSync = (key) => {
      const el = overlay.querySelector(`[data-sync-field="${key}"]`);
      return el ? el.textContent.replace(/\u00a0/g, ' ').trim() : '';
    };
    const metaToSave = {
      location: readSync('location'),
      monthly: readSync('monthly'),
      inspectDate: readSync('inspectDate'),
      recommendations: readSync('recommendations'),
      signer_inspection: readSync('signer_inspection'),
      signer_verify: readSync('signer_verify'),
      signer_approval: readSync('signer_approval'),
      date_inspection: readSync('date_inspection'),
      date_verify: readSync('date_verify'),
      date_approval: readSync('date_approval'),
      InspectionSignature: activeSignatures.inspection || '',
      VerifySignature: activeSignatures.verify || '',
      ApprovalSignature: activeSignatures.approval || ''
    };
    try { localStorage.setItem(reportMetaKey, JSON.stringify(metaToSave)); } catch {}

    let savedSheetRows = 0;
    const savedIds = new Set();

    if (!isUnchecked) {
      // Save any edited table rows to Google Sheets
      for (const rIdx of Array.from(dirtyRowIndices)) {
        const row = safeRows[rIdx];
        if (!row || !row.ID || row._simulated || row._bundled) continue;
        const hasFail = checkCols.some((c) => {
          const v = String(row[c.key] || '').trim();
          return v === 'ผิดปกติ' || v === 'ไม่ผ่าน';
        });
        const payload = {
          ...row,
          Status: hasFail ? 'ผิดปกติ' : (row.Status === 'ผิดปกติ' ? 'ปกติ' : (row.Status || 'ปกติ')),
          VerifierName: metaToSave.signer_verify,
          VerifiedDate: metaToSave.date_verify,
          ApproverName: metaToSave.signer_approval,
          ApprovedDate: metaToSave.date_approval,
          ReportInspectDate: metaToSave.date_inspection,
          ReportRecommendations: metaToSave.recommendations,
          InspectionSignature: metaToSave.InspectionSignature,
          VerifySignature: metaToSave.VerifySignature,
          ApprovalSignature: metaToSave.ApprovalSignature
        };
        delete payload._simulated;
        delete payload._bundled;
        await updateRecord(cat.sheetName, row.ID, payload);
        savedIds.add(String(row.ID));
        savedSheetRows += 1;
      }

      // Also persist report-level signatures / signers / recommendations to the anchor record for cross-device sync
      if (anchorRealRow && !savedIds.has(String(anchorRealRow.ID))) {
        const anchorPayload = {
          ...anchorRealRow,
          VerifierName: metaToSave.signer_verify,
          VerifiedDate: metaToSave.date_verify,
          ApproverName: metaToSave.signer_approval,
          ApprovedDate: metaToSave.date_approval,
          ReportInspectDate: metaToSave.date_inspection,
          ReportRecommendations: metaToSave.recommendations,
          InspectionSignature: metaToSave.InspectionSignature,
          VerifySignature: metaToSave.VerifySignature,
          ApprovalSignature: metaToSave.ApprovalSignature
        };
        delete anchorPayload._simulated;
        delete anchorPayload._bundled;
        await updateRecord(cat.sheetName, anchorRealRow.ID, anchorPayload);
        savedSheetRows += 1;
      }

      if (savedSheetRows > 0) {
        const freshRows = await listRecords(cat.sheetName, true);
        state.records = freshRows;
        state.allRecordsBySheet[cat.sheetName] = freshRows;
        dirtyRowIndices.clear();
        showToast(`บันทึกข้อมูลและลายเซ็นลงระบบเรียบร้อยแล้ว (${savedSheetRows} รายการ)`, 'success');
        return true;
      }
    }

    showToast('บันทึกข้อมูลและลายเซ็นของรายงานเรียบร้อยแล้ว', 'success');
    return true;
  };

  openPrintableHtml(
    `${reportTitle} ${yearStr} - ${plantShort} (${monthEn})`,
    bodyHtml,
    true,
    extraHead,
    onMountReport,
    true,
    { onSave: onSaveReport, onCloseAfterSave: () => handleRoute() }
  );
}

/* ==================== SVG CHARTS (SOFT MINT THEME) ==================== */
function renderDonutSvg(percent, color) {
  const safePct = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 32;
  const c = 2 * Math.PI * r;
  const offset = c - (safePct / 100) * c;
  return `
    <div class="donut-svg-wrap">
      <svg width="82" height="82" viewBox="0 0 82 82">
        <circle cx="41" cy="41" r="${r}" fill="none" stroke="#e4f2ec" stroke-width="9"></circle>
        <circle cx="41" cy="41" r="${r}" fill="none" stroke="${color}" stroke-width="9"
          stroke-linecap="round"
          stroke-dasharray="${c.toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}"
          transform="rotate(-90 41 41)"></circle>
      </svg>
      <div class="donut-center-text">${safePct}%</div>
    </div>
  `;
}

function renderAbnormalDonutSvg(segments, total) {
  const r = 37;
  const c = 2 * Math.PI * r;
  let accumulated = 0;

  const circles = segments
    .map((seg) => {
      const frac = total > 0 ? seg.count / total : 0;
      const segLen = frac * c;
      const offset = -accumulated;
      accumulated += segLen;
      return `<circle cx="48" cy="48" r="${r}" fill="none" stroke="${seg.color}" stroke-width="11"
        stroke-dasharray="${segLen.toFixed(2)} ${(c - segLen).toFixed(2)}"
        stroke-dashoffset="${offset.toFixed(2)}"
        transform="rotate(-90 48 48)"></circle>`;
    })
    .join('');

  return `
    <div class="abnormal-donut-wrap">
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r="${r}" fill="none" stroke="#fde2e4" stroke-width="11"></circle>
        ${circles}
      </svg>
      <div class="abnormal-donut-center">
        <div class="abnormal-donut-num">${total}</div>
        <div class="abnormal-donut-lbl">ผิดปกติ</div>
      </div>
    </div>
  `;
}

function extractAbnormalDetailText(cat, record) {
  if (!record) return '';
  const issues = [];

  (cat.fields || []).forEach((f) => {
    if (f.type === 'check' || f.type === 'passfail') {
      const val = String(record[f.key] || '').trim();
      if (val === 'ผิดปกติ' || val === 'ไม่ผ่าน') {
        issues.push(f.label.replace(/\s*\([^)]*\)\s*/g, '').replace(/^\d+\.\s*/, ''));
      }
    }
  });

  const dmg = String(record.Damaged_item_list || '').trim();
  if (dmg && dmg !== 'ไม่มี' && dmg !== '-') {
    issues.push(dmg);
  }

  const rem = String(record.Remark || '').trim();
  if (rem && !rem.includes('ข้อมูลตัวอย่าง')) {
    issues.push(rem);
  }

  return issues.length > 0 ? issues.join(' • ') : String(record.Status || 'ผิดปกติ');
}

function renderGaugeSvg(percent, captionText = 'ตรวจแล้วประจำเดือน') {
  const safePct = Math.max(0, Math.min(100, Math.round(percent)));
  const angleDeg = -90 + (safePct / 100) * 180;
  const r = 64;
  const halfCirc = Math.PI * r;
  const offset = halfCirc - (safePct / 100) * halfCirc;
  return `
    <div class="gauge-wrap">
      <svg width="176" height="102" viewBox="0 0 176 102">
        <defs>
          <linearGradient id="emeraldGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#8ae0be"/>
            <stop offset="100%" stop-color="#117a50"/>
          </linearGradient>
        </defs>
        <path d="M 24 86 A 64 64 0 0 1 152 86" fill="none" stroke="#e4f2ec" stroke-width="14" stroke-linecap="round"/>
        <path d="M 24 86 A 64 64 0 0 1 152 86" fill="none" stroke="url(#emeraldGaugeGrad)" stroke-width="14" stroke-linecap="round"
          stroke-dasharray="${halfCirc.toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}"/>
        <g transform="translate(88, 86) rotate(${angleDeg})">
          <line x1="0" y1="0" x2="0" y2="-48" stroke="#18362e" stroke-width="3.5" stroke-linecap="round"/>
          <circle cx="0" cy="0" r="6" fill="#159862" stroke="#ffffff" stroke-width="2.5"/>
        </g>
        <text x="16" y="100" font-size="10" fill="#7c968f" font-family="Prompt, sans-serif">0%</text>
        <text x="142" y="100" font-size="10" fill="#7c968f" font-family="Prompt, sans-serif">100%</text>
      </svg>
      <div style="font-size:1.1rem;font-weight:700;color:var(--emerald-900);margin-top:-6px;">${safePct}% ${escapeHtml(captionText)}</div>
    </div>
  `;
}

function renderMonthBarHtml() {
  return `
    <div class="month-bar-card">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-size:1.1rem;">📅</span>
        <div>
          <div style="font-size:0.86rem;font-weight:700;color:var(--text-main);">รอบตรวจประจำเดือน</div>
          <div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(formatThaiMonth(state.selectedMonth))}</div>
        </div>
      </div>
      <div class="month-nav-controls" style="flex-wrap:wrap;">
        <button type="button" class="icon-btn" id="btn-month-prev" title="เดือนก่อนหน้า">‹</button>
        <div class="month-input-wrap">
          <input type="month" id="input-month-picker" value="${escapeHtml(state.selectedMonth)}" aria-label="เลือกเดือนและปี" />
        </div>
        <button type="button" class="icon-btn" id="btn-month-next" title="เดือนถัดไป">›</button>
        <button type="button" class="btn btn-mint btn-sm" id="btn-month-today">เดือนนี้</button>
      </div>
    </div>
  `;
}

function bindMonthBarEvents(onMonthChange) {
  const prevBtn = document.getElementById('btn-month-prev');
  const nextBtn = document.getElementById('btn-month-next');
  const todayBtn = document.getElementById('btn-month-today');
  const picker = document.getElementById('input-month-picker');

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      state.selectedMonth = shiftMonth(state.selectedMonth, -1);
      onMonthChange();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      state.selectedMonth = shiftMonth(state.selectedMonth, 1);
      onMonthChange();
    });
  }
  if (todayBtn) {
    todayBtn.addEventListener('click', () => {
      state.selectedMonth = getCurrentMonthStr();
      onMonthChange();
    });
  }
  if (picker) {
    picker.addEventListener('change', (e) => {
      if (e.target.value) {
        state.selectedMonth = e.target.value;
        onMonthChange();
      }
    });
  }
}

/* ==================== PERSISTENT LEFT SIDEBAR SHELL ==================== */
function renderShell({ activeNav, topbarTitle, topbarSubtitle, topbarActionsHtml = '', contentHtml = '' }) {
  const isLive = state.conn.mode !== 'demo';
  const isPreview = isPreviewAllCheckedEnabled();

  const equipmentMenuHtml = CATEGORIES.map((cat, idx) => {
    const stat = getCategoryMonthlyStat(cat);
    const isActive = activeNav === `cat:${cat.id}`;
    const countLabel = stat.totalMaster > 0 ? `${stat.checkedCount}/${stat.totalMaster}` : `${stat.checkedCount}`;
    return `
      <button type="button" class="sidebar-item ${isActive ? 'active' : ''}" data-nav-cat="${cat.id}">
        <span class="sidebar-item-icon">
          <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" />
        </span>
        <span class="sidebar-item-text">
          <span class="sidebar-item-name">${idx + 1}. ${escapeHtml(cat.shortName)}</span>
          <span class="sidebar-item-sub">${escapeHtml(cat.thaiName)}</span>
        </span>
        <span class="sidebar-item-badges">
          ${stat.abnormalCount > 0 ? `<span class="sb-alert">${stat.abnormalCount}</span>` : ''}
          <span class="sb-count">${state.masterRecords.length > 0 || state.allDataLoaded ? countLabel : '·'}</span>
        </span>
      </button>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="layout-root">
      <div class="sidebar-overlay ${state.sidebarOpen ? 'open' : ''}" id="sidebar-overlay"></div>

      <aside class="sidebar ${state.sidebarOpen ? 'open' : ''}" id="app-sidebar" aria-label="เมนูหลักด้านซ้าย">
        <div class="sidebar-brand">
          <div class="sidebar-brand-top">
            <div class="sidebar-logo">
              <div class="sidebar-logo-icon">🛡️</div>
              <div>
                <div class="sidebar-brand-title">Emergency Equip</div>
                <div class="sidebar-brand-sub">Safety Section</div>
              </div>
            </div>
            <button type="button" class="sidebar-close-btn" id="btn-close-sidebar" aria-label="ปิดเมนู">✕</button>
          </div>
          <div class="sidebar-conn-pill">
            <span class="status-dot ${isLive ? 'live' : ''}"></span>
            <span>${escapeHtml(state.conn.label)}</span>
          </div>
        </div>

        <div class="sidebar-scroll">
          <div>
            <div class="sidebar-section-title">1. ภาพรวมระบบ</div>
            <div class="sidebar-nav-list">
              <button type="button" class="sidebar-item ${activeNav === 'dashboard' ? 'active' : ''}" data-nav-hash="#/">
                <span class="sidebar-item-icon" style="font-size:1.05rem;">📊</span>
                <span class="sidebar-item-text">
                  <span class="sidebar-item-name">Dashboard</span>
                  <span class="sidebar-item-sub">ตรวจแล้ว / ยังไม่ตรวจรายเดือน</span>
                </span>
              </button>
            </div>
          </div>

          <div>
            <div class="sidebar-section-title">
              <span>2. ประเภทอุปกรณ์</span>
              <span>${CATEGORIES.length} รายการ</span>
            </div>
            <div class="sidebar-nav-list">
              ${equipmentMenuHtml}
            </div>
          </div>

          <div>
            <div class="sidebar-section-title">เครื่องมือและตั้งค่า</div>
            <div class="sidebar-nav-list">
              <button type="button" class="sidebar-item" id="sb-btn-scan-qr">
                <span class="sidebar-item-icon" style="font-size:1.05rem;">📷</span>
                <span class="sidebar-item-text">
                  <span class="sidebar-item-name">Scan QR ตรวจทันที</span>
                  <span class="sidebar-item-sub">สแกนรหัสเปิดฟอร์มอัตโนมัติ</span>
                </span>
              </button>
              <button type="button" class="sidebar-item ${activeNav === 'master' ? 'active' : ''}" data-nav-hash="#/master">
                <span class="sidebar-item-icon" style="font-size:1.05rem;">📋</span>
                <span class="sidebar-item-text">
                  <span class="sidebar-item-name">ทะเบียนอุปกรณ์</span>
                  <span class="sidebar-item-sub">EMMaster_List (${state.masterRecords.length})</span>
                </span>
              </button>
              <button type="button" class="sidebar-item" id="sb-btn-toggle-preview">
                <span class="sidebar-item-icon" style="font-size:1.05rem;">🧪</span>
                <span class="sidebar-item-text">
                  <span class="sidebar-item-name">โหมดตัวอย่าง 100%</span>
                  <span class="sidebar-item-sub">${isPreview ? 'กำลังเปิด (กดเพื่อดูข้อมูลจริง)' : 'ปิดอยู่ (แสดงข้อมูลจริง)'}</span>
                </span>
                <span class="sidebar-item-badges">
                  <span class="${isPreview ? 'sb-count' : 'sb-count'}" style="${isPreview ? 'background:var(--emerald-600);color:#fff;' : 'background:#e2e8f0;color:#475569;'}">
                    ${isPreview ? 'ON' : 'OFF'}
                  </span>
                </span>
              </button>
              <button type="button" class="sidebar-item" id="sb-btn-settings">
                <span class="sidebar-item-icon" style="font-size:1.05rem;">⚙️</span>
                <span class="sidebar-item-text">
                  <span class="sidebar-item-name">ตั้งค่า Google Sheets</span>
                  <span class="sidebar-item-sub">เชื่อมต่อฐานข้อมูล</span>
                </span>
              </button>
            </div>
          </div>
        </div>

        <div class="sidebar-footer">
          ${escapeHtml(APP_META.footerText)} 🙂
        </div>
      </aside>

      <div class="main-workspace">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="menu-toggle-btn" id="btn-open-sidebar" aria-label="เปิดเมนู">☰</button>
            <div class="topbar-title-wrap">
              <div class="topbar-title">${topbarTitle}</div>
              ${topbarSubtitle ? `<div class="topbar-subtitle">${topbarSubtitle}</div>` : ''}
            </div>
          </div>
          <div class="topbar-actions">
            ${topbarActionsHtml}
          </div>
        </header>

        <main class="content-container">
          ${contentHtml}
        </main>
      </div>

      <!-- Mobile-only Fixed Bottom Navigation (hidden on desktop > 960px) -->
      <nav class="mobile-bottom-nav" aria-label="เมนูลัดมือถือ">
        <button type="button" class="mbn-item ${activeNav === 'dashboard' ? 'active' : ''}" data-mbn-hash="#/">
          <span class="mbn-icon">📊</span>
          <span>หน้าหลัก</span>
        </button>
        <button type="button" class="mbn-item ${activeNav.startsWith('cat:') ? 'active' : ''}" id="mbn-open-equip">
          <span class="mbn-icon">🧰</span>
          <span>อุปกรณ์ (${CATEGORIES.length})</span>
        </button>
        <div class="mbn-scan-wrap">
          <button type="button" class="mbn-scan-btn" id="mbn-scan-qr" aria-label="Scan QR ตรวจทันที">📷</button>
          <span class="mbn-scan-label">Scan QR</span>
        </div>
        <button type="button" class="mbn-item ${activeNav === 'master' ? 'active' : ''}" data-mbn-hash="#/master">
          <span class="mbn-icon">📋</span>
          <span>ทะเบียน</span>
        </button>
        <button type="button" class="mbn-item" id="mbn-settings">
          <span class="mbn-icon">⚙️</span>
          <span>ตั้งค่า</span>
        </button>
      </nav>
    </div>
  `;

  const sidebarEl = document.getElementById('app-sidebar');
  const overlayEl = document.getElementById('sidebar-overlay');
  const toggleSidebar = (open) => {
    state.sidebarOpen = open;
    sidebarEl.classList.toggle('open', open);
    overlayEl.classList.toggle('open', open);
  };

  const openBtn = document.getElementById('btn-open-sidebar');
  if (openBtn) openBtn.addEventListener('click', () => toggleSidebar(true));
  const closeBtn = document.getElementById('btn-close-sidebar');
  if (closeBtn) closeBtn.addEventListener('click', () => toggleSidebar(false));
  if (overlayEl) overlayEl.addEventListener('click', () => toggleSidebar(false));

  appEl.querySelectorAll('[data-mbn-hash]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.mbnHash));
  });
  const mbnEquip = document.getElementById('mbn-open-equip');
  if (mbnEquip) mbnEquip.addEventListener('click', () => toggleSidebar(true));
  const mbnScan = document.getElementById('mbn-scan-qr');
  if (mbnScan) mbnScan.addEventListener('click', () => {
    toggleSidebar(false);
    launchQuickQrScan();
  });
  const mbnSettings = document.getElementById('mbn-settings');
  if (mbnSettings) mbnSettings.addEventListener('click', () => {
    toggleSidebar(false);
    openSettingsModal();
  });

  appEl.querySelectorAll('[data-nav-hash]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.navHash));
  });

  appEl.querySelectorAll('[data-nav-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.searchQuery = '';
      state.statusFilter = 'all';
      state.browseLimit = 60;
      state.browseTab = 'unchecked';
      navigate(`#/cat/${btn.dataset.navCat}`);
    });
  });

  document.getElementById('sb-btn-toggle-preview').addEventListener('click', () => {
    const next = !isPreviewAllCheckedEnabled();
    setPreviewAllCheckedEnabled(next);
    state.browseTab = next ? 'checked' : 'unchecked';
    toggleSidebar(false);
    showToast(
      next ? 'เปิดโหมดจำลอง: แสดงข้อมูลตรวจครบ 100% ทุกอุปกรณ์' : 'สลับกลับไปแสดงข้อมูลจริงจาก Google Sheets',
      'info'
    );
    handleRoute();
  });

  document.getElementById('sb-btn-settings').addEventListener('click', () => {
    toggleSidebar(false);
    openSettingsModal();
  });

  document.getElementById('sb-btn-scan-qr').addEventListener('click', () => {
    toggleSidebar(false);
    launchQuickQrScan();
  });
}

const THAI_MONTH_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
];
const THAI_MONTH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function formatThaiMediumDate(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr || '-';
  const day = parseInt(m[3], 10);
  const mon = THAI_MONTH_SHORT[parseInt(m[2], 10) - 1] || m[2];
  const be = parseInt(m[1], 10) + 543;
  return `${day} ${mon} ${be}`;
}

function buildEquipmentUrl(catId, code, isAuditor = false) {
  const base = `${window.location.origin}${window.location.pathname}`;
  const prefix = isAuditor ? 'auditor' : 'equip';
  return `${base}#/${prefix}/${encodeURIComponent(catId)}/${encodeURIComponent(code)}`;
}

function parseScannedQrPayload(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return { catId: '', code: '' };
  const urlMatch = txt.match(/#\/(?:equip|auditor)\/([^/?#]+)(?:\/([^?#]+))?/i);
  if (urlMatch) {
    if (urlMatch[2]) {
      return {
        catId: decodeURIComponent(urlMatch[1]),
        code: decodeURIComponent(urlMatch[2])
      };
    }
    return { catId: '', code: decodeURIComponent(urlMatch[1]) };
  }
  return { catId: '', code: txt };
}

function launchQuickQrScan() {
  openQrScannerModal(async (scannedText) => {
    try {
      const parsed = parseScannedQrPayload(scannedText);
      const scannedCode = parsed.code || String(scannedText || '').trim();
      if (!scannedCode) return;

      const found = await lookupMasterByCode(scannedCode);
      if (found) {
        const matchedCat = (parsed.catId && getCategoryById(parsed.catId)) || getCategoryByEmType(found.EmType, found.Title) || CATEGORIES[0];
        showToast(`พบอุปกรณ์ ${found.Title} (${matchedCat.shortName})`, 'success');
        navigate(`#/equip/${encodeURIComponent(matchedCat.id)}/${encodeURIComponent(found.Title)}`);
      } else {
        const guessedCat = (parsed.catId && getCategoryById(parsed.catId)) || getCategoryByEmType('', scannedCode) || CATEGORIES[0];
        showToast(`เปิดหน้าอุปกรณ์ ${scannedCode} (${guessedCat.shortName})`, 'info');
        navigate(`#/equip/${encodeURIComponent(guessedCat.id)}/${encodeURIComponent(scannedCode)}`);
      }
    } catch (err) {
      showToast(`ค้นหารหัส QR ไม่สำเร็จ: ${err.message}`, 'error');
    }
  });
}

/* ==================== ROUTER ==================== */
function parseRoute() {
  const hash = (window.location.hash || '#/').replace(/^#/, '');
  const parts = hash.split('/').filter(Boolean);
  if (parts.length === 0 || parts[0] === 'dashboard') return { view: 'dashboard' };
  if (parts[0] === 'master') return { view: 'master' };
  if ((parts[0] === 'equip' || parts[0] === 'auditor') && parts[1]) {
    const auditorMode = parts[0] === 'auditor';
    if (parts[2]) {
      return {
        view: 'equip',
        catId: decodeURIComponent(parts[1]),
        code: decodeURIComponent(parts.slice(2).join('/')),
        auditorMode
      };
    }
    return {
      view: 'equip',
      catId: '',
      code: decodeURIComponent(parts[1]),
      auditorMode
    };
  }
  if (parts[0] === 'cat' && parts[1]) {
    const catId = parts[1];
    if (parts[2] === 'new') return { view: 'form', catId, mode: 'create' };
    if (parts[2] === 'detail' && parts[3]) return { view: 'detail', catId, recordId: parts[3] };
    if (parts[2] === 'edit' && parts[3]) return { view: 'form', catId, mode: 'edit', recordId: parts[3] };
    return { view: 'browse', catId };
  }
  return { view: 'dashboard' };
}

async function handleRoute() {
  closeModal();
  const route = parseRoute();

  if (route.view === 'dashboard') {
    await renderDashboard();
  } else if (route.view === 'master') {
    await renderMasterScreen();
  } else if (route.view === 'equip') {
    await renderEquipmentProfileScreen(route.catId, route.code, { auditorMode: route.auditorMode });
  } else if (route.view === 'browse') {
    await renderBrowseScreen(route.catId);
  } else if (route.view === 'detail') {
    await renderDetailScreen(route.catId, route.recordId);
  } else if (route.view === 'form') {
    await renderFormScreen(route.catId, route.mode, route.recordId);
  } else {
    await renderDashboard();
  }
}

/* ==================== 1. DASHBOARD SCREEN ==================== */
async function renderDashboard(forceReload = false) {
  state.conn = await detectConnectionMode();

  // Load master list immediately (bundled JSON is near-instant)
  if (!state.masterRecords.length || forceReload) {
    state.masterRecords = await getMasterEquipment(forceReload);
  }

  renderDashboardView(!state.allDataLoaded || forceReload);

  if (!state.allDataLoaded || forceReload) {
    try {
      state.allRecordsBySheet = await getAllCategoryRecords(forceReload);
      state.allDataLoaded = true;
    } catch (err) {
      showToast(`โหลดข้อมูล Dashboard ไม่สำเร็จ: ${err.message}`, 'error');
    }
  }
  renderDashboardView(false);
}

function renderDashboardView(isLoading) {
  let totalMasterTracked = 0;
  let totalChecked = 0;
  let totalUnchecked = 0;
  let totalAbnormal = 0;
  let totalFixed = 0;
  let totalRepair = 0;
  let totalFault = 0;

  const statsByCat = CATEGORIES.map((cat) => {
    const st = getCategoryMonthlyStat(cat);
    totalMasterTracked += st.totalMaster;
    totalChecked += st.checkedCount;
    totalUnchecked += st.uncheckedCount;
    totalAbnormal += st.abnormalCount;
    totalFixed += st.fixedCount || 0;
    st.checkedItems.forEach((item) => {
      if (isRecordFixed(item)) return;
      const s = String(item.Status || '').trim();
      if (s && s !== 'ปกติ') {
        if (s.includes('ซ่อม')) totalRepair += 1;
        else totalFault += 1;
      }
    });
    return { cat, st };
  });

  const completedMaster = Math.max(0, totalMasterTracked - totalUnchecked);
  const progressPct = totalMasterTracked > 0
    ? Math.round((completedMaster / totalMasterTracked) * 100)
    : totalChecked > 0 ? 100 : 0;
  const uncheckedPct = Math.max(0, 100 - progressPct);

  const totalNormal = Math.max(0, totalChecked - totalAbnormal - totalFixed);
  const totalReady = totalNormal + totalFixed;
  const normalPctNum = totalChecked > 0 ? (totalReady / totalChecked) * 100 : 0;
  const abnormalPctNum = totalChecked > 0 ? (totalAbnormal / totalChecked) * 100 : 0;
  const formatPct = (val) => {
    if (val === 0) return '0%';
    if (val === 100) return '100%';
    return val.toFixed(1) + '%';
  };
  const normalPctText = formatPct(normalPctNum);
  const abnormalPctText = formatPct(abnormalPctNum);

  // Mobile Quick-Access Strip (hidden on desktop)
  const mobileQuickStripHtml = `
    <div class="mobile-quick-strip" aria-label="ทางลัดประเภทอุปกรณ์">
      ${statsByCat.map(({ cat, st }) => `
        <button type="button" class="mq-chip" data-open-cat="${cat.id}">
          <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" />
          <span>${escapeHtml(cat.shortName)}</span>
          <span class="mq-chip-cnt ${st.abnormalCount > 0 ? 'alert' : ''}">
            ${st.totalMaster > 0 ? `${st.checkedCount}/${st.totalMaster}` : st.checkedCount}
          </span>
        </button>
      `).join('')}
    </div>
  `;

  // 9 Equipment Category Cards HTML
  const equipCardsHtml = statsByCat.map(({ cat, st }) => {
    let statusBadge;
    if (st.totalMaster === 0 && st.checkedCount === 0) {
      statusBadge = '<span class="status-badge neutral">ยังไม่มีทะเบียน</span>';
    } else if (st.abnormalCount > 0) {
      statusBadge = `<span class="status-badge abnormal">ผิดปกติ ${st.abnormalCount}</span>`;
    } else if (st.uncheckedCount > 0) {
      statusBadge = `<span class="status-badge repair">ยังไม่ตรวจ ${st.uncheckedCount}</span>`;
    } else {
      statusBadge = '<span class="status-badge normal">ตรวจครบ 100%</span>';
    }

    return `
      <div class="equip-card" data-open-cat="${cat.id}" role="button" tabindex="0">
        <div class="equip-card-top">
          <div class="equip-icon-box">
            <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" loading="lazy" />
          </div>
          <div class="equip-card-meta">
            <div class="equip-card-name">${escapeHtml(cat.shortName)}</div>
            <div class="equip-card-thai">${escapeHtml(cat.thaiName)}</div>
          </div>
        </div>
        <div class="equip-progress-mini">
          <div class="equip-progress-mini-fill" style="width:${st.progressPct}%;${st.abnormalCount > 0 ? 'background:var(--coral-500);' : ''}"></div>
        </div>
        <div class="equip-card-foot">
          <span style="font-weight:600;color:var(--text-secondary);">
            ตรวจแล้ว ${isLoading ? '…' : st.checkedCount}${st.totalMaster > 0 ? ` / ${st.totalMaster}` : ''}
          </span>
          ${statusBadge}
        </div>
      </div>
    `;
  }).join('');

  const plantAllTracked = CATEGORIES.reduce((acc, c) => acc + getCategoryMonthlyStat(c, 'all').totalMaster, 0);
  const plantKspTracked = CATEGORIES.reduce((acc, c) => acc + getCategoryMonthlyStat(c, 'KSP').totalMaster, 0);
  const plantKpppTracked = CATEGORIES.reduce((acc, c) => acc + getCategoryMonthlyStat(c, 'KPPP').totalMaster, 0);

  const ABNORMAL_PALETTE = ['#ef636c', '#f59e0b', '#8b5cf6', '#0ea5e9', '#ec4899', '#14b8a6', '#f97316', '#6366f1'];
  const abnormalSegments = [];
  const allAbnormalItems = [];

  statsByCat.forEach(({ cat, st }) => {
    const abnInCat = Array.isArray(st.allAbnormalItems)
      ? st.allAbnormalItems
      : st.checkedItems.filter((item) => !isRecordFixed(item) && item.Status && item.Status !== 'ปกติ');
    if (abnInCat.length > 0) {
      const color = ABNORMAL_PALETTE[abnormalSegments.length % ABNORMAL_PALETTE.length];
      abnormalSegments.push({
        catId: cat.id,
        name: cat.shortName,
        thaiName: cat.thaiName,
        count: abnInCat.length,
        color
      });
      abnInCat.forEach((item) => {
        allAbnormalItems.push({
          cat,
          color,
          ID: item.ID,
          Title: item.Title,
          Location: item.Location || 'ไม่ระบุพื้นที่',
          Plant: item.Plant || inferPlant(item),
          Status: item.Status,
          InspectDate: item.InspectDate || '',
          carriedOver: Boolean(item._carriedOver),
          originMonth: item._originMonth || '',
          Issue: extractAbnormalDetailText(cat, item.record)
        });
      });
    }
  });

  allAbnormalItems.sort((a, b) => String(b.InspectDate).localeCompare(String(a.InspectDate)));

  const abnormalPanelHtml = allAbnormalItems.length > 0
    ? `
      <div class="soft-card abnormal-panel">
        <div class="card-head" style="margin-bottom:0;">
          <div>
            <div class="card-title" style="color:var(--coral-600);">⚠️ รายการอุปกรณ์ผิดปกติ / รอซ่อม</div>
            <div class="card-sub">แยกตามชนิดอุปกรณ์ พื้นที่ รายการ และรหัส (คลิกเพื่อดูรายละเอียด)</div>
          </div>
          <span class="status-badge abnormal">พบ ${allAbnormalItems.length} รายการ</span>
        </div>

        <div class="abnormal-chart-row">
          ${renderAbnormalDonutSvg(abnormalSegments, allAbnormalItems.length)}
          <div class="abnormal-legend">
            ${abnormalSegments
              .map(
                (seg) => `
              <button type="button" class="abnormal-legend-chip" data-open-cat-abnormal="${seg.catId}">
                <span class="legend-dot" style="background:${seg.color};"></span>
                <span>${escapeHtml(seg.name)}</span>
                <strong style="color:${seg.color};">${seg.count}</strong>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="abnormal-list">
          ${allAbnormalItems
            .map(
              (ab) => `
            <div class="abnormal-item-row" data-open-abnormal-cat="${ab.cat.id}" data-open-abnormal-id="${escapeHtml(ab.ID)}" role="button" tabindex="0">
              <div class="abnormal-item-main">
                <div class="abnormal-item-head">
                  <span class="abnormal-code">${escapeHtml(ab.Title)}</span>
                  <span class="abnormal-type-pill" style="border-color:${ab.color}44;color:${ab.color};background:${ab.color}14;">
                    ${escapeHtml(ab.cat.shortName)}
                  </span>
                  ${getPlantBadgeHtml(ab.Plant)}
                  ${getStatusBadgeHtml(ab.Status)}
                  ${ab.carriedOver ? `<span class="carryover-badge">📌 ค้างจาก ${escapeHtml(formatThaiMonth(ab.originMonth))}</span>` : ''}
                </div>
                <div class="abnormal-meta-grid">
                  <span>📍 พื้นที่: <strong>${escapeHtml(ab.Location)}</strong></span>
                  ${ab.InspectDate ? `<span>📅 ${escapeHtml(ab.InspectDate)}</span>` : ''}
                </div>
                <div class="abnormal-issue-text">🔧 รายการ: ${escapeHtml(ab.Issue)}</div>
              </div>
              <div style="color:var(--coral-500);font-size:1.25rem;font-weight:700;flex-shrink:0;">›</div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : `
      <div class="soft-card abnormal-panel all-clear">
        <div class="card-head" style="margin-bottom:0;">
          <div>
            <div class="card-title">⚠️ รายการอุปกรณ์ผิดปกติ / รอซ่อม</div>
            <div class="card-sub">แยกตามชนิดอุปกรณ์ พื้นที่ รายการ และรหัส</div>
          </div>
          <span class="status-badge normal">ปกติทั้งหมด</span>
        </div>
        <div class="abnormal-clear-box">
          <div style="font-size:2rem;">✅</div>
          <div style="font-weight:700;font-size:0.98rem;">ไม่พบอุปกรณ์ผิดปกติในเดือน ${escapeHtml(formatThaiMonth(state.selectedMonth))}</div>
          <div style="font-size:0.78rem;color:var(--text-muted);">อุปกรณ์ที่ตรวจทั้งหมดอยู่ในสภาพปกติพร้อมใช้งาน</div>
        </div>
      </div>
    `;

  const contentHtml = `
    ${mobileQuickStripHtml}

    <!-- Plant Filter Bar (KSP / KPPP) -->
    ${renderPlantFilterHtml({ all: plantAllTracked, ksp: plantKspTracked, kppp: plantKpppTracked })}

    <!-- Month Selector Bar -->
    ${renderMonthBarHtml()}

    <!-- Row 1: Prominent Summary Card + Compact Emerald Widget -->
    <section class="dash-hero-grid">
      <div class="soft-card kpi-balance-card">
        <div class="card-head" style="margin-bottom:0;">
          <div>
            <div class="card-title">📊 สรุปการตรวจเดือน${escapeHtml(formatThaiMonth(state.selectedMonth))}</div>
            <div class="card-sub">${escapeHtml(getPlantLabel())} • ทะเบียน ${totalMasterTracked.toLocaleString()} รายการ (${CATEGORIES.length} หมวด)</div>
          </div>
          <span class="status-badge ${totalAbnormal > 0 ? 'abnormal' : totalUnchecked > 0 ? 'repair' : 'normal'}" style="font-size:0.82rem;padding:6px 14px;">
            ${totalAbnormal > 0 ? `⚠️ พบผิดปกติ ${totalAbnormal}` : totalUnchecked > 0 ? `⏳ ค้างตรวจ ${totalUnchecked}` : '✅ ตรวจครบ 100%'}
          </span>
        </div>

        <div class="kpi-big-row">
          <div style="display:flex;align-items:baseline;flex-wrap:wrap;gap:4px;">
            <span class="kpi-big-num">${isLoading ? '…' : totalChecked.toLocaleString()}</span>
            <span class="kpi-unit">/ ${totalMasterTracked.toLocaleString()} รายการ</span>
          </div>
          <button type="button" class="btn btn-mint btn-sm" id="btn-dash-refresh">🔄 รีเฟรช</button>
        </div>

        <div class="summary-progress-wrap">
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;font-weight:600;color:var(--text-secondary);">
            <span>ความคืบหน้าการตรวจประจำเดือน</span>
            <span style="color:var(--emerald-700);">${isLoading ? '…' : progressPct + '%'}</span>
          </div>
          <div class="summary-progress-track">
            <div class="summary-progress-fill" style="width:${progressPct}%;"></div>
          </div>
        </div>

        <div class="kpi-mini-stats">
          <div class="mini-stat stat-ok">
            <div class="mini-stat-label">✅ อุปกรณ์ปกติ</div>
            <div class="mini-stat-val emerald">${isLoading ? '·' : totalNormal.toLocaleString()}</div>
          </div>
          <div class="mini-stat stat-pending">
            <div class="mini-stat-label">🔧 อยู่ระหว่างซ่อมแซม</div>
            <div class="mini-stat-val" style="color:#b45309;">${isLoading ? '·' : totalRepair.toLocaleString()}</div>
          </div>
          <div class="mini-stat stat-alert">
            <div class="mini-stat-label">⚠️ พบผิดปกติ</div>
            <div class="mini-stat-val coral">${isLoading ? '·' : totalFault.toLocaleString()}</div>
          </div>
          <div class="mini-stat stat-fixed">
            <div class="mini-stat-label">🛠️ แก้ไขเสร็จ</div>
            <div class="mini-stat-val sky">${isLoading ? '·' : totalFixed.toLocaleString()}</div>
          </div>
        </div>
      </div>

      <div class="emerald-hero-card">
        <div class="emerald-card-top">
          <div style="min-width:0;">
            <div style="font-size:0.78rem;font-weight:700;opacity:0.98;">สัดส่วนสภาพอุปกรณ์ที่ตรวจแล้ว</div>
            <div style="font-size:0.68rem;opacity:0.82;">${escapeHtml(APP_META.organization)} • ตรวจแล้ว ${totalChecked.toLocaleString()} รายการ</div>
          </div>
          <span class="emerald-chip">● ${state.conn.mode !== 'demo' ? 'Sheets Live' : 'Demo'}</span>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:4px 0;">
          <div style="background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.22);border-radius:14px;padding:10px 12px;">
            <div style="font-size:0.72rem;font-weight:600;opacity:0.92;">✅ อุปกรณ์ปกติ</div>
            <div style="font-size:1.55rem;font-weight:800;line-height:1.15;margin-top:2px;color:#ffffff;">${isLoading ? '…' : normalPctText}</div>
            <div style="font-size:0.68rem;opacity:0.88;margin-top:2px;">${isLoading ? '·' : `${totalReady.toLocaleString()} รายการ${totalFixed > 0 ? ` (แก้ไขเสร็จ ${totalFixed})` : ''}`}</div>
          </div>
          <div style="background:rgba(255,99,99,0.28);border:1px solid rgba(255,205,205,0.42);border-radius:14px;padding:10px 12px;">
            <div style="font-size:0.72rem;font-weight:600;opacity:0.96;">⚠️ ผิดปกติ</div>
            <div style="font-size:1.55rem;font-weight:800;line-height:1.15;margin-top:2px;color:#ffe4e6;">${isLoading ? '…' : abnormalPctText}</div>
            <div style="font-size:0.68rem;opacity:0.92;margin-top:2px;">${isLoading ? '·' : totalAbnormal.toLocaleString()} รายการ</div>
          </div>
        </div>

        <div class="emerald-bar-track" style="display:flex;overflow:hidden;background:rgba(255,255,255,0.22);">
          <div style="height:100%;width:${normalPctNum}%;background:#ffffff;transition:width 0.4s ease;" title="ปกติ ${normalPctText}"></div>
          <div style="height:100%;width:${abnormalPctNum}%;background:#ff6b6b;transition:width 0.4s ease;" title="ผิดปกติ ${abnormalPctText}"></div>
        </div>

        <div class="emerald-card-actions">
          <button type="button" class="btn btn-coral btn-sm" id="btn-hero-scan">📷 Scan QR</button>
          <button type="button" class="btn btn-sm" id="btn-hero-master" style="background:rgba(255,255,255,0.22);color:#fff;">
            📋 ทะเบียน (${state.masterRecords.length})
          </button>
        </div>
      </div>
    </section>

    <!-- Row 2: Gauge + Abnormal Items Chart & List -->
    <section class="dash-charts-grid">
      <div class="soft-card" style="padding:16px 18px;display:flex;flex-direction:column;justify-content:center;">
        <div class="card-head" style="margin-bottom:6px;">
          <div>
            <div class="card-title">Statistics — เปอร์เซ็นต์การตรวจเดือนนี้</div>
            <div class="card-sub">เทียบกับทะเบียนอุปกรณ์ทั้งหมด</div>
          </div>
        </div>
        ${renderGaugeSvg(progressPct, 'ตรวจครบแล้ว')}
      </div>

      ${abnormalPanelHtml}
    </section>

    <!-- Row 3: All Equipment Categories -->
    <section>
      <div class="card-head" style="padding:0 4px;">
        <div>
          <div class="card-title" style="font-size:1.05rem;">ประเภทอุปกรณ์ฉุกเฉินทั้ง ${CATEGORIES.length} รายการ (อิงตาม EmType)</div>
          <div class="card-sub">กดเลือกหมวดเพื่อดูรายการที่ยังไม่ตรวจและตรวจแล้วประจำเดือน ${escapeHtml(formatThaiMonth(state.selectedMonth))}</div>
        </div>
      </div>
      <div class="equip-grid">
        ${equipCardsHtml}
      </div>
    </section>
  `;

  renderShell({
    activeNav: 'dashboard',
    topbarTitle: 'Dashboard',
    topbarSubtitle: `${getPlantLabel()} • ${formatThaiMonth(state.selectedMonth)}`,
    topbarActionsHtml: `
      <button type="button" class="btn btn-emerald btn-sm hide-on-phone" id="btn-top-scan">📷 Scan QR</button>
      <button type="button" class="icon-btn" id="btn-top-settings" title="ตั้งค่า Google Sheets">⚙️</button>
    `,
    contentHtml
  });

  bindPlantFilterEvents(() => renderDashboardView(false));
  bindMonthBarEvents(() => renderDashboardView(false));

  document.getElementById('btn-top-scan').addEventListener('click', launchQuickQrScan);
  document.getElementById('btn-hero-scan').addEventListener('click', launchQuickQrScan);
  document.getElementById('btn-hero-master').addEventListener('click', () => navigate('#/master'));
  document.getElementById('btn-top-settings').addEventListener('click', openSettingsModal);
  document.getElementById('btn-dash-refresh').addEventListener('click', () => {
    clearDataCache();
    state.allDataLoaded = false;
    renderDashboard(true);
  });

  appEl.querySelectorAll('[data-open-cat-abnormal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.searchQuery = '';
      state.statusFilter = 'abnormal';
      state.browseTab = 'checked';
      state.browseLimit = 60;
      navigate(`#/cat/${btn.dataset.openCatAbnormal}`);
    });
  });

  appEl.querySelectorAll('[data-open-abnormal-id]').forEach((row) => {
    const go = () => navigate(`#/cat/${row.dataset.openAbnormalCat}/detail/${row.dataset.openAbnormalId}`);
    row.addEventListener('click', go);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  });

  appEl.querySelectorAll('[data-open-cat]').forEach((el) => {
    const go = () => {
      state.searchQuery = '';
      state.statusFilter = 'all';
      state.browseLimit = 60;
      state.browseTab = 'unchecked';
      navigate(`#/cat/${el.dataset.openCat}`);
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  });
}

/* ==================== 2. BROWSE SCREEN (CHECKED / UNCHECKED BY MONTH) ==================== */
async function renderBrowseScreen(catId, forceReload = false) {
  const cat = getCategoryById(catId);
  if (!cat) return navigate('#/');
  state.currentCategoryId = catId;

  if (!state.masterRecords.length) {
    state.masterRecords = await getMasterEquipment(false);
  }

  const hasCached = Array.isArray(state.allRecordsBySheet[cat.sheetName]);
  if (!hasCached || forceReload) {
    renderBrowseView(cat, true);
    try {
      const rows = await listRecords(cat.sheetName, forceReload);
      state.records = rows;
      state.allRecordsBySheet[cat.sheetName] = rows;
    } catch (err) {
      state.records = [];
      showToast(`โหลดข้อมูลไม่สำเร็จ: ${err.message}`, 'error');
    }
  } else {
    state.records = state.allRecordsBySheet[cat.sheetName];
  }

  // Auto-select 'checked' tab if everything is already checked (e.g. Preview 100% mode) or no master items
  const effectiveRecords = getEffectiveRecordsForCategory(cat);
  const st = computeMonthlyCategoryStatus(cat, state.selectedMonth, effectiveRecords, state.masterRecords, state.plantFilter);
  if ((st.totalMaster === 0 || st.uncheckedCount === 0) && state.browseTab === 'unchecked') {
    state.browseTab = 'checked';
  }

  renderBrowseView(cat, false);
}

function renderBrowseView(cat, isLoading) {
  const effectiveRecords = getEffectiveRecordsForCategory(cat);
  const latestIndex = buildEquipmentLatestIndex(cat, effectiveRecords);
  const st = computeMonthlyCategoryStatus(cat, state.selectedMonth, effectiveRecords, state.masterRecords, state.plantFilter);
  const catAllCnt = computeMonthlyCategoryStatus(cat, state.selectedMonth, effectiveRecords, state.masterRecords, 'all').totalMaster;
  const catKspCnt = computeMonthlyCategoryStatus(cat, state.selectedMonth, effectiveRecords, state.masterRecords, 'KSP').totalMaster;
  const catKpppCnt = computeMonthlyCategoryStatus(cat, state.selectedMonth, effectiveRecords, state.masterRecords, 'KPPP').totalMaster;

  const masterPlantMap = new Map();
  state.masterRecords.forEach((m) => {
    const t = String(m.Title || '').trim().toLowerCase();
    if (t && !masterPlantMap.has(t)) masterPlantMap.set(t, inferPlant(m));
  });
  const resolveRecPlant = (rec) => {
    if (rec.Plant === 'KSP' || rec.Plant === 'KPPP') return rec.Plant;
    const t = String(rec.Title || '').trim().toLowerCase();
    return masterPlantMap.get(t) || inferPlant(rec);
  };
  const filteredHistoryRecords = state.plantFilter === 'all'
    ? effectiveRecords
    : effectiveRecords.filter((r) => resolveRecPlant(r) === state.plantFilter);

  const q = state.searchQuery.trim().toLowerCase();

  let listContentHtml = '';
  let visibleCountText = '';

  if (isLoading) {
    listContentHtml = `<div class="empty-state"><div class="spinner" style="margin:0 auto 12px;"></div><p>กำลังดึงข้อมูลจาก ${escapeHtml(cat.sheetName)}...</p></div>`;
  } else if (state.browseTab === 'unchecked') {
    let list = st.uncheckedItems;
    if (q) {
      list = list.filter((item) => {
        const hay = `${item.Title || ''} ${item.Location || ''} ${item.EmType || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }
    const sliced = list.slice(0, state.browseLimit);
    visibleCountText = `แสดง ${sliced.length} จาก ${list.length} รายการ`;

    if (list.length === 0) {
      listContentHtml = `
        <div class="empty-state">
          <div style="font-size:2.4rem;">🎉</div>
          <h3>${st.totalMaster === 0 ? 'ยังไม่มีทะเบียนอุปกรณ์ในหมวดนี้' : `ตรวจครบทั้งหมดในเดือน ${formatThaiMonth(state.selectedMonth)} แล้ว!`}</h3>
          <p>${st.totalMaster === 0 ? 'สามารถเพิ่มรหัสอุปกรณ์ในทะเบียนหลัก หรือกดบันทึกตรวจใหม่ได้ทันที' : 'ทุกอุปกรณ์ในหมวดนี้ได้รับการตรวจเช็กเรียบร้อยแล้ว'}</p>
        </div>
      `;
    } else {
      listContentHtml = `
        <div class="record-list">
          ${sliced
            .map(
              (item) => `
            <div class="record-card" data-open-equip-code="${escapeHtml(item.Title)}" role="button" tabindex="0">
              <div class="record-thumb">
                <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" style="object-fit:contain;padding:6px;background:#fff;" />
              </div>
              <div class="record-info">
                <div class="record-title">
                  <span>${escapeHtml(item.Title)}</span>
                  ${getPlantBadgeHtml(item.Plant)}
                  <span class="status-badge repair">ยังไม่ตรวจ</span>
                </div>
                <div class="record-meta">📍 ${escapeHtml(item.Location || 'ไม่ระบุสถานที่')}</div>
                <div class="record-submeta">
                  <span class="emtype-tag">${escapeHtml(item.EmType || cat.shortName)}</span>
                </div>
              </div>
              <button type="button" class="btn btn-emerald btn-sm"
                data-quick-inspect-title="${escapeHtml(item.Title)}"
                data-quick-inspect-loc="${escapeHtml(item.Location || '')}">
                ตรวจเลย →
              </button>
            </div>
          `
            )
            .join('')}
        </div>
        ${
          list.length > sliced.length
            ? `<div class="load-more-wrap">
                <button type="button" class="btn btn-mint btn-sm" id="btn-load-more">
                  แสดงเพิ่มอีก 60 รายการ (เหลืออีก ${list.length - sliced.length} รายการ)
                </button>
              </div>`
            : ''
        }
      `;
    }
  } else if (state.browseTab === 'checked') {
    let list = state.statusFilter === 'abnormal'
      ? [...(st.allAbnormalItems || [])]
      : [...st.checkedItems];
    if (q) {
      list = list.filter((item) => {
        const hay = `${item.Title || ''} ${item.Location || ''} ${item.InspectorName || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }
    if (state.statusFilter === 'normal') {
      list = list.filter((r) => !isRecordFixed(r) && String(r.Status || '').trim() === 'ปกติ');
    } else if (state.statusFilter === 'abnormal') {
      list = list.filter((r) => !isRecordFixed(r) && String(r.Status || '').trim() && String(r.Status || '').trim() !== 'ปกติ');
    } else if (state.statusFilter === 'fixed') {
      list = list.filter((r) => isRecordFixed(r));
    }
    list.sort((a, b) => {
      const cmp = String(a.InspectDate || '').localeCompare(String(b.InspectDate || '')) || String(a.Title || '').localeCompare(String(b.Title || ''));
      return state.sortDesc ? -cmp : cmp;
    });
    const sliced = list.slice(0, state.browseLimit);
    visibleCountText = `แสดง ${sliced.length} จาก ${list.length} รายการ`;

    if (list.length === 0) {
      listContentHtml = `
        <div class="empty-state">
          <div style="font-size:2.4rem;">${state.statusFilter === 'fixed' ? '🛠️' : '📋'}</div>
          <h3>${state.statusFilter === 'fixed' ? `ยังไม่มีรายการที่แก้ไขเสร็จในเดือน ${escapeHtml(formatThaiMonth(state.selectedMonth))}` : `ยังไม่มีรายการที่ตรวจแล้วในเดือน ${escapeHtml(formatThaiMonth(state.selectedMonth))}`}</h3>
          <p>${state.statusFilter === 'fixed' ? 'เมื่ออัปโหลด <strong>รูปถ่ายหลังแก้ไขเสร็จ</strong> หรือเลือกสถานะ <strong>แก้ไขเสร็จ</strong> รายการจะย้ายมาอยู่ในกลุ่มนี้อัตโนมัติ' : 'สลับไปแท็บ <strong>ยังไม่ตรวจ</strong> เพื่อเลือกอุปกรณ์และกดตรวจได้ทันที'}</p>
        </div>
      `;
    } else {
      listContentHtml = `
        <div class="record-list">
          ${sliced
            .map((item) => {
              const effectiveSt = getEffectiveStatus(item);
              const recPhotos = getRecordPhotoValues(item);
              const thumbPhoto = item.PhotoAfterRepair || (recPhotos[0] && recPhotos[0].url) || '';
              const photoCountTag = recPhotos.length > 1 ? ` (${recPhotos.length} รูป)` : '';
              const isLatestCard = latestIndex.isLatest(item.record || item);
              const thumb = thumbPhoto && isLatestCard
                ? buildPhotoImgTag(thumbPhoto, 'รูปอุปกรณ์', 'loading="lazy"')
                : `<img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" style="object-fit:contain;padding:6px;background:#fff;" />`;
              return `
                <div class="record-card" data-detail-id="${escapeHtml(item.ID)}" role="button" tabindex="0">
                  <div class="record-thumb">${thumb}</div>
                  <div class="record-info">
                    <div class="record-title">
                      <span>${escapeHtml(item.Title)}</span>
                      ${getPlantBadgeHtml(item.Plant)}
                      ${getStatusBadgeHtml(effectiveSt)}
                      ${item._carriedOver ? `<span class="carryover-badge">📌 ค้างจาก ${escapeHtml(formatThaiMonth(item._originMonth))}</span>` : ''}
                    </div>
                    <div class="record-meta">📍 ${escapeHtml(item.Location || 'ไม่ระบุสถานที่')}</div>
                    <div class="record-submeta">
                      📅 ${escapeHtml(item.InspectDate || '-')}
                      ${item.InspectorName ? ` • 👤 ${escapeHtml(item.InspectorName)}` : ''}
                      ${thumbPhoto ? (isLatestCard ? ` • 📷 รูปล่าสุด${photoCountTag}` : ` • 🔗 ลิงก์รูปย้อนหลัง${photoCountTag}`) : ''}
                      ${item.PhotoAfterRepair && isLatestCard ? ' • 🛠️ รูปหลังแก้ไข' : ''}
                    </div>
                  </div>
                  <div style="color:var(--emerald-600);font-size:1.3rem;font-weight:700;">›</div>
                </div>
              `;
            })
            .join('')}
        </div>
        ${
          list.length > sliced.length
            ? `<div class="load-more-wrap">
                <button type="button" class="btn btn-mint btn-sm" id="btn-load-more">แสดงเพิ่มอีก 60 รายการ</button>
              </div>`
            : ''
        }
      `;
    }
  } else if (state.browseTab === 'registry') {
    let list = [...st.masterItems];
    if (q) {
      list = list.filter((item) => {
        const hay = `${item.Title || ''} ${item.Location || ''} ${item.EmType || ''} ${item.Status || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }
    const sliced = list.slice(0, state.browseLimit);
    visibleCountText = `ทะเบียนในหมวดนี้ ${sliced.length} จาก ${list.length} รายการ (จาก SharePoint EMMaster_List + Google Sheets)`;

    if (list.length === 0) {
      listContentHtml = `
        <div class="empty-state">
          <div style="font-size:2.4rem;">📋</div>
          <h3>ไม่พบข้อมูลทะเบียนอุปกรณ์ในหมวดนี้</h3>
          <p>สามารถเพิ่มรหัสอุปกรณ์ใหม่ได้ที่หน้าทะเบียนอุปกรณ์หลัก</p>
        </div>
      `;
    } else {
      const checkedTitleSet = new Set(st.checkedItems.map((c) => String(c.Title || '').trim().toLowerCase()));
      listContentHtml = `
        <div class="record-list">
          ${sliced
            .map((item) => {
              const isCheckedMonth = checkedTitleSet.has(String(item.Title || '').trim().toLowerCase());
              return `
                <div class="record-card" data-open-equip-code="${escapeHtml(item.Title)}" role="button" tabindex="0">
                  <div class="record-thumb">
                    <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" style="object-fit:contain;padding:6px;background:#fff;" />
                  </div>
                  <div class="record-info">
                    <div class="record-title">
                      <span>${escapeHtml(item.Title)}</span>
                      ${getPlantBadgeHtml(inferPlant(item))}
                      ${isCheckedMonth ? '<span class="status-badge normal">ตรวจแล้วเดือนนี้</span>' : getStatusBadgeHtml(item.Status || 'ปกติ')}
                    </div>
                    <div class="record-meta">📍 ${escapeHtml(item.Location || 'ไม่ระบุสถานที่')}</div>
                    <div class="record-submeta">
                      <span class="emtype-tag">${escapeHtml(item.EmType || cat.shortName)}</span>
                      <span>• แตะเพื่อเปิดหน้า QR / ประวัติตรวจ</span>
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-shrink:0;">
                    <button type="button" class="btn btn-mint btn-sm" data-open-qr-code="${escapeHtml(item.Title)}" data-open-qr-loc="${escapeHtml(item.Location || '')}">QR</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        ${
          list.length > sliced.length
            ? `<div class="load-more-wrap">
                <button type="button" class="btn btn-mint btn-sm" id="btn-load-more">
                  แสดงเพิ่มอีก 60 รายการ (เหลืออีก ${list.length - sliced.length} รายการ)
                </button>
              </div>`
            : ''
        }
      `;
    }
  } else {
    // 'history' — all months (filtered by active Plant)
    let list = [...filteredHistoryRecords];
    if (q) {
      list = list.filter((r) => {
        const hay = `${r.Title || ''} ${r.Location || ''} ${r.InspectorName || ''} ${r.Remark || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }
    if (state.statusFilter === 'normal') {
      list = list.filter((r) => !isRecordFixed(r) && String(r.Status || '').trim() === 'ปกติ');
    } else if (state.statusFilter === 'abnormal') {
      list = list.filter((r) => !isRecordFixed(r) && String(r.Status || '').trim() && String(r.Status || '').trim() !== 'ปกติ');
    } else if (state.statusFilter === 'fixed') {
      list = list.filter((r) => isRecordFixed(r));
    }
    list.sort((a, b) => {
      const cmp = String(a.InspectDate || a.UpdatedAt || '').localeCompare(String(b.InspectDate || b.UpdatedAt || ''))
        || String(a.Title || '').localeCompare(String(b.Title || ''));
      return state.sortDesc ? -cmp : cmp;
    });
    const sliced = list.slice(0, state.browseLimit);
    visibleCountText = `แสดง ${sliced.length} จาก ${list.length} รายการ`;

    if (list.length === 0) {
      listContentHtml = `
        <div class="empty-state">
          <div style="font-size:2.4rem;">${state.statusFilter === 'fixed' ? '🛠️' : '📜'}</div>
          <h3>${state.statusFilter === 'fixed' ? 'ยังไม่มีรายการที่แก้ไขเสร็จในหมวดนี้' : 'ยังไม่มีประวัติการตรวจในหมวดนี้'}</h3>
          <p>${state.statusFilter === 'fixed' ? 'เมื่ออัปโหลด <strong>รูปถ่ายหลังแก้ไขเสร็จ</strong> หรือเลือกสถานะ <strong>แก้ไขเสร็จ</strong> รายการจะย้ายมาอยู่ในกลุ่มนี้อัตโนมัติ' : 'กดปุ่ม <strong>+ บันทึกตรวจใหม่</strong> ด้านบนเพื่อเริ่มบันทึก'}</p>
        </div>
      `;
    } else {
      listContentHtml = `
        <div class="record-list">
          ${sliced
            .map((item) => {
              const effectiveSt = getEffectiveStatus(item);
              const recPhotos = getRecordPhotoValues(item);
              const thumbPhoto = item.PhotoAfterRepair || (recPhotos[0] && recPhotos[0].url) || '';
              const photoCountTag = recPhotos.length > 1 ? ` (${recPhotos.length} รูป)` : '';
              const isLatestCard = latestIndex.isLatest(item);
              const thumb = thumbPhoto && isLatestCard
                ? buildPhotoImgTag(thumbPhoto, 'รูปอุปกรณ์', 'loading="lazy"')
                : `<img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" style="object-fit:contain;padding:6px;background:#fff;" />`;
              return `
                <div class="record-card" data-detail-id="${escapeHtml(item.ID)}" role="button" tabindex="0">
                  <div class="record-thumb">${thumb}</div>
                  <div class="record-info">
                    <div class="record-title">
                      <span>${escapeHtml(item.Title || '(ไม่ระบุรหัส)')}</span>
                      ${getPlantBadgeHtml(resolveRecPlant(item))}
                      ${getStatusBadgeHtml(effectiveSt)}
                    </div>
                    <div class="record-meta">📍 ${escapeHtml(item.Location || 'ไม่ระบุสถานที่')}</div>
                    <div class="record-submeta">
                      📅 ${escapeHtml(item.InspectDate || '-')}
                      ${item.InspectorName ? ` • 👤 ${escapeHtml(item.InspectorName)}` : ''}
                      ${thumbPhoto ? (isLatestCard ? ` • 📷 รูปล่าสุด${photoCountTag}` : ` • 🔗 ลิงก์รูปย้อนหลัง${photoCountTag}`) : ''}
                      ${item.PhotoAfterRepair && isLatestCard ? ' • 🛠️ รูปหลังแก้ไข' : ''}
                    </div>
                  </div>
                  <div style="color:var(--emerald-600);font-size:1.3rem;font-weight:700;">›</div>
                </div>
              `;
            })
            .join('')}
        </div>
        ${
          list.length > sliced.length
            ? `<div class="load-more-wrap">
                <button type="button" class="btn btn-mint btn-sm" id="btn-load-more">แสดงเพิ่มอีก 60 รายการ</button>
              </div>`
            : ''
        }
      `;
    }
  }

  const emTypesLabel = (cat.masterEmTypes || []).filter((t) => t.startsWith('EM')).join(', ');
  const catFixedCount = st.fixedCount || 0;
  const catRepairCount = st.repairCount || 0;
  const catFaultCount = st.faultCount || 0;
  const catNormalCount = st.normalCount || 0;
  const catCarryOverCount = st.carryOverAbnormalCount || 0;
  const fixedPillCount = state.browseTab === 'history'
    ? filteredHistoryRecords.filter((r) => isRecordFixed(r)).length
    : catFixedCount;
  const abnormalPillCount = state.browseTab === 'history'
    ? filteredHistoryRecords.filter((r) => !isRecordFixed(r) && r.Status && r.Status !== 'ปกติ').length
    : (st.abnormalCount || 0);

  const contentHtml = `
    <!-- Plant Filter Bar (KSP / KPPP) -->
    ${renderPlantFilterHtml({ all: catAllCnt, ksp: catKspCnt, kppp: catKpppCnt })}

    <!-- Month Selector Bar -->
    ${renderMonthBarHtml()}

    <!-- Monthly Progress Summary Banner -->
    <div class="monthly-progress-card">
      <div class="monthly-progress-top">
        <div>
          <div style="font-size:0.96rem;font-weight:700;">
            ${escapeHtml(cat.shortName)} — ${escapeHtml(formatThaiMonth(state.selectedMonth))}
          </div>
          <div style="font-size:0.75rem;opacity:0.86;margin-top:2px;">
            ${escapeHtml(getPlantLabel())} • ${emTypesLabel ? `EmType: ${escapeHtml(emTypesLabel)} • ` : ''}ทะเบียน ${st.totalMaster.toLocaleString()} รายการ
          </div>
        </div>
        <div class="monthly-stats-pills">
          <span class="mp-pill ok">✅ อุปกรณ์ปกติ ${catNormalCount.toLocaleString()}</span>
          <button type="button" class="mp-pill warn mp-pill-btn" data-jump-abnormal="1" title="คลิกเพื่อดูรายการซ่อม/ผิดปกติ">🔧 อยู่ระหว่างซ่อมแซม ${catRepairCount.toLocaleString()}</button>
          <button type="button" class="mp-pill mp-pill-btn" data-jump-abnormal="1" style="background:var(--coral-500);color:#fff;" title="คลิกเพื่อดูรายการผิดปกติ/ซ่อม">⚠️ พบผิดปกติ ${catFaultCount.toLocaleString()}</button>
          <span class="mp-pill fixed">🛠️ แก้ไขเสร็จ ${catFixedCount.toLocaleString()}</span>
        </div>
      </div>
      <div class="emerald-bar-track">
        <div class="emerald-bar-fill" style="width:${st.progressPct}%;"></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.75rem;opacity:0.95;">
        <span>ความคืบหน้าประจำเดือน: <strong>${st.progressPct}%</strong></span>
        ${
          catCarryOverCount > 0
            ? `<button type="button" class="mp-carryover-btn" data-jump-abnormal="1">📌 ค้างแก้ไขจากเดือนก่อน ${catCarryOverCount} รายการ — กดดู ›</button>`
            : ''
        }
        <span>ประวัติสะสม: ${filteredHistoryRecords.length} รายการ</span>
      </div>
    </div>

    <!-- Tabs + Search Toolbar -->
    <div class="toolbar-card">
      <div class="view-tabs" role="tablist">
        <button type="button" class="view-tab-btn tab-pending ${state.browseTab === 'unchecked' ? 'active' : ''}" data-browse-tab="unchecked">
          <span>⏳ ยังไม่ตรวจ</span>
          <span class="tab-badge pending">${st.uncheckedCount}</span>
        </button>
        <button type="button" class="view-tab-btn ${state.browseTab === 'checked' ? 'active' : ''}" data-browse-tab="checked">
          <span>✅ ตรวจแล้ว</span>
          <span class="tab-badge">${st.checkedCount}</span>
        </button>
        <button type="button" class="view-tab-btn ${state.browseTab === 'history' ? 'active' : ''}" data-browse-tab="history">
          <span>📜 ทั้งหมด</span>
          <span class="tab-badge">${filteredHistoryRecords.length}</span>
        </button>
        <button type="button" class="view-tab-btn ${state.browseTab === 'registry' ? 'active' : ''}" data-browse-tab="registry">
          <span>📋 ทะเบียน</span>
          <span class="tab-badge">${st.totalMaster}</span>
        </button>
      </div>

      <div class="search-box">
        <span>🔍</span>
        <input
          type="search"
          id="search-input"
          placeholder="ค้นหารหัสอุปกรณ์ (เช่น FE-EV3-001) หรือสถานที่..."
          value="${escapeHtml(state.searchQuery)}"
        />
      </div>

      <div class="filter-row">
        ${
          state.browseTab === 'unchecked' || state.browseTab === 'registry'
            ? `<span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(visibleCountText)}</span>`
            : `<div class="filter-pills">
                <button class="filter-pill ${state.statusFilter === 'all' ? 'active' : ''}" data-filter="all">ทั้งหมด</button>
                <button class="filter-pill ${state.statusFilter === 'normal' ? 'active' : ''}" data-filter="normal">ปกติ</button>
                <button class="filter-pill ${state.statusFilter === 'abnormal' ? 'active' : ''}" data-filter="abnormal">ผิดปกติ / ซ่อม${abnormalPillCount > 0 ? ` (${abnormalPillCount})` : ''}</button>
                <button class="filter-pill filter-pill-fixed ${state.statusFilter === 'fixed' ? 'active' : ''}" data-filter="fixed">🛠️ แก้ไขเสร็จ${fixedPillCount > 0 ? ` (${fixedPillCount})` : ''}</button>
              </div>`
        }
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="icon-btn" id="btn-refresh" title="รีเฟรชข้อมูล">🔄</button>
          ${state.browseTab !== 'unchecked' && state.browseTab !== 'registry' ? `<button type="button" class="icon-btn" id="btn-sort" title="สลับเรียงลำดับ">${state.sortDesc ? '⬇️' : '⬆️'}</button>` : ''}
          <button type="button" class="btn btn-mint btn-sm" id="btn-export-excel" title="ดึงข้อมูลออกเป็นไฟล์ Excel (.xlsx)">📊 Excel</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-export-pdf" title="ปริ้นหรือบันทึกเป็น PDF">🖨️ PDF / ปริ้น</button>
        </div>
      </div>
    </div>

    ${listContentHtml}
  `;

  renderShell({
    activeNav: `cat:${cat.id}`,
    topbarTitle: escapeHtml(cat.shortName),
    topbarSubtitle: `${escapeHtml(getPlantLabel())} • ${formatThaiMonth(state.selectedMonth)}`,
    topbarActionsHtml: `
      <button type="button" class="btn btn-emerald btn-sm" id="btn-create">➕ บันทึกตรวจใหม่</button>
    `,
    contentHtml
  });

  bindPlantFilterEvents(() => renderBrowseView(cat, false));
  bindMonthBarEvents(() => {
    state.browseLimit = 60;
    renderBrowseView(cat, false);
  });

  document.getElementById('btn-create').addEventListener('click', () => {
    state.formDraft = { InspectDate: getDefaultInspectDateForMonth(state.selectedMonth) };
    navigate(`#/cat/${cat.id}/new`);
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    clearDataCache(cat.sheetName);
    renderBrowseScreen(cat.id, true);
  });

  const sortBtn = document.getElementById('btn-sort');
  if (sortBtn) {
    sortBtn.addEventListener('click', () => {
      state.sortDesc = !state.sortDesc;
      renderBrowseView(cat, false);
    });
  }

  document.getElementById('btn-export-excel').addEventListener('click', () => {
    if (state.browseTab === 'unchecked' || state.browseTab === 'registry') {
      const cols = [
        { key: 'Title', label: 'รหัสอุปกรณ์' },
        { key: 'EmType', label: 'ประเภท (EmType)' },
        { key: 'Plant', label: 'โรงงาน' },
        { key: 'Location', label: 'สถานที่ติดตั้ง' },
        { key: 'Status', label: 'สถานะ' }
      ];
      const exportRows = state.browseTab === 'registry' ? st.masterItems : st.uncheckedItems;
      const suffix = state.browseTab === 'registry' ? 'ทะเบียน' : `ยังไม่ตรวจ_${state.selectedMonth}`;
      const fmt = exportSheetToExcel(`${cat.sheetName}_${suffix}`, exportRows, cols);
      showToast(`ส่งออกข้อมูลเป็น ${fmt.toUpperCase()} เรียบร้อยแล้ว`, 'success');
    } else {
      const rows = state.browseTab === 'checked' ? st.checkedItems.map((c) => c.record || c) : filteredHistoryRecords;
      const fmt = exportSheetToExcel(`${cat.sheetName}_${state.selectedMonth}`, rows, cat.fields);
      showToast(`ส่งออกไฟล์ Excel (.${fmt}) เรียบร้อยแล้ว`, 'success');
    }
  });

  document.getElementById('btn-export-pdf').addEventListener('click', () => {
    const plantShort = state.plantFilter === 'KSP' ? 'KSP' : state.plantFilter === 'KPPP' ? 'KPPP' : 'KSP / KPPP';
    if (state.browseTab === 'unchecked' || state.browseTab === 'registry') {
      const targetList = state.browseTab === 'registry' ? st.masterItems : st.uncheckedItems;
      if (cat.id === 'deluge_valve') {
        printDelugeValvePdf(cat, targetList, { isBlank: true });
        return;
      }
      const fakeCat = {
        ...cat,
        reportTitle: state.browseTab === 'registry' ? `${cat.shortName} Master Equipment Registry` : `${cat.shortName} Unchecked Equipment List`,
        fields: [
          { key: 'Title', label: 'รหัสอุปกรณ์' },
          { key: 'Plant', label: 'โรงงาน' },
          { key: 'Location', label: 'สถานที่ติดตั้ง' },
          { key: 'EmType', label: 'ประเภท' },
          { key: 'Status', label: 'สถานะ' }
        ]
      };
      printCategoryListPdf(
        fakeCat,
        targetList,
        `${state.browseTab === 'registry' ? 'ทะเบียนอุปกรณ์' : 'รายการที่ยังไม่ตรวจ'} • ${getPlantLabel()} • ${formatThaiMonth(state.selectedMonth)}`,
        { plantShort, selectedMonth: state.selectedMonth, isUnchecked: true }
      );
    } else {
      const rows = state.browseTab === 'checked' ? st.checkedItems.map((c) => c.record || c) : filteredHistoryRecords;
      if (cat.id === 'deluge_valve') {
        printDelugeValvePdf(cat, rows);
      } else if (cat.id === 'fire_pump' && rows.length === 1) {
        printSingleRecordPdf(cat, rows[0]);
      } else {
        const lbl = state.browseTab === 'checked' ? 'รายการที่ตรวจแล้ว' : 'ประวัติการตรวจทั้งหมด';
        printCategoryListPdf(
          cat,
          rows,
          `${lbl} • ${getPlantLabel()} • ${formatThaiMonth(state.selectedMonth)}`,
          { plantShort, selectedMonth: state.selectedMonth, isUnchecked: false }
        );
      }
    }
  });

  appEl.querySelectorAll('[data-browse-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.browseTab = btn.dataset.browseTab;
      state.browseLimit = 60;
      renderBrowseView(cat, false);
    });
  });

  const searchInput = document.getElementById('search-input');
  searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    state.browseLimit = 60;
    renderBrowseView(cat, false);
    const nextInput = document.getElementById('search-input');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    }
  });

  appEl.querySelectorAll('[data-jump-abnormal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.browseTab = 'checked';
      state.statusFilter = 'abnormal';
      state.browseLimit = 60;
      renderBrowseView(cat, false);
    });
  });

  appEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.filter;
      renderBrowseView(cat, false);
    });
  });

  appEl.querySelectorAll('[data-quick-inspect-title]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.formDraft = {
        Title: btn.dataset.quickInspectTitle,
        Location: btn.dataset.quickInspectLoc,
        InspectDate: getDefaultInspectDateForMonth(state.selectedMonth)
      };
      navigate(`#/cat/${cat.id}/new`);
    });
  });

  appEl.querySelectorAll('[data-open-qr-code]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openQrPrintModal(btn.dataset.openQrCode, btn.dataset.openQrLoc, cat);
    });
  });

  appEl.querySelectorAll('[data-open-equip-code]').forEach((card) => {
    card.addEventListener('click', () => {
      navigate(`#/equip/${encodeURIComponent(cat.id)}/${encodeURIComponent(card.dataset.openEquipCode)}`);
    });
  });

  appEl.querySelectorAll('[data-detail-id]').forEach((card) => {
    card.addEventListener('click', () => navigate(`#/cat/${cat.id}/detail/${card.dataset.detailId}`));
  });

  const loadMoreBtn = document.getElementById('btn-load-more');
  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      state.browseLimit += 60;
      renderBrowseView(cat, false);
    });
  }
}

/* ==================== DETAIL SCREEN ==================== */
async function renderDetailScreen(catId, recordId) {
  const cat = getCategoryById(catId);
  if (!cat) return navigate('#/');

  if (!state.masterRecords.length) {
    state.masterRecords = await getMasterEquipment(false);
  }

  let effectiveList = getEffectiveRecordsForCategory(cat);
  let record = effectiveList.find((r) => String(r.ID) === String(recordId));
  if (!record || state.currentCategoryId !== catId) {
    renderShell({
      activeNav: `cat:${cat.id}`,
      topbarTitle: escapeHtml(cat.shortName),
      topbarSubtitle: 'กำลังโหลดรายละเอียด...',
      contentHtml: `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดรายละเอียด...</p></div>`
    });
    try {
      state.records = await listRecords(cat.sheetName);
      state.allRecordsBySheet[cat.sheetName] = state.records;
      state.currentCategoryId = catId;
      effectiveList = getEffectiveRecordsForCategory(cat);
      record = effectiveList.find((r) => String(r.ID) === String(recordId));
    } catch (err) {
      showToast(`โหลดรายละเอียดไม่สำเร็จ: ${err.message}`, 'error');
    }
  }

  if (!record) {
    showToast('ไม่พบรายการที่เลือก', 'error');
    navigate(`#/cat/${cat.id}`);
    return;
  }

  const photoFields = cat.fields.filter((f) => f.type === 'photo');
  const latestIndex = buildEquipmentLatestIndex(cat, effectiveList);
  const latestForEquip = latestIndex.getLatestFor(record);
  const isLatestForEquip = latestIndex.isLatest(record);
  const olderPhotoRecords = latestIndex.getOlderPhotoRecords(record);

  const rowsHtml = cat.fields
    .map((f) => {
      if (f.type === 'section') {
        return `<div class="detail-section-banner">${escapeHtml(f.label)}</div>`;
      }
      if (f.type === 'photo') {
        const rawPhoto = String(record[f.key] || '').trim();
        if (!rawPhoto) {
          // For multi-photo categories (e.g. Fire Pump 10 slots), avoid spamming empty rows for Photo02..Photo10
          if (photoFields.length > 2 && f.key !== 'PhotoEqiupment' && f.key !== 'PhotoAfterRepair') {
            return '';
          }
          return `
            <div class="detail-row">
              <div class="detail-label">📷 ${escapeHtml(f.label)}</div>
              <div class="detail-value"><span style="color:var(--text-muted);">ยังไม่ได้แนบรูปภาพ</span></div>
            </div>
          `;
        }
        if (!isLatestForEquip) {
          return `
            <div class="detail-row">
              <div class="detail-label">🔗 ${escapeHtml(f.label)} <span class="photo-history-tag">ย้อนหลัง</span></div>
              <div class="detail-value">
                ${buildPhotoLinkHtml(rawPhoto, `เปิดดู${f.label}`)}
              </div>
            </div>
          `;
        }
        const photoSrc = normalizePhotoUrl(rawPhoto);
        const viewUrl = getPhotoViewLinkUrl(rawPhoto);
        return `
          <div class="detail-row">
            <div class="detail-label">📷 ${escapeHtml(f.label)}</div>
            <div class="detail-inline-photo-wrap">
              <div class="detail-inline-photo" data-lightbox="${escapeHtml(photoSrc)}" data-caption="${escapeHtml(f.label)}" role="button" tabindex="0" title="คลิกเพื่อดูรูปขยาย">
                ${buildPhotoImgTag(rawPhoto, f.label)}
                <div class="detail-photo-cap">🔍 คลิกเพื่อดูรูปขยาย</div>
              </div>
              ${viewUrl ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="detail-photo-link">เปิดรูปเต็ม ↗</a>` : ''}
            </div>
          </div>
        `;
      }
      const val = f.type === 'status' ? getEffectiveStatus(record) : record[f.key];
      let renderedVal = escapeHtml(val || '-');
      if (f.type === 'status' || f.type === 'check' || f.type === 'passfail') {
        renderedVal = val ? getStatusBadgeHtml(val) : '<span style="color:var(--text-muted);">-</span>';
      } else if (f.type === 'gps' && val) {
        const cleanCoords = String(val).replace(/\s+/g, '');
        renderedVal = `
          <span>${escapeHtml(val)}</span>
          <a href="https://maps.google.com/?q=${encodeURIComponent(cleanCoords)}" target="_blank" rel="noopener noreferrer"
             style="margin-left:8px;color:var(--emerald-700);font-weight:600;text-decoration:underline;">
            เปิดแผนที่ ↗
          </a>
        `;
      }
      return `
        <div class="detail-row">
          <div class="detail-label">${escapeHtml(f.label)}</div>
          <div class="detail-value">${renderedVal}</div>
        </div>
      `;
    })
    .join('');

  const photosWithValue = photoFields.filter((f) => String(record[f.key] || '').trim());
  const photosHtml = photosWithValue.length
    ? isLatestForEquip
      ? `
        <div class="detail-card">
          <div class="detail-row" style="border-bottom:1px solid var(--border);">
            <div class="detail-label">📷 รูปถ่ายครั้งล่าสุด (${photosWithValue.length} รูป) — คลิกที่รูปเพื่อขยาย</div>
          </div>
          <div class="detail-photo-grid">
            ${photosWithValue
              .map((f) => {
                const photoSrc = normalizePhotoUrl(record[f.key]);
                return `
                  <div class="detail-photo-box" data-lightbox="${escapeHtml(photoSrc)}" data-caption="${escapeHtml(f.label)}" role="button" tabindex="0">
                    ${buildPhotoImgTag(record[f.key], f.label)}
                    <div class="detail-photo-cap">${escapeHtml(f.label)}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : `
        <div class="detail-card">
          <div class="detail-row" style="border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="detail-label">🔗 รูปถ่ายย้อนหลัง (${photosWithValue.length} รูป) — เก็บเป็นลิงก์ (แสดงรูปเฉพาะครั้งล่าสุด)</div>
            ${
              latestForEquip
                ? `<button type="button" class="btn btn-mint btn-sm" id="btn-jump-latest" data-jump-id="${escapeHtml(latestForEquip.ID)}">ดูครั้งล่าสุด (${escapeHtml(latestForEquip.InspectDate || `#${latestForEquip.ID}`)}) ›</button>`
                : ''
            }
          </div>
          <div class="photo-history-list">
            <div class="photo-history-links">
              ${photosWithValue.map((f) => buildPhotoLinkHtml(record[f.key], f.label)).join('')}
            </div>
          </div>
        </div>
      `
    : '';

  const olderPhotosHtml = olderPhotoRecords.length
    ? `
      <div class="detail-card">
        <div class="detail-row" style="border-bottom:1px solid var(--border);">
          <div class="detail-label">🔗 ลิงก์รูปถ่ายย้อนหลังของอุปกรณ์นี้ (${olderPhotoRecords.length} รอบตรวจก่อนหน้า)</div>
        </div>
        <div class="photo-history-list">
          ${olderPhotoRecords
            .map(
              (entry) => `
            <div class="photo-history-item">
              <div class="photo-history-meta">
                <span>📅 ${escapeHtml(entry.record.InspectDate || '-')} ${entry.record.InspectorName ? `• 👤 ${escapeHtml(entry.record.InspectorName)}` : ''}</span>
                <button type="button" class="photo-history-rec-btn" data-jump-id="${escapeHtml(entry.record.ID)}">ดูรายการ #${escapeHtml(entry.record.ID)} ›</button>
              </div>
              <div class="photo-history-links">
                ${entry.photos.map((p) => buildPhotoLinkHtml(p.rawUrl, p.label)).join('')}
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  const contentHtml = `
    <div class="detail-hero">
      <div>
        <div style="font-size:1.3rem;font-weight:700;">
          ${escapeHtml(record.Title || '(ไม่ระบุรหัส)')}
        </div>
        <div style="font-size:0.88rem;opacity:0.92;margin-top:4px;">
          📍 ${escapeHtml(record.Location || '-')}
        </div>
        <div style="font-size:0.8rem;opacity:0.85;margin-top:4px;">
          📅 วันที่ตรวจ: ${escapeHtml(record.InspectDate || '-')}
          ${record.InspectorName ? ` • 👤 ${escapeHtml(record.InspectorName)}` : ''}
        </div>
      </div>
      <div>${getStatusBadgeHtml(getEffectiveStatus(record))}</div>
    </div>

    ${photosHtml}

    <div class="detail-card">
      ${rowsHtml}
    </div>

    ${olderPhotosHtml}

    <div style="display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;">
      <button type="button" class="btn btn-outline" id="btn-back-list">‹ กลับหน้ารายการ</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${record.Title ? '<button type="button" class="btn btn-mint" id="btn-detail-qr-page">🏷️ หน้า QR อุปกรณ์</button>' : ''}
        <button type="button" class="btn btn-mint" id="btn-detail-excel">📊 Excel</button>
        <button type="button" class="btn btn-outline" id="btn-detail-pdf">🖨️ ปริ้น / PDF</button>
        <button type="button" class="btn btn-coral" id="btn-delete-bottom">🗑️ ลบรายการ</button>
        <button type="button" class="btn btn-emerald" id="btn-edit-bottom">✏️ แก้ไขข้อมูล</button>
      </div>
    </div>
  `;

  renderShell({
    activeNav: `cat:${cat.id}`,
    topbarTitle: `${escapeHtml(cat.shortName)} — #${escapeHtml(record.ID)}`,
    topbarSubtitle: escapeHtml(cat.thaiName),
    topbarActionsHtml: `
      <button type="button" class="icon-btn" id="btn-top-back" title="กลับหน้ารายการ">‹</button>
      <button type="button" class="icon-btn" id="btn-top-pdf" title="ปริ้น / บันทึก PDF">🖨️</button>
      <button type="button" class="icon-btn coral" id="btn-delete" title="ลบรายการ">🗑️</button>
      <button type="button" class="icon-btn emerald" id="btn-edit" title="แก้ไขรายการ">✏️</button>
    `,
    contentHtml
  });

  const goBack = () => navigate(`#/cat/${cat.id}`);
  const goEdit = () => {
    if (record._simulated) {
      state.formDraft = {
        Title: record.Title,
        Location: record.Location,
        InspectDate: getDefaultInspectDateForMonth(state.selectedMonth)
      };
      showToast('เปิดฟอร์มบันทึกผลตรวจจริงสำหรับอุปกรณ์นี้', 'info');
      navigate(`#/cat/${cat.id}/new`);
      return;
    }
    navigate(`#/cat/${cat.id}/edit/${record.ID}`);
  };
  const doDelete = () => {
    if (record._simulated) {
      showToast('รายการนี้เป็นข้อมูลตัวอย่าง (กดปิด "โหมดตัวอย่าง 100%" เพื่อดูข้อมูลจริง)', 'info');
      return;
    }
    openConfirmModal(
      'ยืนยันการลบรายการ',
      `ต้องการลบรายการตรวจ "${record.Title || record.ID}" ใช่หรือไม่? การลบไม่สามารถย้อนกลับได้`,
      async () => {
        try {
          await deleteRecord(cat.sheetName, record.ID);
          delete state.allRecordsBySheet[cat.sheetName];
          state.allDataLoaded = false;
          showToast('ลบรายการเรียบร้อยแล้ว', 'success');
          navigate(`#/cat/${cat.id}`);
        } catch (err) {
          showToast(`ลบไม่สำเร็จ: ${err.message}`, 'error');
        }
      }
    );
  };

  document.getElementById('btn-top-back').addEventListener('click', goBack);
  document.getElementById('btn-back-list').addEventListener('click', goBack);
  document.getElementById('btn-top-pdf').addEventListener('click', () => printSingleRecordPdf(cat, record));
  document.getElementById('btn-detail-pdf').addEventListener('click', () => printSingleRecordPdf(cat, record));
  document.getElementById('btn-detail-excel').addEventListener('click', () => {
    const fmt = exportSheetToExcel(`${cat.sheetName}_${record.Title || record.ID}`, [record], cat.fields);
    showToast(`ส่งออกไฟล์ Excel (.${fmt}) เรียบร้อยแล้ว`, 'success');
  });
  const detailQrPageBtn = document.getElementById('btn-detail-qr-page');
  if (detailQrPageBtn && record.Title) {
    detailQrPageBtn.addEventListener('click', () => {
      navigate(`#/equip/${encodeURIComponent(cat.id)}/${encodeURIComponent(record.Title)}`);
    });
  }
  document.getElementById('btn-edit').addEventListener('click', goEdit);
  document.getElementById('btn-edit-bottom').addEventListener('click', goEdit);
  document.getElementById('btn-delete').addEventListener('click', doDelete);
  document.getElementById('btn-delete-bottom').addEventListener('click', doDelete);

  appEl.querySelectorAll('[data-lightbox]').forEach((box) => {
    box.addEventListener('click', () => openPhotoLightbox(box.dataset.lightbox, box.dataset.caption));
  });

  appEl.querySelectorAll('[data-jump-id]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(`#/cat/${cat.id}/detail/${btn.dataset.jumpId}`));
  });
}

/* ==================== CREATE / EDIT FORM SCREEN ==================== */
async function renderFormScreen(catId, mode, recordId = null) {
  const cat = getCategoryById(catId);
  if (!cat) return navigate('#/');

  let initialData = {};
  if (mode === 'edit' && recordId) {
    let record = state.records.find((r) => String(r.ID) === String(recordId));
    if (!record) {
      try {
        state.records = await listRecords(cat.sheetName);
        record = state.records.find((r) => String(r.ID) === String(recordId));
      } catch {
        // handled below
      }
    }
    if (!record) {
      showToast('ไม่พบข้อมูลสำหรับแก้ไข', 'error');
      return navigate(`#/cat/${cat.id}`);
    }
    initialData = { ...record };
    if (isRecordFixed(initialData)) {
      initialData.Status = 'แก้ไขเสร็จ';
    }
  } else {
    initialData = {
      InspectDate: getDefaultInspectDateForMonth(state.selectedMonth),
      Status: 'ปกติ',
      ...state.formDraft
    };
    cat.fields.forEach((f) => {
      if (f.type === 'section') return;
      if (f.type === 'check' && !initialData[f.key]) {
        initialData[f.key] = 'ปกติ';
      } else if (f.type === 'passfail' && !initialData[f.key]) {
        initialData[f.key] = 'ผ่าน';
      } else if (f.type === 'cycle' && !initialData[f.key]) {
        initialData[f.key] = 'รายปี';
      } else if (f.key === 'PlantName' && !initialData[f.key]) {
        initialData[f.key] = 'KSP / KPPP';
      } else if (f.key === 'VerifierName' && !initialData[f.key]) {
        initialData[f.key] = 'นาย อิทธิวัฒน์ สามแท่น';
      } else if (f.key === 'ApproverName' && !initialData[f.key]) {
        initialData[f.key] = 'นาย มิตรภาพ มีคุณ';
      }
    });
    state.formDraft = {};
  }

  if (!state.masterRecords.length) {
    state.masterRecords = await getMasterEquipment(false);
  }
  const catMasterItems = state.masterRecords.filter((m) => matchesCategoryEmType(cat, m.EmType));
  const autocompletePool = catMasterItems.length > 0 ? catMasterItems : state.masterRecords;

  const formValues = { ...initialData };

  const renderFieldHtml = (f) => {
    if (f.type === 'section') {
      return `<div class="form-section-banner">${escapeHtml(f.label)}</div>`;
    }
    const val = formValues[f.key] !== undefined && formValues[f.key] !== null ? String(formValues[f.key]) : '';
    const star = f.required ? '<span class="req-star">*</span>' : '';

    if (f.type === 'check' || f.type === 'passfail') {
      const choices = f.type === 'passfail' ? PASS_FAIL_CHOICES : CHECK_CHOICES;
      return `
        <div class="field-group" data-field-group="${escapeHtml(f.key)}">
          <label class="field-label">${escapeHtml(f.label)} ${star}</label>
          <div class="check-pills">
            ${choices.map((opt) => {
              const selClass =
                val === opt
                  ? opt === 'ปกติ' || opt === 'ผ่าน'
                    ? 'selected-normal'
                    : opt === 'ผิดปกติ' || opt === 'ไม่ผ่าน'
                    ? 'selected-abnormal'
                    : 'selected-na'
                  : '';
              return `<button type="button" class="check-pill ${selClass}" data-check-key="${escapeHtml(f.key)}" data-check-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (f.type === 'status') {
      return `
        <div class="field-group" data-field-group="${escapeHtml(f.key)}">
          <label class="field-label">${escapeHtml(f.label)} ${star}</label>
          <div class="check-pills check-pills-4">
            ${STATUS_CHOICES.map((opt) => {
              const selClass =
                val === opt
                  ? opt === 'ปกติ'
                    ? 'selected-normal'
                    : opt === 'ผิดปกติ'
                    ? 'selected-abnormal'
                    : opt === 'แก้ไขเสร็จ'
                    ? 'selected-fixed'
                    : 'selected-repair'
                  : '';
              return `<button type="button" class="check-pill ${selClass}" data-status-key="${escapeHtml(f.key)}" data-status-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (f.type === 'cycle') {
      return `
        <div class="field-group" data-field-group="${escapeHtml(f.key)}">
          <label class="field-label">${escapeHtml(f.label)} ${star}</label>
          <div class="check-pills check-pills-4">
            ${CYCLE_CHOICES.map((opt) => {
              const selClass = val === opt ? 'selected-normal' : '';
              return `<button type="button" class="check-pill ${selClass}" data-cycle-key="${escapeHtml(f.key)}" data-cycle-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (f.type === 'gps') {
      const fid = fieldId(f.key);
      return `
        <div class="field-group">
          <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
          <div class="input-with-btn">
            <input class="form-input" id="${fid}" name="${escapeHtml(f.key)}" type="text"
              value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder || '')}" />
            <button type="button" class="btn btn-mint btn-sm" data-get-gps="${escapeHtml(f.key)}">📍 ดึง GPS</button>
          </div>
        </div>
      `;
    }

    if (f.type === 'date') {
      const fid = fieldId(f.key);
      const defaultDateVal = f.required ? (val || getTodayIso()) : val;
      return `
        <div class="field-group">
          <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
          <input class="form-input" id="${fid}" name="${escapeHtml(f.key)}" type="date"
            value="${escapeHtml(defaultDateVal)}" ${f.required ? 'required' : ''} />
        </div>
      `;
    }

    if (f.type === 'number') {
      const fid = fieldId(f.key);
      return `
        <div class="field-group">
          <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
          <input class="form-input" id="${fid}" name="${escapeHtml(f.key)}" type="number" min="0" step="1"
            value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder || '0')}" />
        </div>
      `;
    }

    if (f.type === 'textarea') {
      const fid = fieldId(f.key);
      return `
        <div class="field-group">
          <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
          <textarea class="form-textarea" id="${fid}" name="${escapeHtml(f.key)}"
            placeholder="${escapeHtml(f.placeholder || '')}">${escapeHtml(val)}</textarea>
        </div>
      `;
    }

    if (f.type === 'select') {
      const fid = fieldId(f.key);
      const listId = `dl_${fid}`;
      const opts = (f.options || []).map((o) => `<option value="${escapeHtml(o)}"></option>`).join('');
      return `
        <div class="field-group">
          <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
          <input class="form-input" id="${fid}" name="${escapeHtml(f.key)}" list="${listId}"
            value="${escapeHtml(val)}" placeholder="เลือกหรือพิมพ์ข้อความ..." ${f.required ? 'required' : ''} />
          <datalist id="${listId}">${opts}</datalist>
        </div>
      `;
    }

    if (f.type === 'photo') {
      return `
        <div class="field-group">
          <label class="field-label">${escapeHtml(f.label)} ${star}</label>
          <div class="photo-upload-box" data-photo-box="${escapeHtml(f.key)}"></div>
        </div>
      `;
    }

    const fid = fieldId(f.key);
    const extraDatalist = f.key === 'Title' && autocompletePool.length ? `list="dl_master_titles"` : '';

    return `
      <div class="field-group">
        <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
        <input class="form-input" id="${fid}" name="${escapeHtml(f.key)}" type="text"
          value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder || '')}" ${extraDatalist} ${f.required ? 'required' : ''} />
      </div>
    `;
  };

  const masterDatalistHtml = `
    <datalist id="dl_master_titles">
      ${autocompletePool
        .slice(0, 700)
        .map((m) => `<option value="${escapeHtml(m.Title)}">${escapeHtml(m.Location || '')}</option>`)
        .join('')}
    </datalist>
  `;

  const equipPhotoFields = cat.fields.filter((f) => f.type === 'photo' && f.key !== 'PhotoAfterRepair');
  const hasMultiEquipPhotos = equipPhotoFields.length > 1;
  const firstEquipPhotoKey = equipPhotoFields[0] ? equipPhotoFields[0].key : '';
  const nonPhotoOrAfterFieldsHtml = [];
  let multiPhotoGridRendered = false;

  cat.fields.forEach((f) => {
    if (hasMultiEquipPhotos && f.type === 'photo' && f.key !== 'PhotoAfterRepair') {
      if (!multiPhotoGridRendered && f.key === firstEquipPhotoKey) {
        multiPhotoGridRendered = true;
        nonPhotoOrAfterFieldsHtml.push(`
          <div class="multi-photo-section">
            <div class="multi-photo-header">
              <div>
                <div class="field-label" style="margin:0;">📷 รูปถ่ายอุปกรณ์ (แนบได้สูงสุด ${equipPhotoFields.length} รูป)</div>
                <div id="multi-photo-count" style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">แนบแล้ว 0 / ${equipPhotoFields.length} รูป</div>
              </div>
              <label class="btn btn-emerald btn-sm" style="margin:0;">
                🖼️ เลือกหลายรูปพร้อมกัน
                <input type="file" accept="image/*" multiple id="multi-photo-input" style="display:none;" />
              </label>
            </div>
            <div class="multi-photo-grid">
              ${equipPhotoFields.map(renderFieldHtml).join('')}
            </div>
          </div>
        `);
      }
      return;
    }
    nonPhotoOrAfterFieldsHtml.push(renderFieldHtml(f));
  });

  const contentHtml = `
    <div class="form-helper-bar">
      <span style="font-size:0.84rem;color:var(--emerald-900);font-weight:500;">
        💡 สแกน QR หรือพิมพ์รหัสเพื่อดึงสถานที่อัตโนมัติ
      </span>
      <button type="button" class="btn btn-emerald btn-sm" id="btn-mark-all-ok">✅ ปกติทั้งหมด</button>
    </div>

    <form id="inspection-form" class="form-card" novalidate>
      ${masterDatalistHtml}
      ${nonPhotoOrAfterFieldsHtml.join('')}

      <div style="display:flex;gap:10px;padding-top:8px;">
        <button type="button" class="btn btn-outline" id="btn-bottom-cancel" style="flex:1;">ยกเลิก</button>
        <button type="submit" class="btn btn-emerald" id="btn-submit-form" style="flex:2;">
          💾 บันทึกข้อมูล
        </button>
      </div>
    </form>
  `;

  renderShell({
    activeNav: `cat:${cat.id}`,
    topbarTitle: `${mode === 'edit' ? 'แก้ไขรายการ' : 'บันทึกตรวจใหม่'} — ${escapeHtml(cat.shortName)}`,
    topbarSubtitle: escapeHtml(cat.sheetName),
    topbarActionsHtml: `
      <button type="button" class="btn btn-coral btn-sm" id="btn-form-scan-qr">📷 ScanQR</button>
      <button type="button" class="icon-btn emerald" id="btn-top-submit" title="บันทึกข้อมูล">✓</button>
    `,
    contentHtml
  });

  const goBack = () => {
    if (mode === 'edit' && recordId) {
      navigate(`#/cat/${cat.id}/detail/${recordId}`);
    } else {
      navigate(`#/cat/${cat.id}`);
    }
  };
  document.getElementById('btn-bottom-cancel').addEventListener('click', goBack);

  if (mode === 'create') {
    const gpsField = cat.fields.find((f) => f.type === 'gps');
    if (gpsField && !formValues[gpsField.key]) {
      requestGpsCoordinates()
        .then((coords) => {
          formValues[gpsField.key] = coords;
          const inp = document.getElementById(fieldId(gpsField.key));
          if (inp && !inp.value) inp.value = coords;
        })
        .catch(() => {});
    }
  }

  const titleInput = document.getElementById(fieldId('Title'));
  const locationInput = document.getElementById(fieldId('Location'));
  if (titleInput && locationInput) {
    titleInput.addEventListener('change', () => {
      const code = titleInput.value.trim().toLowerCase();
      const found = state.masterRecords.find((m) => String(m.Title || '').trim().toLowerCase() === code);
      if (found && found.Location && !locationInput.value.trim()) {
        locationInput.value = found.Location;
        formValues.Location = found.Location;
        showToast(`ดึงสถานที่อัตโนมัติ: ${found.Location}`, 'success');
      }
    });
  }

  document.getElementById('btn-form-scan-qr').addEventListener('click', () => {
    openQrScannerModal((rawScanned) => {
      const parsed = parseScannedQrPayload(rawScanned);
      const code = parsed.code || String(rawScanned || '').trim();
      if (!code) return;
      if (titleInput) titleInput.value = code;
      formValues.Title = code;
      const found = state.masterRecords.find((m) => String(m.Title || '').trim().toLowerCase() === code.trim().toLowerCase());
      if (found && found.Location && locationInput) {
        locationInput.value = found.Location;
        formValues.Location = found.Location;
        showToast(`สแกนสำเร็จ: ${found.Title} (${found.Location})`, 'success');
      } else {
        showToast(`กรอกรหัส "${code}" แล้ว`, 'success');
      }
    });
  });

  document.getElementById('btn-mark-all-ok').addEventListener('click', () => {
    cat.fields.forEach((f) => {
      if (f.type === 'check' || f.type === 'status') {
        formValues[f.key] = 'ปกติ';
      } else if (f.type === 'passfail') {
        formValues[f.key] = 'ผ่าน';
      }
    });
    syncChecklistUi();
    showToast('ตั้งค่าทุกรายการเป็น "ปกติ / ผ่าน" แล้ว', 'success');
  });

  function syncChecklistUi() {
    appEl.querySelectorAll('[data-check-key]').forEach((btn) => {
      const k = btn.dataset.checkKey;
      const v = btn.dataset.checkVal;
      btn.classList.remove('selected-normal', 'selected-abnormal', 'selected-na');
      if (formValues[k] === v) {
        btn.classList.add(
          v === 'ปกติ' || v === 'ผ่าน'
            ? 'selected-normal'
            : v === 'ผิดปกติ' || v === 'ไม่ผ่าน'
            ? 'selected-abnormal'
            : 'selected-na'
        );
      }
    });
    appEl.querySelectorAll('[data-status-key]').forEach((btn) => {
      const k = btn.dataset.statusKey;
      const v = btn.dataset.statusVal;
      btn.classList.remove('selected-normal', 'selected-abnormal', 'selected-repair', 'selected-fixed');
      if (formValues[k] === v) {
        btn.classList.add(
          v === 'ปกติ'
            ? 'selected-normal'
            : v === 'ผิดปกติ'
            ? 'selected-abnormal'
            : v === 'แก้ไขเสร็จ'
            ? 'selected-fixed'
            : 'selected-repair'
        );
      }
    });
    appEl.querySelectorAll('[data-cycle-key]').forEach((btn) => {
      const k = btn.dataset.cycleKey;
      const v = btn.dataset.cycleVal;
      btn.classList.remove('selected-normal');
      if (formValues[k] === v) btn.classList.add('selected-normal');
    });
  }

  appEl.querySelectorAll('[data-cycle-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      formValues[btn.dataset.cycleKey] = btn.dataset.cycleVal;
      syncChecklistUi();
    });
  });

  appEl.querySelectorAll('[data-check-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.checkKey;
      const v = btn.dataset.checkVal;
      formValues[k] = v;
      if (v === 'ผิดปกติ' || v === 'ไม่ผ่าน') {
        formValues.Status = 'ผิดปกติ';
      }
      syncChecklistUi();
    });
  });

  appEl.querySelectorAll('[data-status-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      formValues[btn.dataset.statusKey] = btn.dataset.statusVal;
      syncChecklistUi();
    });
  });

  appEl.querySelectorAll('[data-get-gps]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const k = btn.dataset.getGps;
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'กำลังหา...';
      try {
        const coords = await requestGpsCoordinates();
        formValues[k] = coords;
        const inp = document.getElementById(fieldId(k));
        if (inp) inp.value = coords;
        showToast(`ได้พิกัด GPS: ${coords}`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });

  const updateMultiPhotoCounter = () => {
    const cntEl = document.getElementById('multi-photo-count');
    if (!cntEl) return;
    const filled = equipPhotoFields.filter((f) => String(formValues[f.key] || '').trim()).length;
    cntEl.textContent = `แนบแล้ว ${filled} / ${equipPhotoFields.length} รูป`;
  };

  function bindPhotoBox(fieldKey) {
    const box = appEl.querySelector(`[data-photo-box="${CSS.escape(fieldKey)}"]`);
    if (!box) return;
    const val = formValues[fieldKey] || '';
    const isAfterRepair = fieldKey === 'PhotoAfterRepair';
    box.innerHTML = `
      ${
        val
          ? buildPhotoImgTag(val, 'ตัวอย่างรูป', 'class="photo-preview-img"')
          : `<div style="color:var(--text-muted);font-size:0.84rem;">${isAfterRepair ? 'ยังไม่ได้แนบรูปหลังแก้ไขเสร็จ' : 'ยังไม่ได้แนบรูปภาพ'}</div>`
      }
      <div class="photo-actions">
        <label class="btn btn-emerald btn-sm" style="margin:0;">
          📷 ${val ? 'ถ่ายรูปใหม่' : 'ถ่ายรูป'}
          <input type="file" accept="image/*" capture="environment" data-photo-input="${escapeHtml(fieldKey)}" style="display:none;" />
        </label>
        <label class="btn btn-mint btn-sm" style="margin:0;">
          🖼️ เลือกรูป
          <input type="file" accept="image/*" data-photo-gallery="${escapeHtml(fieldKey)}" style="display:none;" />
        </label>
        ${val ? `<button type="button" class="btn btn-outline btn-sm" data-photo-clear="${escapeHtml(fieldKey)}">ลบรูป</button>` : ''}
      </div>
    `;

    const handlePhotoChange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        showToast('กำลังย่อขนาดรูปภาพ...', 'info');
        const q = equipPhotoFields.length >= 5 ? 0.68 : 0.72;
        const compressed = await compressImageFile(file, 800, q);
        formValues[fieldKey] = compressed;
        if (isAfterRepair) {
          formValues.Status = 'แก้ไขเสร็จ';
          syncChecklistUi();
          showToast('แนบรูปหลังแก้ไขเสร็จแล้ว — เปลี่ยนสถานะเป็น "แก้ไขเสร็จ" อัตโนมัติ', 'success');
        } else {
          showToast('แนบรูปภาพเรียบร้อยแล้ว', 'success');
        }
        bindPhotoBox(fieldKey);
        updateMultiPhotoCounter();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    const input = box.querySelector('[data-photo-input]');
    if (input) input.addEventListener('change', handlePhotoChange);
    const galleryInput = box.querySelector('[data-photo-gallery]');
    if (galleryInput) galleryInput.addEventListener('change', handlePhotoChange);

    const clearBtn = box.querySelector('[data-photo-clear]');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        formValues[fieldKey] = '';
        bindPhotoBox(fieldKey);
        updateMultiPhotoCounter();
      });
    }
  }

  cat.fields.filter((f) => f.type === 'photo').forEach((f) => bindPhotoBox(f.key));
  updateMultiPhotoCounter();

  const multiPhotoInput = document.getElementById('multi-photo-input');
  if (multiPhotoInput) {
    multiPhotoInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      const emptySlots = equipPhotoFields.filter((f) => !String(formValues[f.key] || '').trim());
      if (emptySlots.length === 0) {
        showToast(`แนบรูปครบ ${equipPhotoFields.length} รูปแล้ว (หากต้องการเปลี่ยนให้ลบรูปเดิมก่อน)`, 'info');
        e.target.value = '';
        return;
      }
      const toProcess = files.slice(0, emptySlots.length);
      showToast(`กำลังย่อขนาดและแนบ ${toProcess.length} รูป...`, 'info');
      let added = 0;
      const q = equipPhotoFields.length >= 5 ? 0.68 : 0.72;
      for (let i = 0; i < toProcess.length; i++) {
        try {
          const compressed = await compressImageFile(toProcess[i], 800, q);
          const targetKey = emptySlots[i].key;
          formValues[targetKey] = compressed;
          bindPhotoBox(targetKey);
          added += 1;
        } catch {
          // skip unreadable file
        }
      }
      updateMultiPhotoCounter();
      if (files.length > emptySlots.length) {
        showToast(`แนบสำเร็จ ${added} รูป (ครบสูงสุด ${equipPhotoFields.length} รูปแล้ว)`, 'success');
      } else {
        showToast(`แนบสำเร็จ ${added} รูปเรียบร้อยแล้ว`, 'success');
      }
      e.target.value = '';
    });
  }

  const formEl = document.getElementById('inspection-form');
  const submitBtn = document.getElementById('btn-submit-form');
  const topSubmitBtn = document.getElementById('btn-top-submit');

  async function submitForm() {
    for (const f of cat.fields) {
      if (f.type === 'section' || f.type === 'check' || f.type === 'passfail' || f.type === 'status' || f.type === 'cycle' || f.type === 'photo') continue;
      const el = document.getElementById(fieldId(f.key));
      if (el) formValues[f.key] = el.value.trim();
    }

    for (const f of cat.fields) {
      if (f.type === 'section') continue;
      if (f.required && !String(formValues[f.key] || '').trim()) {
        showToast(`กรุณากรอก "${f.label}"`, 'error');
        const el = document.getElementById(fieldId(f.key));
        if (el) el.focus();
        return;
      }
    }

    if (String(formValues.PhotoAfterRepair || '').trim()) {
      const curSt = String(formValues.Status || '').trim();
      if (!curSt || curSt === 'ผิดปกติ' || curSt === 'อยู่ระหว่างซ่อมแซม') {
        formValues.Status = 'แก้ไขเสร็จ';
      }
    }

    submitBtn.disabled = true;
    topSubmitBtn.disabled = true;
    submitBtn.textContent = 'กำลังบันทึก...';

    try {
      const payloadToSave = { ...formValues };
      delete payloadToSave._bundled;
      delete payloadToSave._simulated;

      if (mode === 'edit' && recordId && !initialData._bundled) {
        await updateRecord(cat.sheetName, recordId, payloadToSave);
        showToast('อัปเดตข้อมูลเรียบร้อยแล้ว', 'success');
        const updatedList = await listRecords(cat.sheetName, true);
        state.records = updatedList;
        state.allRecordsBySheet[cat.sheetName] = updatedList;
        navigate(`#/cat/${cat.id}/detail/${recordId}`);
      } else {
        await createRecord(cat.sheetName, payloadToSave);
        showToast('บันทึกการตรวจเรียบร้อยแล้ว', 'success');
        const updatedList = await listRecords(cat.sheetName, true);
        state.records = updatedList;
        state.allRecordsBySheet[cat.sheetName] = updatedList;
        state.browseTab = 'checked';
        navigate(`#/cat/${cat.id}`);
      }
    } catch (err) {
      showToast(`บันทึกไม่สำเร็จ: ${err.message}`, 'error');
      submitBtn.disabled = false;
      topSubmitBtn.disabled = false;
      submitBtn.textContent = '💾 บันทึกข้อมูล';
    }
  }

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm();
  });
  topSubmitBtn.addEventListener('click', submitForm);
}

/* ==================== EQUIPMENT QR PROFILE & AUDITOR SCREEN ==================== */
async function renderEquipmentProfileScreen(catIdParam, codeParam, opts = {}) {
  const auditorMode = Boolean(opts && opts.auditorMode);
  const targetCode = String(codeParam || '').trim();
  if (!targetCode) return navigate('#/');

  renderShell({
    activeNav: catIdParam ? `cat:${catIdParam}` : 'master',
    topbarTitle: escapeHtml(targetCode),
    topbarSubtitle: auditorMode ? 'มุมมองผู้ตรวจประเมิน (Auditor)' : 'กำลังโหลดข้อมูลอุปกรณ์...',
    contentHtml: `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดข้อมูลอุปกรณ์ ${escapeHtml(targetCode)}...</p></div>`
  });

  if (!state.masterRecords.length) {
    state.masterRecords = await getMasterEquipment(false);
  }

  const normCode = targetCode.toLowerCase();
  let masterItem =
    state.masterRecords.find(
      (m) =>
        String(m.Title || '').trim().toLowerCase() === normCode &&
        (!catIdParam || matchesCategoryEmType(getCategoryById(catIdParam), m.EmType))
    ) ||
    state.masterRecords.find((m) => String(m.Title || '').trim().toLowerCase() === normCode) ||
    null;

  const cat =
    (catIdParam && getCategoryById(catIdParam)) ||
    (masterItem && getCategoryByEmType(masterItem.EmType, masterItem.Title)) ||
    getCategoryByEmType('', targetCode) ||
    CATEGORIES[0];

  if (!masterItem) {
    masterItem = {
      Title: targetCode,
      EmType: (cat.masterEmTypes && cat.masterEmTypes[0]) || cat.shortName,
      Location: '',
      Status: 'ปกติ',
      Plant: inferPlant({ Title: targetCode }),
      _source: 'ad-hoc'
    };
  }

  let sheetRows = state.allRecordsBySheet[cat.sheetName];
  if (!Array.isArray(sheetRows)) {
    try {
      sheetRows = await listRecords(cat.sheetName, false);
      state.allRecordsBySheet[cat.sheetName] = sheetRows;
      state.records = sheetRows;
    } catch {
      sheetRows = [];
    }
  } else {
    state.records = sheetRows;
  }

  const effectiveRows = getEffectiveRecordsForCategory(cat);
  const allEquipRecords = (effectiveRows || [])
    .filter((r) => r && String(r.Title || '').trim().toLowerCase() === normCode)
    .sort((a, b) => {
      const da = String(a.InspectDate || a.UpdatedAt || '');
      const db = String(b.InspectDate || b.UpdatedAt || '');
      if (da !== db) return db.localeCompare(da);
      return (Number(b.ID) || 0) - (Number(a.ID) || 0);
    });

  const currentYm = state.selectedMonth || getCurrentMonthStr();
  const thisMonthRec = allEquipRecords.find((r) => extractYearMonth(r.InspectDate || r.UpdatedAt) === currentYm) || null;
  const latestRec = allEquipRecords[0] || null;
  const latestStatus = latestRec ? getEffectiveStatus(latestRec) : '';

  const buildLatestResultSummary = (rec) => {
    if (!rec) return '-';
    const parts = [];
    cat.fields.forEach((f) => {
      if (parts.length >= 4) return;
      if (f.type !== 'check' && f.type !== 'passfail') return;
      const v = String(rec[f.key] || '').trim();
      if (!v) return;
      const shortLbl = f.label.replace(/^\d+(?:\.\d+)*\.?\s*/, '').replace(/\s*\([^)]*\)/g, '').trim();
      parts.push(`${shortLbl} ${v}`);
    });
    if (parts.length > 0) return parts.join(' · ');
    return rec.Remark ? String(rec.Remark).slice(0, 80) : latestStatus || 'ปกติ';
  };

  const gpsCoords = String(masterItem.GPS_location || (latestRec && latestRec.GPS_location) || '').trim();
  const plantCode = inferPlant(masterItem);
  const plantText = plantCode === 'KPPP' ? 'KPPP (โรงไฟฟ้า)' : 'KSP (โรงงานน้ำตาล)';
  const qrDirectUrl = buildEquipmentUrl(cat.id, masterItem.Title, false);
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(qrDirectUrl)}`;

  const nowYear = parseInt(currentYm.slice(0, 4), 10) || new Date().getFullYear();
  const yearSet = new Set([nowYear]);
  allEquipRecords.forEach((r) => {
    const ym = extractYearMonth(r.InspectDate || r.UpdatedAt);
    if (ym && /^\d{4}-\d{2}$/.test(ym)) yearSet.add(parseInt(ym.slice(0, 4), 10));
  });
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  let selectedYear = availableYears[0];

  const renderProfileView = () => {
    const monthLabel = formatThaiMonth(currentYm);
    let heroPillClass = 'pending';
    let heroPillText = `ยังไม่ตรวจ ${monthLabel}`;
    if (thisMonthRec) {
      const mSt = getEffectiveStatus(thisMonthRec);
      if (isRecordFixed(thisMonthRec)) {
        heroPillClass = 'fixed';
        heroPillText = `🛠️ แก้ไขเสร็จ · ${monthLabel}`;
      } else if (mSt && mSt !== 'ปกติ') {
        heroPillClass = 'abnormal';
        heroPillText = `⚠️ ${mSt} · ${monthLabel}`;
      } else {
        heroPillClass = 'ok';
        heroPillText = `✅ ตรวจแล้ว ${monthLabel} · ปกติ`;
      }
    }

    const monthRecMap = new Map();
    allEquipRecords.forEach((r) => {
      const ym = extractYearMonth(r.InspectDate || r.UpdatedAt);
      if (!ym || !ym.startsWith(`${selectedYear}-`)) return;
      const monNum = parseInt(ym.slice(5, 7), 10);
      if (!monthRecMap.has(monNum)) monthRecMap.set(monNum, r);
    });

    const monthRowsHtml = THAI_MONTH_FULL.map((monFull, idx) => {
      const mNum = idx + 1;
      const monShort = THAI_MONTH_SHORT[idx];
      const rec = monthRecMap.get(mNum);
      if (!rec) {
        return `
          <tr class="eq-hist-row-empty">
            <td class="eq-hist-month">${monFull}</td>
            <td colspan="4" class="eq-hist-uninspected">ไม่ได้ตรวจ</td>
          </tr>
        `;
      }
      const stStr = getEffectiveStatus(rec);
      const isFix = isRecordFixed(rec);
      const isAbn = !isFix && stStr && stStr !== 'ปกติ';
      const resCls = isFix ? 'fixed' : isAbn ? 'abnormal' : 'ok';
      const resLabel = isFix ? '🛠️ แก้ไขเสร็จ' : isAbn ? `✗ ${stStr}` : '✓ ปกติ';
      const photos = getRecordPhotoValues(rec);
      const hasPhoto = photos.length > 0;
      const dayMatch = String(rec.InspectDate || '').match(/^\d{4}-\d{2}-(\d{2})/);
      const shortDay = dayMatch ? `${parseInt(dayMatch[1], 10)} ${monShort}` : '-';
      const photoPill = hasPhoto
        ? `<button type="button" class="eq-hist-photo-pill" data-eq-photo-rec-id="${escapeHtml(rec.ID)}" title="ดูเฉพาะรูปถ่ายรอบนี้">📷 ดู ›</button>`
        : `<span class="eq-hist-photo-pill muted">-</span>`;
      return `
        <tr class="eq-hist-row-checked" data-eq-rec-id="${escapeHtml(rec.ID)}" role="button" tabindex="0">
          <td class="eq-hist-month">${monFull}</td>
          <td class="eq-hist-date">${escapeHtml(shortDay)}</td>
          <td class="eq-hist-res ${resCls}">${escapeHtml(resLabel)}</td>
          <td class="eq-hist-photo">${photoPill}</td>
          <td class="eq-hist-inspector">${escapeHtml(rec.InspectorName || '-')}</td>
        </tr>
      `;
    }).join('');

    const contentHtml = `
      <div class="eq-profile-wrap">
        ${
          auditorMode
            ? `<div class="eq-auditor-banner">
                <span>🛡️ มุมมองสำหรับ Auditor (อ่านอย่างเดียว)</span>
                <button type="button" class="btn btn-mint btn-sm" id="btn-exit-auditor">← กลับหน้าอุปกรณ์</button>
              </div>`
            : ''
        }

        <!-- Emerald Hero Card -->
        <div class="eq-hero-card">
          <div class="eq-hero-accent"></div>
          <div class="eq-hero-title-row">
            <div class="eq-hero-icon">
              <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" />
            </div>
            <div class="eq-hero-code">${escapeHtml(masterItem.Title)}</div>
          </div>
          <div class="eq-hero-status-pill ${heroPillClass}">${escapeHtml(heroPillText)}</div>
        </div>

        ${
          !auditorMode
            ? `<button type="button" class="eq-inspect-cta" id="btn-eq-inspect">
                ${thisMonthRec ? 'ตรวจอุปกรณ์นี้อีกครั้ง' : 'ตรวจอุปกรณ์นี้'}
              </button>`
            : ''
        }

        <!-- Equipment Info Card -->
        <div class="eq-info-card">
          <div class="eq-info-row">
            <div class="eq-info-label">โรงงาน</div>
            <div class="eq-info-val">${escapeHtml(plantText)}</div>
          </div>
          <div class="eq-info-row">
            <div class="eq-info-label">ตำแหน่ง</div>
            <div class="eq-info-val">${escapeHtml(masterItem.Location || '-')}</div>
          </div>
          <div class="eq-info-row">
            <div class="eq-info-label">ประเภท / หมวด</div>
            <div class="eq-info-val">${escapeHtml(cat.shortName)} · ${escapeHtml(masterItem.EmType || cat.thaiName)}</div>
          </div>
          <div class="eq-info-row">
            <div class="eq-info-label">ตรวจล่าสุด</div>
            <div class="eq-info-val">
              ${
                latestRec
                  ? `<span>${escapeHtml(formatThaiMediumDate(latestRec.InspectDate))}</span> ${getStatusBadgeHtml(latestStatus)}`
                  : '<span style="color:#64748b;font-weight:500;">ยังไม่เคยตรวจ</span>'
              }
            </div>
          </div>
          <div class="eq-info-row">
            <div class="eq-info-label">ผลล่าสุด</div>
            <div class="eq-info-val" style="font-weight:600;">${escapeHtml(buildLatestResultSummary(latestRec))}</div>
          </div>

          <button type="button" class="eq-outline-pill compact" id="btn-eq-map" style="margin-top:4px;">
            📍 เปิดตำแหน่งในแผนที่
          </button>
        </div>

        ${
          !auditorMode
            ? `<button type="button" class="eq-outline-pill" id="btn-eq-edit-master">
                แก้ไขข้อมูลอุปกรณ์ในทะเบียน
              </button>`
            : ''
        }

        <button type="button" class="eq-outline-pill" id="btn-eq-latest-detail">
          ดูรายละเอียด + รูปครั้งล่าสุด
        </button>

        ${
          !auditorMode
            ? `<!-- QR Code Card -->
              <div class="eq-qr-card">
                <div class="eq-qr-title">QR ของอุปกรณ์นี้</div>
                <img class="eq-qr-img" src="${qrImgUrl}" alt="QR ${escapeHtml(masterItem.Title)}" />
                <button type="button" class="eq-outline-pill compact" id="btn-eq-print-qr">
                  พิมพ์ป้าย QR อุปกรณ์นี้
                </button>
                <button type="button" class="eq-outline-pill compact" id="btn-eq-auditor">
                  ดูหน้าที่ Auditor เห็น
                </button>
              </div>`
            : ''
        }

        <!-- Monthly Inspection History -->
        <div class="eq-history-section">
          <div class="eq-history-head">ผลตรวจรายเดือน</div>
          <div class="eq-year-select-wrap">
            <select class="eq-year-select" id="eq-year-select" aria-label="เลือกปี พ.ศ.">
              ${availableYears
                .map((y) => `<option value="${y}" ${y === selectedYear ? 'selected' : ''}>ปี ${y + 543}</option>`)
                .join('')}
            </select>
            <span class="eq-year-chevron">⌄</span>
          </div>
          <div class="eq-history-hint">แตะเดือนที่ตรวจแล้ว เพื่อดูรายละเอียดและรูปของรอบนั้น</div>
          <div class="eq-hist-table-wrap">
            <table class="eq-hist-table">
              <thead>
                <tr>
                  <th>เดือน</th>
                  <th>วันที่</th>
                  <th>ผล</th>
                  <th>รูป</th>
                  <th>ผู้ตรวจ</th>
                </tr>
              </thead>
              <tbody>${monthRowsHtml}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    renderShell({
      activeNav: `cat:${cat.id}`,
      topbarTitle: escapeHtml(masterItem.Title),
      topbarSubtitle: auditorMode ? `Auditor View · ${cat.shortName}` : `${cat.shortName} · ${masterItem.Location || plantCode}`,
      topbarActionsHtml: auditorMode
        ? ''
        : `
          <button type="button" class="icon-btn" id="btn-eq-back" title="กลับหมวดอุปกรณ์">‹</button>
          <button type="button" class="btn btn-coral btn-sm" id="btn-eq-scan-next">📷 สแกนถัดไป</button>
        `,
      contentHtml
    });

    const backBtn = document.getElementById('btn-eq-back');
    if (backBtn) backBtn.addEventListener('click', () => navigate(`#/cat/${cat.id}`));

    const scanNextBtn = document.getElementById('btn-eq-scan-next');
    if (scanNextBtn) scanNextBtn.addEventListener('click', launchQuickQrScan);

    const exitAudBtn = document.getElementById('btn-exit-auditor');
    if (exitAudBtn) {
      exitAudBtn.addEventListener('click', () => {
        navigate(`#/equip/${encodeURIComponent(cat.id)}/${encodeURIComponent(masterItem.Title)}`);
      });
    }

    const inspectBtn = document.getElementById('btn-eq-inspect');
    if (inspectBtn) {
      inspectBtn.addEventListener('click', () => {
        state.formDraft = {
          Title: masterItem.Title,
          Location: masterItem.Location || '',
          GPS_location: gpsCoords || '',
          InspectDate: getDefaultInspectDateForMonth(state.selectedMonth)
        };
        navigate(`#/cat/${cat.id}/new`);
      });
    }

    const mapBtn = document.getElementById('btn-eq-map');
    if (mapBtn) {
      mapBtn.addEventListener('click', () => {
        if (gpsCoords) {
          const cleanCoords = gpsCoords.replace(/\s+/g, '');
          window.open(`https://maps.google.com/?q=${encodeURIComponent(cleanCoords)}`, '_blank', 'noopener,noreferrer');
        } else {
          showToast('ยังไม่มีพิกัด GPS — กด "ตรวจอุปกรณ์นี้" หรือแก้ไขข้อมูลในทะเบียนเพื่อบันทึกพิกัด GPS ครับ', 'info');
        }
      });
    }

    const editMasterBtn = document.getElementById('btn-eq-edit-master');
    if (editMasterBtn) {
      editMasterBtn.addEventListener('click', () => {
        openEditMasterModal(masterItem, cat, async (updatedItem) => {
          masterItem = updatedItem;
          state.masterRecords = await getMasterEquipment(true);
          renderEquipmentProfileScreen(cat.id, updatedItem.Title, { auditorMode: false });
        });
      });
    }

    const latestDetailBtn = document.getElementById('btn-eq-latest-detail');
    if (latestDetailBtn) {
      latestDetailBtn.addEventListener('click', () => {
        if (!latestRec) {
          showToast('ยังไม่มีประวัติการตรวจของอุปกรณ์นี้', 'info');
          return;
        }
        if (auditorMode) {
          openAuditorRecordModal(cat, latestRec, true);
        } else {
          navigate(`#/cat/${cat.id}/detail/${latestRec.ID}`);
        }
      });
    }

    const printQrBtn = document.getElementById('btn-eq-print-qr');
    if (printQrBtn) {
      printQrBtn.addEventListener('click', () => openQrPrintModal(masterItem.Title, masterItem.Location || '', cat));
    }

    const auditorBtn = document.getElementById('btn-eq-auditor');
    if (auditorBtn) {
      auditorBtn.addEventListener('click', () => {
        navigate(`#/auditor/${encodeURIComponent(cat.id)}/${encodeURIComponent(masterItem.Title)}`);
      });
    }

    const yearSelect = document.getElementById('eq-year-select');
    if (yearSelect) {
      yearSelect.addEventListener('change', (e) => {
        selectedYear = parseInt(e.target.value, 10) || nowYear;
        renderProfileView();
      });
    }

    appEl.querySelectorAll('[data-eq-photo-rec-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const recId = btn.dataset.eqPhotoRecId;
        const foundRec = allEquipRecords.find((r) => String(r.ID) === String(recId));
        if (!foundRec) return;
        const isLatestRec = latestRec && String(latestRec.ID) === String(foundRec.ID);
        openRecordPhotosOnlyModal(cat, foundRec, isLatestRec);
      });
    });

    appEl.querySelectorAll('[data-eq-rec-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const recId = btn.dataset.eqRecId;
        const foundRec = allEquipRecords.find((r) => String(r.ID) === String(recId));
        if (!foundRec) return;
        if (auditorMode) {
          const isLatestRec = latestRec && String(latestRec.ID) === String(foundRec.ID);
          openAuditorRecordModal(cat, foundRec, isLatestRec);
        } else {
          navigate(`#/cat/${cat.id}/detail/${foundRec.ID}`);
        }
      });
    });
  };

  renderProfileView();
}

function openRecordPhotosOnlyModal(cat, record, isLatest) {
  const photoFields = cat.fields.filter((f) => f.type === 'photo' && String(record[f.key] || '').trim());
  if (photoFields.length === 0) {
    showToast('รอบตรวจนี้ยังไม่มีรูปถ่ายที่แนบไว้', 'info');
    return;
  }

  // If latest record has exactly 1 photo, open full photo lightbox directly
  if (isLatest && photoFields.length === 1) {
    const f = photoFields[0];
    openPhotoLightbox(
      record[f.key],
      `${record.Title || ''} (${formatThaiMediumDate(record.InspectDate)}) — ${f.label}`
    );
    return;
  }

  closeModal();
  const bodyContent = isLatest
    ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;">
        ${photoFields
          .map((f) => {
            const raw = record[f.key];
            const viewUrl = getPhotoViewLinkUrl(raw);
            return `
              <div style="border:1px solid var(--border);border-radius:14px;overflow:hidden;background:#fff;text-align:center;">
                <div data-lightbox="${escapeHtml(normalizePhotoUrl(raw))}" data-caption="${escapeHtml(f.label)}" style="cursor:pointer;">
                  ${buildPhotoImgTag(raw, f.label, 'style="width:100%;height:190px;object-fit:cover;display:block;"')}
                </div>
                <div style="padding:8px 10px;display:flex;flex-direction:column;gap:4px;align-items:center;">
                  <div style="font-size:0.8rem;font-weight:600;color:var(--text-main);">${escapeHtml(f.label)}</div>
                  ${viewUrl ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="detail-photo-link">เปิดรูปเต็ม ↗</a>` : ''}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `
    : `
      <div style="font-size:0.84rem;color:var(--text-muted);margin-bottom:10px;">
        รอบตรวจย้อนหลัง (${escapeHtml(formatThaiMediumDate(record.InspectDate))}) — แสดงรูปเป็นลิงก์ (แตะลิงก์เพื่อเปิดดูรูป)
      </div>
      <div class="photo-history-links">
        ${photoFields.map((f) => buildPhotoLinkHtml(record[f.key], f.label)).join('')}
      </div>
    `;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="photo-only-backdrop">
      <div class="modal-card" style="max-width:640px;max-height:88vh;display:flex;flex-direction:column;">
        <div class="modal-header">
          <span>📷 รูปถ่าย ${escapeHtml(record.Title || '')} (${escapeHtml(formatThaiMediumDate(record.InspectDate))})</span>
          <button class="sidebar-close-btn" id="btn-close-po" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body" style="overflow-y:auto;">
          ${bodyContent}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-emerald btn-sm" id="btn-close-po2">ปิด</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-po').addEventListener('click', closeModal);
  document.getElementById('btn-close-po2').addEventListener('click', closeModal);
  document.getElementById('photo-only-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'photo-only-backdrop') closeModal();
  });
  modalRoot.querySelectorAll('[data-lightbox]').forEach((el) => {
    el.addEventListener('click', () => openPhotoLightbox(el.dataset.lightbox, el.dataset.caption));
  });
}

function openAuditorRecordModal(cat, record, isLatest) {
  closeModal();
  const photoFields = cat.fields.filter((f) => f.type === 'photo' && String(record[f.key] || '').trim());
  const rowsHtml = cat.fields
    .filter((f) => f.type !== 'photo')
    .map((f) => {
      if (f.type === 'section') {
        return `<div class="detail-section-banner">${escapeHtml(f.label)}</div>`;
      }
      const val = f.type === 'status' ? getEffectiveStatus(record) : record[f.key];
      const rendered = (f.type === 'status' || f.type === 'check' || f.type === 'passfail')
        ? (val ? getStatusBadgeHtml(val) : '-')
        : escapeHtml(val || '-');
      return `
        <div class="detail-row">
          <div class="detail-label">${escapeHtml(f.label)}</div>
          <div class="detail-value">${rendered}</div>
        </div>
      `;
    })
    .join('');

  const photosBlock = photoFields.length
    ? isLatest
      ? `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:10px 0;">
          ${photoFields
            .map((f) => `
              <div style="text-align:center;">
                ${buildPhotoImgTag(record[f.key], f.label, 'style="max-width:240px;max-height:180px;border-radius:10px;border:1px solid #cbd5e1;"')}
                <div style="font-size:0.75rem;color:#64748b;margin-top:4px;">${escapeHtml(f.label)}</div>
              </div>
            `)
            .join('')}
        </div>`
      : `<div style="display:flex;flex-wrap:wrap;gap:8px;padding:8px 0;">
          ${photoFields.map((f) => buildPhotoLinkHtml(record[f.key], f.label)).join('')}
        </div>`
    : '';

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="aud-rec-backdrop">
      <div class="modal-card" style="max-width:600px;max-height:88vh;display:flex;flex-direction:column;">
        <div class="modal-header">
          <span>🛡️ ผลตรวจ ${escapeHtml(record.Title || '')} (${escapeHtml(formatThaiMediumDate(record.InspectDate))})</span>
          <button class="sidebar-close-btn" id="btn-close-audrec" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body" style="overflow-y:auto;">
          ${photosBlock}
          <div class="detail-card" style="box-shadow:none;border:1px solid var(--border);">${rowsHtml}</div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-emerald btn-sm" id="btn-close-audrec2">ปิด</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-audrec').addEventListener('click', closeModal);
  document.getElementById('btn-close-audrec2').addEventListener('click', closeModal);
  document.getElementById('aud-rec-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'aud-rec-backdrop') closeModal();
  });
  modalRoot.querySelectorAll('[data-lightbox]').forEach((btn) => {
    btn.addEventListener('click', () => openPhotoLightbox(btn.dataset.lightbox, btn.dataset.caption));
  });
}

/* ==================== MASTER LIST SCREEN (1,657+ SHAREPOINT + SHEETS) ==================== */
async function renderMasterScreen(forceReload = false) {
  if (!state.masterRecords.length || forceReload) {
    renderShell({
      activeNav: 'master',
      topbarTitle: 'ทะเบียนอุปกรณ์หลัก',
      topbarSubtitle: 'กำลังโหลด EMMaster_List...',
      contentHtml: `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดทะเบียนอุปกรณ์...</p></div>`
    });
    try {
      state.masterRecords = await getMasterEquipment(forceReload);
    } catch (err) {
      state.masterRecords = [];
      showToast(`โหลดทะเบียนอุปกรณ์ไม่สำเร็จ: ${err.message}`, 'error');
    }
  }
  renderMasterView();
}

function renderMasterView() {
  const plantFilteredBase = state.plantFilter === 'all'
    ? state.masterRecords
    : state.masterRecords.filter((m) => inferPlant(m) === state.plantFilter);
  const uniqueTypes = [...new Set(plantFilteredBase.map((m) => m.EmType).filter(Boolean))].sort();
  const q = state.masterSearch.trim().toLowerCase();

  let filtered = plantFilteredBase;
  if (state.masterTypeFilter !== 'all') {
    filtered = filtered.filter((m) => m.EmType === state.masterTypeFilter);
  }
  if (q) {
    filtered = filtered.filter((m) => {
      const hay = `${m.Title || ''} ${m.EmType || ''} ${m.Location || ''} ${m.Plant || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  const sliced = filtered.slice(0, state.masterLimit);

  const rowsHtml = sliced.length
    ? `
      <div class="record-list">
        ${sliced
          .map(
            (item) => `
          <div class="record-card" data-master-open-title="${escapeHtml(item.Title)}" data-master-open-type="${escapeHtml(item.EmType || '')}" role="button" tabindex="0">
            <div class="record-info">
              <div class="record-title">
                <span>${escapeHtml(item.Title)}</span>
                ${getPlantBadgeHtml(inferPlant(item))}
                ${getStatusBadgeHtml(item.Status || 'ปกติ')}
              </div>
              <div class="record-meta">📍 ${escapeHtml(item.Location || 'ไม่ระบุสถานที่')}</div>
              <div class="record-submeta">
                <span class="emtype-tag">${escapeHtml(item.EmType || '-')}</span>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;">
              <button class="btn btn-mint btn-sm" data-show-qr="${escapeHtml(item.Title)}" data-qr-loc="${escapeHtml(item.Location || '')}" data-qr-type="${escapeHtml(item.EmType || '')}">QR</button>
              ${
                item._source === 'sheet'
                  ? `<button class="btn btn-coral btn-sm" data-del-master="${escapeHtml(item.ID)}" data-del-title="${escapeHtml(item.Title)}">ลบ</button>`
                  : ''
              }
            </div>
          </div>
        `
          )
          .join('')}
      </div>
      ${
        filtered.length > sliced.length
          ? `<div class="load-more-wrap">
              <button type="button" class="btn btn-mint btn-sm" id="btn-master-more">
                แสดงเพิ่มอีก 60 รายการ (แสดงแล้ว ${sliced.length} จาก ${filtered.length})
              </button>
            </div>`
          : ''
      }
    `
    : `<div class="empty-state">
        <div style="font-size:2.4rem;">🔍</div>
        <h3>ไม่พบอุปกรณ์ที่ค้นหา</h3>
        <p>ลองเปลี่ยนคำค้นหาหรือเลือก EmType เป็น "ทั้งหมด"</p>
      </div>`;

  const contentHtml = `
    ${renderPlantFilterHtml()}

    <div class="toolbar-card">
      <div class="search-box">
        <span>🔍</span>
        <input type="search" id="master-search-input" placeholder="ค้นหารหัสอุปกรณ์ หรือสถานที่..." value="${escapeHtml(state.masterSearch)}" />
      </div>
      <div class="filter-row">
        <select class="form-select" id="master-type-select" style="max-width:340px;padding:8px 12px;font-size:0.84rem;">
          <option value="all">ทุกประเภท EmType (${plantFilteredBase.length.toLocaleString()} รายการ)</option>
          ${uniqueTypes
            .map((t) => {
              const cnt = plantFilteredBase.filter((m) => m.EmType === t).length;
              return `<option value="${escapeHtml(t)}" ${state.masterTypeFilter === t ? 'selected' : ''}>${escapeHtml(t)} (${cnt})</option>`;
            })
            .join('')}
        </select>
        <span style="font-size:0.78rem;color:var(--text-muted);">พบ ${filtered.length.toLocaleString()} รายการ</span>
      </div>
    </div>

    ${rowsHtml}
  `;

  renderShell({
    activeNav: 'master',
    topbarTitle: 'ทะเบียนอุปกรณ์หลัก',
    topbarSubtitle: `${getPlantLabel()} • ${plantFilteredBase.length.toLocaleString()} รายการ`,
    topbarActionsHtml: `
      <button type="button" class="btn btn-emerald btn-sm" id="btn-add-master">➕ เพิ่มรหัสอุปกรณ์</button>
    `,
    contentHtml
  });

  bindPlantFilterEvents(() => {
    state.masterTypeFilter = 'all';
    renderMasterView();
  });

  document.getElementById('btn-add-master').addEventListener('click', openAddMasterModal);

  const sInput = document.getElementById('master-search-input');
  sInput.addEventListener('input', (e) => {
    state.masterSearch = e.target.value;
    state.masterLimit = 60;
    renderMasterView();
    const next = document.getElementById('master-search-input');
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  document.getElementById('master-type-select').addEventListener('change', (e) => {
    state.masterTypeFilter = e.target.value;
    state.masterLimit = 60;
    renderMasterView();
  });

  const moreBtn = document.getElementById('btn-master-more');
  if (moreBtn) {
    moreBtn.addEventListener('click', () => {
      state.masterLimit += 60;
      renderMasterView();
    });
  }

  appEl.querySelectorAll('[data-master-open-title]').forEach((card) => {
    card.addEventListener('click', () => {
      const code = card.dataset.masterOpenTitle;
      const emType = card.dataset.masterOpenType;
      const matchedCat = getCategoryByEmType(emType, code) || CATEGORIES[0];
      navigate(`#/equip/${encodeURIComponent(matchedCat.id)}/${encodeURIComponent(code)}`);
    });
  });

  appEl.querySelectorAll('[data-show-qr]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const matchedCat = getCategoryByEmType(btn.dataset.qrType, btn.dataset.showQr) || CATEGORIES[0];
      openQrPrintModal(btn.dataset.showQr, btn.dataset.qrLoc, matchedCat);
    });
  });

  appEl.querySelectorAll('[data-del-master]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openConfirmModal('ลบออกจากทะเบียนหลัก', `ต้องการลบรหัส "${btn.dataset.delTitle}" ใช่หรือไม่?`, async () => {
        try {
          await deleteRecord(MASTER_SHEET.sheetName, btn.dataset.delMaster);
          showToast('ลบเรียบร้อยแล้ว', 'success');
          renderMasterScreen(true);
        } catch (err) {
          showToast(`ลบไม่สำเร็จ: ${err.message}`, 'error');
        }
      });
    });
  });
}

/* ==================== MODALS ==================== */
function closeModal() {
  if (state.activeQrInstance) {
    try {
      state.activeQrInstance.stop().catch(() => {});
    } catch {
      // ignore
    }
    state.activeQrInstance = null;
  }
  modalRoot.innerHTML = '';
}

function openQrScannerModal(onDecoded) {
  closeModal();
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="qr-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <span>📷 สแกน QR Code อุปกรณ์</span>
          <button class="sidebar-close-btn" id="btn-close-qr" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body">
          <div id="qr-reader"></div>
          <div id="qr-camera-msg" style="font-size:0.84rem;color:var(--text-muted);text-align:center;">
            กำลังเปิดกล้อง... (ต้องอนุญาตสิทธิ์กล้องบน HTTPS / localhost)
          </div>

          <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />

          <div class="field-group">
            <label class="field-label">หรือพิมพ์รหัสอุปกรณ์ด้วยตนเอง</label>
            <div class="input-with-btn">
              <input type="text" class="form-input" id="manual-qr-input" placeholder="เช่น FE-EV3-001" />
              <button type="button" class="btn btn-emerald" id="btn-manual-qr-ok">ตกลง</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-close-qr').addEventListener('click', closeModal);
  document.getElementById('qr-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'qr-backdrop') closeModal();
  });

  const submitManual = () => {
    const val = document.getElementById('manual-qr-input').value.trim();
    if (!val) return showToast('กรุณากรอกรหัสอุปกรณ์', 'error');
    closeModal();
    onDecoded(val);
  };
  document.getElementById('btn-manual-qr-ok').addEventListener('click', submitManual);
  document.getElementById('manual-qr-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitManual();
  });

  const msgEl = document.getElementById('qr-camera-msg');
  if (typeof window.Html5Qrcode !== 'undefined') {
    const qr = new window.Html5Qrcode('qr-reader');
    state.activeQrInstance = qr;
    qr.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      (decodedText) => {
        closeModal();
        onDecoded(decodedText.trim());
      },
      () => {}
    )
      .then(() => {
        if (msgEl) msgEl.textContent = 'เล็งกล้องไปที่ QR Code บนอุปกรณ์';
      })
      .catch(() => {
        if (msgEl) msgEl.textContent = 'ไม่พบกล้องหรือไม่ได้รับสิทธิ์ — พิมพ์รหัสอุปกรณ์ด้านล่างแทนได้ครับ';
      });
  } else {
    if (msgEl) msgEl.textContent = 'พิมพ์รหัสอุปกรณ์ด้านล่างได้เลยครับ';
  }
}

function openSettingsModal() {
  closeModal();
  const currentUrl = getSavedScriptUrl();
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="settings-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <span>⚙️ เชื่อมต่อ Google Sheets</span>
          <button class="sidebar-close-btn" id="btn-close-settings" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body">
          <div style="font-size:0.86rem;line-height:1.55;color:var(--text-secondary);">
            วาง <strong>Google Apps Script Web App URL</strong> เพื่อเชื่อมต่อฐานข้อมูล Google Sheets โดยไม่ต้องล็อกอิน
          </div>

          <div class="field-group">
            <label class="field-label" for="input-script-url">Google Apps Script Web App URL</label>
            <input type="url" class="form-input" id="input-script-url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value="${escapeHtml(currentUrl)}" />
          </div>

          <div id="settings-test-result" style="font-size:0.84rem;"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline btn-sm" id="btn-reset-demo">โหมดทดลอง</button>
          <button class="btn btn-mint btn-sm" id="btn-test-conn">ทดสอบการเชื่อมต่อ</button>
          <button class="btn btn-emerald btn-sm" id="btn-save-settings">บันทึกและใช้งาน</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-close-settings').addEventListener('click', closeModal);
  document.getElementById('settings-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'settings-backdrop') closeModal();
  });

  const urlInput = document.getElementById('input-script-url');
  const resultEl = document.getElementById('settings-test-result');

  document.getElementById('btn-test-conn').addEventListener('click', async () => {
    resultEl.innerHTML = '<span style="color:var(--emerald-700);">กำลังทดสอบการเชื่อมต่อ...</span>';
    const res = await testGoogleScriptUrl(urlInput.value);
    if (res.ok) {
      resultEl.innerHTML = `<span style="color:var(--emerald-700);font-weight:600;">✅ เชื่อมต่อสำเร็จ! พบโครงสร้าง ${res.data.sheets ? res.data.sheets.length : 10} แท็บ</span>`;
    } else {
      resultEl.innerHTML = `<span style="color:var(--coral-600);font-weight:600;">❌ ${escapeHtml(res.error)}</span>`;
    }
  });

  document.getElementById('btn-reset-demo').addEventListener('click', async () => {
    setSavedScriptUrl('');
    clearDataCache();
    state.allDataLoaded = false;
    closeModal();
    showToast('สลับไปใช้โหมดทดลอง (LocalStorage)', 'info');
    await handleRoute();
  });

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    setSavedScriptUrl(urlInput.value.trim());
    clearDataCache();
    state.allDataLoaded = false;
    closeModal();
    showToast('บันทึกการตั้งค่าแล้ว กำลังโหลดข้อมูล...', 'success');
    await handleRoute();
  });
}

function openAddMasterModal() {
  closeModal();
  const typeOpts = [
    { val: 'EM08_Fire_Exit', lbl: 'EM08_Fire_Exit (Fire Exit)' },
    { val: 'EM03_Emergency_Light', lbl: 'EM03_Emergency_Light (Emergency light)' },
    { val: 'EM01_Fire_Alarm', lbl: 'EM01_Fire_Alarm (Manual pull)' },
    { val: 'EM05_Fire_Hose', lbl: 'EM05_Fire_Hose (Fire Hose)' },
    { val: 'EM04_Emergency_Shower', lbl: 'EM04_Emergency_Shower (Shower & Eye wash)' },
    { val: 'EM09_Chemical_Absorbance', lbl: 'EM09_Chemical_Absorbance (วัสดุดูดซับ)' },
    { val: 'EM06_Chemical Recovery_Equipment_Cabinet', lbl: 'EM06_Chemical Recovery_Equipment_Cabinet' },
    { val: 'EM07_Fire_Department_Connection', lbl: 'EM07_Fire_Department_Connection' },
    { val: 'SCBA', lbl: 'SCBA (เครื่องช่วยหายใจ)' },
    { val: 'Fire Truck', lbl: 'Fire Truck (รถดับเพลิง)' },
    { val: 'FireFighting Suit', lbl: 'FireFighting Suit (ชุดดับเพลิง)' },
    { val: 'Fire Monitor', lbl: 'Fire Monitor (ปืนฉีดน้ำดับเพลิงประจำที่)' },
    { val: 'EM10_AED', lbl: 'EM10_AED (เครื่อง AED)' },
    { val: 'Fire Pump', lbl: 'Fire Pump (เครื่องสูบน้ำดับเพลิง FM-022-15)' }
  ]
    .map((o) => `<option value="${escapeHtml(o.val)}">${escapeHtml(o.lbl)}</option>`)
    .join('');

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="master-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <span>➕ เพิ่มอุปกรณ์ในทะเบียนหลัก</span>
          <button class="sidebar-close-btn" id="btn-close-master" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <form id="master-form">
          <div class="modal-body">
            <div class="field-group">
              <label class="field-label">รหัสอุปกรณ์ (EmID / Title) <span class="req-star">*</span></label>
              <input class="form-input" id="m-title" required placeholder="เช่น FE-EV3-099" />
            </div>
            <div class="field-group">
              <label class="field-label">ประเภทอุปกรณ์ (EmType) <span class="req-star">*</span></label>
              <select class="form-select" id="m-type">${typeOpts}</select>
            </div>
            <div class="field-group">
              <label class="field-label">โรงงาน (Plant) <span class="req-star">*</span></label>
              <select class="form-select" id="m-plant">
                <option value="KSP" ${state.plantFilter === 'KSP' ? 'selected' : ''}>🏭 KSP (โรงงานน้ำตาล)</option>
                <option value="KPPP" ${state.plantFilter === 'KPPP' ? 'selected' : ''}>⚡ KPPP (โรงไฟฟ้า)</option>
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">สถานที่ติดตั้ง (Location) <span class="req-star">*</span></label>
              <input class="form-input" id="m-loc" required placeholder="เช่น อาคารคลังสินค้า โซน B" />
            </div>
            <div class="field-group">
              <label class="field-label">สถานะ (Status)</label>
              <select class="form-select" id="m-status">
                ${STATUS_CHOICES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline btn-sm" id="btn-cancel-master">ยกเลิก</button>
            <button type="submit" class="btn btn-emerald btn-sm" id="btn-save-master">บันทึก</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById('btn-close-master').addEventListener('click', closeModal);
  document.getElementById('btn-cancel-master').addEventListener('click', closeModal);
  document.getElementById('master-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'master-backdrop') closeModal();
  });

  document.getElementById('master-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('btn-save-master');
    saveBtn.disabled = true;
    saveBtn.textContent = 'กำลังบันทึก...';
    try {
      await createRecord(MASTER_SHEET.sheetName, {
        Title: document.getElementById('m-title').value.trim(),
        EmType: document.getElementById('m-type').value,
        Plant: document.getElementById('m-plant').value,
        Location: document.getElementById('m-loc').value.trim(),
        Status: document.getElementById('m-status').value,
        QRCodeImage: ''
      });
      closeModal();
      showToast('เพิ่มอุปกรณ์ในทะเบียนหลักแล้ว', 'success');
      renderMasterScreen(true);
    } catch (err) {
      showToast(`บันทึกไม่สำเร็จ: ${err.message}`, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = 'บันทึก';
    }
  });
}

function openEditMasterModal(masterItem, cat, onSaved) {
  closeModal();
  const curPlant = inferPlant(masterItem);
  const origKey = `${String(masterItem.Title || '').trim().toLowerCase()}|${String(masterItem.Location || '').trim().toLowerCase()}`;
  const emTypeOptions = CATEGORIES.map((c) => {
    const val = (c.masterEmTypes && c.masterEmTypes[0]) || c.shortName;
    const sel = String(masterItem.EmType || '').trim().toLowerCase() === val.toLowerCase() || (cat && c.id === cat.id);
    return `<option value="${escapeHtml(val)}" ${sel ? 'selected' : ''}>${escapeHtml(c.shortName)} (${escapeHtml(val)})</option>`;
  }).join('');

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="edit-master-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <span>✏️ แก้ไขข้อมูลอุปกรณ์ในทะเบียน</span>
          <button class="sidebar-close-btn" id="btn-close-em" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <form id="edit-master-form">
          <div class="modal-body">
            <div class="field-group">
              <label class="field-label">รหัสอุปกรณ์ (Title) <span class="req-star">*</span></label>
              <input class="form-input" id="em-title" required value="${escapeHtml(masterItem.Title || '')}" />
            </div>
            <div class="field-group">
              <label class="field-label">ประเภทอุปกรณ์ (EmType)</label>
              <select class="form-select" id="em-type">${emTypeOptions}</select>
            </div>
            <div class="field-group">
              <label class="field-label">โรงงาน (Plant)</label>
              <select class="form-select" id="em-plant">
                <option value="KSP" ${curPlant === 'KSP' ? 'selected' : ''}>🏭 KSP (โรงงานน้ำตาล)</option>
                <option value="KPPP" ${curPlant === 'KPPP' ? 'selected' : ''}>⚡ KPPP (โรงไฟฟ้า)</option>
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">ตำแหน่งที่ตั้ง (Location) <span class="req-star">*</span></label>
              <input class="form-input" id="em-loc" required value="${escapeHtml(masterItem.Location || '')}" />
            </div>
            <div class="field-group">
              <label class="field-label">พิกัด GPS (ละติจูด, ลองจิจูด)</label>
              <div class="input-with-btn">
                <input class="form-input" id="em-gps" value="${escapeHtml(masterItem.GPS_location || '')}" placeholder="เช่น 17.304521, 102.812430" />
                <button type="button" class="btn btn-mint btn-sm" id="btn-em-gps">📍 ดึง GPS</button>
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">สถานะทะเบียน (Status)</label>
              <select class="form-select" id="em-status">
                ${['ปกติ', 'ใช้งานได้', 'ชำรุด', 'อยู่ระหว่างซ่อมแซม', 'ปลดระวาง']
                  .map((s) => `<option value="${escapeHtml(s)}" ${(masterItem.Status || 'ปกติ') === s ? 'selected' : ''}>${escapeHtml(s)}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline btn-sm" id="btn-cancel-em">ยกเลิก</button>
            <button type="submit" class="btn btn-emerald btn-sm" id="btn-save-em">💾 บันทึกทะเบียน</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById('btn-close-em').addEventListener('click', closeModal);
  document.getElementById('btn-cancel-em').addEventListener('click', closeModal);
  document.getElementById('edit-master-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'edit-master-backdrop') closeModal();
  });

  document.getElementById('btn-em-gps').addEventListener('click', async () => {
    const btn = document.getElementById('btn-em-gps');
    btn.disabled = true;
    btn.textContent = 'กำลังหา...';
    try {
      const coords = await requestGpsCoordinates();
      document.getElementById('em-gps').value = coords;
      showToast(`ได้พิกัด GPS: ${coords}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '📍 ดึง GPS';
    }
  });

  document.getElementById('edit-master-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('btn-save-em');
    saveBtn.disabled = true;
    saveBtn.textContent = 'กำลังบันทึก...';
    const payload = {
      Title: document.getElementById('em-title').value.trim(),
      EmType: document.getElementById('em-type').value,
      Plant: document.getElementById('em-plant').value,
      Location: document.getElementById('em-loc').value.trim(),
      GPS_location: document.getElementById('em-gps').value.trim(),
      Status: document.getElementById('em-status').value,
      OrigKey: origKey,
      QRCodeImage: ''
    };
    try {
      let saved;
      if (masterItem._source === 'sheet' && masterItem.ID) {
        saved = await updateRecord(MASTER_SHEET.sheetName, masterItem.ID, payload);
      } else {
        saved = await createRecord(MASTER_SHEET.sheetName, payload);
      }
      clearDataCache(MASTER_SHEET.sheetName);
      closeModal();
      showToast('อัปเดตข้อมูลทะเบียนอุปกรณ์เรียบร้อยแล้ว', 'success');
      if (typeof onSaved === 'function') {
        await onSaved({ ...payload, ...saved, _source: 'sheet' });
      }
    } catch (err) {
      showToast(`บันทึกไม่สำเร็จ: ${err.message}`, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = '💾 บันทึกทะเบียน';
    }
  });
}

function openQrPrintModal(code, location, cat = null) {
  closeModal();
  const matchedCat = cat || getCategoryByEmType('', code) || CATEGORIES[0];
  const qrUrl = buildEquipmentUrl(matchedCat.id, code, false);
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=6&data=${encodeURIComponent(qrUrl)}`;
  const bodyHtml = `
    <div style="display:flex;justify-content:center;padding:12px 0;">
      <div style="width:92mm;border:2px solid #159862;border-radius:16px;padding:14px 16px;text-align:center;background:#ffffff;color:#0f172a;">
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;border-bottom:1.5px solid #e2e8f0;padding-bottom:8px;margin-bottom:10px;">
          ${getSpoonLogoHtml()}
          <div style="text-align:left;">
            <div style="font-size:13px;font-weight:800;color:#065f46;">KSP SAFETY INSPECTION</div>
            <div style="font-size:11px;color:#475569;">${escapeHtml(matchedCat.shortName)} · ${escapeHtml(matchedCat.thaiName)}</div>
          </div>
        </div>
        <div style="font-size:22px;font-weight:800;color:#0f172a;letter-spacing:0.02em;margin-bottom:4px;">${escapeHtml(code)}</div>
        <div style="font-size:12px;color:#334155;margin-bottom:10px;">📍 ${escapeHtml(location || '-')}</div>
        <img src="${qrImgUrl}" alt="QR ${escapeHtml(code)}" crossorigin="anonymous" style="width:210px;height:210px;display:block;margin:0 auto 8px;" />
        <div style="font-size:10.5px;color:#0f766e;font-weight:700;">สแกน QR เพื่อตรวจเช็ก / ดูประวัติอุปกรณ์</div>
      </div>
    </div>
  `;
  openPrintableHtml(`QR ป้ายอุปกรณ์ - ${code}`, bodyHtml, false);
}

function openPhotoLightbox(src, caption) {
  closeModal();
  const viewUrl = getPhotoViewLinkUrl(src);
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="lb-backdrop">
      <div class="modal-card" style="max-width:680px;">
        <div class="modal-header">
          <span>${escapeHtml(caption || 'รูปภาพ')}</span>
          <div style="display:flex;align-items:center;gap:8px;">
            ${viewUrl ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-mint btn-sm" style="text-decoration:none;">เปิดรูปเต็ม ↗</a>` : ''}
            <button class="sidebar-close-btn" id="btn-close-lb" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
          </div>
        </div>
        <div class="modal-body" style="align-items:center;background:#0f2920;">
          ${buildPhotoImgTag(src, caption || 'รูปภาพ', 'style="max-width:100%;max-height:72vh;border-radius:10px;"')}
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-lb').addEventListener('click', closeModal);
  document.getElementById('lb-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'lb-backdrop') closeModal();
  });
}

function openConfirmModal(title, message, onConfirm) {
  closeModal();
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="confirm-backdrop">
      <div class="modal-card" style="max-width:400px;">
        <div class="modal-header danger">
          <span>${escapeHtml(title)}</span>
          <button class="sidebar-close-btn" id="btn-close-confirm" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;line-height:1.55;">${escapeHtml(message)}</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline btn-sm" id="btn-cancel-confirm">ยกเลิก</button>
          <button class="btn btn-coral btn-sm" id="btn-ok-confirm">ยืนยันลบ</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-confirm').addEventListener('click', closeModal);
  document.getElementById('btn-cancel-confirm').addEventListener('click', closeModal);
  document.getElementById('confirm-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'confirm-backdrop') closeModal();
  });
  document.getElementById('btn-ok-confirm').addEventListener('click', async () => {
    const okBtn = document.getElementById('btn-ok-confirm');
    okBtn.disabled = true;
    okBtn.textContent = 'กำลังดำเนินการ...';
    await onConfirm();
    closeModal();
  });
}

/* ==================== INIT ==================== */
window.addEventListener('hashchange', handleRoute);
handleRoute();

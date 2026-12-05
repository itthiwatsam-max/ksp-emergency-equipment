import {
  APP_META,
  CATEGORIES,
  CHECK_CHOICES,
  STATUS_CHOICES,
  MASTER_SHEET,
  getCategoryById,
  getCategoryByEmType
} from './config.js';

import {
  detectConnectionMode,
  getSavedScriptUrl,
  setSavedScriptUrl,
  testGoogleScriptUrl,
  listRecords,
  getSummaryCounts,
  createRecord,
  updateRecord,
  deleteRecord,
  lookupMasterByCode,
  exportSheetToCsv
} from './api.js';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastContainer = document.getElementById('toast-container');

const state = {
  conn: { mode: 'demo', label: 'กำลังตรวจสอบ...' },
  summary: {},
  summaryLoaded: false,
  currentCategoryId: null,
  records: [],
  masterRecords: [],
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
  if (val === 'ปกติ') return '<span class="status-badge normal">ปกติ</span>';
  if (val.includes('ซ่อม')) return `<span class="status-badge repair">${escapeHtml(val)}</span>`;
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

async function refreshSummaryQuietly() {
  try {
    state.conn = await detectConnectionMode();
    state.summary = await getSummaryCounts();
    state.summaryLoaded = true;
  } catch {
    // ignore background error
  }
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

function renderGaugeSvg(percent) {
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
        <!-- Background Arc -->
        <path d="M 24 86 A 64 64 0 0 1 152 86" fill="none" stroke="#e4f2ec" stroke-width="14" stroke-linecap="round"/>
        <!-- Value Arc -->
        <path d="M 24 86 A 64 64 0 0 1 152 86" fill="none" stroke="url(#emeraldGaugeGrad)" stroke-width="14" stroke-linecap="round"
          stroke-dasharray="${halfCirc.toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}"/>
        <!-- Needle -->
        <g transform="translate(88, 86) rotate(${angleDeg})">
          <line x1="0" y1="0" x2="0" y2="-48" stroke="#18362e" stroke-width="3.5" stroke-linecap="round"/>
          <circle cx="0" cy="0" r="6" fill="#159862" stroke="#ffffff" stroke-width="2.5"/>
        </g>
        <text x="16" y="100" font-size="10" fill="#7c968f" font-family="Prompt, sans-serif">0%</text>
        <text x="142" y="100" font-size="10" fill="#7c968f" font-family="Prompt, sans-serif">100%</text>
      </svg>
      <div style="font-size:1.15rem;font-weight:700;color:var(--emerald-900);margin-top:-6px;">${safePct}% พร้อมใช้งาน</div>
    </div>
  `;
}

/* ==================== PERSISTENT LEFT SIDEBAR SHELL ==================== */
function renderShell({ activeNav, topbarTitle, topbarSubtitle, topbarActionsHtml = '', contentHtml = '' }) {
  const isLive = state.conn.mode !== 'demo';

  const equipmentMenuHtml = CATEGORIES.map((cat, idx) => {
    const stat = state.summary[cat.sheetName] || { total: 0, abnormal: 0 };
    const isActive = activeNav === `cat:${cat.id}`;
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
          ${stat.abnormal > 0 ? `<span class="sb-alert">${stat.abnormal}</span>` : ''}
          <span class="sb-count">${state.summaryLoaded ? stat.total : '·'}</span>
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
                  <span class="sidebar-item-sub">สถิติและภาพรวมอุปกรณ์</span>
                </span>
              </button>
            </div>
          </div>

          <div>
            <div class="sidebar-section-title">
              <span>2. ประเภทอุปกรณ์</span>
              <span>9 รายการ</span>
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
                  <span class="sidebar-item-sub">EMMaster_List & พิมพ์ QR</span>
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
          <span>อุปกรณ์ (9)</span>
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

  // Sidebar open/close bindings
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

  // Mobile Bottom Nav bindings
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

  // Sidebar navigation bindings
  appEl.querySelectorAll('[data-nav-hash]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.navHash));
  });

  appEl.querySelectorAll('[data-nav-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.searchQuery = '';
      state.statusFilter = 'all';
      navigate(`#/cat/${btn.dataset.navCat}`);
    });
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

function launchQuickQrScan() {
  openQrScannerModal(async (scannedCode) => {
    try {
      const found = await lookupMasterByCode(scannedCode);
      if (found) {
        const matchedCat = getCategoryByEmType(found.EmType, found.Title) || CATEGORIES[0];
        state.formDraft = {
          Title: found.Title || scannedCode,
          Location: found.Location || ''
        };
        showToast(`พบอุปกรณ์ ${found.Title} (${matchedCat.shortName})`, 'success');
        navigate(`#/cat/${matchedCat.id}/new`);
      } else {
        const guessedCat = getCategoryByEmType('', scannedCode) || CATEGORIES[0];
        state.formDraft = { Title: scannedCode };
        showToast(`ไม่พบรหัส "${scannedCode}" ในทะเบียนหลัก — เปิดฟอร์ม ${guessedCat.shortName}`, 'info');
        navigate(`#/cat/${guessedCat.id}/new`);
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
async function renderDashboard(forceReload = true) {
  state.conn = await detectConnectionMode();
  renderDashboardView(forceReload && !state.summaryLoaded);

  if (forceReload || !state.summaryLoaded) {
    try {
      const [summary, master] = await Promise.all([
        getSummaryCounts(),
        listRecords(MASTER_SHEET.sheetName).catch(() => [])
      ]);
      state.summary = summary || {};
      state.summaryLoaded = true;
      state.masterRecords = master || [];
    } catch (err) {
      showToast(`โหลดข้อมูล Dashboard ไม่สำเร็จ: ${err.message}`, 'error');
    }
  }
  renderDashboardView(false);
}

function renderDashboardView(isLoading) {
  let totalInspections = 0;
  let totalAbnormal = 0;
  let maxCatCount = 1;

  CATEGORIES.forEach((cat) => {
    const stat = state.summary[cat.sheetName] || { total: 0, abnormal: 0 };
    totalInspections += stat.total;
    totalAbnormal += stat.abnormal;
    if (stat.total > maxCatCount) maxCatCount = stat.total;
  });

  const totalNormal = Math.max(0, totalInspections - totalAbnormal);
  const readinessPct = totalInspections > 0 ? Math.round((totalNormal / totalInspections) * 100) : 100;
  const abnormalPct = totalInspections > 0 ? Math.round((totalAbnormal / totalInspections) * 100) : 0;

  // Vertical Bar Chart HTML
  const barColsHtml = CATEGORIES.map((cat) => {
    const stat = state.summary[cat.sheetName] || { total: 0, abnormal: 0 };
    const heightPct = totalInspections > 0 ? Math.max(8, Math.round((stat.total / maxCatCount) * 100)) : 10;
    const shortLbl = cat.shortName.length > 9 ? cat.shortName.slice(0, 8) + '…' : cat.shortName;
    return `
      <div class="bar-col" data-open-cat="${cat.id}" title="${escapeHtml(cat.shortName)}: ${stat.total} รายการ (ผิดปกติ ${stat.abnormal})">
        <div class="bar-val">${isLoading ? '·' : stat.total}</div>
        <div class="bar-track">
          <div class="bar-fill ${stat.abnormal > 0 ? 'has-alert' : ''}" style="height:${isLoading ? 15 : heightPct}%;"></div>
        </div>
        <div class="bar-label">${escapeHtml(shortLbl)}</div>
      </div>
    `;
  }).join('');

  // 9 Equipment Category Cards HTML
  const equipCardsHtml = CATEGORIES.map((cat) => {
    const stat = state.summary[cat.sheetName] || { total: 0, abnormal: 0 };
    const normal = Math.max(0, stat.total - stat.abnormal);
    const pct = stat.total > 0 ? Math.round((normal / stat.total) * 100) : 100;
    const statusBadge =
      stat.total === 0
        ? '<span class="status-badge neutral">ยังไม่มีบันทึก</span>'
        : stat.abnormal > 0
        ? `<span class="status-badge abnormal">ผิดปกติ ${stat.abnormal}</span>`
        : '<span class="status-badge normal">ปกติทั้งหมด</span>';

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
          <div class="equip-progress-mini-fill" style="width:${pct}%;${stat.abnormal > 0 ? 'background:var(--coral-500);' : ''}"></div>
        </div>
        <div class="equip-card-foot">
          <span style="font-weight:600;color:var(--text-secondary);">ตรวจแล้ว ${isLoading ? '…' : stat.total} รายการ</span>
          ${statusBadge}
        </div>
      </div>
    `;
  }).join('');

  // Mobile Quick-Access Strip (hidden on desktop)
  const mobileQuickStripHtml = `
    <div class="mobile-quick-strip" aria-label="ทางลัดประเภทอุปกรณ์">
      ${CATEGORIES.map((cat) => {
        const stat = state.summary[cat.sheetName] || { total: 0, abnormal: 0 };
        return `
          <button type="button" class="mq-chip" data-open-cat="${cat.id}">
            <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" />
            <span>${escapeHtml(cat.shortName)}</span>
            <span class="mq-chip-cnt ${stat.abnormal > 0 ? 'alert' : ''}">${isLoading ? '·' : stat.total}</span>
          </button>
        `;
      }).join('')}
    </div>
  `;

  const contentHtml = `
    ${mobileQuickStripHtml}

    <!-- Row 1: Balance KPI Card + Emerald Readiness Card -->
    <section class="dash-hero-grid">
      <div class="soft-card kpi-balance-card">
        <div class="card-head" style="margin-bottom:0;">
          <div>
            <div class="card-title">ภาพรวมการตรวจเช็ก</div>
            <div class="card-sub">ข้อมูลเรียลไทม์จาก Google Sheets (9 หมวดอุปกรณ์)</div>
          </div>
          <span class="status-badge ${totalAbnormal > 0 ? 'abnormal' : 'normal'}">
            ${totalAbnormal > 0 ? `พบผิดปกติ ${totalAbnormal}` : 'สถานะปกติ'}
          </span>
        </div>

        <div class="kpi-big-row">
          <div>
            <span class="kpi-big-num">${isLoading ? '…' : totalInspections}</span>
            <span class="kpi-unit">รายการตรวจ</span>
          </div>
          <button type="button" class="btn btn-mint btn-sm" id="btn-dash-refresh">🔄 รีเฟรชข้อมูล</button>
        </div>

        <div class="kpi-mini-stats">
          <div class="mini-stat">
            <div class="mini-stat-label">สถานะปกติ</div>
            <div class="mini-stat-val emerald">${isLoading ? '·' : totalNormal}</div>
          </div>
          <div class="mini-stat">
            <div class="mini-stat-label">ผิดปกติ / ซ่อม</div>
            <div class="mini-stat-val coral">${isLoading ? '·' : totalAbnormal}</div>
          </div>
          <div class="mini-stat">
            <div class="mini-stat-label">ทะเบียนหลัก</div>
            <div class="mini-stat-val">${isLoading ? '·' : state.masterRecords.length}</div>
          </div>
        </div>
      </div>

      <div class="emerald-hero-card">
        <div class="emerald-card-top">
          <div>
            <div style="font-size:0.82rem;opacity:0.9;">ความพร้อมใช้งานอุปกรณ์ฉุกเฉิน</div>
            <div style="font-size:0.72rem;opacity:0.78;">${escapeHtml(APP_META.organization)}</div>
          </div>
          <span class="emerald-chip">● ${state.conn.mode !== 'demo' ? 'Sheets Live' : 'Demo Mode'}</span>
        </div>

        <div>
          <div class="emerald-big-pct">${isLoading ? '…' : readinessPct + '%'}</div>
          <div style="font-size:0.78rem;opacity:0.9;margin-top:2px;">
            อุปกรณ์พร้อมใช้งาน ${totalNormal} จาก ${totalInspections} รายการตรวจ
          </div>
        </div>

        <div class="emerald-bar-track">
          <div class="emerald-bar-fill" style="width:${readinessPct}%;"></div>
        </div>

        <div class="emerald-card-actions">
          <button type="button" class="btn btn-coral btn-sm" id="btn-hero-scan">📷 Scan QR ตรวจทันที</button>
          <button type="button" class="btn btn-sm" id="btn-hero-master" style="background:rgba(255,255,255,0.22);color:#fff;">
            📋 ทะเบียนอุปกรณ์
          </button>
        </div>
      </div>
    </section>

    <!-- Row 2: Analytics Bar Chart + Gauge + Dual Rings -->
    <section class="dash-charts-grid">
      <div class="soft-card">
        <div class="card-head">
          <div>
            <div class="card-title">Analytics — สถิติแยกตามประเภทอุปกรณ์</div>
            <div class="card-sub">คลิกที่แท่งกราฟเพื่อเปิดดูรายการตรวจของหมวดนั้น</div>
          </div>
          <span style="font-size:0.74rem;color:var(--text-muted);">9 หมวด</span>
        </div>
        <div class="bar-chart-scroll">
          <div class="bar-chart-wrap">
            ${barColsHtml}
          </div>
        </div>
      </div>

      <div class="dash-right-charts">
        <div class="soft-card" style="padding:16px 18px;">
          <div class="card-head" style="margin-bottom:6px;">
            <div>
              <div class="card-title">Statistics — อัตราความพร้อมรวม</div>
              <div class="card-sub">สัดส่วนอุปกรณ์ที่ผ่านการตรวจ</div>
            </div>
          </div>
          ${renderGaugeSvg(readinessPct)}
        </div>

        <div class="donut-pair">
          <div class="donut-card">
            ${renderDonutSvg(readinessPct, '#159862')}
            <div class="donut-title">สถานะปกติ</div>
            <div class="donut-sub">${totalNormal} รายการ</div>
          </div>
          <div class="donut-card">
            ${renderDonutSvg(abnormalPct, '#ef636c')}
            <div class="donut-title">ผิดปกติ / ซ่อม</div>
            <div class="donut-sub">${totalAbnormal} รายการ</div>
          </div>
        </div>
      </div>
    </section>

    <!-- Row 3: All 9 Equipment Categories -->
    <section>
      <div class="card-head" style="padding:0 4px;">
        <div>
          <div class="card-title" style="font-size:1.05rem;">ประเภทอุปกรณ์ฉุกเฉินทั้ง 9 รายการ</div>
          <div class="card-sub">เลือกหมวดอุปกรณ์เพื่อดูประวัติ หรือบันทึกการตรวจใหม่</div>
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
    topbarSubtitle: 'ระบบตรวจเช็กอุปกรณ์ฉุกเฉิน',
    topbarActionsHtml: `
      <button type="button" class="btn btn-emerald btn-sm hide-on-phone" id="btn-top-scan">📷 Scan QR</button>
      <button type="button" class="icon-btn" id="btn-top-settings" title="ตั้งค่า Google Sheets">⚙️</button>
    `,
    contentHtml
  });

  document.getElementById('btn-top-scan').addEventListener('click', launchQuickQrScan);
  document.getElementById('btn-hero-scan').addEventListener('click', launchQuickQrScan);
  document.getElementById('btn-hero-master').addEventListener('click', () => navigate('#/master'));
  document.getElementById('btn-top-settings').addEventListener('click', openSettingsModal);
  document.getElementById('btn-dash-refresh').addEventListener('click', () => renderDashboard(true));

  appEl.querySelectorAll('[data-open-cat]').forEach((el) => {
    const go = () => {
      state.searchQuery = '';
      state.statusFilter = 'all';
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

/* ==================== 2. BROWSE SCREEN (9 CATEGORIES) ==================== */
async function renderBrowseScreen(catId, forceReload = true) {
  const cat = getCategoryById(catId);
  if (!cat) return navigate('#/');
  state.currentCategoryId = catId;

  if (!state.summaryLoaded) {
    refreshSummaryQuietly();
  }

  if (forceReload) {
    renderBrowseView(cat, true);
    try {
      state.records = await listRecords(cat.sheetName);
      // Sync summary badge for this category
      const abn = state.records.filter((r) => r.Status && r.Status !== 'ปกติ').length;
      state.summary[cat.sheetName] = { total: state.records.length, abnormal: abn };
    } catch (err) {
      state.records = [];
      showToast(`โหลดข้อมูลไม่สำเร็จ: ${err.message}`, 'error');
    }
  }
  renderBrowseView(cat, false);
}

function getFilteredRecords() {
  const q = state.searchQuery.trim().toLowerCase();
  let list = [...state.records];

  if (q) {
    list = list.filter((r) => {
      const hay = `${r.Title || ''} ${r.Location || ''} ${r.InspectorName || ''} ${r.Remark || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  if (state.statusFilter === 'normal') {
    list = list.filter((r) => String(r.Status || '').trim() === 'ปกติ');
  } else if (state.statusFilter === 'abnormal') {
    list = list.filter((r) => {
      const s = String(r.Status || '').trim();
      return s && s !== 'ปกติ';
    });
  }

  list.sort((a, b) => {
    const da = String(a.InspectDate || a.UpdatedAt || '');
    const db = String(b.InspectDate || b.UpdatedAt || '');
    const cmp = da.localeCompare(db) || String(a.Title || '').localeCompare(String(b.Title || ''));
    return state.sortDesc ? -cmp : cmp;
  });

  return list;
}

function renderBrowseView(cat, isLoading) {
  const filtered = getFilteredRecords();

  const itemsHtml = isLoading
    ? `<div class="empty-state"><div class="spinner" style="margin:0 auto 12px;"></div><p>กำลังดึงข้อมูลจาก ${escapeHtml(cat.sheetName)}...</p></div>`
    : filtered.length === 0
    ? `
      <div class="empty-state">
        <div style="font-size:2.4rem;">📋</div>
        <h3>ยังไม่มีรายการตรวจในหมวด ${escapeHtml(cat.shortName)}</h3>
        <p>กดปุ่ม <strong>+ บันทึกตรวจใหม่</strong> ด้านบน หรือสแกน QR เพื่อเริ่มบันทึก</p>
        <button class="btn btn-emerald" id="btn-empty-create" style="margin-top:10px;">➕ เพิ่มรายการตรวจใหม่</button>
      </div>
    `
    : `<div class="record-list">
        ${filtered
          .map((item) => {
            const thumb = item.PhotoEqiupment
              ? `<img src="${escapeHtml(item.PhotoEqiupment)}" alt="รูปอุปกรณ์" loading="lazy" />`
              : `<img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" style="object-fit:contain;padding:6px;background:#fff;" />`;
            return `
              <div class="record-card" data-detail-id="${escapeHtml(item.ID)}" role="button" tabindex="0">
                <div class="record-thumb">${thumb}</div>
                <div class="record-info">
                  <div class="record-title">
                    <span>${escapeHtml(item.Title || '(ไม่ระบุรหัส)')}</span>
                    ${getStatusBadgeHtml(item.Status)}
                  </div>
                  <div class="record-meta">📍 ${escapeHtml(item.Location || 'ไม่ระบุสถานที่')}</div>
                  <div class="record-submeta">
                    📅 ${escapeHtml(item.InspectDate || '-')}
                    ${item.InspectorName ? ` • 👤 ${escapeHtml(item.InspectorName)}` : ''}
                  </div>
                </div>
                <div style="color:var(--emerald-600);font-size:1.3rem;font-weight:700;">›</div>
              </div>
            `;
          })
          .join('')}
      </div>`;

  const contentHtml = `
    <div class="toolbar-card">
      <div class="search-box">
        <span>🔍</span>
        <input
          type="search"
          id="search-input"
          placeholder="ค้นหารหัสอุปกรณ์, สถานที่, ผู้ตรวจ..."
          value="${escapeHtml(state.searchQuery)}"
        />
      </div>
      <div class="filter-row">
        <div class="filter-pills">
          <button class="filter-pill ${state.statusFilter === 'all' ? 'active' : ''}" data-filter="all">ทั้งหมด (${state.records.length})</button>
          <button class="filter-pill ${state.statusFilter === 'normal' ? 'active' : ''}" data-filter="normal">ปกติ</button>
          <button class="filter-pill ${state.statusFilter === 'abnormal' ? 'active' : ''}" data-filter="abnormal">ผิดปกติ / ซ่อม</button>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" class="icon-btn" id="btn-refresh" title="รีเฟรช">🔄</button>
          <button type="button" class="icon-btn" id="btn-sort" title="สลับเรียงลำดับ">${state.sortDesc ? '⬇️' : '⬆️'}</button>
          <button type="button" class="icon-btn" id="btn-export" title="ส่งออก CSV">📥</button>
        </div>
      </div>
    </div>

    ${itemsHtml}
  `;

  renderShell({
    activeNav: `cat:${cat.id}`,
    topbarTitle: escapeHtml(cat.shortName),
    topbarSubtitle: `${escapeHtml(cat.thaiName)} • ชีต: ${escapeHtml(cat.sheetName)}`,
    topbarActionsHtml: `
      <button type="button" class="btn btn-emerald btn-sm" id="btn-create">➕ บันทึกตรวจใหม่</button>
    `,
    contentHtml
  });

  const goCreate = () => {
    state.formDraft = {};
    navigate(`#/cat/${cat.id}/new`);
  };
  document.getElementById('btn-create').addEventListener('click', goCreate);
  const emptyBtn = document.getElementById('btn-empty-create');
  if (emptyBtn) emptyBtn.addEventListener('click', goCreate);

  document.getElementById('btn-refresh').addEventListener('click', () => renderBrowseScreen(cat.id, true));
  document.getElementById('btn-sort').addEventListener('click', () => {
    state.sortDesc = !state.sortDesc;
    renderBrowseView(cat, false);
  });
  document.getElementById('btn-export').addEventListener('click', () => {
    const cols = cat.fields.map((f) => f.key);
    exportSheetToCsv(cat.sheetName, filtered, cols);
    showToast('ส่งออกไฟล์ CSV เรียบร้อยแล้ว', 'success');
  });

  const searchInput = document.getElementById('search-input');
  searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderBrowseView(cat, false);
    const nextInput = document.getElementById('search-input');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    }
  });

  appEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.filter;
      renderBrowseView(cat, false);
    });
  });

  appEl.querySelectorAll('[data-detail-id]').forEach((card) => {
    card.addEventListener('click', () => navigate(`#/cat/${cat.id}/detail/${card.dataset.detailId}`));
  });
}

/* ==================== DETAIL SCREEN ==================== */
async function renderDetailScreen(catId, recordId) {
  const cat = getCategoryById(catId);
  if (!cat) return navigate('#/');

  let record = state.records.find((r) => String(r.ID) === String(recordId));
  if (!record || state.currentCategoryId !== catId) {
    renderShell({
      activeNav: `cat:${cat.id}`,
      topbarTitle: escapeHtml(cat.shortName),
      topbarSubtitle: 'กำลังโหลดรายละเอียด...',
      contentHtml: `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดรายละเอียด...</p></div>`
    });
    try {
      state.records = await listRecords(cat.sheetName);
      state.currentCategoryId = catId;
      record = state.records.find((r) => String(r.ID) === String(recordId));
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
  const nonPhotoFields = cat.fields.filter((f) => f.type !== 'photo');

  const rowsHtml = nonPhotoFields
    .map((f) => {
      const val = record[f.key];
      let renderedVal = escapeHtml(val || '-');
      if (f.type === 'status' || f.type === 'check') {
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

  const photosWithValue = photoFields.filter((f) => record[f.key]);
  const photosHtml = photosWithValue.length
    ? `
      <div class="detail-card">
        <div class="detail-row" style="border-bottom:1px solid var(--border);">
          <div class="detail-label">📷 รูปถ่ายอุปกรณ์ (${photosWithValue.length} รูป)</div>
        </div>
        <div class="detail-photo-grid">
          ${photosWithValue
            .map(
              (f) => `
            <div class="detail-photo-box" data-lightbox="${escapeHtml(record[f.key])}" data-caption="${escapeHtml(f.label)}">
              <img src="${escapeHtml(record[f.key])}" alt="${escapeHtml(f.label)}" />
              <div class="detail-photo-cap">${escapeHtml(f.label)}</div>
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
      <div>${getStatusBadgeHtml(record.Status)}</div>
    </div>

    ${photosHtml}

    <div class="detail-card">
      ${rowsHtml}
    </div>

    <div style="display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;">
      <button type="button" class="btn btn-outline" id="btn-back-list">‹ กลับหน้ารายการ</button>
      <div style="display:flex;gap:8px;">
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
      <button type="button" class="icon-btn coral" id="btn-delete" title="ลบรายการ">🗑️</button>
      <button type="button" class="icon-btn emerald" id="btn-edit" title="แก้ไขรายการ">✏️</button>
    `,
    contentHtml
  });

  const goBack = () => navigate(`#/cat/${cat.id}`);
  const goEdit = () => navigate(`#/cat/${cat.id}/edit/${record.ID}`);
  const doDelete = () => {
    openConfirmModal(
      'ยืนยันการลบรายการ',
      `ต้องการลบรายการตรวจ "${record.Title || record.ID}" ใช่หรือไม่? การลบไม่สามารถย้อนกลับได้`,
      async () => {
        try {
          await deleteRecord(cat.sheetName, record.ID);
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
  document.getElementById('btn-edit').addEventListener('click', goEdit);
  document.getElementById('btn-edit-bottom').addEventListener('click', goEdit);
  document.getElementById('btn-delete').addEventListener('click', doDelete);
  document.getElementById('btn-delete-bottom').addEventListener('click', doDelete);

  appEl.querySelectorAll('[data-lightbox]').forEach((box) => {
    box.addEventListener('click', () => openPhotoLightbox(box.dataset.lightbox, box.dataset.caption));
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
  } else {
    initialData = {
      InspectDate: getTodayIso(),
      Status: 'ปกติ',
      ...state.formDraft
    };
    cat.fields.forEach((f) => {
      if (f.type === 'check' && !initialData[f.key]) {
        initialData[f.key] = 'ปกติ';
      }
    });
    state.formDraft = {};
  }

  try {
    state.masterRecords = await listRecords(MASTER_SHEET.sheetName);
  } catch {
    state.masterRecords = [];
  }

  const formValues = { ...initialData };

  const renderFieldHtml = (f) => {
    const val = formValues[f.key] !== undefined && formValues[f.key] !== null ? String(formValues[f.key]) : '';
    const star = f.required ? '<span class="req-star">*</span>' : '';

    if (f.type === 'check') {
      return `
        <div class="field-group" data-field-group="${escapeHtml(f.key)}">
          <label class="field-label">${escapeHtml(f.label)} ${star}</label>
          <div class="check-pills">
            ${CHECK_CHOICES.map((opt) => {
              const selClass =
                val === opt
                  ? opt === 'ปกติ'
                    ? 'selected-normal'
                    : opt === 'ผิดปกติ'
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
          <div class="check-pills">
            ${STATUS_CHOICES.map((opt) => {
              const selClass =
                val === opt
                  ? opt === 'ปกติ'
                    ? 'selected-normal'
                    : opt === 'ผิดปกติ'
                    ? 'selected-abnormal'
                    : 'selected-repair'
                  : '';
              return `<button type="button" class="check-pill ${selClass}" data-status-key="${escapeHtml(f.key)}" data-status-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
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
      return `
        <div class="field-group">
          <label class="field-label" for="${fid}">${escapeHtml(f.label)} ${star}</label>
          <input class="form-input" id="${fid}" name="${escapeHtml(f.key)}" type="date"
            value="${escapeHtml(val || getTodayIso())}" ${f.required ? 'required' : ''} />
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
    const extraDatalist =
      f.key === 'Title' && state.masterRecords.length ? `list="dl_master_titles"` : '';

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
      ${state.masterRecords
        .map((m) => `<option value="${escapeHtml(m.Title)}">${escapeHtml(m.Location || '')}</option>`)
        .join('')}
    </datalist>
  `;

  const contentHtml = `
    <div class="form-helper-bar">
      <span style="font-size:0.84rem;color:var(--emerald-900);font-weight:500;">
        💡 สแกน QR หรือพิมพ์รหัสเพื่อดึงสถานที่อัตโนมัติ
      </span>
      <button type="button" class="btn btn-emerald btn-sm" id="btn-mark-all-ok">✅ ปกติทั้งหมด</button>
    </div>

    <form id="inspection-form" class="form-card" novalidate>
      ${masterDatalistHtml}
      ${cat.fields.map(renderFieldHtml).join('')}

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

  // Auto-fill GPS on new form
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

  // Title auto-lookup from EMMaster_List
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

  // Scan QR button
  document.getElementById('btn-form-scan-qr').addEventListener('click', () => {
    openQrScannerModal((code) => {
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

  // Mark all checklist fields normal
  document.getElementById('btn-mark-all-ok').addEventListener('click', () => {
    cat.fields.forEach((f) => {
      if (f.type === 'check' || f.type === 'status') {
        formValues[f.key] = 'ปกติ';
      }
    });
    syncChecklistUi();
    showToast('ตั้งค่าทุกรายการเป็น "ปกติ" แล้ว', 'success');
  });

  function syncChecklistUi() {
    appEl.querySelectorAll('[data-check-key]').forEach((btn) => {
      const k = btn.dataset.checkKey;
      const v = btn.dataset.checkVal;
      btn.classList.remove('selected-normal', 'selected-abnormal', 'selected-na');
      if (formValues[k] === v) {
        btn.classList.add(v === 'ปกติ' ? 'selected-normal' : v === 'ผิดปกติ' ? 'selected-abnormal' : 'selected-na');
      }
    });
    appEl.querySelectorAll('[data-status-key]').forEach((btn) => {
      const k = btn.dataset.statusKey;
      const v = btn.dataset.statusVal;
      btn.classList.remove('selected-normal', 'selected-abnormal', 'selected-repair');
      if (formValues[k] === v) {
        btn.classList.add(v === 'ปกติ' ? 'selected-normal' : v === 'ผิดปกติ' ? 'selected-abnormal' : 'selected-repair');
      }
    });
  }

  appEl.querySelectorAll('[data-check-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.checkKey;
      const v = btn.dataset.checkVal;
      formValues[k] = v;
      if (v === 'ผิดปกติ') {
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

  function bindPhotoBox(fieldKey) {
    const box = appEl.querySelector(`[data-photo-box="${CSS.escape(fieldKey)}"]`);
    if (!box) return;
    const val = formValues[fieldKey] || '';
    box.innerHTML = `
      ${
        val
          ? `<img class="photo-preview-img" src="${escapeHtml(val)}" alt="ตัวอย่างรูป" />`
          : `<div style="color:var(--text-muted);font-size:0.84rem;">ยังไม่ได้แนบรูปภาพ</div>`
      }
      <div class="photo-actions">
        <label class="btn btn-emerald btn-sm" style="margin:0;">
          📷 ${val ? 'เปลี่ยนรูปภาพ' : 'ถ่ายรูป / เลือกรูป'}
          <input type="file" accept="image/*" capture="environment" data-photo-input="${escapeHtml(fieldKey)}" style="display:none;" />
        </label>
        ${val ? `<button type="button" class="btn btn-outline btn-sm" data-photo-clear="${escapeHtml(fieldKey)}">ลบรูป</button>` : ''}
      </div>
    `;

    const input = box.querySelector('[data-photo-input]');
    input.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        showToast('กำลังย่อขนาดรูปภาพ...', 'info');
        const compressed = await compressImageFile(file, 800, 0.72);
        formValues[fieldKey] = compressed;
        bindPhotoBox(fieldKey);
        showToast('แนบรูปภาพเรียบร้อยแล้ว', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    const clearBtn = box.querySelector('[data-photo-clear]');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        formValues[fieldKey] = '';
        bindPhotoBox(fieldKey);
      });
    }
  }

  cat.fields.filter((f) => f.type === 'photo').forEach((f) => bindPhotoBox(f.key));

  const formEl = document.getElementById('inspection-form');
  const submitBtn = document.getElementById('btn-submit-form');
  const topSubmitBtn = document.getElementById('btn-top-submit');

  async function submitForm() {
    for (const f of cat.fields) {
      if (f.type === 'check' || f.type === 'status' || f.type === 'photo') continue;
      const el = document.getElementById(fieldId(f.key));
      if (el) formValues[f.key] = el.value.trim();
    }

    for (const f of cat.fields) {
      if (f.required && !String(formValues[f.key] || '').trim()) {
        showToast(`กรุณากรอก "${f.label}"`, 'error');
        const el = document.getElementById(fieldId(f.key));
        if (el) el.focus();
        return;
      }
    }

    submitBtn.disabled = true;
    topSubmitBtn.disabled = true;
    submitBtn.textContent = 'กำลังบันทึก...';

    try {
      if (mode === 'edit' && recordId) {
        await updateRecord(cat.sheetName, recordId, formValues);
        showToast('อัปเดตข้อมูลเรียบร้อยแล้ว', 'success');
        state.records = await listRecords(cat.sheetName);
        state.summaryLoaded = false;
        navigate(`#/cat/${cat.id}/detail/${recordId}`);
      } else {
        await createRecord(cat.sheetName, formValues);
        showToast('บันทึกการตรวจเรียบร้อยแล้ว', 'success');
        state.summaryLoaded = false;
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

/* ==================== MASTER LIST SCREEN (EMMaster_List) ==================== */
async function renderMasterScreen() {
  renderShell({
    activeNav: 'master',
    topbarTitle: 'ทะเบียนอุปกรณ์หลัก',
    topbarSubtitle: 'EMMaster_List',
    contentHtml: `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดทะเบียนอุปกรณ์...</p></div>`
  });

  try {
    state.masterRecords = await listRecords(MASTER_SHEET.sheetName);
  } catch (err) {
    state.masterRecords = [];
    showToast(`โหลดทะเบียนอุปกรณ์ไม่สำเร็จ: ${err.message}`, 'error');
  }

  const rowsHtml = state.masterRecords.length
    ? `<div class="record-list">
        ${state.masterRecords
          .map(
            (item) => `
          <div class="record-card" style="cursor:default;">
            <div class="record-info">
              <div class="record-title">
                <span>${escapeHtml(item.Title)}</span>
                ${getStatusBadgeHtml(item.Status || 'ปกติ')}
              </div>
              <div class="record-meta">🏷️ ${escapeHtml(item.EmType || '-')} • 📍 ${escapeHtml(item.Location || '-')}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-mint btn-sm" data-show-qr="${escapeHtml(item.Title)}" data-qr-loc="${escapeHtml(item.Location || '')}">QR</button>
              <button class="btn btn-coral btn-sm" data-del-master="${escapeHtml(item.ID)}" data-del-title="${escapeHtml(item.Title)}">ลบ</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>`
    : `<div class="empty-state">
        <div style="font-size:2.4rem;">📋</div>
        <h3>ยังไม่มีข้อมูลใน EMMaster_List</h3>
        <p>เพิ่มรหัสอุปกรณ์เพื่อให้ระบบ Scan QR ดึงสถานที่อัตโนมัติและพิมพ์ QR ติดอุปกรณ์ได้</p>
        <button class="btn btn-emerald" id="btn-empty-master" style="margin-top:10px;">➕ เพิ่มรหัสอุปกรณ์</button>
      </div>`;

  renderShell({
    activeNav: 'master',
    topbarTitle: 'ทะเบียนอุปกรณ์หลัก',
    topbarSubtitle: `EMMaster_List (${state.masterRecords.length} รายการ)`,
    topbarActionsHtml: `
      <button type="button" class="btn btn-emerald btn-sm" id="btn-add-master">➕ เพิ่มรหัสอุปกรณ์</button>
    `,
    contentHtml: rowsHtml
  });

  document.getElementById('btn-add-master').addEventListener('click', openAddMasterModal);
  const emptyMaster = document.getElementById('btn-empty-master');
  if (emptyMaster) emptyMaster.addEventListener('click', openAddMasterModal);

  appEl.querySelectorAll('[data-show-qr]').forEach((btn) => {
    btn.addEventListener('click', () => openQrPrintModal(btn.dataset.showQr, btn.dataset.qrLoc));
  });

  appEl.querySelectorAll('[data-del-master]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('ลบออกจากทะเบียนหลัก', `ต้องการลบรหัส "${btn.dataset.delTitle}" ใช่หรือไม่?`, async () => {
        try {
          await deleteRecord(MASTER_SHEET.sheetName, btn.dataset.delMaster);
          showToast('ลบเรียบร้อยแล้ว', 'success');
          renderMasterScreen();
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
              <input type="text" class="form-input" id="manual-qr-input" placeholder="เช่น FE-WH-002" />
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
    state.summaryLoaded = false;
    closeModal();
    showToast('สลับไปใช้โหมดทดลอง (LocalStorage)', 'info');
    await handleRoute();
  });

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    setSavedScriptUrl(urlInput.value.trim());
    state.summaryLoaded = false;
    closeModal();
    showToast('บันทึกการตั้งค่าแล้ว กำลังโหลดข้อมูล...', 'success');
    await handleRoute();
  });
}

function openAddMasterModal() {
  closeModal();
  const typeOpts = CATEGORIES.map((c) => `<option value="${escapeHtml(c.shortName)}">${escapeHtml(c.shortName)} (${escapeHtml(c.thaiName)})</option>`).join('');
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
              <label class="field-label">รหัสอุปกรณ์ (Title) <span class="req-star">*</span></label>
              <input class="form-input" id="m-title" required placeholder="เช่น FE-WH-003" />
            </div>
            <div class="field-group">
              <label class="field-label">ประเภทอุปกรณ์ (EmType) <span class="req-star">*</span></label>
              <select class="form-select" id="m-type">${typeOpts}</select>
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
        Location: document.getElementById('m-loc').value.trim(),
        Status: document.getElementById('m-status').value,
        QRCodeImage: ''
      });
      closeModal();
      showToast('เพิ่มอุปกรณ์ในทะเบียนหลักแล้ว', 'success');
      renderMasterScreen();
    } catch (err) {
      showToast(`บันทึกไม่สำเร็จ: ${err.message}`, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = 'บันทึก';
    }
  });
}

function openQrPrintModal(code, location) {
  closeModal();
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(code)}`;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="qr-print-backdrop">
      <div class="modal-card" style="max-width:360px;">
        <div class="modal-header">
          <span>QR Code: ${escapeHtml(code)}</span>
          <button class="sidebar-close-btn" id="btn-close-qrp" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body">
          <div class="qr-print-box">
            <img src="${qrImgUrl}" alt="QR ${escapeHtml(code)}" width="220" height="220" />
            <div style="font-size:1.15rem;font-weight:700;">${escapeHtml(code)}</div>
            <div style="font-size:0.85rem;color:var(--text-muted);text-align:center;">${escapeHtml(location || '')}</div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline btn-sm" id="btn-close-qrp2">ปิด</button>
          <button class="btn btn-emerald btn-sm" id="btn-print-qr">🖨️ พิมพ์ QR</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-qrp').addEventListener('click', closeModal);
  document.getElementById('btn-close-qrp2').addEventListener('click', closeModal);
  document.getElementById('qr-print-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'qr-print-backdrop') closeModal();
  });
  document.getElementById('btn-print-qr').addEventListener('click', () => window.print());
}

function openPhotoLightbox(src, caption) {
  closeModal();
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="lb-backdrop">
      <div class="modal-card" style="max-width:680px;">
        <div class="modal-header">
          <span>${escapeHtml(caption || 'รูปภาพ')}</span>
          <button class="sidebar-close-btn" id="btn-close-lb" style="display:inline-flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div class="modal-body" style="align-items:center;background:#0f2920;">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(caption || '')}" style="max-width:100%;max-height:72vh;border-radius:10px;" />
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

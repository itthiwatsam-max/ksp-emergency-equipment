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
  currentCategoryId: null,
  records: [],
  masterRecords: [],
  searchQuery: '',
  statusFilter: 'all',
  sortDesc: true,
  loading: false,
  formDraft: {},
  activeQrInstance: null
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
      (err) => {
        reject(new Error(err.message || 'ไม่สามารถดึงพิกัด GPS ได้'));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  });
}

function navigate(hash) {
  if (window.location.hash === hash) {
    handleRoute();
  } else {
    window.location.hash = hash;
  }
}

/* ==================== ROUTER ==================== */
function parseRoute() {
  const hash = (window.location.hash || '#/').replace(/^#/, '');
  const parts = hash.split('/').filter(Boolean);
  if (parts.length === 0) return { view: 'home' };
  if (parts[0] === 'master') return { view: 'master' };
  if (parts[0] === 'cat' && parts[1]) {
    const catId = parts[1];
    if (parts[2] === 'new') return { view: 'form', catId, mode: 'create' };
    if (parts[2] === 'detail' && parts[3]) return { view: 'detail', catId, recordId: parts[3] };
    if (parts[2] === 'edit' && parts[3]) return { view: 'form', catId, mode: 'edit', recordId: parts[3] };
    return { view: 'browse', catId };
  }
  return { view: 'home' };
}

async function handleRoute() {
  closeModal();
  const route = parseRoute();

  if (route.view === 'home') {
    await renderHome();
  } else if (route.view === 'master') {
    await renderMasterScreen();
  } else if (route.view === 'browse') {
    await renderBrowseScreen(route.catId);
  } else if (route.view === 'detail') {
    await renderDetailScreen(route.catId, route.recordId);
  } else if (route.view === 'form') {
    await renderFormScreen(route.catId, route.mode, route.recordId);
  } else {
    await renderHome();
  }
}

/* ==================== HOME SCREEN ==================== */
async function renderHome() {
  state.conn = await detectConnectionMode();
  renderHomeView(true);

  try {
    state.summary = await getSummaryCounts();
  } catch (err) {
    showToast(`โหลดสรุปข้อมูลไม่สำเร็จ: ${err.message}`, 'error');
  }
  renderHomeView(false);
}

function renderHomeView(isLoading) {
  const isLive = state.conn.mode !== 'demo';

  const cardsHtml = CATEGORIES.map((cat) => {
    const stat = state.summary[cat.sheetName] || { total: 0, abnormal: 0 };
    const badges = `
      <div class="category-badges">
        <span class="count-chip" title="จำนวนรายการทั้งหมด">${isLoading ? '…' : stat.total}</span>
        ${stat.abnormal > 0 ? `<span class="count-chip alert" title="พบรายการผิดปกติ">! ${stat.abnormal}</span>` : ''}
      </div>
    `;
    return `
      <div class="category-card" data-open-cat="${cat.id}" role="button" tabindex="0">
        ${badges}
        <div class="category-thumb-wrap">
          <img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" loading="lazy" />
        </div>
        <div class="category-pill-label">${escapeHtml(cat.shortName)}</div>
        <div class="category-sub">${escapeHtml(cat.thaiName)}</div>
      </div>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="home-screen">
      <header class="home-header">
        <div class="home-header-title">
          <span aria-hidden="true">🏠</span>
          <span>${escapeHtml(APP_META.homeTitle)}</span>
        </div>
        <div class="home-header-actions">
          <button class="icon-pill-btn" id="btn-open-settings" title="ตั้งค่า Google Sheets">
            ⚙️ <span>Google Sheets</span>
          </button>
        </div>
      </header>

      <main class="home-body">
        <div class="connection-banner">
          <div class="conn-status">
            <span class="status-dot ${isLive ? 'live' : ''}"></span>
            <span>แหล่งข้อมูล: <strong>${escapeHtml(state.conn.label)}</strong> (ไม่ต้องล็อกอิน)</span>
          </div>
          <button class="btn btn-yellow btn-sm" id="btn-banner-settings">
            ${isLive ? 'เปลี่ยนการเชื่อมต่อ' : 'เชื่อมต่อ Google Sheet'}
          </button>
        </div>

        <div class="home-quick-bar">
          <p class="home-subtitle">📌 : ${escapeHtml(APP_META.homeSubtitle)}</p>
          <div class="quick-actions-row">
            <button class="btn-qr-home" id="btn-home-scan-qr">
              📷 Scan QR ตรวจทันที
            </button>
            <button class="btn-master-home" id="btn-open-master">
              📋 ทะเบียนอุปกรณ์
            </button>
          </div>
        </div>

        <section class="category-grid" aria-label="หมวดอุปกรณ์ฉุกเฉิน">
          ${cardsHtml}
        </section>
      </main>

      <footer class="home-footer">
        <span>${escapeHtml(APP_META.footerText)}</span>
        <span aria-hidden="true">🙂</span>
      </footer>
    </div>
  `;

  appEl.querySelectorAll('[data-open-cat]').forEach((card) => {
    const go = () => {
      state.searchQuery = '';
      state.statusFilter = 'all';
      navigate(`#/cat/${card.dataset.openCat}`);
    };
    card.addEventListener('click', go);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  });

  document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);
  document.getElementById('btn-banner-settings').addEventListener('click', openSettingsModal);
  document.getElementById('btn-open-master').addEventListener('click', () => navigate('#/master'));
  document.getElementById('btn-home-scan-qr').addEventListener('click', () => {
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
  });
}

/* ==================== BROWSE SCREEN ==================== */
async function renderBrowseScreen(catId, forceReload = true) {
  const cat = getCategoryById(catId);
  if (!cat) {
    navigate('#/');
    return;
  }
  state.currentCategoryId = catId;

  if (forceReload) {
    renderBrowseView(cat, true);
    try {
      state.records = await listRecords(cat.sheetName);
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
    ? `<div class="empty-state"><div class="spinner dark" style="margin:0 auto 12px;"></div><p>กำลังดึงข้อมูลจาก ${escapeHtml(cat.sheetName)}...</p></div>`
    : filtered.length === 0
    ? `
      <div class="empty-state">
        <div style="font-size:2.4rem;">📋</div>
        <h3>ยังไม่มีรายการตรวจ</h3>
        <p>กดปุ่ม <strong>+ เพิ่มรายการตรวจ</strong> ด้านบน หรือสแกน QR เพื่อเริ่มบันทึก</p>
        <button class="btn btn-primary" id="btn-empty-create" style="margin-top:10px;">➕ เพิ่มรายการตรวจใหม่</button>
      </div>
    `
    : filtered
        .map((item) => {
          const thumb = item.PhotoEqiupment
            ? `<img src="${escapeHtml(item.PhotoEqiupment)}" alt="รูปอุปกรณ์" loading="lazy" />`
            : `<img src="${cat.image}" alt="${escapeHtml(cat.shortName)}" style="object-fit:contain;padding:4px;background:#fff;" />`;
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
              <div style="color:#94a3b8;font-size:1.3rem;">›</div>
            </div>
          `;
        })
        .join('');

  appEl.innerHTML = `
    <div class="module-screen">
      <header class="top-nav">
        <div class="top-nav-left">
          <button class="nav-icon-btn" id="btn-back-home" title="กลับหน้าหลัก">‹</button>
          <div style="min-width:0;">
            <div class="top-nav-title">${escapeHtml(cat.screenTitle)}</div>
            <div class="top-nav-sub">${escapeHtml(cat.thaiName)} (${state.records.length} รายการ)</div>
          </div>
        </div>
        <div class="top-nav-actions">
          <button class="nav-icon-btn" id="btn-refresh" title="รีเฟรชข้อมูล">🔄</button>
          <button class="nav-icon-btn" id="btn-sort" title="สลับเรียงลำดับ">${state.sortDesc ? '⬇️' : '⬆️'}</button>
          <button class="nav-icon-btn" id="btn-export" title="ส่งออก CSV">📥</button>
          <button class="nav-icon-btn success" id="btn-create" title="เพิ่มรายการตรวจใหม่">➕</button>
        </div>
      </header>

      <div class="toolbar-panel">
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
            <button class="filter-pill ${state.statusFilter === 'all' ? 'active' : ''}" data-filter="all">ทั้งหมด</button>
            <button class="filter-pill ${state.statusFilter === 'normal' ? 'active' : ''}" data-filter="normal">ปกติ</button>
            <button class="filter-pill ${state.statusFilter === 'abnormal' ? 'active' : ''}" data-filter="abnormal">ผิดปกติ / ซ่อม</button>
          </div>
          <span style="font-size:0.78rem;color:var(--text-muted);">แสดง ${filtered.length} รายการ</span>
        </div>
      </div>

      <main class="list-container">
        ${itemsHtml}
      </main>

      <div class="bottom-home-bar">
        <button class="btn-home-yellow" id="btn-bottom-home">🏠 Home</button>
        <button class="btn btn-primary" id="btn-bottom-add">➕ บันทึกตรวจใหม่</button>
      </div>
    </div>
  `;

  document.getElementById('btn-back-home').addEventListener('click', () => navigate('#/'));
  document.getElementById('btn-bottom-home').addEventListener('click', () => navigate('#/'));
  const goCreate = () => {
    state.formDraft = {};
    navigate(`#/cat/${cat.id}/new`);
  };
  document.getElementById('btn-create').addEventListener('click', goCreate);
  document.getElementById('btn-bottom-add').addEventListener('click', goCreate);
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
    appEl.innerHTML = `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดรายละเอียด...</p></div>`;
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
        renderedVal = val ? getStatusBadgeHtml(val) : '<span style="color:#94a3b8;">-</span>';
      } else if (f.type === 'gps' && val) {
        const cleanCoords = String(val).replace(/\s+/g, '');
        renderedVal = `
          <span>${escapeHtml(val)}</span>
          <a href="https://maps.google.com/?q=${encodeURIComponent(cleanCoords)}" target="_blank" rel="noopener noreferrer"
             style="margin-left:8px;color:var(--navy);font-weight:600;text-decoration:underline;">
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

  appEl.innerHTML = `
    <div class="module-screen">
      <header class="top-nav">
        <div class="top-nav-left">
          <button class="nav-icon-btn" id="btn-back-list" title="กลับหน้ารายการ">‹</button>
          <div style="min-width:0;">
            <div class="top-nav-title">${escapeHtml(cat.screenTitle)}</div>
            <div class="top-nav-sub">รายละเอียดรายการ #${escapeHtml(record.ID)}</div>
          </div>
        </div>
        <div class="top-nav-actions">
          <button class="nav-icon-btn danger" id="btn-delete" title="ลบรายการนี้">🗑️</button>
          <button class="nav-icon-btn" id="btn-edit" title="แก้ไขรายการนี้">✏️</button>
        </div>
      </header>

      <main class="detail-container">
        <div class="detail-hero">
          <div>
            <div style="font-size:1.25rem;font-weight:700;color:var(--navy-dark);">
              ${escapeHtml(record.Title || '(ไม่ระบุรหัส)')}
            </div>
            <div style="font-size:0.88rem;color:var(--text-muted);margin-top:4px;">
              📍 ${escapeHtml(record.Location || '-')}
            </div>
            <div style="font-size:0.82rem;color:#64748b;margin-top:4px;">
              📅 วันที่ตรวจ: ${escapeHtml(record.InspectDate || '-')}
            </div>
          </div>
          <div>${getStatusBadgeHtml(record.Status)}</div>
        </div>

        ${photosHtml}

        <div class="detail-card">
          ${rowsHtml}
        </div>
      </main>

      <div class="bottom-home-bar">
        <button class="btn-home-yellow" id="btn-bottom-home">🏠 Home</button>
        <button class="btn btn-primary" id="btn-bottom-edit">✏️ แก้ไขข้อมูล</button>
      </div>
    </div>
  `;

  document.getElementById('btn-back-list').addEventListener('click', () => navigate(`#/cat/${cat.id}`));
  document.getElementById('btn-bottom-home').addEventListener('click', () => navigate('#/'));
  document.getElementById('btn-edit').addEventListener('click', () => navigate(`#/cat/${cat.id}/edit/${record.ID}`));
  document.getElementById('btn-bottom-edit').addEventListener('click', () => navigate(`#/cat/${cat.id}/edit/${record.ID}`));

  document.getElementById('btn-delete').addEventListener('click', () => {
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
  });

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

  // Load master list for autocomplete / QR lookup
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
            <button type="button" class="btn btn-outline btn-sm" data-get-gps="${escapeHtml(f.key)}">📍 ดึง GPS</button>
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
          <div class="photo-upload-box" data-photo-box="${escapeHtml(f.key)}">
            ${
              val
                ? `<img class="photo-preview-img" src="${escapeHtml(val)}" alt="ตัวอย่างรูป" />`
                : `<div style="color:var(--text-muted);font-size:0.86rem;">ยังไม่ได้แนบรูปภาพ</div>`
            }
            <div class="photo-actions">
              <label class="btn btn-primary btn-sm" style="margin:0;">
                📷 ถ่ายรูป / เลือกรูป
                <input type="file" accept="image/*" capture="environment" data-photo-input="${escapeHtml(f.key)}" style="display:none;" />
              </label>
              ${val ? `<button type="button" class="btn btn-outline btn-sm" data-photo-clear="${escapeHtml(f.key)}">ลบรูป</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }

    // Default text input (for Title, add datalist from EMMaster_List!)
    const fid = fieldId(f.key);
    const extraDatalist =
      f.key === 'Title' && state.masterRecords.length
        ? `list="dl_master_titles"`
        : '';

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

  appEl.innerHTML = `
    <div class="module-screen">
      <header class="top-nav">
        <div class="top-nav-left">
          <button class="nav-icon-btn" id="btn-cancel-form" title="ยกเลิก">✕</button>
          <div style="min-width:0;">
            <div class="top-nav-title">${mode === 'edit' ? 'แก้ไขรายการ' : 'เพิ่มรายการตรวจ'} — ${escapeHtml(cat.shortName)}</div>
            <div class="top-nav-sub">${escapeHtml(cat.sheetName)}</div>
          </div>
        </div>
        <div class="top-nav-actions">
          <button type="button" class="btn-scan-qr-nav" id="btn-form-scan-qr">📷 ScanQR</button>
          <button type="button" class="nav-icon-btn success" id="btn-top-submit" title="บันทึกข้อมูล">✓</button>
        </div>
      </header>

      <main class="form-container">
        <div class="form-helper-bar">
          <span style="font-size:0.84rem;color:var(--navy-dark);font-weight:500;">
            💡 สแกน QR หรือพิมพ์รหัสเพื่อดึงสถานที่อัตโนมัติ
          </span>
          <button type="button" class="btn btn-success btn-sm" id="btn-mark-all-ok">✅ ปกติทั้งหมด</button>
        </div>

        <form id="inspection-form" class="form-card" novalidate>
          ${masterDatalistHtml}
          ${cat.fields.map(renderFieldHtml).join('')}

          <div style="display:flex;gap:10px;padding-top:8px;">
            <button type="button" class="btn btn-outline" id="btn-bottom-cancel" style="flex:1;">ยกเลิก</button>
            <button type="submit" class="btn btn-success" id="btn-submit-form" style="flex:2;">
              💾 บันทึกข้อมูล
            </button>
          </div>
        </form>
      </main>
    </div>
  `;

  const goBack = () => {
    if (mode === 'edit' && recordId) {
      navigate(`#/cat/${cat.id}/detail/${recordId}`);
    } else {
      navigate(`#/cat/${cat.id}`);
    }
  };

  document.getElementById('btn-cancel-form').addEventListener('click', goBack);
  document.getElementById('btn-bottom-cancel').addEventListener('click', goBack);

  // Auto-fill GPS on new form if GPS field exists and is empty
  if (mode === 'create') {
    const gpsField = cat.fields.find((f) => f.type === 'gps');
    if (gpsField && !formValues[gpsField.key]) {
      requestGpsCoordinates()
        .then((coords) => {
          formValues[gpsField.key] = coords;
          const inp = document.getElementById(fieldId(gpsField.key));
          if (inp && !inp.value) inp.value = coords;
        })
        .catch(() => {
          // Silent on auto-fetch; user can click "ดึง GPS" button manually
        });
    }
  }

  // Title auto-lookup from EMMaster_List when typing/selecting from datalist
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

  // Mark all checklist fields "ปกติ"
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

  // GPS buttons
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

  // Photo inputs
  function bindPhotoBox(fieldKey) {
    const box = appEl.querySelector(`[data-photo-box="${CSS.escape(fieldKey)}"]`);
    if (!box) return;
    const val = formValues[fieldKey] || '';
    box.innerHTML = `
      ${
        val
          ? `<img class="photo-preview-img" src="${escapeHtml(val)}" alt="ตัวอย่างรูป" />`
          : `<div style="color:var(--text-muted);font-size:0.86rem;">ยังไม่ได้แนบรูปภาพ</div>`
      }
      <div class="photo-actions">
        <label class="btn btn-primary btn-sm" style="margin:0;">
          📷 ${val ? 'เปลี่ยนรูปภาพ' : 'ถ่ายรูป / เลือกรูป'}
          <input type="file" accept="image/*" capture="environment" data-photo-input="${escapeHtml(fieldKey)}" style="display:none;" />
        </label>
        ${val ? `<button type="button" class="btn btn-outline btn-sm" data-photo-clear="${escapeHtml(fieldKey)}">ลบรูป</button>` : ''}
      </div>
    `;

    const input = box.querySelector(`[data-photo-input]`);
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

  // Submit handler
  const formEl = document.getElementById('inspection-form');
  const submitBtn = document.getElementById('btn-submit-form');
  const topSubmitBtn = document.getElementById('btn-top-submit');

  async function submitForm() {
    // Collect input values
    for (const f of cat.fields) {
      if (f.type === 'check' || f.type === 'status' || f.type === 'photo') {
        continue;
      }
      const el = document.getElementById(fieldId(f.key));
      if (el) {
        formValues[f.key] = el.value.trim();
      }
    }

    // Validate required fields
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
        navigate(`#/cat/${cat.id}/detail/${recordId}`);
      } else {
        await createRecord(cat.sheetName, formValues);
        showToast('บันทึกการตรวจเรียบร้อยแล้ว', 'success');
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
  appEl.innerHTML = `<div class="loading-splash"><div class="spinner"></div><p>กำลังโหลดทะเบียนอุปกรณ์...</p></div>`;
  try {
    state.masterRecords = await listRecords(MASTER_SHEET.sheetName);
  } catch (err) {
    state.masterRecords = [];
    showToast(`โหลดทะเบียนอุปกรณ์ไม่สำเร็จ: ${err.message}`, 'error');
  }

  const rowsHtml = state.masterRecords.length
    ? state.masterRecords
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
          <button class="btn btn-outline btn-sm" data-show-qr="${escapeHtml(item.Title)}" data-qr-loc="${escapeHtml(item.Location || '')}">QR</button>
          <button class="btn btn-danger btn-sm" data-del-master="${escapeHtml(item.ID)}" data-del-title="${escapeHtml(item.Title)}">ลบ</button>
        </div>
      </div>
    `
        )
        .join('')
    : `<div class="empty-state"><h3>ยังไม่มีข้อมูลใน EMMaster_List</h3><p>เพิ่มรหัสอุปกรณ์เพื่อให้ระบบสแกน QR ดึงสถานที่อัตโนมัติ</p></div>`;

  appEl.innerHTML = `
    <div class="module-screen">
      <header class="top-nav">
        <div class="top-nav-left">
          <button class="nav-icon-btn" id="btn-back-home">‹</button>
          <div>
            <div class="top-nav-title">EMMaster_List</div>
            <div class="top-nav-sub">ทะเบียนอุปกรณ์หลัก (${state.masterRecords.length} รายการ)</div>
          </div>
        </div>
        <div class="top-nav-actions">
          <button class="nav-icon-btn success" id="btn-add-master" title="เพิ่มอุปกรณ์ใหม่">➕</button>
        </div>
      </header>

      <main class="list-container">
        ${rowsHtml}
      </main>

      <div class="bottom-home-bar">
        <button class="btn-home-yellow" id="btn-bottom-home">🏠 Home</button>
        <button class="btn btn-primary" id="btn-bottom-add-master">➕ เพิ่มรหัสอุปกรณ์</button>
      </div>
    </div>
  `;

  document.getElementById('btn-back-home').addEventListener('click', () => navigate('#/'));
  document.getElementById('btn-bottom-home').addEventListener('click', () => navigate('#/'));
  document.getElementById('btn-add-master').addEventListener('click', openAddMasterModal);
  document.getElementById('btn-bottom-add-master').addEventListener('click', openAddMasterModal);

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
          <button class="nav-icon-btn" id="btn-close-qr" style="width:32px;height:32px;">✕</button>
        </div>
        <div class="modal-body">
          <div id="qr-reader"></div>
          <div id="qr-camera-msg" style="font-size:0.84rem;color:var(--text-muted);text-align:center;">
            กำลังเปิดกล้อง... (ต้องอนุญาตสิทธิ์กล้องบน HTTPS / localhost)
          </div>

          <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />

          <div class="field-group">
            <label class="field-label">หรือพิมพ์ / เลือกรหัสอุปกรณ์ด้วยตนเอง</label>
            <div class="input-with-btn">
              <input type="text" class="form-input" id="manual-qr-input" placeholder="เช่น FE-WH-002" />
              <button type="button" class="btn btn-primary" id="btn-manual-qr-ok">ตกลง</button>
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

  // Start html5-qrcode camera if library loaded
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
        if (msgEl) msgEl.textContent = 'ไม่พบกล้องหรือไม่ได้รับสิทธิ์ — สามารถพิมพ์รหัสอุปกรณ์ด้านล่างแทนได้ครับ';
      });
  } else {
    if (msgEl) msgEl.textContent = 'โหมดออฟไลน์: พิมพ์รหัสอุปกรณ์ด้านล่างได้เลยครับ';
  }
}

function openSettingsModal() {
  closeModal();
  const currentUrl = getSavedScriptUrl();
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="settings-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <span>⚙️ เชื่อมต่อ Google Sheets (ไม่ต้องล็อกอิน)</span>
          <button class="nav-icon-btn" id="btn-close-settings" style="width:32px;height:32px;">✕</button>
        </div>
        <div class="modal-body">
          <div style="font-size:0.88rem;line-height:1.55;color:var(--text-main);">
            วาง <strong>Google Apps Script Web App URL</strong> เพื่อบันทึกและดึงข้อมูลจาก Google Sheet โดยตรง (หรือตั้งค่า <code>GOOGLE_SCRIPT_URL</code> ใน Vercel Environment Variables เพื่อให้ทุกคนใช้งานอัตโนมัติ)
          </div>

          <div class="field-group">
            <label class="field-label" for="input-script-url">Google Apps Script Web App URL</label>
            <input type="url" class="form-input" id="input-script-url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value="${escapeHtml(currentUrl)}" />
          </div>

          <div id="settings-test-result" style="font-size:0.84rem;"></div>

          <div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:12px;font-size:0.82rem;line-height:1.6;">
            <strong>ขั้นตอนสั้นๆ ใน Google Sheet:</strong>
            <ol style="margin:6px 0 0 18px;padding:0;">
              <li>เปิด Google Sheet → <strong>ส่วนขยาย (Extensions) → Apps Script</strong></li>
              <li>นำโค้ดจากไฟล์ <code>google-apps-script/Code.gs</code> ไปวางแล้วบันทึก</li>
              <li>เลือกฟังก์ชัน <code>setupSheets</code> แล้วกด <strong>Run</strong> (สร้างครบ 10 แท็บอัตโนมัติ)</li>
              <li>กด <strong>Deploy → New deployment → Web app</strong> เลือก <em>Execute as: Me</em> และ <em>Who has access: Anyone</em></li>
              <li>คัดลอก URL ที่ลงท้ายด้วย <code>/exec</code> มาวางในช่องด้านบน</li>
            </ol>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline btn-sm" id="btn-reset-demo">ใช้โหมดทดลอง</button>
          <button class="btn btn-outline btn-sm" id="btn-test-conn">ทดสอบการเชื่อมต่อ</button>
          <button class="btn btn-success btn-sm" id="btn-save-settings">บันทึกและใช้งาน</button>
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
    resultEl.innerHTML = '<span style="color:var(--navy);">กำลังทดสอบการเชื่อมต่อ...</span>';
    const res = await testGoogleScriptUrl(urlInput.value);
    if (res.ok) {
      resultEl.innerHTML = `<span style="color:var(--success);font-weight:600;">✅ เชื่อมต่อสำเร็จ! พบโครงสร้าง ${res.data.sheets ? res.data.sheets.length : 10} แท็บ</span>`;
    } else {
      resultEl.innerHTML = `<span style="color:var(--danger);font-weight:600;">❌ ${escapeHtml(res.error)}</span>`;
    }
  });

  document.getElementById('btn-reset-demo').addEventListener('click', async () => {
    setSavedScriptUrl('');
    closeModal();
    showToast('สลับกลับไปใช้โหมดทดลอง (LocalStorage)', 'info');
    await handleRoute();
  });

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const val = urlInput.value.trim();
    if (!val) {
      setSavedScriptUrl('');
      closeModal();
      await handleRoute();
      return;
    }
    setSavedScriptUrl(val);
    closeModal();
    showToast('บันทึก Google Sheets URL แล้ว กำลังโหลดข้อมูล...', 'success');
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
          <button class="nav-icon-btn" id="btn-close-master" style="width:32px;height:32px;">✕</button>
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
            <button type="button" class="btn btn-outline" id="btn-cancel-master">ยกเลิก</button>
            <button type="submit" class="btn btn-success" id="btn-save-master">บันทึก</button>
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
          <button class="nav-icon-btn" id="btn-close-qrp" style="width:32px;height:32px;">✕</button>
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
          <button class="btn btn-primary btn-sm" id="btn-print-qr">🖨️ พิมพ์ QR</button>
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
          <button class="nav-icon-btn" id="btn-close-lb" style="width:32px;height:32px;">✕</button>
        </div>
        <div class="modal-body" style="align-items:center;background:#0f172a;">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(caption || '')}" style="max-width:100%;max-height:72vh;border-radius:8px;" />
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
        <div class="modal-header" style="background:var(--danger);">
          <span>${escapeHtml(title)}</span>
          <button class="nav-icon-btn" id="btn-close-confirm" style="width:32px;height:32px;">✕</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;line-height:1.55;">${escapeHtml(message)}</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline btn-sm" id="btn-cancel-confirm">ยกเลิก</button>
          <button class="btn btn-danger btn-sm" id="btn-ok-confirm">ยืนยันลบ</button>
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

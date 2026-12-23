// صفحه اول: گالری انتخاب طرح تتو (موبایل‌محور).
// تب تتو فقط زیردسته‌های سیاه و سفید (گروه تتو) را نشان می‌دهد.
// تب طرح‌های رنگی قفل است مگر اینکه در صفحه تنظیمات پنل تتو باز شود.
// عکس گالری گوشی تب جداست. بعد از انتخاب و زدن دکمه، ادیتور سه‌بعدی از بلور بیرون می‌آید.
//
// ارتباط با main.js فقط از راه رویداد است تا این ماژول به Three.js وابسته نشود:
//   → 'tattoo:apply'  (این ماژول می‌فرستد)  detail: { item }
//   ← 'app:model-ready' (main.js می‌فرستد)

import { loadLocalPack, unlockColourPack, getItems, addItem, subscribe } from './tattoo-library.js?v=6';
import { prepareTattooImage, fileToDataURL } from './tattoo-source.js?v=2';
import { uploadUrl } from './uploads-config.js?v=2';
import { api } from './api-client.js?v=2';
import { fetchCatalog } from './db-catalog.js?v=1';
import { toast } from './web-utils.js?v=2';

const screenGallery = document.getElementById('screen-gallery');
const screenEditor = document.getElementById('screen-editor');
const gridEl = document.getElementById('gallery-grid');
const msgEl = document.getElementById('gallery-msg');
const uploadZone = document.getElementById('upload-zone');
const uploadInput = document.getElementById('upload-input');
const applyBtn = document.getElementById('apply-btn');
const backBtn = document.getElementById('back-to-gallery');
const panel = document.getElementById('panel');
const panelHandle = document.getElementById('panel-handle');
const searchRow = document.getElementById('search-row');
const categorySelect = document.getElementById('search-category');
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');

const BUNDLED = '__bundled__';
const TATTOO_GROUP = 'تتو';

let activeTab = 'tattoo';
let colorLocked = true;
let categoryData = null;
let selected = null;
let modelReady = Boolean(window.__modelReady);
let modelFailed = false;
let modelDelayed = false;
let modelWaitTimer = null;
const MODEL_DELAY_MS = 30000;
let currentCategory = '';
let currentText = '';
let catalogPage = 1;
let catalogToken = 0;

// کاتالوگ دیتابیس (پنل ادمین)؛ وقتی در دسترس است، مرجع اصلی گالری می‌شود وگرنه مسیر قبلی برقرار می‌ماند.
let dbCategories = null;
let dbActive = false;
let dbPage = 1;
let dbHasMore = false;
let loggedInUser = null;

window.addEventListener('app:model-ready', () => {
  modelReady = true;
  if (modelWaitTimer) { clearTimeout(modelWaitTimer); modelWaitTimer = null; }
  updateApplyBtn();
});

// WebGL یا ساخت رندرر شکست خورد — گالری پیام درستی نشان می‌دهد و دکمه‌ی تلاش دوباره فعال می‌شود
window.addEventListener('app:model-error', () => {
  modelFailed = true;
  if (modelWaitTimer) { clearTimeout(modelWaitTimer); modelWaitTimer = null; }
  setMessage('مدل سه‌بعدی در این مرورگر/دستگاه در دسترس نیست (WebGL روشن نیست).');
  updateApplyBtn();
});

// اگر مدل (به‌ویژه GLB سنگین ۱۰ مگابایتی) بیش از حد طول کشید، کاربر بی‌نهایت
// منتظر نمی‌ماند: دکمه‌ی «تلاش دوباره» (رفرش) نمایش داده می‌شود.
modelWaitTimer = setTimeout(() => {
  modelWaitTimer = null;
  if (modelReady || modelFailed) return;
  modelDelayed = true;
  updateApplyBtn();
}, MODEL_DELAY_MS);

function updateApplyBtn() {
  const retryBtn = document.getElementById('model-retry-btn');
  if (retryBtn) retryBtn.hidden = !(modelFailed || modelDelayed);
  if (!selected) {
    applyBtn.disabled = true;
    applyBtn.textContent = 'ابتدا یک طرح انتخاب کنید';
    return;
  }
  if (modelFailed) {
    applyBtn.disabled = true;
    applyBtn.textContent = 'مدل سه‌بعدی در این مرورگر در دسترس نیست';
    return;
  }
  if (modelDelayed) {
    applyBtn.disabled = true;
    applyBtn.textContent = 'مدل هنوز آماده نشده — دکمه‌ی تلاش دوباره را بزنید';
    return;
  }
  if (!modelReady) {
    applyBtn.disabled = true;
    applyBtn.textContent = 'در حال آماده‌سازی مدل سه‌بعدی…';
    return;
  }
  applyBtn.disabled = false;
  applyBtn.textContent = 'اعمال روی مدل ›';
}

function setMessage(text) {
  msgEl.hidden = !text;
  msgEl.textContent = text || '';
}

// ردیف «ورود / حساب کاربری» و «اطلاعات و تماس» بالای گالری
async function refreshAccountChip() {
  const box = document.getElementById('gallery-user');
  if (!box) return;
  try {
    loggedInUser = await api('auth.php?action=me');
  } catch {
    loggedInUser = null;
  }
  box.replaceChildren();
  const acct = document.createElement('a');
  acct.className = 'u-link';
  acct.href = 'account/';
  acct.textContent = loggedInUser ? 'حساب من: ' + loggedInUser.name : 'ورود / حساب کاربری';
  const info = document.createElement('a');
  info.className = 'u-link';
  info.href = 'site/';
  info.textContent = 'اطلاعات و تماس';
  box.append(acct, info);
}

function makeCard(item) {
  const card = document.createElement('figure');
  card.className = 'g-card' + (selected && selected.id === item.id ? ' selected' : '');
  card.tabIndex = 0;
  card.title = item.credit ? item.label + ' — ' + item.credit : item.label;

  const img = document.createElement('img');
  img.src = item.thumb || item.src;
  img.alt = item.label;
  img.loading = 'lazy';
  img.addEventListener('error', () => card.remove());
  card.appendChild(img);

  if (item.credit) {
    const cap = document.createElement('figcaption');
    cap.textContent = item.credit;
    card.appendChild(cap);
  }

  const pick = () => selectItem(item, card);
  card.addEventListener('click', pick);
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
  });

  // عکس‌های آپلودی دو نسخه دارند: «اصلی» و «بدون پس‌زمینه». دکمه‌ی کوچک روی کارت
  // بین این دو جابه‌جا می‌شود تا کاربر انتخاب کند کدام نسخه به مرحله‌ی بعد برود.
  if (item.origSrc) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    const setLabel = () => { toggle.textContent = item.usingOriginal ? 'نشان دادن پردازش‌شده' : 'نشان دادن نسخه اصلی'; };
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      item.usingOriginal = !item.usingOriginal;
      img.src = item.usingOriginal ? item.origSrc : item.src;
      setLabel();
    });
    setLabel();
    card.appendChild(toggle);
  }

  // علاقه‌مندی (فقط طرح‌های دیتابیس و وقتی وارد شده‌اید)
  if (loggedInUser && item.design_id) {
    const heart = document.createElement('button');
    heart.type = 'button';
    heart.className = 'heart-btn';
    heart.textContent = '♡';
    heart.title = 'افزودن به علاقه‌مندی‌ها';
    heart.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const r = await api('favorites.php?action=toggle', { json: { design_id: item.design_id } });
        heart.textContent = r && r.fav ? '♥' : '♡';
        heart.classList.toggle('on', Boolean(r && r.fav));
      } catch (err) {
        toast((err && err.message) || 'خطا در علاقه‌مندی', true);
      }
    });
    card.appendChild(heart);
  }
  return card;
}

function selectItem(item, card) {
  selected = item;
  gridEl.querySelectorAll('.g-card').forEach((el) => el.classList.remove('selected'));
  if (card) card.classList.add('selected');
  updateApplyBtn();
}

function clearGrid() {
  gridEl.querySelectorAll('.g-card').forEach((el) => el.remove());
  const oldMore = document.getElementById('gallery-more');
  if (oldMore) oldMore.remove();
}

// طرح‌های همراه اپ برای تب فعلی: سیاه‌وسفید یا رنگی
function bundledItems() {
  return getItems().filter((item) => item.id.startsWith('local:') && Boolean(item.colour) === (activeTab === 'color'));
}

// نرمال‌سازی متون فارسی برای جست‌وجوی مطمئن‌تر (ی/ي، ک/ك، نیم‌فاصله، همزه)
function normalizeFaText(s) {
  return String(s)
    .replace(/\u200c/g, ' ')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim();
}

// کلیدواژه‌های فارسی طرح‌های همراه اپ که در عنوانشان نیست؛ مقدار، بخشی از نام فایل است.
// کلیدها پس از نرمال‌سازی (نیم‌فاصله→فاصله، آ→ا) مقایسه می‌شوند.
const FA_KEYWORDS = {
  'گل': ['rose', 'lotus'],
  'گل رز': ['rose'],
  'لوتوس': ['lotus'],
  'ماندالا': ['mandala', 'winged'],
  'نقطه': ['mandala'],
  'کوه': ['moon'],
  'طبیعت': ['moon', 'botanical'],
  'برگ': ['botanical'],
  'گیاه': ['botanical'],
  'بال': ['winged'],
  'پشت': ['winged'],
  'استین': ['sleeve'],
  'ستاره': ['sleeve'],
  'هندسی': ['wolf', 'sleeve', 'band'],
  'دستبند': ['band'],
};

function matchBundled(item, q) {
  if (normalizeFaText(item.label).includes(q)) return true;
  const name = item.id.toLowerCase();
  return name.includes(q) || (FA_KEYWORDS[q] || []).some((w) => name.includes(w));
}

function renderBundled() {
  clearGrid();
  const q = normalizeFaText(currentText);
  const items = bundledItems().filter((item) => !q || matchBundled(item, q));
  for (const item of items) gridEl.appendChild(makeCard(item));
  setMessage(items.length ? '' : q ? 'طرحی مطابق «' + currentText + '» همراه اپ پیدا نشد.' : 'طرح همراهی پیدا نشد.');
}

function clipartSrc(filename) {
  return uploadUrl(filename);
}

function clipartItem(row) {
  const id = parseInt(row.id, 10);
  const code = Number.isFinite(id) ? String(id + 1000) : '';
  const title = String(row.title || '').trim();
  return {
    id: 'clipart:' + row.id,
    src: clipartSrc(row.filename),
    label: title || (code ? 'کد ' + code : 'طرح'),
    origin: 'catalog',
    credit: code ? 'کد ' + code : '',
  };
}

function appendMore(totalPages) {
  if (catalogPage >= totalPages) return;
  const more = document.createElement('button');
  more.id = 'gallery-more';
  more.type = 'button';
  more.textContent = 'نمایش طرح‌های بیشتر';
  more.addEventListener('click', () => {
    more.remove();
    catalogPage += 1;
    loadCatalog(false);
  });
  gridEl.appendChild(more);
}

async function loadCatalog(reset) {
  if (reset) catalogToken += 1;
  const token = catalogToken;
  if (reset) {
    catalogPage = 1;
    clearGrid();
    setMessage('در حال بارگزاری...');
  }
  try {
    const body = new URLSearchParams();
    body.set('category', currentCategory);
    body.set('text', currentText);
    body.set('page', String(catalogPage));
    body.set('color_option', activeTab === 'color' ? 'color' : 'b&w');
    const res = await fetch('/index.php/controller_api/cliparts_search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body,
    });
    const data = await res.json();
    if (token !== catalogToken || (activeTab !== 'tattoo' && activeTab !== 'color') || currentCategory === BUNDLED) return;
    const rows = Array.isArray(data.results) ? data.results : [];
    if (reset) clearGrid();
    const oldMore = document.getElementById('gallery-more');
    if (oldMore) oldMore.remove();
    for (const row of rows) {
      if (!row || !row.filename) continue;
      gridEl.appendChild(makeCard(clipartItem(row)));
    }
    const totalPages = Number(data.total_pages) || 0;
    if (!currentText) {
      // طرح‌های دیتابیس معمولاً خیلی کم‌اند (بیشتر زیردسته‌های تتو صفر هستند).
      // طرح‌های پوشه‌ی uploads همیشه کنار آن‌ها نمایش داده می‌شوند تا گالری پر باشد.
      const shown = new Set(rows.filter((r) => r && r.filename).map((r) => r.filename));
      if (token === catalogToken) await appendUploads(reset, shown);
      // وقتی دسته‌ای انتخاب نشده و هیچ طرح آنلاین/آپلودی نمانده، پک همراه اپ می‌آید؛
      // این کار انتخابِ عمدیِ دسته را بازنویسی نمی‌کند (فقط دسته‌ی «انتخاب نشده»).
      if (!currentText && !currentCategory && gridEl.querySelectorAll('.g-card').length === 0) {
        renderBundled();
        setMessage('طرح آنلاین/آپلودی پیدا نشد؛ طرح‌های همراه اپ نمایش داده شدند.');
      }
    } else if (gridEl.querySelectorAll('.g-card').length === 0) {
      setMessage('هیچ طرحی یافت نشد.');
    } else {
      setMessage('');
      appendMore(totalPages);
    }
  } catch {
    if (token !== catalogToken) return;
    if (reset) clearGrid();
    // اگر API در دسترس نبود هم از پوشه‌ی uploads استفاده می‌کنیم
    await appendUploads(reset, null);
    if (!currentText && !currentCategory && gridEl.querySelectorAll('.g-card').length === 0) {
      renderBundled();
      setMessage('منبع طرح آنلاین در دسترس نبود؛ طرح‌های همراه اپ نمایش داده شدند.');
    }
  }
}

// ---------- طرح‌های پوشه‌ی uploads (منبع محلی/پروکسی) ----------
const UPLOADS_PAGE_SIZE = 60;
let uploadFilesCache = null;
let uploadPage = 0;

async function getUploadFiles() {
  if (uploadFilesCache) return uploadFilesCache;
  try {
    const res = await fetch('uploads-list.php');
    const list = res.ok ? await res.json() : [];
    uploadFilesCache = Array.isArray(list) ? list : [];
  } catch {
    uploadFilesCache = [];
  }
  return uploadFilesCache;
}

/**
 * یک صفحه از طرح‌های پوشه‌ی uploads را به شبکه اضافه می‌کند.
 * @param {boolean} reset صفحه‌بندی از اول شروع شود
 * @param {Set<string>|null} exclude نام فایل‌هایی که قبلاً نمایش داده شده‌اند
 */
async function appendUploads(reset, exclude) {
  const files = await getUploadFiles();
  if (reset) uploadPage = 0;

  const list = exclude && exclude.size
    ? files.filter((f) => !exclude.has(f))
    : files;

  if (!list.length) {
    if (gridEl.querySelectorAll('.g-card').length === 0) setMessage('هیچ طرحی یافت نشد.');
    return 0;
  }

  const oldMore = document.getElementById('gallery-more');
  if (oldMore) oldMore.remove();

  const start = uploadPage * UPLOADS_PAGE_SIZE;
  const slice = list.slice(start, start + UPLOADS_PAGE_SIZE);
  for (const file of slice) {
    gridEl.appendChild(makeCard({
      id: 'uploads:' + file,
      src: uploadUrl(file),
      label: String(file).split('/').pop().replace(/\.[^.]+$/, ''),
      origin: 'local',
    }));
  }
  uploadPage += 1;

  const remaining = list.length - uploadPage * UPLOADS_PAGE_SIZE;
  if (remaining > 0) {
    const more = document.createElement('button');
    more.id = 'gallery-more';
    more.type = 'button';
    more.textContent = 'نمایش طرح‌های بیشتر (' + remaining + ')';
    more.addEventListener('click', () => appendUploads(false, exclude));
    gridEl.appendChild(more);
  }
  setMessage('');
  return slice.length;
}

function showReady() {
  if (currentCategory === BUNDLED) {
    renderBundled();
    return;
  }
  catalogDb(1);
}

// مسیر دیتابیس: اگر دیتابیس نصب و دارای دسته/طرح باشد، گالری از آن پر می‌شود.
// در غیر این صورت (در دسترس نبودن/خالی بودن) به مسیر قبلی (ریموت + uploads + پک) برمی‌گردد.
async function catalogDb(page) {
  if (page < 1) page = 1;
  clearGrid();
  setMessage('در حال بارگذاری...');
  const catSel = currentCategory.startsWith('cat:') ? Number(currentCategory.slice(4)) : 0;
  let res = null;
  try {
    res = await fetchCatalog({
      category_id: catSel || 0,
      color_type: activeTab === 'color' ? 'color' : 'bw',
      q: currentText,
      page,
    });
  } catch {
    res = null;
  }

  const authoritative = res && res.available
    && (res.items.length > 0 || (res.categories && res.categories.groups.length > 0));

  if (authoritative) {
    dbActive = true;
    dbCategories = res.categories;
    dbPage = page;
    dbHasMore = res.hasMore;
    fillCategories();
    if (page === 1) clearGrid();
    const oldMore = document.getElementById('gallery-more');
    if (oldMore) oldMore.remove();
    for (const item of res.items) gridEl.appendChild(makeCard(item));
    if (res.items.length === 0) {
      setMessage(currentText
        ? 'طرحی مطابق جست‌وجو در طرح‌های سایت پیدا نشد.'
        : 'طرحی در این دسته ثبت نشده است. از پنل ادمین می‌توانید طرح اضافه کنید.');
    }
    if (res.hasMore) {
      const more = document.createElement('button');
      more.id = 'gallery-more';
      more.type = 'button';
      more.textContent = 'نمایش طرح‌های بیشتر';
      more.addEventListener('click', () => catalogDb(dbPage + 1));
      gridEl.appendChild(more);
    }
    return;
  }

  // fallback به منبع قبلی
  dbActive = false;
  dbCategories = null;
  fillCategories();
  loadCatalog(true);
}

function isTattooGroup(group) {
  return !!(group && (group.bw === true || group.title === TATTOO_GROUP));
}

function fillCategories() {
  const tattooMode = activeTab !== 'color';
  const data = dbCategories || categoryData;
  categorySelect.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'دسته‌بندی را انتخاب کنید';
  categorySelect.appendChild(placeholder);
  if (tattooMode) {
    const bundled = document.createElement('option');
    bundled.value = BUNDLED;
    bundled.textContent = 'طرح‌های همراه اپ';
    categorySelect.appendChild(bundled);
  }
  const uncategorized = Number(data && data.uncategorized) || 0;
  if (!dbCategories && !tattooMode && uncategorized > 0) {
    const opt = document.createElement('option');
    opt.value = '__none__';
    opt.textContent = 'بدون زیر‌دسته (' + uncategorized + ')';
    categorySelect.appendChild(opt);
  }
  const groups = (data && Array.isArray(data.groups)) ? data.groups : [];
  for (const group of groups) {
    if (isTattooGroup(group) !== tattooMode) continue;
    const box = document.createElement('optgroup');
    box.label = group.title || '';
    for (const tag of group.tags || []) {
      const opt = document.createElement('option');
      opt.value = dbCategories && tag.id != null ? 'cat:' + tag.id : tag.title;
      opt.textContent = tag.title + ' (' + (Number(tag.count) || 0) + ')';
      box.appendChild(opt);
    }
    categorySelect.appendChild(box);
  }
  const values = Array.from(categorySelect.options).map((opt) => opt.value);
  if (!values.includes(currentCategory)) currentCategory = '';
  categorySelect.value = currentCategory;
}

async function loadCategories() {
  try {
    const res = await fetch('/index.php/controller_api/clipart_categories');
    categoryData = await res.json();
    fillCategories();
  } catch {
    categoryData = null;
  }
}

function applyLockState() {
  const btn = document.querySelector('.tab[data-tab="color"]');
  if (!btn) return;
  btn.classList.toggle('locked', colorLocked);
  btn.setAttribute('aria-disabled', colorLocked ? 'true' : 'false');
  const lock = btn.querySelector('.lock');
  if (lock) lock.hidden = !colorLocked;
  if (!colorLocked) unlockColourPack();
}

async function loadPanelLock() {
  // اول از تنظیمات دیتابیس (پنل ادمین)؛ اگر در دسترس نبود از پنل قدیمی هم‌مبدأ
  try {
    const s = await api('settings.php?action=get');
    if (s && s.color_locked !== undefined) {
      colorLocked = s.color_locked !== '0' && s.color_locked !== 0 && s.color_locked !== false;
      applyLockState();
      return;
    }
  } catch {
    // به‌سوی fallback
  }
  try {
    const res = await fetch('/index.php/controller_api/tattoo_panel', { cache: 'no-store' });
    const data = await res.json();
    colorLocked = !(data && (data.color_locked === false || data.color_locked === 0 || data.color_locked === '0'));
  } catch {
    colorLocked = true;
  }
  applyLockState();
}

function showTab(tab) {
  if (tab === 'color' && colorLocked) {
    setMessage('تب طرح‌های رنگی قفل است. این صفحه مخصوص طرح‌های تتو است و باز کردنش از صفحه تنظیمات پنل تتو انجام می‌شود.');
    return;
  }
  activeTab = tab;
  document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === tab));
  uploadZone.hidden = tab !== 'upload';
  searchRow.hidden = tab === 'upload';
  setMessage('');
  gridEl.scrollTop = 0;

  if (tab === 'upload') {
    clearGrid();
    const mine = getItems().filter((i) => i.origin === 'upload');
    for (const item of mine) gridEl.appendChild(makeCard(item));
    if (mine.length === 0) setMessage('هنوز عکسی نفرستاده‌اید.');
    return;
  }
  fillCategories();
  showReady();
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => showTab(btn.dataset.tab));
});

categorySelect.addEventListener('change', () => {
  currentCategory = categorySelect.value || '';
  currentText = searchInput.value.trim();
  if (activeTab === 'tattoo' || activeTab === 'color') showReady();
});

function runSearch() {
  currentCategory = categorySelect.value || '';
  currentText = searchInput.value.trim();
  if (activeTab === 'tattoo' || activeTab === 'color') showReady();
}

searchBtn.addEventListener('click', runSearch);
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    runSearch();
  }
});

uploadInput.addEventListener('change', async () => {
  const files = Array.from(uploadInput.files || []);
  if (files.length === 0) return;
  uploadInput.value = '';

  const MAX_UPLOADS = 8;
  const MAX_BYTES = 15 * 1024 * 1024; // ۱۵ مگابایت

  const unsupported = files.find((f) => !f.type.startsWith('image/'));
  if (unsupported) {
    setMessage('«' + unsupported.name + '» فایل تصویر نیست.');
    return;
  }
  const oversized = files.find((f) => f.size > MAX_BYTES);
  if (oversized) {
    setMessage('حجم «' + oversized.name + '» بیشتر از ۱۵ مگابایت است؛ عکس سبک‌تری انتخاب کنید.');
    return;
  }
  if (files.length > MAX_UPLOADS) {
    setMessage('حداکثر ' + MAX_UPLOADS + ' عکس می‌توانید انتخاب کنید.');
    return;
  }

  setMessage('در حال آماده‌سازی عکس‌ها…');
  let added = 0;
  let first = null;
  for (const file of files) {
    try {
      const dataUrl = await fileToDataURL(file);
      // نسخه‌ی اصلی هم نگه داشته می‌شود تا کاربر بتواند میان «اصلی» و «بدون پس‌زمینه» انتخاب کند
      const prepared = await prepareTattooImage(dataUrl);
      const item = addItem({
        id: 'upload:' + file.name + ':' + file.size + ':' + file.lastModified,
        src: prepared.src,
        origSrc: dataUrl,
        label: file.name,
        origin: 'upload',
        opaqueRatio: prepared.opaqueRatio,
      });
      if (item) {
        added++;
        if (!first) first = item;
      }
    } catch {
      // یک فایل خراب بقیه را متوقف نمی‌کند
    }
  }
  setMessage(added ? '' : 'هیچ‌کدام از عکس‌ها آماده نشد.');
  showTab('upload');
  const card = gridEl.querySelector('.g-card');
  if (card && first) selectItem(first, card);
});

const PHOTO_OPAQUE_RATIO = 0.45;

function enterEditor(item, warning) {
  screenGallery.classList.add('hidden');
  screenEditor.classList.add('revealed');
  window.dispatchEvent(new CustomEvent('tattoo:apply', { detail: { item, warning } }));
}

function openGallery() {
  screenEditor.classList.remove('revealed');
  screenGallery.classList.remove('hidden');
  setPanelOpen(false);
}

applyBtn.addEventListener('click', async () => {
  if (!selected || !modelReady) return;
  const item = selected;
  applyBtn.disabled = true;
  applyBtn.textContent = 'در حال آماده‌سازی طرح…';
  let warning = '';
  try {
    // طرح‌های همراه اپ از قبل شفاف‌اند؛ آدرس فایل می‌ماند تا صحنه‌ی ذخیره‌شده عکس را در خود نداشته باشد
    if (!item.id.startsWith('local:') && !item.src.startsWith('data:') && !/\.svg($|\?)/i.test(item.src)) {
      const prepared = await prepareTattooImage(item.src);
      item.src = prepared.src;
      item.opaqueRatio = prepared.opaqueRatio;
    }
    if (item.opaqueRatio > PHOTO_OPAQUE_RATIO) {
      warning = 'این عکس طرح تخت نیست (عکس صحنه است)، پس روی بدن لکه‌ای دیده می‌شود. شفافیت را کم کنید یا طرح دیگری بردارید.';
    }
  } catch {
    // اگر پردازش شکست بخورد، همان عکس خام استفاده می‌شود
  }
  if (item.origin === 'catalog') addItem(item);
  updateApplyBtn();
  enterEditor(item, warning);
});

backBtn.addEventListener('click', openGallery);

function setPanelOpen(open) {
  panel.classList.toggle('open', open);
  screenEditor.classList.toggle('panel-open', open);
}

panelHandle.addEventListener('click', () => setPanelOpen(!panel.classList.contains('open')));

const modelRetryBtn = document.getElementById('model-retry-btn');
if (modelRetryBtn) {
  modelRetryBtn.addEventListener('click', () => { location.reload(); });
}

subscribe(() => {
  if (activeTab === 'tattoo' && currentCategory === BUNDLED) renderBundled();
});

await loadLocalPack();
await refreshAccountChip();
await Promise.all([loadCategories(), loadPanelLock()]);
showTab('tattoo');
updateApplyBtn();

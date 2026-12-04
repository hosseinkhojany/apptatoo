// پنل ادمین — قاب، درگاه ورود و مسیریابی تب‌ها.
import { api } from '../../src/api-client.js?v=2';
import { el, toast } from '../../src/web-utils.js?v=2';

const TABS = [
  { id: 'dashboard', label: 'داشبورد', mod: () => import('./dashboard.js?v=2') },
  { id: 'designs', label: 'طرح‌ها', mod: () => import('./designs.js?v=2') },
  { id: 'categories', label: 'دسته‌بندی‌ها', mod: () => import('./categories.js?v=2') },
  { id: 'settings', label: 'تنظیمات', mod: () => import('./settings.js?v=2') },
  { id: 'users', label: 'کاربران', mod: () => import('./users.js?v=2') },
  { id: 'requests', label: 'درخواست‌ها', mod: () => import('./requests.js?v=2') },
  { id: 'content', label: 'محتوا', mod: () => import('./content.js?v=2') },
  { id: 'stats', label: 'آمار', mod: () => import('./stats.js?v=2') },
  { id: 'backup', label: 'پشتیبان‌گیری', mod: () => import('./backup.js?v=2') },
];

const gate = document.getElementById('gate');
const shell = document.getElementById('shell');
const view = document.getElementById('view');
const tabsEl = document.getElementById('tabs');
const meLabel = document.getElementById('me-label');

let me = null;
let active = 'dashboard';
let authNote = ''; // آخرین خطای اتصال به سرور (روی صفحه ورود نشان داده می‌شود)

function buildTabs() {
  tabsEl.replaceChildren();
  for (const t of TABS) {
    const b = el('button', { class: t.id === active ? 'active' : '', text: t.label });
    b.addEventListener('click', () => switchTab(t.id));
    tabsEl.appendChild(b);
  }
}

async function switchTab(id) {
  active = id;
  document.querySelectorAll('#tabs button').forEach((b, i) => b.classList.toggle('active', TABS[i].id === id));
  view.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
  try {
    const m = await TABS.find((t) => t.id === id).mod();
    await m.init(view);
  } catch (e) {
    view.replaceChildren(el('div', { class: 'empty', text: 'خطا در بارگذاری این بخش: ' + (e && e.message ? e.message : e) }));
  }
}

function renderLogin() {
  shell.hidden = true;
  gate.hidden = false;

  const card = el('div', { class: 'auth-card' },
    el('div', { class: 'brand' },
      el('div', { class: 'brand-logo', html: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.6 18.6 13a7 7 0 1 1-13.2 0Z" fill="#fff" opacity=".95"/></svg>' }),
      el('div', { class: 'brand-title', text: 'داروینا' })),
    el('h2', { text: 'ورود مدیر' }),
    el('div', { class: 'auth-sub', text: 'برای مدیریت طرح‌ها، کاربران و درخواست‌ها وارد شوید' }));

  const fName = el('input', { type: 'text', placeholder: 'ایمیل، تلفن یا نام کاربری' });
  const fPass = el('input', { type: 'password', placeholder: 'رمز عبور' });
  const btn = el('button', { class: 'btn btn-primary', style: 'width:100%;margin-top:18px;padding:13px', text: 'ورود به پنل مدیریت' });

  const submit = async () => {
    btn.disabled = true;
    btn.textContent = 'در حال بررسی…';
    try {
      await api('auth.php?action=login', { json: { identifier: fName.value.trim(), password: fPass.value } });
      boot();
    } catch (e) {
      toast(e.message, true);
      btn.disabled = false;
      btn.textContent = 'ورود به پنل مدیریت';
    }
  };
  btn.addEventListener('click', submit);
  fPass.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });

  card.append(
    el('div', null, el('label', { class: 'fld', text: 'ایمیل / تلفن' }), fName),
    el('div', null, el('label', { class: 'fld', text: 'رمز عبور' }), fPass),
    btn,
    el('a', { class: 'auth-back', href: '../index.html', text: '‹ بازگشت به گالری تتو' }));
  if (authNote) {
    const warn = el('div', { class: 'auth-warn', text: 'اتصال به سرور برقرار نشد: ' + authNote });
    card.insertBefore(warn, btn.parentNode === card ? btn : card.children[2]);
  }
  gate.replaceChildren(el('div', { class: 'auth-wrap' }, card));
}

async function renderShell() {
  gate.hidden = true;
  shell.hidden = false;
  meLabel.textContent = 'واردشده: ' + me.name + ' (' + (me.email || me.phone || '') + ')';
  buildTabs();
  document.getElementById('logout-btn').addEventListener('click', async () => {
    try { await api('auth.php?action=logout', { method: 'POST' }); } catch (e) { /* ignore */ }
    location.reload();
  });
  await switchTab(active);
}

async function boot() {
  try {
    me = await api('auth.php?action=me');
    authNote = '';
  } catch (e) {
    me = null;
    authNote = (e && e.message) ? e.message : '';
  }
  if (!me || me.role !== 'admin') {
    renderLogin();
  } else {
    await renderShell();
  }
}

boot();

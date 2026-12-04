// پنل ادمین — قاب، درگاه ورود و مسیریابی تب‌ها.
import { api } from '../../src/api-client.js?v=1';
import { el, toast } from '../../src/web-utils.js?v=1';

const TABS = [
  { id: 'dashboard', label: 'داشبورد', mod: () => import('./dashboard.js?v=1') },
  { id: 'designs', label: 'طرح‌ها', mod: () => import('./designs.js?v=1') },
  { id: 'categories', label: 'دسته‌بندی‌ها', mod: () => import('./categories.js?v=1') },
  { id: 'settings', label: 'تنظیمات', mod: () => import('./settings.js?v=1') },
  { id: 'users', label: 'کاربران', mod: () => import('./users.js?v=1') },
  { id: 'requests', label: 'درخواست‌ها', mod: () => import('./requests.js?v=1') },
  { id: 'content', label: 'محتوا', mod: () => import('./content.js?v=1') },
  { id: 'stats', label: 'آمار', mod: () => import('./stats.js?v=1') },
  { id: 'backup', label: 'پشتیبان‌گیری', mod: () => import('./backup.js?v=1') },
];

const gate = document.getElementById('gate');
const shell = document.getElementById('shell');
const view = document.getElementById('view');
const tabsEl = document.getElementById('tabs');
const meLabel = document.getElementById('me-label');

let me = null;
let active = 'dashboard';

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
  const box = el('div', { class: 'panel-card login-box' }, el('h2', { text: 'ورود مدیر' }));
  const fName = el('input', { type: 'text', placeholder: 'ایمیل، تلفن یا نام کاربری' });
  const fPass = el('input', { type: 'password', placeholder: 'رمز عبور', style: 'margin-top:10px' });
  const btn = el('button', { class: 'btn btn-primary', style: 'width:100%;margin-top:14px', text: 'ورود' });

  const submit = async () => {
    btn.disabled = true;
    btn.textContent = 'در حال بررسی…';
    try {
      await api('auth.php?action=login', { json: { identifier: fName.value.trim(), password: fPass.value } });
      boot();
    } catch (e) {
      toast(e.message, true);
      btn.disabled = false;
      btn.textContent = 'ورود';
    }
  };
  btn.addEventListener('click', submit);
  fPass.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  box.append(fName, fPass, btn);
  gate.replaceChildren(box);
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
  } catch (e) {
    me = null;
  }
  if (!me || me.role !== 'admin') {
    renderLogin();
  } else {
    await renderShell();
  }
}

boot();

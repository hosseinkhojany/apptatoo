// پنل کاربری — قاب، درگاه ورود/ثبت‌نام و مسیریابی تب‌ها.
import { api } from '../../src/api-client.js?v=2';
import { el, toast } from '../../src/web-utils.js?v=2';

const TABS = [
  { id: 'profile', label: 'پروفایل', mod: () => import('./profile.js?v=2') },
  { id: 'designs', label: 'طرح‌های من', mod: () => import('./my-designs.js?v=2') },
  { id: 'favorites', label: 'علاقه‌مندی‌ها', mod: () => import('./favorites.js?v=2') },
  { id: 'requests', label: 'درخواست‌های من', mod: () => import('./my-requests.js?v=2') },
];

const gate = document.getElementById('gate');
const shell = document.getElementById('shell');
const view = document.getElementById('view');
const tabsEl = document.getElementById('tabs');
const meLabel = document.getElementById('me-label');

let me = null;
let active = 'profile';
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
    view.replaceChildren(el('div', { class: 'empty', text: 'خطا در بارگذاری: ' + (e && e.message ? e.message : e) }));
  }
}

function field(label, type, placeholder) {
  return el('div', null, el('label', { class: 'fld', text: label }), el('input', { type, placeholder }));
}

const LOGO_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.6 18.6 13a7 7 0 1 1-13.2 0Z" fill="#fff" opacity=".95"/></svg>';

function authCard() {
  return el('div', { class: 'auth-card' },
    el('div', { class: 'brand' },
      el('div', { class: 'brand-logo', html: LOGO_SVG }),
      el('div', { class: 'brand-title', text: 'داروینا' })));
}

function renderAuth() {
  shell.hidden = true;
  gate.hidden = false;

  const card = authCard();
  card.append(
    el('h2', { text: 'حساب کاربری' }),
    el('div', { class: 'auth-sub', text: 'برای ذخیرهٔ طرح‌ها، علاقه‌مندی‌ها و رزرو نوبت وارد شوید' }));
  if (authNote) {
    card.append(el('div', { class: 'auth-warn', text: 'اتصال به سرور برقرار نشد: ' + authNote }));
  }

  const tabs = el('div', { class: 'auth-tabs' },
    el('button', { id: 'at-login', class: 'active', text: 'ورود' }),
    el('button', { id: 'at-reg', text: 'ثبت‌نام' }));
  const loginPane = el('div', { id: 'pane-login' },
    field('ایمیل یا شماره تلفن', 'text', 'you@example.com / 0912…'),
    field('رمز عبور', 'password', '••••••••'),
    el('button', { id: 'btn-login', class: 'btn btn-primary', style: 'width:100%;margin-top:18px;padding:13px', text: 'ورود به حساب' }));
  const regPane = el('div', { id: 'pane-reg', hidden: true },
    field('نام', 'text', 'نام شما'),
    field('ایمیل (اختیاری)', 'text', 'you@example.com'),
    field('تلفن (اختیاری)', 'text', '09xxxxxxxxx'),
    field('رمز عبور', 'password', 'حداقل ۶ نویسه'),
    el('button', { id: 'btn-reg', class: 'btn btn-primary', style: 'width:100%;margin-top:18px;padding:13px', text: 'ثبت‌نام و ورود' }));
  card.append(tabs, loginPane, regPane,
    el('a', { class: 'auth-back', href: '../index.html', text: '‹ بازگشت به گالری تتو' }));
  gate.replaceChildren(el('div', { class: 'auth-wrap' }, card));

  const setPane = (which) => {
    document.getElementById('pane-login').hidden = which !== 'login';
    document.getElementById('pane-reg').hidden = which !== 'reg';
    document.getElementById('at-login').classList.toggle('active', which === 'login');
    document.getElementById('at-reg').classList.toggle('active', which === 'reg');
  };
  tabs.children[0].addEventListener('click', () => setPane('login'));
  tabs.children[1].addEventListener('click', () => setPane('reg'));

  const inputs = (pane) => Array.from(pane.querySelectorAll('input'));

  const doLogin = async () => {
    const vals = inputs(loginPane);
    const btn = document.getElementById('btn-login');
    btn.disabled = true;
    btn.textContent = 'در حال بررسی…';
    try {
      await api('auth.php?action=login', { json: { identifier: vals[0].value.trim(), password: vals[1].value } });
      boot();
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'ورود به حساب'; }
  };
  document.getElementById('btn-login').addEventListener('click', doLogin);
  loginPane.querySelector('input[type=password]').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

  const doReg = async () => {
    const vals = inputs(regPane);
    const btn = document.getElementById('btn-reg');
    btn.disabled = true;
    btn.textContent = 'در حال ساخت حساب…';
    try {
      await api('auth.php?action=register', {
        json: { name: vals[0].value.trim(), email: vals[1].value.trim(), phone: vals[2].value.trim(), password: vals[3].value },
      });
      toast('ثبت‌نام انجام شد.');
      boot();
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'ثبت‌نام و ورود'; }
  };
  document.getElementById('btn-reg').addEventListener('click', doReg);
}

async function renderShell() {
  gate.hidden = true;
  shell.hidden = false;
  meLabel.textContent = 'واردشده: ' + me.name + (me.email ? ' · ' + me.email : '');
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
  if (!me) renderAuth();
  else await renderShell();
}

boot();

// پنل کاربری — قاب، درگاه ورود/ثبت‌نام و مسیریابی تب‌ها.
import { api } from '../../src/api-client.js?v=1';
import { el, toast } from '../../src/web-utils.js?v=1';

const TABS = [
  { id: 'profile', label: 'پروفایل', mod: () => import('./profile.js?v=1') },
  { id: 'designs', label: 'طرح‌های من', mod: () => import('./my-designs.js?v=1') },
  { id: 'favorites', label: 'علاقه‌مندی‌ها', mod: () => import('./favorites.js?v=1') },
  { id: 'requests', label: 'درخواست‌های من', mod: () => import('./my-requests.js?v=1') },
];

const gate = document.getElementById('gate');
const shell = document.getElementById('shell');
const view = document.getElementById('view');
const tabsEl = document.getElementById('tabs');
const meLabel = document.getElementById('me-label');

let me = null;
let active = 'profile';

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

function renderAuth() {
  shell.hidden = true;
  gate.hidden = false;
  const box = el('div', { class: 'panel-card auth-box' });
  const tabs = el('div', { class: 'auth-tabs' },
    el('button', { id: 'at-login', text: 'ورود' }),
    el('button', { id: 'at-reg', text: 'ثبت‌نام' }));
  const loginPane = el('div', { id: 'pane-login' },
    field('ایمیل یا تلفن', 'text', 'you@example.com / 0912…'),
    field('رمز عبور', 'password', '••••••'),
    el('button', { id: 'btn-login', class: 'btn btn-primary', style: 'width:100%;margin-top:14px', text: 'ورود' }));
  const regPane = el('div', { id: 'pane-reg', hidden: true },
    field('نام', 'text', 'نام شما'),
    field('ایمیل', 'text', 'you@example.com (اختیاری)'),
    field('تلفن', 'text', '09xxxxxxxxx (اختیاری)'),
    field('رمز عبور', 'password', 'حداقل ۶ نویسه'),
    el('button', { id: 'btn-reg', class: 'btn btn-primary', style: 'width:100%;margin-top:14px', text: 'ثبت‌نام و ورود' }));
  box.append(tabs, loginPane, regPane);
  gate.replaceChildren(box);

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
    try {
      await api('auth.php?action=login', { json: { identifier: vals[0].value.trim(), password: vals[1].value } });
      boot();
    } catch (e) { toast(e.message, true); btn.disabled = false; }
  };
  document.getElementById('btn-login').addEventListener('click', doLogin);
  loginPane.querySelector('input[type=password]').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

  const doReg = async () => {
    const vals = inputs(regPane);
    const btn = document.getElementById('btn-reg');
    btn.disabled = true;
    try {
      await api('auth.php?action=register', {
        json: { name: vals[0].value.trim(), email: vals[1].value.trim(), phone: vals[2].value.trim(), password: vals[3].value },
      });
      toast('ثبت‌نام انجام شد.');
      boot();
    } catch (e) { toast(e.message, true); btn.disabled = false; }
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
  try { me = await api('auth.php?action=me'); } catch (e) { me = null; }
  if (!me) renderAuth();
  else await renderShell();
}

boot();

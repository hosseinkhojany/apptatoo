// ابزارهای کوچک UI مشترک برای پنل‌ها و صفحات (هم‌سبک با اپ داروینا).

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** اعداد فارسی → انگلیسی (برای ورودی فرم و URL). */
export function toEnDigits(s) {
  return String(s == null ? '' : s)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/** عدد را با ارقام فارسی و جداکننده‌ی هزارگان نمایش می‌دهد. */
export function faNum(n) {
  const s = Number(n).toLocaleString('en-US');
  return String(s).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

/** تاریخ 'YYYY-MM-DD HH:MM:SS' یا ISO را به شکل خوانا برمی‌گرداند. */
export function fmtDate(v) {
  if (!v) return '—';
  if (v instanceof Date) {
    v = v.toISOString();
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v));
  if (!m) return String(v);
  const [, y, mo, d, h, mi] = m;
  return `${faNum(y)}/${faNum(mo)}/${faNum(d)} ${faNum(h)}:${faNum(mi)}`;
}

/** escape کردن متن برای HTML (ضد XSS). */
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** ساخت المان؛ attrs شامل class/text/html و رویدادهای on* . */
export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v; // فقط با محتوای esc شده
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = Boolean(v);
    else if (k === 'disabled') n.disabled = Boolean(v);
    else if (k === 'selected') n.selected = Boolean(v);
    else n.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  // زنجیره‌سازی: el(...).also((node) => node.addEventListener('click', fn))
  n.also = (fn) => { fn(n); return n; };
  return n;
}

let toastRoot = null;

/** پیام کوتاه پایین صفحه. */
export function toast(msg, isError = false) {
  if (!toastRoot) {
    toastRoot = document.createElement('div');
    Object.assign(toastRoot.style, {
      position: 'fixed', bottom: '18px', right: '50%', transform: 'translateX(50%)',
      zIndex: 9999, maxWidth: '92%',
    });
    document.body.appendChild(toastRoot);
  }
  const t = el('div', {
    style: 'padding:11px 16px;border-radius:10px;font-size:13px;margin-bottom:8px;' +
      'box-shadow:0 6px 18px rgba(0,0,0,.45);transition:opacity .3s;color:#fff;' +
      'background:' + (isError ? '#a14545' : '#2f5a3a') + ';border:1px solid ' + (isError ? '#c46b6b' : '#4a8a5a'),
    text: msg,
  });
  toastRoot.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; }, 2600);
  setTimeout(() => t.remove(), 2950);
}

/** دانلود یک متن (فایل پشتیبان و…). */
export function downloadText(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 100);
}

/** خواندن فایل به‌صورت متن (برای import پشتیبان). */
export function readTextFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file, 'utf-8');
  });
}

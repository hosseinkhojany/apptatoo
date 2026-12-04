// کلاینت مشترک API برای همه‌ی صفحات (گالری، پنل ادمین، پنل کاربری، صحفه سایت).
// ریشه‌ی API از window.__API می‌آید که هر صفحه‌ی HTML پیش از import این ماژول مقداردهی می‌کند:
//   صفحه‌ی ریشه:  window.__API = new URL('api/', document.baseURI).href;
//   admin/index.html و account/index.html:  window.__API = new URL('api/', new URL('../', document.baseURI)).href;

export const API = (typeof window !== 'undefined' && window.__API)
  || new URL('api/', document.baseURI).href;

let csrfPromise = null;

/** توکن CSRF را (یک‌بار) می‌گیرد؛ برای همه‌ی درخواست‌های تغییردهنده لازم است. */
export function getCSRFToken() {
  if (!csrfPromise) {
    csrfPromise = fetch(API + 'auth.php?action=csrf', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => (d && d.data && d.data.token) || '')
      .catch(() => '');
  }
  return csrfPromise;
}

export function apiUrl(path) {
  return API + path;
}

/**
 * فراخوانی API.
 * opts:
 *   method    (پیش‌فرض GET)
 *   json      → بدنه JSON
 *   form      → بدنه فرم urlencoded
 *   body      → FormData (آپلود فایل)
 *   timeoutMs → سقف انتظار پاسخ (پیش‌فرض ۱۵ ثانیه؛ برای آپلود سنگین بیشتر بدهید)
 * برمی‌گرداند: data پاسخ؛ در خطا throw با message/status می‌کند.
 */
const DEFAULT_TIMEOUT_MS = 15000;

export async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const headers = {};
  let body;
  if (opts.body instanceof FormData) {
    body = opts.body; // Content-Type را خود مرورگر می‌سازد
  } else if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json;charset=UTF-8';
    body = JSON.stringify(opts.json);
  } else if (opts.form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
    body = new URLSearchParams(opts.form).toString();
  }
  if (method !== 'GET') headers['X-CSRF-Token'] = await getCSRFToken();

  // هیچ درخواستی نباید بی‌نهایت منتظر بماند (مثلاً وقتی PHP به MySQL نمی‌رسد)
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || DEFAULT_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(API + path, { method, headers, body, credentials: 'same-origin', signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    throw new Error((e && e.name === 'AbortError')
      ? 'پاسخ سرور بیش از حد طول کشید (سرور/دیتابیس در دسترس نیست؟)'
      : 'ارتباط با سرور برقرار نشد.');
  }
  clearTimeout(timer);

  let data = null;
  try { data = await res.json(); } catch (e) { /* پاسخ JSON نیست */ }
  if (!res.ok || !data || data.ok !== true) {
    const msg = (data && data.error) ? data.error : 'ارتباط با سرور برقرار نشد (' + res.status + ')';
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return Object.prototype.hasOwnProperty.call(data, 'data') ? data.data : data;
}

// جستجوی طرح تتو در Openverse — موتور جستجوی تصاویر با لایسنس آزاد (CC / public domain).
// بدون کلید API کار می‌کند و هدرهای CORS می‌فرستد. سقف درخواست برای کاربر ناشناس محدود است
// (خطای 429)، پس همیشه باید حالت آفلاین به‌عنوان پشتیبان در دسترس بماند.
//
// نکته‌ی مهم: از `thumbnail` استفاده می‌کنیم نه `url`. آدرس اصلی روی دامنه‌ی منبع (فلیکر و
// غیره) است و اغلب CORS ندارد، پس canvas آلوده می‌شود و حذف پس‌زمینه شکست می‌خورد.
// thumbnail از خود دامنه‌ی Openverse سرو می‌شود و قابل خواندن است.

const API = 'https://api.openverse.org/v1/images/';

export class OpenverseError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * @param {string} query عبارت جستجو (انگلیسی نتیجه‌ی بهتری می‌دهد)
 * @param {{ page?: number, pageSize?: number, signal?: AbortSignal }} [options]
 */
export async function searchTattoos(query, options = {}) {
  // سقف page_size برای درخواست بدون توکن ۲۰ است؛ بیشتر از آن ۴۰۱ برمی‌گرداند
  const pageSize = Math.min(20, Math.max(1, options.pageSize || 20));
  const params = new URLSearchParams({
    q: `tattoo ${query}`.trim(),
    license_type: 'commercial,modification',
    page_size: String(pageSize),
    page: String(options.page || 1),
    mature: 'false',
  });

  let res;
  try {
    res = await fetch(API + '?' + params, { signal: options.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new OpenverseError('اتصال به اینترنت برقرار نشد', 0);
  }

  if (res.status === 429) {
    throw new OpenverseError('سقف جستجوی رایگان پر شده است؛ کمی بعد دوباره امتحان کنید', 429);
  }
  if (res.status === 401) {
    throw new OpenverseError('سرویس جستجو این درخواست را نپذیرفت', 401);
  }
  if (!res.ok) {
    throw new OpenverseError('سرویس جستجو پاسخ نداد (کد ' + res.status + ')', res.status);
  }

  const json = await res.json();
  return (json.results || [])
    .filter((r) => r.thumbnail)
    .map((r) => ({
      id: 'openverse:' + r.id,
      src: r.thumbnail,
      label: r.title || 'بدون عنوان',
      origin: /** @type {const} */ ('online'),
      credit: [r.creator, (r.license || '').toUpperCase()].filter(Boolean).join(' — '),
      link: r.foreign_landing_url || '',
    }));
}

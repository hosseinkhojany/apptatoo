// آماده‌سازی عکس تتو: حذف کاغذ، بدون از دست رفتن سایه‌ها.
//
// عکس‌هایی که از اینترنت یا گالری گوشی می‌آیند تقریباً همیشه پس‌زمینه‌ی روشن دارند. رنگ کاغذ از حاشیه‌ی عکس
// تخمین زده و هر پیکسل نسبت به آن سنجیده می‌شود: کاغذ شفاف می‌شود و خاکستری‌ها به همان اندازه که روی کاغذ
// تیره‌اند مات می‌مانند. پس کار سیاه‌وخاکستری با همه‌ی تن‌هایش به پوست می‌رسد، نه مثل یک لکه‌ی یکدست.
// خروجی dataURL است (هم‌مبدأ، تا بافت WebGL بتواند پیکسل‌ها را بخواند).

const MAX_SIDE = 1536;
// صحنه‌ی ذخیره‌شده عکس را در خود دارد و سقف سرور برای کل صحنه ۲ مگابایت است (api/saved-designs.php)
const MAX_CHARS = 450000; // چهار عکس در یک صحنه جا می‌شود
const PAPER_NOISE = 0.05; // کاغذ واقعی یکدست نیست؛ تا این اندازه تیره‌تر از کاغذ هنوز کاغذ حساب می‌شود
const PHOTO_LUM = 206;    // تیره‌تر از این یعنی «جوهر» در تشخیص عکسِ صحنه

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('بارگذاری عکس ناموفق بود: ' + url));
    img.src = url;
  });
}

function alreadyHasAlpha(data) {
  let transparent = 0;
  // نمونه‌برداری تُنُک؛ خواندن همه‌ی پیکسل‌ها لازم نیست
  for (let i = 3; i < data.length; i += 4 * 17) {
    if (data[i] < 250) transparent++;
  }
  return transparent > (data.length / (4 * 17)) * 0.02;
}

const lum = (data, i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

/** رنگ کاغذ: میانه‌ی پیکسل‌های حاشیه، جدا برای هر کانال */
export function paperColour(data, w, h) {
  const samples = [[], [], []];
  const take = (x, y) => { for (let c = 0; c < 3; c++) samples[c].push(data[(y * w + x) * 4 + c]); };
  for (let x = 0; x < w; x += Math.max(1, (w / 40) | 0)) { take(x, 0); take(x, h - 1); }
  for (let y = 0; y < h; y += Math.max(1, (h / 40) | 0)) { take(0, y); take(w - 1, y); }
  return samples.map((s) => s.sort((a, b) => a - b)[s.length >> 1]);
}

/**
 * کاغذ را شفاف می‌کند، در جا. اگر نتیجه روی سفید گذاشته شود همان طرح اصلی (با کاغذ سفید) دیده می‌شود.
 * پس‌زمینه‌ی تیره (طرح سفید روی مشکی) اول معکوس می‌شود تا خطوط تیره بمانند.
 */
export function liftFromPaper(data, w, h) {
  let paper = paperColour(data, w, h);
  if (0.299 * paper[0] + 0.587 * paper[1] + 0.114 * paper[2] < 128) {
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = 255 - data[i + c];
    paper = paper.map((v) => 255 - v);
  }
  for (let i = 0; i < data.length; i += 4) {
    const n = [0, 1, 2].map((c) => Math.min(1, data[i + c] / (paper[c] * (1 - PAPER_NOISE))));
    const alpha = 1 - Math.min(n[0], n[1], n[2]);
    for (let c = 0; c < 3; c++) data[i + c] = alpha > 0 ? Math.round((255 * (n[c] - 1 + alpha)) / alpha) : 0;
    data[i + 3] = Math.round(alpha * 255);
  }
}

function encode(canvas) {
  let current = canvas;
  for (;;) {
    // Safari خروجی WebP ندارد و خودش PNG برمی‌گرداند؛ در آن حالت با کوچک‌کردن عکس حجم کم می‌شود
    const url = current.toDataURL('image/webp', 0.9);
    if (url.length <= MAX_CHARS || Math.max(current.width, current.height) < 500) return { src: url, width: current.width, height: current.height };
    const next = document.createElement('canvas');
    next.width = Math.round(current.width * 0.8);
    next.height = Math.round(current.height * 0.8);
    const ctx = next.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(current, 0, 0, next.width, next.height);
    current = next;
  }
}

/**
 * عکس را می‌گیرد، در صورت نیاز پس‌زمینه‌اش را شفاف می‌کند و dataURL برمی‌گرداند.
 * @param {string} url
 * @param {{ removeBackground?: boolean }} [options]
 * @returns {Promise<{ src: string, width: number, height: number, processed: boolean, opaqueRatio: number }>}
 */
export async function prepareTattooImage(url, options = {}) {
  const removeBackground = options.removeBackground !== false;
  // SVG از قبل شفاف است و بردار می‌ماند؛ دست نمی‌زنیم
  if (/\.svg($|\?)/i.test(url)) {
    return { src: url, width: 0, height: 0, processed: false, opaqueRatio: 0 };
  }

  const img = await loadImage(url);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  if (!removeBackground) return { ...encode(canvas), processed: false, opaqueRatio: 1 };

  const image = ctx.getImageData(0, 0, w, h);
  const { data } = image;
  if (alreadyHasAlpha(data)) return { ...encode(canvas), processed: false, opaqueRatio: inkRatio(data, true) };

  liftFromPaper(data, w, h);
  const opaqueRatio = inkRatio(data, false);
  ctx.putImageData(image, 0, 0);
  return { ...encode(canvas), processed: true, opaqueRatio };
}

// نسبت پیکسل‌هایی که جوهر حساب می‌شوند. طرح تتوی تخت خطوط نازک دارد و این عدد کوچک است (زیر ~۰.۳)؛
// عکسِ یک بازوی تتوشده تقریباً همه‌جا پر است و نتیجه روی مدل لکه می‌شود.
function inkRatio(data, byAlpha) {
  let ink = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += 4 * 7) {
    total++;
    const a = data[i + 3] / 255;
    if (byAlpha ? a > 0.5 : lum(data, i) * a + 255 * (1 - a) < PHOTO_LUM) ink++;
  }
  return total ? ink / total : 0;
}

/** فایل انتخاب‌شده از گالری گوشی را به dataURL تبدیل می‌کند. */
export function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// آماده‌سازی عکس تتو برای استفاده به‌عنوان دکال.
//
// عکس‌هایی که از اینترنت یا گالری گوشی می‌آیند تقریباً همیشه پس‌زمینه‌ی سفید دارند و کانال
// آلفا ندارند. اگر همان‌طور روی پوست بنشینند، به‌جای تتو یک مستطیل سفید دیده می‌شود.
// این ماژول پس‌زمینه‌ی روشن را به شفافیت تبدیل می‌کند و خروجی را به‌صورت dataURL می‌دهد
// (dataURL چون texture باید هم‌مبدأ باشد تا shader جوهر بتواند پیکسل‌ها را بخواند).

const LIGHT_CUT = 236; // از این روشن‌تر: کاملاً شفاف
const DARK_CUT = 176;  // از این تیره‌تر: کاملاً مات
const MAX_SIDE = 1024;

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

/** میانه‌ی روشنایی پیکسل‌های حاشیه — تشخیص اینکه پس‌زمینه روشن است یا تیره */
function borderLuminance(data, w, h) {
  const samples = [];
  const lum = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  for (let x = 0; x < w; x += Math.max(1, (w / 40) | 0)) {
    samples.push(lum((x) * 4), lum(((h - 1) * w + x) * 4));
  }
  for (let y = 0; y < h; y += Math.max(1, (h / 40) | 0)) {
    samples.push(lum((y * w) * 4), lum((y * w + w - 1) * 4));
  }
  samples.sort((a, b) => a - b);
  return samples[samples.length >> 1];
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

  if (!removeBackground) {
    return { src: canvas.toDataURL('image/png'), width: w, height: h, processed: false, opaqueRatio: 1 };
  }

  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  if (alreadyHasAlpha(data)) {
    return { src: canvas.toDataURL('image/png'), width: w, height: h, processed: false, opaqueRatio: measureOpaque(data) };
  }

  const bg = borderLuminance(data, w, h);
  if (bg < 128) {
    // پس‌زمینه تیره است (طرح سفید روی مشکی) — رنگ‌ها معکوس می‌شوند تا خطوط تیره بمانند
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];
      data[i + 1] = 255 - data[i + 1];
      data[i + 2] = 255 - data[i + 2];
    }
  }

  const span = LIGHT_CUT - DARK_CUT;
  for (let i = 0; i < data.length; i += 4) {
    const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    // smoothstep معکوس: روشن‌تر از LIGHT_CUT شفاف، تیره‌تر از DARK_CUT مات
    const t = Math.min(1, Math.max(0, (LIGHT_CUT - l) / span));
    data[i + 3] = Math.round(255 * (t * t * (3 - 2 * t)));
  }
  ctx.putImageData(image, 0, 0);

  return { src: canvas.toDataURL('image/png'), width: w, height: h, processed: true, opaqueRatio: measureOpaque(data) };
}

// نسبت پیکسل‌های مات. طرح تتوی تخت خطوط نازک دارد و این عدد کوچک است (زیر ~۰.۳)؛
// عکسِ یک بازوی تتوشده تقریباً همه‌جا مات می‌ماند و نتیجه روی مدل لکه می‌شود.
function measureOpaque(data) {
  let opaque = 0;
  let total = 0;
  for (let i = 3; i < data.length; i += 4 * 7) {
    total++;
    if (data[i] > 128) opaque++;
  }
  return total ? opaque / total : 0;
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

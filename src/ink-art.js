// آماده‌سازی طرح برای چاپ در پوست.
//
// طرح مثل فیلتر روی کاغذ سفید تعبیر می‌شود: رنگِ هر نقطه روی کاغذ می‌گوید آن نقطه چقدر نور را رد می‌کند.
// پس سایه‌ی خاکستری، نقطه‌کاری و رنگ همان‌طور که هستند به پوست می‌رسند و کاغذ سفید یعنی «بدون جوهر».
import * as THREE from 'three';

export const ART_SIZE = 2048;

/**
 * پیکسل‌های RGBA → طرح روی کاغذ سفید (RGB) و پوشش رنگدانه (A). در جا تغییر می‌دهد.
 * @returns {{colour: boolean}} آیا طرح رنگی است
 */
export function overWhite(data) {
  let covered = 0;
  let vivid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    const r = 255 + (data[i] - 255) * a; const g = 255 + (data[i + 1] - 255) * a; const b = 255 + (data[i + 2] - 255) * a;
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
    if (a > 0.3) {
      covered++;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 45) vivid++;
    }
  }
  return { colour: covered > 0 && vivid / covered > 0.04 };
}

const cache = new Map(); // src → Promise<Art>

/**
 * @typedef {{texture: THREE.DataTexture, width: number, height: number, aspect: number, colour: boolean, users: number}} Art
 */

/** @returns {Promise<Art>} */
export function loadArt(src) {
  if (!cache.has(src)) {
    const job = build(src);
    cache.set(src, job);
    job.catch(() => cache.delete(src));
  }
  return cache.get(src).then((art) => { art.users++; return art; });
}

/** وقتی هیچ تتویی از طرح استفاده نمی‌کند، بافت آن آزاد می‌شود */
export function releaseArt(src, art) {
  art.users--;
  if (art.users > 0) return;
  art.texture.dispose();
  cache.delete(src);
}

async function build(src) {
  const image = await loadImage(await sharpSvg(src));
  const w0 = image.naturalWidth || ART_SIZE; const h0 = image.naturalHeight || ART_SIZE;
  const scale = Math.min(1, ART_SIZE / Math.max(w0, h0));
  const width = Math.max(1, Math.round(w0 * scale)); const height = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const { colour } = overWhite(data);
  // DataTexture به‌جای خود تصویر: مرورگر هنگام آپلود، رنگ را در آلفا ضرب نمی‌کند
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), width, height, THREE.RGBAFormat);
  texture.flipY = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return { texture, width, height, aspect: width / height, colour, users: 0 };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!/^(data|blob):/.test(url)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('بارگذاری طرح ناموفق بود'));
    img.src = url;
  });
}

// SVG با اندازه‌ی ذاتی خودش (مثلاً ۵۱۲) رستر می‌شود و از نزدیک تار است. اندازه‌ی ریشه به ART_SIZE تغییر
// می‌کند تا همه‌ی مرورگرها (از جمله Safari) خطوط را با وضوح کامل بکشند.
async function sharpSvg(src) {
  if (!/\.svg($|[?#])/i.test(src) && !/^data:image\/svg/i.test(src)) return src;
  try {
    const text = await (await fetch(src)).text();
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = doc.documentElement;
    if (root.nodeName !== 'svg') return src;
    const box = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    const w = box[2] || parseFloat(root.getAttribute('width')) || 512;
    const h = box[3] || parseFloat(root.getAttribute('height')) || 512;
    if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const k = ART_SIZE / Math.max(w, h);
    root.setAttribute('width', String(Math.round(w * k)));
    root.setAttribute('height', String(Math.round(h * k)));
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(doc));
  } catch {
    return src;
  }
}

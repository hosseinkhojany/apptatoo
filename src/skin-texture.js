// تولید ریزبافت پوست به‌صورت پروسیجرال (منافذ + دانه‌های ریز + خطوط طبیعی).
// خروجی یک DataTexture کاشی‌شونده است با این بسته‌بندی:
//   R,G → نرمالِ جزئیات (رمزگشایی با ‎*2-1‎)
//   B   → فرورفتگی/کاویتی (۰.۵ یعنی صاف، کمتر یعنی کف منفذ)
//   A   → لکه‌های کم‌بسامد برای شکستن یکنواختی
// کل محاسبه با آگاهی از wrap انجام می‌شود تا کاشی بدون درز تکرار شود.
import * as THREE from 'three';

// هر کاشی تقریباً این مقدار از سطح بدن (به متر) را می‌پوشاند
export const TILE_METERS = 0.04;

function hash2(ix, iy, period, seed) {
  // نمایه‌ها را مود می‌گیریم تا نویز دقیقاً تناوبی و در نتیجه کاشی‌شونده شود
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = x * 374761393 + y * 668265263 + seed * 1442695040;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

// درون‌یابی کوینتیک: مشتق اول و دوم در گره‌ها صفر است، پس بلوکی به نظر نمی‌رسد
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

function valueNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash2(ix, iy, period, seed);
  const b = hash2(ix + 1, iy, period, seed);
  const c = hash2(ix, iy + 1, period, seed);
  const d = hash2(ix + 1, iy + 1, period, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}

export function createSkinDetailTexture({ size = 512, poreCells = 64, seed = 1 } = {}) {
  const h = new Float32Array(size * size);
  const inv = 1 / size;

  // ۱) دانه‌ی ریز: چند اکتاو نویز تناوبی. تناوب‌ها مقسوم‌علیه size هستند.
  const octaves = [[16, 0.5], [32, 0.25], [64, 0.125], [128, 0.0625]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const v = y * inv;
      let s = 0;
      for (let o = 0; o < octaves.length; o++) {
        s += (valueNoise(u, v, octaves[o][0], seed + o) - 0.5) * octaves[o][1];
      }
      h[y * size + x] = s;
    }
  }

  // ۲) خطوط طبیعی پوست: نویز ریج‌دار با اعوجاج دامنه — همان چیزی که سطح را «پوست» نشان می‌دهد
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const v = y * inv;
      const wu = u + (valueNoise(u, v, 16, seed + 11) - 0.5) * 0.12;
      const wv = v + (valueNoise(u, v, 16, seed + 12) - 0.5) * 0.12;
      const r = 1 - Math.abs(2 * valueNoise(wu - Math.floor(wu), wv - Math.floor(wv), 32, seed + 13) - 1);
      h[y * size + x] += (r - 0.5) * 0.30;
    }
  }

  // ۳) منافذ: شبکه‌ی جیتردار. هر منفذ یک گودی با لبه‌ی کمی برجسته است.
  const cell = size / poreCells;
  const cx = new Float32Array(poreCells * poreCells);
  const cy = new Float32Array(poreCells * poreCells);
  const cr = new Float32Array(poreCells * poreCells);
  const cd = new Float32Array(poreCells * poreCells);
  for (let j = 0; j < poreCells; j++) {
    for (let i = 0; i < poreCells; i++) {
      const k = j * poreCells + i;
      cx[k] = (i + hash2(i, j, poreCells, seed + 21)) * cell;
      cy[k] = (j + hash2(i, j, poreCells, seed + 22)) * cell;
      cr[k] = 1.2 + hash2(i, j, poreCells, seed + 23) * 1.8;
      cd[k] = 0.35 + hash2(i, j, poreCells, seed + 24) * 0.65;
    }
  }
  const half = size * 0.5;
  const wrapDelta = (d) => (d > half ? d - size : d < -half ? d + size : d);
  for (let y = 0; y < size; y++) {
    const j0 = Math.floor(y / cell);
    for (let x = 0; x < size; x++) {
      const i0 = Math.floor(x / cell);
      let acc = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const i = ((i0 + di) % poreCells + poreCells) % poreCells;
          const j = ((j0 + dj) % poreCells + poreCells) % poreCells;
          const k = j * poreCells + i;
          const dx = wrapDelta(x - cx[k]);
          const dy = wrapDelta(y - cy[k]);
          const d = Math.sqrt(dx * dx + dy * dy);
          const r = cr[k];
          if (d < r) {
            const t = 1 - d / r;
            acc -= cd[k] * t * t;
          } else if (d < r * 1.4) {
            // لبه‌ی کمی برجسته، تا منفذ به‌جای لکه‌ی محو شبیه گودی دیده شود
            const t = 1 - (d - r) / (r * 0.4);
            acc += cd[k] * 0.18 * t * t;
          }
        }
      }
      h[y * size + x] += acc;
    }
  }

  // ۴) نرمال‌سازی به [-1, 1]
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < h.length; i++) {
    if (h[i] < lo) lo = h[i];
    if (h[i] > hi) hi = h[i];
  }
  const span = Math.max(1e-6, hi - lo);
  for (let i = 0; i < h.length; i++) h[i] = ((h[i] - lo) / span) * 2 - 1;

  // ۵) ارتفاع → نرمال با سوبل wrap-aware، و ۶) بسته‌بندی کانال‌ها
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => h[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  const K = 2.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1); const t = at(x, y - 1); const tr = at(x + 1, y - 1);
      const l = at(x - 1, y); const c = at(x, y); const r = at(x + 1, y);
      const bl = at(x - 1, y + 1); const b = at(x, y + 1); const br = at(x + 1, y + 1);
      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -gx * K;
      let ny = -gy * K;
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      nx /= len; ny /= len;
      const nz = 1 / len;
      // کاویتی از ارتفاع نرم‌شده (میانگین ۳×۳)
      const cav = (tl + t + tr + l + c + r + bl + b + br) / 9;
      const blotch = valueNoise(x * inv, y * inv, 8, seed + 31);
      const o = (y * size + x) * 4;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(THREE.MathUtils.clamp(cav * 0.5 + 0.5, 0, 1) * 255);
      data[o + 3] = Math.round(THREE.MathUtils.clamp(blotch, 0, 1) * 255);
      // nz فقط برای کامل‌بودن محاسبه شد؛ در شیدر از xy بازسازی می‌شود
      void nz;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace; // حیاتی: رمزگشایی sRGB نرمال را خراب می‌کند
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ریزبافت پوست به‌صورت پروسیجرال: شبکه‌ی شیارهای ریز، منافذ مو و ناهمواری ملایم.
// بسته‌بندی کانال‌ها:
//   R,G → شیب ارتفاع (نرمال جزئیات، رمزگشایی با ‎*2-1‎)
//   B   → کاویتی (۰.۵ صاف، کمتر یعنی ته شیار یا منفذ)
//   A   → لکه‌های کم‌بسامد؛ برای یکدست‌نبودن رنگ پوست و جذب جوهر
// همه‌چیز با آگاهی از wrap ساخته می‌شود تا کاشی بدون درز تکرار شود.
import * as THREE from 'three';

/** هر کاشی این مقدار از سطح بدن (متر) را می‌پوشاند */
export const TILE_METERS = 0.024;

function hash2(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// درون‌یابی کوینتیک: مشتق اول و دوم در گره‌ها صفر است، پس بلوکی به نظر نمی‌رسد
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

function valueNoise(u, v, period, seed) {
  const x = u * period; const y = v * period;
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = fade(x - ix); const fy = fade(y - iy);
  const a = hash2(ix, iy, period, seed); const b = hash2(ix + 1, iy, period, seed);
  const c = hash2(ix, iy + 1, period, seed); const d = hash2(ix + 1, iy + 1, period, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}

/** فاصله تا مرز خانه‌های ورونوی: پوست واقعی به همین شکل با شیارهای ریز به چندضلعی تقسیم شده است */
function furrow(u, v, period, seed) {
  const x = u * period; const y = v * period;
  const ix = Math.floor(x); const iy = Math.floor(y);
  let f1 = 9; let f2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const dx = ix + i + 0.15 + 0.7 * hash2(ix + i, iy + j, period, seed) - x;
      const dy = iy + j + 0.15 + 0.7 * hash2(ix + i, iy + j, period, seed + 1) - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
  }
  return f2 - f1;
}

export function createSkinDetailTexture({ size = 512, seed = 7 } = {}) {
  const inv = 1 / size;
  const h = new Float32Array(size * size);
  const pores = 9; // منافذ مو، حدود هر ۲.۷ میلی‌متر یکی
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * inv; const v = y * inv;
      // اعوجاج دامنه تا خطوط شیار مستقیم و ماشینی نباشند
      const wu = u + (valueNoise(u, v, 12, seed + 3) - 0.5) * 0.035;
      const wv = v + (valueNoise(u, v, 12, seed + 4) - 0.5) * 0.035;
      const wide = Math.min(1, furrow(wu, wv, 26, seed) / 0.34); // خانه‌های ~۰.۹ میلی‌متری
      const thin = Math.min(1, furrow(wu, wv, 54, seed + 9) / 0.42); // خانه‌های ~۰.۴۵ میلی‌متری
      let height = 0.62 * Math.sqrt(wide) + 0.24 * Math.sqrt(thin) + 0.22 * valueNoise(u, v, 40, seed + 5);

      const px = u * pores; const py = v * pores;
      const ix = Math.floor(px); const iy = Math.floor(py);
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const dx = ix + i + 0.2 + 0.6 * hash2(ix + i, iy + j, pores, seed + 21) - px;
          const dy = iy + j + 0.2 + 0.6 * hash2(ix + i, iy + j, pores, seed + 22) - py;
          const r = 0.045 + 0.035 * hash2(ix + i, iy + j, pores, seed + 23);
          const d = Math.sqrt(dx * dx + dy * dy) / r;
          if (d < 1) height -= 0.75 * (1 - d * d) * (1 - d * d);
        }
      }
      h[y * size + x] = height;
    }
  }

  let mean = 0;
  for (const value of h) mean += value;
  mean /= h.length;

  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const byte = (value) => Math.max(0, Math.min(255, Math.round(value * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (at(x + 1, y) - at(x - 1, y)) * 1.6;
      const gy = (at(x, y + 1) - at(x, y - 1)) * 1.6;
      const u = x * inv; const v = y * inv;
      const o = (y * size + x) * 4;
      data[o] = byte(0.5 - gx * 0.5);
      data[o + 1] = byte(0.5 - gy * 0.5);
      data[o + 2] = byte(0.5 + (h[y * size + x] - mean) * 0.6);
      data[o + 3] = byte(0.55 * valueNoise(u, v, 5, seed + 31) + 0.45 * valueNoise(u, v, 11, seed + 32));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace; // رمزگشایی sRGB نرمال را خراب می‌کند
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * جدول پخش زیرپوستی پیش‌محاسبه (Penner 2011): محور افقی زاویه‌ی نور (NdotL از ‎-۱‎ تا ۱) و محور عمودی خمیدگی.
 * روی سطح خمیده، نور قرمز از مرز سایه رد می‌شود؛ همان چیزی که پوست را از پلاستیک جدا می‌کند.
 */
export const LUT_MAX_CURVATURE = 180; // ‎1/m

export function createScatterLut({ width = 64, height = 16 } = {}) {
  // نمایه‌ی پخش پوست (d'Eon و Luebke، GPU Gems 3): واریانس به میلی‌متر مربع و وزن هر رنگ
  const profile = [
    [0.0064, 0.233, 0.455, 0.649], [0.0484, 0.100, 0.336, 0.344], [0.187, 0.118, 0.198, 0],
    [0.567, 0.113, 0.007, 0.007], [1.99, 0.358, 0.004, 0], [7.41, 0.078, 0, 0],
  ];
  const data = new Uint8Array(width * height * 4);
  const steps = 40;
  for (let j = 0; j < height; j++) {
    const radius = 1000 / Math.max(1, ((j + 0.5) / height) * LUT_MAX_CURVATURE); // میلی‌متر
    const ring = [];
    for (let k = 0; k < steps; k++) {
      // نمونه‌ها نزدیک نقطه فشرده‌ترند، چون بیشتر نور از همان‌جا می‌آید
      const s = (k + 0.5) / steps; const x = s * s * Math.PI;
      const d = 2 * radius * Math.sin(x / 2); const width1 = 2 * s * Math.PI / steps;
      const w = [0, 0, 0];
      for (const [variance, r, g, b] of profile) {
        const e = Math.exp(-(d * d) / (2 * variance)) / (2 * Math.PI * variance);
        w[0] += r * e; w[1] += g * e; w[2] += b * e;
      }
      ring.push([x, w.map((value) => value * width1)]);
    }
    const total = [0, 1, 2].map((c) => 2 * ring.reduce((sum, [, w]) => sum + w[c], 0));
    for (let i = 0; i < width; i++) {
      const theta = Math.acos(Math.min(1, Math.max(-1, ((i + 0.5) / width) * 2 - 1)));
      const o = (j * width + i) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (const [x, w] of ring) sum += w[c] * (Math.max(0, Math.cos(theta + x)) + Math.max(0, Math.cos(theta - x)));
        data[o + c] = Math.round(Math.min(1, sum / total[c]) * 255);
      }
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

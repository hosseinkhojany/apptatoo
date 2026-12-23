// اندازه‌گیری روی تصویر رندرشده: رنگ یک نقطه از طرح، با مختصات میلی‌متری نسبت به مرکز آن.
import { poseSurface } from '../../src/rest-surface.js';

export const linear = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
export const luminance = (rgb) => 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);

/** تصویر فعلی را رندر و پیکسل‌ها را برمی‌گرداند */
export function grab(win) {
  const { stage } = win.__debug;
  const gl = stage.renderer.getContext();
  stage.renderer.render(stage.scene, stage.camera);
  const w = gl.drawingBufferWidth; const h = gl.drawingBufferHeight;
  const data = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  // پوز بدن یک‌بار برای هر تصویر حساب می‌شود؛ locate برای صدها نقطه صدا زده می‌شود
  win.__debug.body.root.updateMatrixWorld(true);
  return { data, w, h, posed: poseSurface(win.__debug.body.surface) };
}

/** جای پیکسلی یک نقطه از طرح */
export function locate(win, tattoo, xMm, yMm, image) {
  const { stage, body, THREE } = win.__debug;
  const { surface } = body;
  const { u, v, near } = tattoo.map;
  const co = Math.cos(tattoo.rotation); const si = Math.sin(tattoo.rotation);
  const x = (co * xMm - si * yMm) / 1000; const y = (si * xMm + co * yMm) / 1000;
  const { posed } = image;
  for (const t of near) {
    const [a, b, c] = [0, 1, 2].map((k) => surface.tris[t * 3 + k]);
    const det = (u[b] - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (v[b] - v[a]);
    const w1 = ((x - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (y - v[a])) / det;
    const w2 = ((u[b] - u[a]) * (y - v[a]) - (x - u[a]) * (v[b] - v[a])) / det;
    if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
    const at = [0, 1, 2].map((k) => posed[a * 3 + k] * (1 - w1 - w2) + posed[b * 3 + k] * w1 + posed[c * 3 + k] * w2);
    const p = new THREE.Vector3(...at).project(stage.camera);
    return [Math.round((p.x + 1) / 2 * image.w), Math.round((p.y + 1) / 2 * image.h)];
  }
  return null;
}

export function colourAt(win, tattoo, xMm, yMm, image, r = 4) {
  const at = locate(win, tattoo, xMm, yMm, image);
  if (!at) return null;
  const sum = [0, 0, 0]; let n = 0;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const i = ((at[1] + y) * image.w + at[0] + x) * 4;
    for (let c = 0; c < 3; c++) sum[c] += image.data[i + c];
    n++;
  }
  return sum.map((s) => Math.round(s / n));
}

/**
 * سهمی از حلقه‌ی دور نمودار که در پوز فعلی واقعاً دیده می‌شود (۱۰۰ یعنی هیچ جای تتو زیر پوست نرفته).
 * دوربین روبه‌روی تتو قرار می‌گیرد.
 */
export function ringVisible(win) {
  const { stage, body, store, THREE } = win.__debug;
  const [t] = store.tattoos;
  body.root.updateMatrixWorld(true);
  const posed = poseSurface(body.surface);
  const v = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(posed, body.surface.tris[t.anchor.tri * 3 + k] * 3));
  const centre = new THREE.Vector3();
  v.forEach((q, i) => centre.addScaledVector(q, t.anchor.bary[i]));
  const out = v[1].sub(v[0]).cross(v[2].sub(v[0])).normalize();
  stage.camera.position.copy(centre).addScaledVector(out, 0.42);
  stage.camera.lookAt(centre);
  stage.camera.updateMatrixWorld(true);
  stage.renderer.shadowMap.needsUpdate = true;
  const image = grab(win);
  const light = (x, y, r) => {
    const at = locate(win, t, x, y, image);
    if (!at) return null;
    let low = 765; let high = 0;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const i = ((at[1] + b) * image.w + at[0] + a) * 4;
      const s = image.data[i] + image.data[i + 1] + image.data[i + 2];
      low = Math.min(low, s); high = Math.max(high, s);
    }
    return { low, high };
  };
  const R = 48 * t.size * 10; let seen = 0; const n = 60;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 2 * Math.PI;
    const ink = light(R * Math.cos(a), R * Math.sin(a), 2);
    const skin = light(R * 0.88 * Math.cos(a), R * 0.88 * Math.sin(a), 1);
    if (ink && skin && ink.low < skin.high * 0.72) seen++;
  }
  return Math.round((100 * seen) / n);
}

/** سهمی از حلقه‌ی نمودار که در بافت جوهر چاپ شده، بدون توجه به زاویه‌ی دوربین (طرحِ روی مفصل بریده نشده باشد) */
export function ringPrinted(win) {
  const { stage, body, store } = win.__debug;
  const { surface } = body;
  const [t] = store.tattoos;
  const { u, v, near } = t.map;
  const R = 0.048 * t.size * 10; let printed = 0; const n = 90; const px = new Uint8Array(4 * 49);
  for (let k = 0; k < n; k++) {
    const x = R * Math.cos((k / n) * 2 * Math.PI); const y = R * Math.sin((k / n) * 2 * Math.PI);
    for (const q of near) {
      const [a, b, c] = [0, 1, 2].map((i) => surface.tris[q * 3 + i]);
      const det = (u[b] - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (v[b] - v[a]);
      const w1 = ((x - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (y - v[a])) / det;
      const w2 = ((u[b] - u[a]) * (y - v[a]) - (x - u[a]) * (v[b] - v[a])) / det;
      if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
      const { tile, inkUv } = surface.parts[surface.part[q]];
      const at = [inkUv.getX, inkUv.getY].map((get) => [1 - w1 - w2, w1, w2].reduce((s, w, i) => s + w * get.call(inkUv, surface.corners[q * 3 + i]), 0));
      const rt = store.atlas.tiles.get(tile).ink;
      stage.renderer.readRenderTargetPixels(rt, Math.round(at[0] * rt.width) - 3, Math.round(at[1] * rt.height) - 3, 7, 7, px);
      let low = 255; for (let i = 0; i < 49; i++) low = Math.min(low, px[i * 4 + 1]);
      if (low < 170) printed++;
      break;
    }
  }
  return Math.round((100 * printed) / n);
}

/** اعداد جدول هدف برای نمودار آزمون (chart.svg): مشکی یکدست در برابر پوست کنار آن */
export function chartNumbers(win) {
  const [t] = win.__debug.store.tattoos;
  const image = grab(win);
  const k = t.size * 10; // نمودار ۱۰۰ واحد است
  const at = (x, y, r) => colourAt(win, t, (x - 50) * k / 1, (50 - y) * k / 1, image, r);
  const black = at(29, 21); const skin = at(16.5, 30);
  const greys = [42, 51, 60, 69].map((x) => at(x, 21, 3));
  const share = (c) => +(100 * luminance(c) / luminance(skin)).toFixed(1);
  return { black, skin, blackShare: share(black), redMinusBlue: black[0] - black[2], greyShares: greys.map(share) };
}

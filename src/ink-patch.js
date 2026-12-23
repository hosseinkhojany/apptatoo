// وصله‌ی تتو: تتو باید روی پوست «پیچیده» شود، نه «تابانده».
//
// از نقطه‌ی کلیک روی خود پوست راه می‌رویم و برای هر رأس، فاصله‌ی ژئودزیک و دستگاه مماس را با انتقال
// موازی حساب می‌کنیم (Discrete Exponential Map, Schmidt 2006). واحد مختصات، طول کمان روی پوست است؛ پس
// عرض ۱۵ سانتی‌متری واقعاً ۱۵ سانتی‌متر پوست را می‌پوشاند.
//
// خروجی مش سه‌بعدی نیست: هر مثلث با مختصات UV جوهر (جای آن در بافت) و UV طرح برمی‌گردد تا ink-atlas.js
// آن را مستقیم در بافت پوست چاپ کند.
import * as THREE from 'three';
import { vertexLuminance } from './rest-surface.js';

// روی سطح خمیده کشش کوچک طبیعی است؛ بیش از این یعنی دو جبهه‌ی راه‌رفتن از دو طرف عضو به هم رسیده‌اند
const MAX_EDGE_STRETCH = 1.6;
// ناحیه‌ی خیلی تیره‌تر از نقطه‌ی کلیک (مو، ابرو) جلوی راه‌رفتن را می‌گیرد. نسبت به نقطه‌ی کلیک سنجیده می‌شود
// تا روی پوست تیره هم درست کار کند.
const DARK_LUM_RATIO = 0.4;

class MinHeap {
  constructor() { this.d = []; this.v = []; }
  get size() { return this.d.length; }
  push(dist, vertex) {
    this.d.push(dist); this.v.push(vertex);
    let i = this.d.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.d[p] <= this.d[i]) break;
      this.swap(p, i);
      i = p;
    }
  }
  pop() {
    const top = this.v[0];
    const lastD = this.d.pop();
    const lastV = this.v.pop();
    if (this.d.length > 0) {
      this.d[0] = lastD; this.v[0] = lastV;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.d.length && this.d[l] < this.d[m]) m = l;
        if (r < this.d.length && this.d[r] < this.d[m]) m = r;
        if (m === i) break;
        this.swap(m, i);
        i = m;
      }
    }
    return top;
  }
  swap(a, b) {
    const td = this.d[a]; this.d[a] = this.d[b]; this.d[b] = td;
    const tv = this.v[a]; this.v[a] = this.v[b]; this.v[b] = tv;
  }
}

// ---------- راه‌رفتن ژئودزیک ----------

function walk(surface, anchor, T0, B0, reach) {
  const { count, pos, nrm, tris, adjStart, adj } = surface;
  const lum = vertexLuminance(surface);
  const seeds = [0, 1, 2].map((k) => tris[anchor.tri * 3 + k]);
  const darkLimit = lum ? Math.max(...seeds.map((s) => lum[s])) * DARK_LUM_RATIO : -1;
  const blocked = (v) => lum !== null && lum[v] < darkLimit;

  const dist = new Float32Array(count).fill(Infinity);
  const u = new Float32Array(count);
  const v = new Float32Array(count);
  const frames = new Map(); // رأس → [T, B]
  const heap = new MinHeap();
  const edge = new THREE.Vector3(); const flat = new THREE.Vector3();
  const nP = new THREE.Vector3(); const nQ = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const at = (arr, i, out) => out.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);

  for (const s of seeds) {
    if (blocked(s)) continue;
    at(pos, s, edge).sub(anchor.point);
    const len = edge.length();
    flat.copy(edge).addScaledVector(anchor.normal, -edge.dot(anchor.normal));
    if (flat.lengthSq() > 1e-16) flat.setLength(len);
    dist[s] = len; u[s] = flat.dot(T0); v[s] = flat.dot(B0);
    turn.setFromUnitVectors(anchor.normal, at(nrm, s, nQ));
    frames.set(s, [T0.clone().applyQuaternion(turn), B0.clone().applyQuaternion(turn)]);
    heap.push(len, s);
  }

  const done = new Uint8Array(count);
  while (heap.size > 0) {
    const p = heap.pop();
    if (done[p]) continue;
    done[p] = 1;
    if (dist[p] > reach) continue;
    const [tP, bP] = frames.get(p);
    at(nrm, p, nP);
    for (let k = adjStart[p]; k < adjStart[p + 1]; k++) {
      const w = adj[k];
      if (done[w] || blocked(w)) continue;
      edge.set(pos[w * 3] - pos[p * 3], pos[w * 3 + 1] - pos[p * 3 + 1], pos[w * 3 + 2] - pos[p * 3 + 2]);
      const len = edge.length();
      const nd = dist[p] + len;
      if (nd >= dist[w]) continue;
      // یال روی صفحه‌ی مماس تخت می‌شود ولی طولش حفظ می‌شود
      flat.copy(edge).addScaledVector(nP, -edge.dot(nP));
      if (flat.lengthSq() < 1e-18) continue;
      flat.setLength(len);
      dist[w] = nd; u[w] = u[p] + flat.dot(tP); v[w] = v[p] + flat.dot(bP);
      turn.setFromUnitVectors(nP, at(nrm, w, nQ));
      frames.set(w, [tP.clone().applyQuaternion(turn), bP.clone().applyQuaternion(turn)]);
      heap.push(nd, w);
    }
  }
  return { u, v, reached: (i) => dist[i] < Infinity };
}

// ---------- سنجش و نرم‌کردن کشش ----------

/** بزرگ‌ترین و کوچک‌ترین مقیاس نگاشت پوست → طرح در یک مثلث */
function stretchOf(surface, tri, u, v) {
  const { pos, tris } = surface;
  const [a, b, c] = [tris[tri * 3], tris[tri * 3 + 1], tris[tri * 3 + 2]];
  const e1 = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]);
  const e2 = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]);
  const l = Math.hypot(...e1) || 1e-12;
  const x = (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) / l;
  const y = Math.sqrt(Math.max(1e-18, e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2 - x * x));
  const a11 = (u[b] - u[a]) / l; const a21 = (v[b] - v[a]) / l;
  const a12 = ((u[c] - u[a]) - a11 * x) / y; const a22 = ((v[c] - v[a]) - a21 * x) / y;
  const q = Math.hypot((a11 + a22) / 2, (a21 - a12) / 2); const r = Math.hypot((a11 - a22) / 2, (a21 + a12) / 2);
  return { big: q + r, small: q - r, area: l * y / 2 };
}

/** میانگین وزنی کشش: ۰ یعنی اندازه و شکل دقیق، ۰.۰۵ یعنی ۵٪ */
export function meanStretch(surface, list, u, v) {
  let sum = 0; let area = 0;
  for (const t of list) {
    const s = stretchOf(surface, t, u, v);
    sum += (Math.max(s.big, 1 / Math.max(Math.abs(s.small), 0.2)) - 1) * s.area;
    area += s.area;
  }
  return area > 0 ? sum / area : 0;
}

/**
 * چند دور ARAP (Liu 2008) روی همین وصله: هر مثلث تا حد ممکن اندازه‌ی واقعی خود را پس می‌گیرد.
 * کار بزرگ (کل کمر) دورهای بیشتری لازم دارد؛ شتاب‌دهی تعداد دورها را حدود نصف می‌کند.
 */
function relax(surface, list, u, v) {
  const big = list.length > 6000;
  const rounds = big ? 24 : 8;
  const momentum = big ? 0.93 : 0.6;
  const solves = big ? 20 : 40;
  const { pos, tris } = surface;
  const at = new Map(); const ids = [];
  for (const t of list) for (let k = 0; k < 3; k++) { const i = tris[t * 3 + k]; if (!at.has(i)) { at.set(i, ids.length); ids.push(i); } }
  const n = ids.length; const E = list.length * 3;
  const ends = new Int32Array(E * 2); const w = new Float64Array(E); const d = new Float64Array(E * 2);
  list.forEach((t, m) => {
    const c = [0, 1, 2].map((k) => tris[t * 3 + k]);
    const p = c.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    const ab = p[1].map((q, k) => q - p[0][k]); const ac = p[2].map((q, k) => q - p[0][k]);
    const l = Math.hypot(...ab) || 1e-9;
    const x = (ab[0] * ac[0] + ab[1] * ac[1] + ab[2] * ac[2]) / l;
    const y = Math.sqrt(Math.max(1e-16, ac[0] ** 2 + ac[1] ** 2 + ac[2] ** 2 - x * x));
    const q = [[0, 0], [l, 0], [x, y]];
    for (let k = 0; k < 3; k++) {
      const [i, j, o] = [q[k], q[(k + 1) % 3], q[(k + 2) % 3]];
      const e = m * 3 + k;
      w[e] = Math.min(6, Math.max(0.05, ((i[0] - o[0]) * (j[0] - o[0]) + (i[1] - o[1]) * (j[1] - o[1])) / (l * y)));
      d[e * 2] = i[0] - j[0]; d[e * 2 + 1] = i[1] - j[1];
      ends[e * 2] = at.get(c[k]); ends[e * 2 + 1] = at.get(c[(k + 1) % 3]);
    }
  });
  const X = [Float64Array.from(ids, (i) => u[i]), Float64Array.from(ids, (i) => v[i])];
  const diag = new Float64Array(n).fill(1e-9);
  for (let e = 0; e < E; e++) { diag[ends[e * 2]] += w[e]; diag[ends[e * 2 + 1]] += w[e]; }
  const mul = (x, out) => {
    for (let i = 0; i < n; i++) out[i] = 1e-9 * x[i];
    for (let e = 0; e < E; e++) { const i = ends[e * 2]; const j = ends[e * 2 + 1]; const g = w[e] * (x[i] - x[j]); out[i] += g; out[j] -= g; }
  };
  const B = [new Float64Array(n), new Float64Array(n)];
  const r = new Float64Array(n); const p = new Float64Array(n); const q = new Float64Array(n);
  const last = [X[0].slice(), X[1].slice()];
  for (let round = 0; round < rounds; round++) {
    // هر دور کمی در همان جهتِ تغییر قبلی جلوتر می‌رود؛ دو دور آخر بدون شتاب تا نتیجه بنشیند
    const push = round < 2 || round > rounds - 3 ? 0 : momentum;
    for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) { const now = X[c][i]; X[c][i] += push * (now - last[c][i]); last[c][i] = now; }
    B[0].fill(0); B[1].fill(0);
    for (let m = 0; m < list.length; m++) {
      let co = 0; let si = 0;
      for (let e = m * 3; e < m * 3 + 3; e++) {
        const i = ends[e * 2]; const j = ends[e * 2 + 1];
        const gx = X[0][i] - X[0][j]; const gy = X[1][i] - X[1][j];
        co += w[e] * (gx * d[e * 2] + gy * d[e * 2 + 1]); si += w[e] * (gy * d[e * 2] - gx * d[e * 2 + 1]);
      }
      const l = Math.hypot(co, si) || 1;
      co /= l; si /= l;
      for (let e = m * 3; e < m * 3 + 3; e++) {
        const i = ends[e * 2]; const j = ends[e * 2 + 1];
        const gx = w[e] * (co * d[e * 2] - si * d[e * 2 + 1]); const gy = w[e] * (si * d[e * 2] + co * d[e * 2 + 1]);
        B[0][i] += gx; B[0][j] -= gx; B[1][i] += gy; B[1][j] -= gy;
      }
    }
    for (let c = 0; c < 2; c++) { // گرادیان مزدوج
      const x = X[c];
      mul(x, q);
      let rz = 0;
      for (let i = 0; i < n; i++) { r[i] = B[c][i] - q[i]; p[i] = r[i] / diag[i]; rz += r[i] * p[i]; }
      for (let it = 0; it < solves && rz > 1e-14; it++) {
        mul(p, q);
        let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i];
        const a = rz / pq; let next = 0;
        for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * q[i]; next += r[i] * r[i] / diag[i]; }
        const g = next / rz; rz = next;
        for (let i = 0; i < n; i++) p[i] = r[i] / diag[i] + g * p[i];
      }
    }
  }
  ids.forEach((i, k) => { u[i] = X[0][k]; v[i] = X[1][k]; });
}

// ---------- خروجی برای چاپ در بافت ----------

/** مثلث‌ها را بر اساس کاشی جوهر دسته می‌کند؛ uvOf مختصات طرح گوشه‌ی k مثلث t را می‌دهد */
function printable(surface, list, uvOf) {
  const { corners, part, parts } = surface;
  const tiles = new Map();
  for (const t of list) {
    const { tile, inkUv } = parts[part[t]];
    if (!tiles.has(tile)) tiles.set(tile, { position: [], uv: [], bounds: [Infinity, Infinity, -Infinity, -Infinity] });
    const out = tiles.get(tile);
    for (let k = 0; k < 3; k++) {
      const c = corners[t * 3 + k];
      const x = inkUv.getX(c); const y = inkUv.getY(c);
      out.position.push(x * 2 - 1, y * 2 - 1, 0);
      const b = out.bounds;
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
      out.uv.push(...uvOf(t, k));
    }
  }
  return tiles;
}

/**
 * نقشه‌ی تختِ پوست دور یک لنگر، به متر: x به سمت راست طرح و y به سمت بالا.
 * به اندازه و چرخش تتو وابسته نیست؛ پس یک‌بار ساخته می‌شود و اسلایدرها فقط از آن می‌خوانند.
 * @typedef {{u: Float32Array, v: Float32Array, near: number[], reach: number, anchor: object}} SkinMap
 * @returns {SkinMap}
 */
export function buildMap(surface, anchor, reach) {
  const { tris } = surface;
  const right = anchor.up.clone().cross(anchor.normal).normalize();
  const { u, v, reached } = walk(surface, anchor, right, anchor.up, reach);
  const near = [];
  for (let t = 0; t < tris.length / 3; t++) {
    if (!reached(tris[t * 3]) || !reached(tris[t * 3 + 1]) || !reached(tris[t * 3 + 2])) continue;
    // تاخوردگی: دو جبهه از دو طرف عضو به هم رسیده‌اند
    if (stretchOf(surface, t, u, v).big > MAX_EDGE_STRETCH) continue;
    near.push(t);
  }
  // مسیرهایی که از دو طرف یک برجستگی رد شده‌اند کمی با هم اختلاف دارند و طرح پله می‌خورد؛
  // نرم‌کردن این پله‌ها را از بین می‌برد و کشش کارهای بزرگ را هم کم می‌کند
  if (near.length > 12) {
    const home = centre(surface, anchor, u, v);
    relax(surface, near, u, v);
    recentre(surface, anchor, u, v, near, home);
  }
  return { u, v, near, reach, anchor };
}

/** شعاعی از پوست که یک تتو به آن نیاز دارد */
export const reachFor = (width, height) => Math.hypot(width, height) * 0.5 * 1.12 + 0.01;

/**
 * تتوی تکی دور یک نقطه.
 * @param {import('./rest-surface.js').SkinSurface} surface
 * @param {SkinMap} map
 * @param {{width: number, height: number, rotation: number}} size متر و رادیان
 * @returns {{tiles: Map<string, {position: number[], uv: number[], bounds: number[]}>, stretch: number, covered: number, regions: Set<string>}}
 */
export function buildPatch(surface, { u, v, near }, { width, height, rotation }) {
  const { tris } = surface;
  const cos = Math.cos(rotation); const sin = Math.sin(rotation);
  const x = (i) => cos * u[i] + sin * v[i];
  const y = (i) => cos * v[i] - sin * u[i];
  const list = near.filter((t) => {
    const c = [tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2]];
    const px = c.map(x); const py = c.map(y);
    return Math.min(...px) < width / 2 && Math.max(...px) > -width / 2 && Math.min(...py) < height / 2 && Math.max(...py) > -height / 2;
  });
  const tiles = printable(surface, list, (t, k) => {
    const i = tris[t * 3 + k];
    return [0.5 + x(i) / width, 0.5 + y(i) / height];
  });
  let covered = 0;
  for (const t of list) covered += stretchOf(surface, t, u, v).area;
  return { tiles, stretch: meanStretch(surface, list, u, v), covered, regions: regionsOf(surface, list) };
}

/** ناحیه‌های بدن که وصله رویشان افتاده است */
function regionsOf(surface, list) {
  const out = new Set();
  for (const t of list) out.add(surface.parts[surface.part[t]].mesh.userData.region);
  return out;
}

// نرم‌کردن می‌تواند کل نقشه را کمی جابه‌جا یا بچرخاند؛ نقطه و جهت کلیک باید سر جای خود بمانند
function centre(surface, anchor, u, v) {
  const c = [0, 1, 2].map((k) => surface.tris[anchor.tri * 3 + k]);
  const at = (arr) => anchor.bary[0] * arr[c[0]] + anchor.bary[1] * arr[c[1]] + anchor.bary[2] * arr[c[2]];
  return { x: at(u), y: at(v), ex: u[c[1]] - u[c[0]], ey: v[c[1]] - v[c[0]] };
}

function recentre(surface, anchor, u, v, list, home) {
  const now = centre(surface, anchor, u, v);
  const angle = Math.atan2(home.ey, home.ex) - Math.atan2(now.ey, now.ex);
  const co = Math.cos(angle); const si = Math.sin(angle);
  const seen = new Set();
  for (const t of list) for (let k = 0; k < 3; k++) {
    const i = surface.tris[t * 3 + k];
    if (seen.has(i)) continue;
    seen.add(i);
    const x = u[i] - now.x; const y = v[i] - now.y;
    u[i] = home.x + co * x - si * y; v[i] = home.y + si * x + co * y;
  }
}

// ---------- بازوبند و آستین ----------

/** نزدیک‌ترین عضو (بازو یا پا) به لنگر، یا null اگر تتو روی تنه و سر است */
export function limbAt(surface, anchor) {
  const tile = surface.parts[surface.part[anchor.tri]].tile;
  let best = null;
  for (const limb of surface.limbs || []) {
    const { s, radius } = limbCoordinates(limb, anchor.point);
    const length = limbLength(limb);
    const near = tile === limb.tile || (!/^(arm|leg)[LR]$/.test(tile) && radius < 0.13);
    if (near && s > -0.02 && s < length * 1.02 && (!best || radius < best.radius)) best = { limb, s, radius };
  }
  return best;
}

const limbLength = ({ joints: [a, b, c] }) => a.distanceTo(b) + b.distanceTo(c);

/** طول در راستای محور (متر از شانه یا لگن)، فاصله از محور و نقطه‌ی پای عمود */
function limbCoordinates({ joints: [a, b, c] }, p) {
  const on = (from, to) => {
    const d = to.clone().sub(from); const l = d.length(); d.divideScalar(l);
    const t = p.clone().sub(from).dot(d);
    const foot = from.clone().addScaledVector(d, t);
    return { d, l, t, foot, radius: foot.distanceTo(p) };
  };
  const upper = on(a, b); const lower = on(b, c);
  // نزدیک آرنج یا زانو هر دو استخوان معتبرند؛ وزن نرم جلوی پله را می‌گیرد
  const w = THREE.MathUtils.smoothstep(lower.t + upper.t - upper.l, -0.05, 0.05);
  return {
    s: upper.t * (1 - w) + (upper.l + lower.t) * w,
    radius: upper.radius * (1 - w) + lower.radius * w,
    foot: upper.foot.lerp(lower.foot, w),
    axis: upper.d.lerp(lower.d, w).normalize(),
  };
}

const ANGLES = 48;
const SLICE = 0.01; // متر

/**
 * طرح دور عضو: محور عمودی طرح در طول عضو و محور افقی طول کمان دور آن است.
 * پهنای طرح طوری تنظیم می‌شود که تعداد صحیحی تکرار دقیقاً دور عضو جا شود؛ پس دو سر به هم می‌رسند.
 * درز روی سمت داخلی عضو است و rotation طرح را دور عضو می‌چرخاند.
 * @param {{mode: 'band'|'sleeve', size: number, aspect: number, rotation: number}} opts size: ارتفاع بازوبند یا پهنای یک تکرار آستین
 */
export function buildWrap(surface, anchor, { mode, size, aspect, rotation }) {
  const found = limbAt(surface, anchor);
  if (!found) return null;
  const { limb } = found;
  const { count, pos, tris, part, parts } = surface;
  const onLimb = new Uint8Array(count);
  const list = [];
  for (let t = 0; t < part.length; t++) {
    const { tile } = parts[part[t]];
    if (/^(arm|leg)[LR]$/.test(tile) ? tile !== limb.tile : /^(head|chest|back|hand[LR]|foot[LR])$/.test(tile)) continue;
    list.push(t);
    for (let k = 0; k < 3; k++) onLimb[tris[t * 3 + k]] = 1;
  }

  const s = new Float32Array(count); const angle = new Float32Array(count); const reach = new Float32Array(count);
  const slices = new Map(); // شماره‌ی برش → مجموع شعاع و تعداد در هر زاویه
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    if (!onLimb[i]) continue;
    const c = limbCoordinates(limb, p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
    if (c.radius > 0.16) { onLimb[i] = 0; continue; }
    // سمت داخلی: رو به خط وسط بدن
    const inner = new THREE.Vector3(-c.foot.x, 0, 0);
    inner.addScaledVector(c.axis, -inner.dot(c.axis)).normalize();
    // زاویه در جهتی زیاد می‌شود که از بیرون عضو به سمت راست طرح است؛ برعکسش طرح را آینه می‌کند
    const side = inner.clone().cross(c.axis);
    const r = p.clone().sub(c.foot);
    s[i] = c.s;
    reach[i] = c.radius;
    angle[i] = Math.atan2(r.dot(side), r.dot(inner)); // صفر = داخل
    if (angle[i] < 0) angle[i] += 2 * Math.PI;
    const key = Math.round(c.s / SLICE);
    if (!slices.has(key)) slices.set(key, { r: new Float32Array(ANGLES), n: new Uint16Array(ANGLES) });
    const slot = Math.floor(angle[i] / (2 * Math.PI) * ANGLES) % ANGLES;
    slices.get(key).r[slot] += c.radius; slices.get(key).n[slot]++;
  }

  // هر برش: طول کمان انباشته بر حسب زاویه، تا طرح روی مقطع غیردایره هم یکنواخت بنشیند
  const keys = [...slices.keys()].sort((a, b) => a - b);
  const rings = new Map();
  for (const key of keys) {
    const sum = new Float32Array(ANGLES); const n = new Float32Array(ANGLES);
    for (const d of [-1, 0, 1]) { // برش‌های همسایه جای زاویه‌های خالی را پر می‌کنند
      const slice = slices.get(key + d);
      if (slice) for (let a = 0; a < ANGLES; a++) { sum[a] += slice.r[a]; n[a] += slice.n[a]; }
    }
    const filled = [...n.keys()].filter((a) => n[a] > 0);
    if (filled.length < ANGLES / 3) continue;
    const radius = Float32Array.from({ length: ANGLES }, (_, a) => {
      if (n[a] > 0) return sum[a] / n[a];
      let back = 1; while (n[(a - back + ANGLES) % ANGLES] === 0) back++;
      let on = 1; while (n[(a + on) % ANGLES] === 0) on++;
      const lo = (a - back + ANGLES) % ANGLES; const hi = (a + on) % ANGLES;
      return (sum[lo] / n[lo] * on + sum[hi] / n[hi] * back) / (on + back);
    });
    const arc = new Float32Array(ANGLES + 1);
    for (let a = 0; a < ANGLES; a++) {
      const r0 = radius[a]; const r1 = radius[(a + 1) % ANGLES]; const step = 2 * Math.PI / ANGLES;
      arc[a + 1] = arc[a] + Math.hypot((r0 + r1) / 2 * step, r1 - r0);
    }
    rings.set(key, { arc, girth: arc[ANGLES], radius: Float32Array.from(radius).sort()[ANGLES >> 1] });
  }
  if (rings.size < 3) return null;
  const ringAt = (key) => { for (let d = 0; d < 400; d++) { if (rings.has(key - d)) return rings.get(key - d); if (rings.has(key + d)) return rings.get(key + d); } return null; };
  const around = (i) => {
    const x = s[i] / SLICE; const k = Math.floor(x); const f = x - k;
    const a = angle[i] / (2 * Math.PI) * ANGLES - 0.5; const a0 = Math.floor(a); const g = a - a0;
    const read = (ring) => { // زاویه‌ها مرکز خانه‌اند؛ آرایه در دو سر ادامه دارد
      const value = (q) => ring.arc[(q + ANGLES) % ANGLES] / ring.girth + Math.floor(q / ANGLES);
      return value(a0) + (value(a0 + 1) - value(a0)) * g;
    };
    return read(ringAt(k)) * (1 - f) + read(ringAt(k + 1)) * f;
  };

  const length = limbLength(limb);
  const top = mode === 'sleeve' ? 0.02 : THREE.MathUtils.clamp(found.s, size / 2 + 0.01, length - size / 2) - size / 2;
  const bottom = mode === 'sleeve' ? length * 0.985 : top + size;
  const height = bottom - top;
  const mid = ringAt(Math.round((top + bottom) / 2 / SLICE)).girth;
  const wanted = mode === 'sleeve' ? size : height * aspect;
  const nx = Math.max(1, Math.round(mid / wanted));
  const ny = mode === 'sleeve' ? Math.max(1, Math.round(height / (mid / nx / aspect))) : 1;

  const shift = rotation / (2 * Math.PI);
  const used = list.filter((t) => {
    const v = [0, 1, 2].map((k) => tris[t * 3 + k]);
    return v.every((i) => onLimb[i]) && Math.min(...v.map((i) => s[i])) < bottom && Math.max(...v.map((i) => s[i])) > top;
  });
  const cache = new Map();
  const uOf = (i) => { if (!cache.has(i)) cache.set(i, around(i)); return cache.get(i); };
  const tiles = printable(surface, used, (t, k) => {
    const v = [0, 1, 2].map((q) => tris[t * 3 + q]);
    const u = v.map(uOf);
    const high = Math.max(...u);
    // مثلثِ روی درز: گوشه‌ی کوچک‌تر یک دور کامل جلو می‌رود
    const x = high - u[k] > 0.5 ? u[k] + 1 : u[k];
    const i = v[k];
    // زیر بغل و کشاله، پوستِ دورتر از محور دیگر جزو عضو نیست: مختصات عمودی به‌تدریج از کادر بیرون می‌رود
    // تا طرح با لبه‌ای نرم تمام شود، نه با دندانه‌ی مثلث‌ها
    // (فقط نزدیک تنه؛ در آرنج و زانوی خم هم فاصله از محور زیاد می‌شود ولی آنجا هنوز خود عضو است)
    const nearTorso = 1 - THREE.MathUtils.smoothstep(s[i], 0.08, 0.13);
    const beyond = nearTorso * Math.max(0, reach[i] / (ringAt(Math.round(s[i] / SLICE)).radius * 1.22) - 1);
    return [x + shift, 1 - (s[i] - top) / height + beyond * 1.6];
  });
  return { tiles, repeat: [nx, ny], girth: mid, height, stretch: Math.abs(mid / nx / wanted - 1), regions: regionsOf(surface, used) };
}


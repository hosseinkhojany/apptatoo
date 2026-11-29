// دکال ژئودزیک: تتو باید روی پوست «پیچیده» شود، نه «تابانده».
//
// DecalGeometry استاندارد یک تصویر تخت است: UV هر رأس برابر مختصات آن در فضای
// پروژکتور تقسیم بر اندازه. روی سطح صاف (سینه، پشت) درست است، ولی روی عضو
// استوانه‌ای (ساق، بازو، مچ) طولِ کمان با وترِ تصویرشده فرق دارد؛ هرچه سطح به
// خط افقِ عضو نزدیک‌تر شود این اختلاف بیشتر می‌شود. نتیجه: طرح دایره‌ای به‌سمت
// لبه‌ها فشرده و بعد کشیده می‌شود.
//
// اینجا به‌جای تصویر، «نقشه‌ی نمایی گسسته» (Discrete Exponential Map, Schmidt 2006)
// ساخته می‌شود: از نقطه‌ی کلیک روی خود مش راه می‌رویم و برای هر رأس، فاصله‌ی
// ژئودزیک و دستگاه مختصات مماس را با انتقال موازی حساب می‌کنیم. چون واحدِ UV
// طول کمان روی پوست است، دایره دایره می‌ماند و عرض ۱۵ سانتی‌متری واقعاً ۱۵
// سانتی‌متر پوست را می‌پوشاند — هرچقدر هم که عضو خمیده باشد.
import * as THREE from 'three';

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const EDGES = [[0, 1], [1, 2], [2, 0]];
// روی سطح خمیده مسیر ژئودزیک همیشه کمی بلندتر از وتر است، پس کشش کوچک طبیعی است؛
// ۱.۶ برابر یعنی مثلث واقعاً تا خورده، نه اینکه روی انحنا نشسته
const MAX_EDGE_STRETCH = 1.6;
// مو در این مدل مش جدا نیست: پوست سر و مو یک پوسته‌ی پیوسته‌اند و تفاوتشان فقط در
// بافت پایه است (مو ~۲۷ روشنایی، پوست ~۱۸۰). پس تنها نشانه‌ی قابل اتکا، خودِ بافت است.
// نسبت به روشنایی نقطه‌ی کلیک سنجیده می‌شود تا روی پوست تیره هم درست کار کند.
const DARK_LUM_RATIO = 0.4;
// ۵۱۲ پیکسل برای تشخیص ناحیه‌ی مو کافی است و getImageData روی بافت ۴K را ارزان می‌کند
const MASK_SIZE = 512;
const surfaceCache = new WeakMap();
const luminanceCache = new WeakMap();

// نقشه‌ی روشناییِ کم‌حجمِ بافت پایه. اگر بافت نباشد یا canvas آلوده باشد null.
function textureLuminance(texture) {
  if (!texture || !texture.image) return null;
  if (luminanceCache.has(texture)) return luminanceCache.get(texture);
  let out = null;
  try {
    const img = texture.image;
    if (img.width && img.height) {
      const scale = Math.min(1, MASK_SIZE / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data;
      const lum = new Float32Array(w * h);
      for (let i = 0, j = 0; j < lum.length; i += 4, j++) {
        lum[j] = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      }
      // بافت glTF با flipY=false می‌آید: v=0 سطر بالای عکس است، نه پایین آن.
      // اگر این را نادیده بگیریم، نمونه‌ی هر UV از ناحیه‌ی قرینه‌اش خوانده می‌شود.
      out = { w, h, lum, flipY: texture.flipY !== false };
    }
  } catch {
    out = null; // بافت cross-origin — بدون ماسک ادامه می‌دهیم، نه اینکه قرارگیری بشکند
  }
  luminanceCache.set(texture, out);
  return out;
}

// ---------- آماده‌سازی سطح ----------

// رأس‌های هم‌مکان (جداشده به‌خاطر درز UV یا نرمال) باید یکی شوند، وگرنه راه‌رفتن
// روی سطح سرِ هر درز متوقف می‌شود و تتو تکه‌تکه در می‌آید.
function buildSurface(mesh) {
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  const nrmAttr = geo.attributes.normal;
  if (!posAttr || !nrmAttr) return null;

  // بافت پایه روی همان کانال UV نمونه‌برداری می‌شود که متریال استفاده می‌کند
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const baseMap = material && material.map;
  const mask = textureLuminance(baseMap);
  const uvAttr = mask
    ? (baseMap.channel === 1 && geo.attributes.uv1 ? geo.attributes.uv1 : geo.attributes.uv)
    : null;
  const vertexLum = uvAttr ? [] : null;

  const matrix = mesh.matrixWorld;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const weld = new Map();
  const remap = new Int32Array(posAttr.count);
  const px = [];
  const py = [];
  const pz = [];
  const nx = [];
  const ny = [];
  const nz = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(matrix);
    n.fromBufferAttribute(nrmAttr, i).applyNormalMatrix(normalMatrix);
    // ۰.۱ میلی‌متر: ریزتر از هر جزئیات پوست، درشت‌تر از خطای ممیز شناور
    const key = `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
    let id = weld.get(key);
    if (id === undefined) {
      id = px.length;
      weld.set(key, id);
      px.push(v.x); py.push(v.y); pz.push(v.z);
      nx.push(n.x); ny.push(n.y); nz.push(n.z);
      if (vertexLum) {
        // رئوسِ روی درزِ UV چند UV دارند؛ اولی برای تشخیص «مو یا پوست» کافی است
        const u = uvAttr.getX(i) - Math.floor(uvAttr.getX(i));
        const vv = uvAttr.getY(i) - Math.floor(uvAttr.getY(i));
        const mx = Math.min(mask.w - 1, Math.floor(u * mask.w));
        const row = mask.flipY ? 1 - vv : vv;
        const my = Math.min(mask.h - 1, Math.max(0, Math.floor(row * mask.h)));
        vertexLum.push(mask.lum[my * mask.w + mx]);
      }
    } else {
      nx[id] += n.x; ny[id] += n.y; nz[id] += n.z;
    }
    remap[i] = id;
  }

  const vertexCount = px.length;
  const pos = new Float32Array(vertexCount * 3);
  const nrm = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    pos[i * 3] = px[i]; pos[i * 3 + 1] = py[i]; pos[i * 3 + 2] = pz[i];
    const len = Math.hypot(nx[i], ny[i], nz[i]) || 1;
    nrm[i * 3] = nx[i] / len; nrm[i * 3 + 1] = ny[i] / len; nrm[i * 3 + 2] = nz[i] / len;
  }

  const index = geo.index;
  const triCount = index ? index.count / 3 : posAttr.count / 3;
  const tris = new Int32Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const orig = index ? index.getX(t * 3 + k) : t * 3 + k;
      tris[t * 3 + k] = remap[orig];
    }
  }

  const adjacency = [];
  for (let i = 0; i < vertexCount; i++) adjacency.push([]);
  const link = (a, b) => {
    if (a !== b && !adjacency[a].includes(b)) adjacency[a].push(b);
  };
  for (let t = 0; t < triCount; t++) {
    const a = tris[t * 3];
    const b = tris[t * 3 + 1];
    const c = tris[t * 3 + 2];
    link(a, b); link(b, a);
    link(b, c); link(c, b);
    link(c, a); link(a, c);
  }

  return {
    pos,
    nrm,
    tris,
    adjacency,
    vertexCount,
    vertexLum: vertexLum ? Float32Array.from(vertexLum) : null,
    matrixKey: matrix.elements.join(','),
  };
}

function getSurface(mesh) {
  const cached = surfaceCache.get(mesh.geometry);
  const matrixKey = mesh.matrixWorld.elements.join(',');
  if (cached && cached.matrixKey === matrixKey) return cached;
  const surface = buildSurface(mesh);
  if (surface) surfaceCache.set(mesh.geometry, surface);
  return surface;
}

// ---------- صف اولویت ----------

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

// ---------- برش چندضلعی در فضای UV ----------

// هر رأس: [x, y, z, nx, ny, nz, u, v]
function clipPolygon(poly, axis, sign, limit) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = sign * a[6 + axis] - limit;
    const db = sign * b[6 + axis] - limit;
    const aIn = da <= 0;
    const bIn = db <= 0;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const s = da / (da - db);
      const m = new Array(8);
      for (let k = 0; k < 8; k++) m[k] = a[k] + s * (b[k] - a[k]);
      out.push(m);
    }
  }
  return out;
}

/**
 * هندسه‌ی دکالی که UV آن طول کمان روی سطح است، نه تصویر تخت.
 * خروجی در مختصات جهانی است (مثل DecalGeometry).
 * اگر ناحیه‌ی مناسبی پیدا نشود `null` برمی‌گرداند تا فراخوان به روش تخت برگردد.
 */
export function buildWrapDecalGeometry(mesh, position, normal, rotation, size) {
  const surface = getSurface(mesh);
  if (!surface) return null;
  const { pos, nrm, tris, adjacency, vertexCount } = surface;

  const halfW = size.x / 2;
  const halfH = size.y / 2;
  // کمی بیشتر از قطر کادر راه می‌رویم تا مثلث‌های لبه هم برای برش موجود باشند
  const reach = Math.hypot(halfW, halfH) * 1.25;

  // نزدیک‌ترین رأس به نقطه‌ی کلیک، مبدأ راه‌رفتن
  let seed = -1;
  let seedDist = Infinity;
  for (let i = 0; i < vertexCount; i++) {
    const dx = pos[i * 3] - position.x;
    const dy = pos[i * 3 + 1] - position.y;
    const dz = pos[i * 3 + 2] - position.z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < seedDist) { seedDist = d; seed = i; }
  }
  if (seed < 0) return null;

  // ناحیه‌های خیلی تیره‌تر از نقطه‌ی کلیک (مو، ابرو، ریش) سطحِ تتو نیستند و باید
  // جلوی راه‌رفتن را بگیرند، نه اینکه فقط از تصویر حذف شوند: وگرنه طرح از روی مو
  // می‌پرد و آن‌طرف ادامه پیدا می‌کند. اگر کاربر عمداً روی خودِ ناحیه‌ی تیره کلیک
  // کرده باشد، مرجع هم تیره است و عملاً چیزی مسدود نمی‌شود.
  const vertexLum = surface.vertexLum;
  const darkLimit = vertexLum ? vertexLum[seed] * DARK_LUM_RATIO : -1;
  const isDark = (v) => vertexLum !== null && vertexLum[v] < darkLimit;

  // دستگاه مماس در نقطه‌ی کلیک — دقیقاً همان قرارداد چرخشِ DecalGeometry:
  // ابتدا +Z روی نرمال، بعد چرخش اسلایدر حول همان محور
  const n0 = normal.clone().normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, n0)
    .multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, rotation));
  const T0 = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const B0 = new THREE.Vector3(0, 1, 0).applyQuaternion(q);

  const dist = new Map();
  const uvU = new Map();
  const uvV = new Map();
  const frames = new Map(); // vertex → [Tx,Ty,Tz, Bx,By,Bz]
  const heap = new MinHeap();

  const edge = new THREE.Vector3();
  const flat = new THREE.Vector3();
  const nP = new THREE.Vector3();
  const nQ = new THREE.Vector3();
  const tP = new THREE.Vector3();
  const bP = new THREE.Vector3();
  const rot = new THREE.Quaternion();

  // بذر: خود رأسِ نزدیک و حلقه‌ی اولش. اینجا آن‌قدر نزدیکیم که تصویر تخت
  // روی صفحه‌ی مماسِ نقطه‌ی کلیک با خطای ناچیز درست است.
  const seedRing = [seed, ...adjacency[seed]];
  for (const w of seedRing) {
    if (isDark(w)) continue;
    edge.set(pos[w * 3] - position.x, pos[w * 3 + 1] - position.y, pos[w * 3 + 2] - position.z);
    const len = edge.length();
    flat.copy(edge).addScaledVector(n0, -edge.dot(n0));
    const flatLen = flat.length();
    if (flatLen > 1e-9) flat.multiplyScalar(len / flatLen);
    dist.set(w, len);
    uvU.set(w, flat.dot(T0));
    uvV.set(w, flat.dot(B0));
    nQ.set(nrm[w * 3], nrm[w * 3 + 1], nrm[w * 3 + 2]);
    rot.setFromUnitVectors(n0, nQ);
    tP.copy(T0).applyQuaternion(rot);
    bP.copy(B0).applyQuaternion(rot);
    frames.set(w, [tP.x, tP.y, tP.z, bP.x, bP.y, bP.z]);
    heap.push(len, w);
  }

  // انتشار ژئودزیک: هر یال روی صفحه‌ی مماسِ رأس مبدأ تخت می‌شود ولی طولش حفظ
  // می‌شود (اصل کار: در UV واحدِ ما طول واقعی پوست است). دستگاه مماس با کوتاه‌ترین
  // چرخشِ نرمالِ مبدأ به نرمالِ مقصد منتقل می‌شود — انتقال موازی گسسته.
  while (heap.size > 0) {
    const p = heap.pop();
    const dP = dist.get(p);
    if (dP > reach) continue;
    const f = frames.get(p);
    nP.set(nrm[p * 3], nrm[p * 3 + 1], nrm[p * 3 + 2]);
    tP.set(f[0], f[1], f[2]);
    bP.set(f[3], f[4], f[5]);
    const uP = uvU.get(p);
    const vP = uvV.get(p);

    for (const w of adjacency[p]) {
      if (isDark(w)) continue;
      edge.set(
        pos[w * 3] - pos[p * 3],
        pos[w * 3 + 1] - pos[p * 3 + 1],
        pos[w * 3 + 2] - pos[p * 3 + 2],
      );
      const len = edge.length();
      const nd = dP + len;
      const known = dist.get(w);
      if (known !== undefined && known <= nd) continue;

      flat.copy(edge).addScaledVector(nP, -edge.dot(nP));
      const flatLen = flat.length();
      if (flatLen < 1e-9) continue;
      flat.multiplyScalar(len / flatLen);

      dist.set(w, nd);
      uvU.set(w, uP + flat.dot(tP));
      uvV.set(w, vP + flat.dot(bP));
      nQ.set(nrm[w * 3], nrm[w * 3 + 1], nrm[w * 3 + 2]);
      rot.setFromUnitVectors(nP, nQ);
      const tw = tP.clone().applyQuaternion(rot);
      const bw = bP.clone().applyQuaternion(rot);
      frames.set(w, [tw.x, tw.y, tw.z, bw.x, bw.y, bw.z]);
      heap.push(nd, w);
    }
  }

  // مثلث‌ها را در فضای UV به کادر تتو می‌بریم
  const vertices = [];
  const normals = [];
  const uvs = [];
  const poly = new Array(3);

  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t];
    const b = tris[t + 1];
    const c = tris[t + 2];
    if (!uvU.has(a) || !uvU.has(b) || !uvU.has(c)) continue;

    // درزِ تاخوردگی: جایی که دو جبهه‌ی انتشار (مثلاً از دو طرف بازو) به هم می‌رسند،
    // دو رأسِ همسایه UVهای بی‌ربط می‌گیرند و مثلث روی خودش تا می‌خورد. چنین مثلثی
    // یالی دارد که طولش در UV چند برابر طول واقعی است — همان را کنار می‌گذاریم.
    let folded = false;
    for (const [i, j] of EDGES) {
      const a1 = tris[t + i];
      const b1 = tris[t + j];
      const du = uvU.get(a1) - uvU.get(b1);
      const dv = uvV.get(a1) - uvV.get(b1);
      const uvLen = Math.hypot(du, dv);
      const worldLen = Math.hypot(
        pos[a1 * 3] - pos[b1 * 3],
        pos[a1 * 3 + 1] - pos[b1 * 3 + 1],
        pos[a1 * 3 + 2] - pos[b1 * 3 + 2],
      );
      if (worldLen > 1e-9 && uvLen > worldLen * MAX_EDGE_STRETCH) { folded = true; break; }
    }
    if (folded) continue;

    let inside = 0;
    for (let k = 0; k < 3; k++) {
      const vi = tris[t + k];
      const u = uvU.get(vi);
      const v = uvV.get(vi);
      poly[k] = [
        pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2],
        nrm[vi * 3], nrm[vi * 3 + 1], nrm[vi * 3 + 2],
        u, v,
      ];
      if (Math.abs(u) <= halfW && Math.abs(v) <= halfH) inside++;
    }
    if (inside === 0) {
      // مثلث ممکن است کادر را قطع کند بدون اینکه رأسی داخل داشته باشد؛
      // اگر کاملاً یک‌طرفِ یکی از مرزهاست، ارزان رد می‌شود
      const us = [poly[0][6], poly[1][6], poly[2][6]];
      const vs = [poly[0][7], poly[1][7], poly[2][7]];
      if (Math.min(...us) > halfW || Math.max(...us) < -halfW) continue;
      if (Math.min(...vs) > halfH || Math.max(...vs) < -halfH) continue;
    }

    let clipped = poly.slice();
    clipped = clipPolygon(clipped, 0, 1, halfW);
    if (clipped.length < 3) continue;
    clipped = clipPolygon(clipped, 0, -1, halfW);
    if (clipped.length < 3) continue;
    clipped = clipPolygon(clipped, 1, 1, halfH);
    if (clipped.length < 3) continue;
    clipped = clipPolygon(clipped, 1, -1, halfH);
    if (clipped.length < 3) continue;

    for (let i = 1; i < clipped.length - 1; i++) {
      for (const vert of [clipped[0], clipped[i], clipped[i + 1]]) {
        vertices.push(vert[0], vert[1], vert[2]);
        normals.push(vert[3], vert[4], vert[5]);
        uvs.push(0.5 + vert[6] / size.x, 0.5 + vert[7] / size.y);
      }
    }
  }

  if (vertices.length === 0) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

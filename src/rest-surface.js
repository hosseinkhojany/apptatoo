// سطح یکپارچه‌ی پوست در پوز مرجع.
//
// مدل برای نمایش به چند مش تقسیم شده (ناحیه، کاشی جوهر، درز UV)، ولی تتو باید بدون توجه به این
// مرزها روی پوست راه برود. اینجا همه‌ی مش‌های پوست یک‌بار به هم جوش داده می‌شوند و کل محاسبه‌ی تتو
// روی یک پوز ثابت انجام می‌شود؛ پس تتو به انیمیشن وابسته نیست و با هر قراردادن، هندسه‌ای کپی نمی‌شود.
//
// پوز مرجع «ایستاده با دست‌های آویزان» است (settleSurface)، همان حالتی که تتوکار شابلون را می‌چسباند.
// اگر طرح روی پوز ساخت مدل (دست‌های باز) چیده شود، با پایین‌آمدن دست‌ها روی بازو و سینه کج می‌شود.
import * as THREE from 'three';

/**
 * @typedef {object} SkinSurface
 * @property {number} count تعداد رأس‌های جوش‌خورده
 * @property {Float32Array} pos موقعیت رأس‌ها به متر، در پوز مرجع
 * @property {Float32Array} nrm نرمال رأس‌ها
 * @property {Int32Array} tris سه رأس جوش‌خورده به ازای هر مثلث
 * @property {Int32Array} corners سه رأس اصلی هر مثلث (برای خواندن UV)
 * @property {Uint16Array} part شماره‌ی مش هر مثلث در parts
 * @property {{mesh: THREE.Mesh, tile: string, skinUv: THREE.BufferAttribute, inkUv: THREE.BufferAttribute}[]} parts
 * @property {Int32Array} adjStart شروع همسایه‌های هر رأس در adj
 * @property {Int32Array} adj
 */

/** UV جوهر: کانال دوم اگر مدل آن را داشته باشد (بدن‌های داروینا)، وگرنه همان UV پوست */
export function inkUvOf(mesh) {
  const g = mesh.geometry.attributes;
  return mesh.userData.inkTile && g.uv1 ? g.uv1 : g.uv;
}

/**
 * @param {THREE.Mesh[]} meshes مش‌های پوست
 * @returns {SkinSurface}
 */
export function buildSkinSurface(meshes) {
  const parts = [];
  const weld = new Map();
  const px = [];
  const normals = [];
  const tris = [];
  const corners = [];
  const part = [];
  const remaps = new Map(); // هر attribute موقعیت فقط یک‌بار جوش می‌خورد؛ مش‌های هم‌خانواده آن را شریک‌اند

  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const inkUv = inkUvOf(mesh);
    if (!pos || !nrm || !inkUv) continue;
    const scale = restScale(mesh);
    let remap = remaps.get(pos);
    if (!remap) {
      remap = new Int32Array(pos.count).fill(-1);
      remaps.set(pos, remap);
    }
    const index = geo.index;
    const count = index ? index.count : pos.count;
    const partId = parts.length;
    parts.push({ mesh, tile: mesh.userData.inkTile || mesh.material.name || 'skin', skinUv: geo.attributes.uv, inkUv });
    for (let i = 0; i < count; i++) {
      const v = index ? index.getX(i) : i;
      if (remap[v] < 0) {
        const x = pos.getX(v) * scale;
        const y = pos.getY(v) * scale;
        const z = pos.getZ(v) * scale;
        // ۰.۰۵ میلی‌متر: ریزتر از هر جزئیات پوست، درشت‌تر از خطای ممیز شناور
        const key = Math.round(x * 2e4) + ',' + Math.round(y * 2e4) + ',' + Math.round(z * 2e4);
        let id = weld.get(key);
        if (id === undefined) {
          id = px.length / 3;
          weld.set(key, id);
          px.push(x, y, z);
          normals.push(0, 0, 0);
        }
        normals[id * 3] += nrm.getX(v);
        normals[id * 3 + 1] += nrm.getY(v);
        normals[id * 3 + 2] += nrm.getZ(v);
        remap[v] = id;
      }
      tris.push(remap[v]);
      corners.push(v);
      if (i % 3 === 2) part.push(partId);
    }
  }

  const count = px.length / 3;
  const nrm = new Float32Array(normals);
  for (let i = 0; i < count; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l;
  }
  const triArray = Int32Array.from(tris);
  const { adjStart, adj } = buildAdjacency(count, triArray);
  return {
    count, pos: new Float32Array(px), nrm, tris: triArray, corners: Int32Array.from(corners),
    part: Uint16Array.from(part), parts, adjStart, adj,
  };
}

/** پوز فعلی بدن را پوز مرجع می‌کند. بعد از نشاندن بدن در حالت ایستاده یک‌بار صدا زده می‌شود. */
export function settleSurface(surface, posed) {
  const { count, tris } = surface;
  const nrm = new Float32Array(count * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    const ux = posed[b] - posed[a]; const uy = posed[b + 1] - posed[a + 1]; const uz = posed[b + 2] - posed[a + 2];
    const vx = posed[c] - posed[a]; const vy = posed[c + 1] - posed[a + 1]; const vz = posed[c + 2] - posed[a + 2];
    const x = uy * vz - uz * vy; const y = uz * vx - ux * vz; const z = ux * vy - uy * vx;
    for (const i of [a, b, c]) { nrm[i] += x; nrm[i + 1] += y; nrm[i + 2] += z; }
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l;
  }
  surface.pos = posed;
  surface.nrm = nrm;
}

function buildAdjacency(count, tris) {
  const sets = Array.from({ length: count }, () => []);
  const link = (a, b) => { if (a !== b && !sets[a].includes(b)) sets[a].push(b); };
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]; const b = tris[t + 1]; const c = tris[t + 2];
    link(a, b); link(b, a); link(b, c); link(c, b); link(c, a); link(a, c);
  }
  const adjStart = new Int32Array(count + 1);
  for (let i = 0; i < count; i++) adjStart[i + 1] = adjStart[i] + sets[i].length;
  const adj = new Int32Array(adjStart[count]);
  for (let i = 0; i < count; i++) adj.set(sets[i], adjStart[i]);
  return { adjStart, adj };
}

// نسبت «متر بر واحد هندسه» در پوز پایه. ماتریس گره‌ی مش اسکین‌شده روی نتیجه اثر ندارد، پس طول چند یال
// بعد از اسکین با طول خام همان یال‌ها مقایسه می‌شود (بدن داروینا: ۱، مدل‌های Mixamo سانتی‌متری: حدود ۰.۰۱).
function restScale(mesh) {
  if (!mesh.isSkinnedMesh) {
    mesh.updateWorldMatrix(true, false);
    return new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x;
  }
  const { index, attributes: { position } } = mesh.geometry;
  mesh.updateWorldMatrix(true, false);
  const a = new THREE.Vector3(); const b = new THREE.Vector3();
  const ratios = [];
  const total = index ? index.count : position.count;
  const step = Math.max(3, Math.floor(total / 90) * 3);
  for (let i = 0; i + 1 < total; i += step) {
    const i0 = index ? index.getX(i) : i; const i1 = index ? index.getX(i + 1) : i + 1;
    const raw = a.fromBufferAttribute(position, i0).distanceTo(b.fromBufferAttribute(position, i1));
    if (raw < 1e-9) continue;
    mesh.getVertexPosition(i0, a); mesh.getVertexPosition(i1, b);
    ratios.push(a.applyMatrix4(mesh.matrixWorld).distanceTo(b.applyMatrix4(mesh.matrixWorld)) / raw);
  }
  ratios.sort((p, q) => p - q);
  return ratios[ratios.length >> 1] || 1;
}

// ---------- برخورد پرتو با بدنِ متحرک ----------

/**
 * موقعیت جهانی رأس‌ها در پوز فعلی. فقط هنگام ضربه‌ی کاربر صدا زده می‌شود.
 * فراخوان باید پیش از آن matrixWorld ریشه‌ی مدل را به‌روز کرده باشد.
 * @param {SkinSurface} surface
 */
export function poseSurface(surface) {
  const out = new Float32Array(surface.count * 3);
  const done = new Uint8Array(surface.count);
  const v = new THREE.Vector3();
  let current = -1;
  let mesh = null;
  for (let t = 0; t < surface.part.length; t++) {
    if (surface.part[t] !== current) {
      current = surface.part[t];
      mesh = surface.parts[current].mesh;
    }
    for (let k = t * 3; k < t * 3 + 3; k++) {
      const id = surface.tris[k];
      if (done[id]) continue;
      done[id] = 1;
      mesh.getVertexPosition(surface.corners[k], v).applyMatrix4(mesh.matrixWorld);
      out[id * 3] = v.x; out[id * 3 + 1] = v.y; out[id * 3 + 2] = v.z;
    }
  }
  return out;
}

/**
 * نزدیک‌ترین برخورد پرتو با روی بیرونی پوست.
 * @returns {{tri: number, bary: number[], point: THREE.Vector3, normal: THREE.Vector3, distance: number} | null}
 */
export function raycastSurface(surface, posed, origin, direction) {
  const { tris } = surface;
  const [ox, oy, oz] = origin.toArray();
  const [dx, dy, dz] = direction.toArray();
  let best = null;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3; const b = tris[t + 1] * 3; const c = tris[t + 2] * 3;
    const e1x = posed[b] - posed[a]; const e1y = posed[b + 1] - posed[a + 1]; const e1z = posed[b + 2] - posed[a + 2];
    const e2x = posed[c] - posed[a]; const e2y = posed[c + 1] - posed[a + 1]; const e2z = posed[c + 2] - posed[a + 2];
    const hx = dy * e2z - dz * e2y; const hy = dz * e2x - dx * e2z; const hz = dx * e2y - dy * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (det <= 1e-14) continue; // پشت مثلث به پرتو است
    const sx = ox - posed[a]; const sy = oy - posed[a + 1]; const sz = oz - posed[a + 2];
    const u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y; const qy = sz * e1x - sx * e1z; const qz = sx * e1y - sy * e1x;
    const w = (dx * qx + dy * qy + dz * qz) / det;
    if (w < 0 || u + w > 1) continue;
    const distance = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (distance > 1e-5 && (!best || distance < best.distance)) best = { tri: t / 3, bary: [1 - u - w, u, w], distance };
  }
  if (!best) return null;
  const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(posed, tris[best.tri * 3 + k] * 3));
  best.normal = b.sub(a).cross(c.sub(a)).normalize();
  best.point = origin.clone().addScaledVector(direction, best.distance);
  return best;
}

// ---------- لنگر تتو ----------

/**
 * جای تتو روی پوست: نقطه، نرمال و جهت «بالا»ی طرح، همه در پوز مرجع.
 * @typedef {{tri: number, bary: number[], point: THREE.Vector3, normal: THREE.Vector3, up: THREE.Vector3}} Anchor
 */

/** جهتی که کاربر در پوز فعلی «بالا» می‌بیند، از راه خود مثلث به پوز مرجع برده می‌شود */
export function anchorFromHit(surface, posed, hit, worldUp) {
  const at = (arr, k) => new THREE.Vector3().fromArray(arr, surface.tris[hit.tri * 3 + k] * 3);
  const p = [0, 1, 2].map((k) => at(posed, k));
  const r = [0, 1, 2].map((k) => at(surface.pos, k));
  const e1 = p[1].clone().sub(p[0]); const e2 = p[2].clone().sub(p[0]);
  const up = worldUp.clone().addScaledVector(hit.normal, -worldUp.dot(hit.normal));
  const g11 = e1.dot(e1); const g12 = e1.dot(e2); const g22 = e2.dot(e2);
  const det = g11 * g22 - g12 * g12 || 1e-12;
  const b1 = up.dot(e1); const b2 = up.dot(e2);
  const s = (b1 * g22 - b2 * g12) / det; const q = (b2 * g11 - b1 * g12) / det;
  return makeAnchor(surface, hit.tri, hit.bary,
    r[1].clone().sub(r[0]).multiplyScalar(s).add(r[2].clone().sub(r[0]).multiplyScalar(q)));
}

function makeAnchor(surface, tri, bary, up) {
  const r = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(surface.pos, surface.tris[tri * 3 + k] * 3));
  const point = new THREE.Vector3();
  r.forEach((v, k) => point.addScaledVector(v, bary[k]));
  const normal = r[1].clone().sub(r[0]).cross(r[2].clone().sub(r[0])).normalize();
  up.addScaledVector(normal, -up.dot(normal));
  if (up.lengthSq() < 1e-14) up.copy(r[1]).sub(r[0]);
  return { tri, bary: bary.slice(), point, normal, up: up.normalize() };
}

/**
 * لنگر به‌صورت مختصات بافت پوست: نقطه و جهت بالا، هر دو در UV پوست. بدن مرد و زن UV یکسان دارند،
 * پس همین داده روی هر دو همان نقطه‌ی بدن را نشان می‌دهد.
 */
export function anchorToUv(surface, anchor) {
  const { uv, du, dv } = uvFrame(surface, anchor.tri);
  const c = [0, 1].map((i) => anchor.bary[0] * uv[0][i] + anchor.bary[1] * uv[1][i] + anchor.bary[2] * uv[2][i]);
  // کوچک‌ترین مربعات: up = a·du + b·dv
  const g11 = du.dot(du); const g12 = du.dot(dv); const g22 = dv.dot(dv);
  const det = g11 * g22 - g12 * g12 || 1e-20;
  const b1 = anchor.up.dot(du); const b2 = anchor.up.dot(dv);
  const a = (b1 * g22 - b2 * g12) / det; const b = (b2 * g11 - b1 * g12) / det;
  const l = Math.hypot(a, b) || 1;
  return { uv: c, up: [a / l, b / l] };
}

export function anchorFromUv(surface, { uv: [u, v], up: [a, b] }) {
  let near = null;
  for (let t = 0; t < surface.part.length; t++) {
    const { skinUv } = surface.parts[surface.part[t]];
    const c = [0, 1, 2].map((k) => surface.corners[t * 3 + k]);
    const x = c.map((i) => skinUv.getX(i)); const y = c.map((i) => skinUv.getY(i));
    const det = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (Math.abs(det) < 1e-14) continue;
    const w1 = ((u - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (v - y[0])) / det;
    const w2 = ((x[1] - x[0]) * (v - y[0]) - (u - x[0]) * (y[1] - y[0])) / det;
    const bary = [1 - w1 - w2, w1, w2];
    const miss = -Math.min(0, ...bary);
    if (miss === 0) { near = { t, bary, miss }; break; }
    // اگر نقطه روی این بدن زیر لباس باشد، نزدیک‌ترین مثلث در بافت جای آن را می‌گیرد
    const far = miss * Math.sqrt(Math.abs(det));
    if (!near || far < near.miss) near = { t, bary: bary.map((w) => Math.max(0, w)), miss: far };
  }
  if (!near || near.miss > 0.02) return null;
  const sum = near.bary[0] + near.bary[1] + near.bary[2];
  const { du, dv } = uvFrame(surface, near.t);
  return makeAnchor(surface, near.t, near.bary.map((w) => w / sum), du.multiplyScalar(a).add(dv.multiplyScalar(b)));
}

function uvFrame(surface, tri) {
  const { skinUv } = surface.parts[surface.part[tri]];
  const c = [0, 1, 2].map((k) => surface.corners[tri * 3 + k]);
  const uv = c.map((i) => [skinUv.getX(i), skinUv.getY(i)]);
  const p = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(surface.pos, surface.tris[tri * 3 + k] * 3));
  const e1 = p[1].clone().sub(p[0]); const e2 = p[2].clone().sub(p[0]);
  const a = uv[1][0] - uv[0][0]; const b = uv[1][1] - uv[0][1]; const c2 = uv[2][0] - uv[0][0]; const d = uv[2][1] - uv[0][1];
  const det = a * d - c2 * b || 1e-20;
  return {
    uv,
    du: e1.clone().multiplyScalar(d / det).addScaledVector(e2, -b / det),
    dv: e1.clone().multiplyScalar(-c2 / det).addScaledVector(e2, a / det),
  };
}

// ---------- نواحی تیره (مو، ابرو) ----------

/**
 * روشنایی بافت پوست در هر رأس، یا null اگر بافت خوانا نباشد. موی کوتاه و ابرو در خود بافت پوست نقاشی شده‌اند
 * و تنها نشانه‌ی قابل اتکا برای «اینجا پوست نیست» همین است.
 */
export function vertexLuminance(surface) {
  if (surface.lum !== undefined) return surface.lum;
  const maps = new Map();
  const lum = new Float32Array(surface.count).fill(-1);
  for (let t = 0; t < surface.part.length; t++) {
    const { mesh, skinUv } = surface.parts[surface.part[t]];
    const { map } = mesh.material;
    if (!maps.has(map)) maps.set(map, luminanceGrid(map));
    const grid = maps.get(map);
    if (!grid) { surface.lum = null; return null; }
    for (let k = t * 3; k < t * 3 + 3; k++) {
      const id = surface.tris[k];
      if (lum[id] >= 0) continue;
      const u = skinUv.getX(surface.corners[k]); const v = skinUv.getY(surface.corners[k]);
      const x = Math.min(grid.w - 1, Math.floor((u - Math.floor(u)) * grid.w));
      const row = grid.flipY ? 1 - (v - Math.floor(v)) : v - Math.floor(v);
      const y = Math.min(grid.h - 1, Math.max(0, Math.floor(row * grid.h)));
      lum[id] = grid.lum[y * grid.w + x];
    }
  }
  surface.lum = lum;
  return lum;
}

function luminanceGrid(texture) {
  const img = texture && texture.image;
  if (!img || !img.width || typeof document === 'undefined') return null;
  try {
    const scale = Math.min(1, 512 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale)); const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const lum = new Float32Array(w * h);
    for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
    // بافت glTF با flipY=false می‌آید: v=0 سطر بالای عکس است
    return { w, h, lum, flipY: texture.flipY !== false };
  } catch {
    return null; // بافت cross-origin؛ بدون این نشانه ادامه می‌دهیم
  }
}

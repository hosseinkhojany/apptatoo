/**
 * body-focus.js
 * تمرکز روی یک ناحیه‌ی بدن: آن ناحیه کاملاً واضح می‌ماند و بقیه‌ی بدن محو (~۱۲٪) می‌شود.
 *
 * چرا مش‌ها را می‌شکنیم؟
 * در این مدل کل پوست بدن یک SkinnedMesh است و لباس هم یک مش دیگر. اگر در سطح «مش»
 * گوست کنیم، کلیک روی بازو کل بدن را واضح نگه می‌دارد. پس هر مش را بر اساس
 * استخوان غالبِ هر رأس به زیرمش‌های ناحیه‌ای می‌شکنیم: داده‌ی رأس کپی نمی‌شود و
 * فقط آرایه‌ی ایندکس برای هر ناحیه ساخته می‌شود (حافظه‌ی ناچیز).
 */
import * as THREE from 'three';

// میزان دیده‌شدن بقیه‌ی بدن هنگام تمرکز. هر چه کمتر، بقیه نامحسوس‌تر.
const GHOST_OPACITY = 0.05;
// در نزدیکی مرکز ناحیه‌ی تمرکز، شبح قدری نمایان‌تر می‌شود تا به‌جای خطِ تیزِ مرزِ
// برشِ هندسی، محو شدن گرادیانی نرم دیده شود.
const GHOST_EDGE_OPACITY = 0.35;
// توان افت گرادیان شبح: بزرگ‌تر = افت سریع‌تر از مرکز، کوچک‌تر = محویِ پهن‌تر
const GHOST_FADE_POW = 1.5;

// ریشه‌ی مدل برای به‌روزرسانی matrixWorld هنگام محاسبه‌ی گرادیان
let rootNode = null;

/** استخوان → ناحیه. ترتیب مهم است (ForeArm قبل از Arm، UpLeg قبل از Leg). */
const BONE_REGION_RULES = [
  [/ForeArm/i, 'forearm'],
  [/Hand/i, 'hand'],
  [/Shoulder|Arm/i, 'arm'],
  [/HeadTop|Head|Neck/i, 'head'],
  [/UpLeg/i, 'thigh'],
  [/Foot|Toe/i, 'none'],
  [/Leg/i, 'calf'],
  [/Spine|Hips|Pelvis/i, 'chest'],
];

// ناحیه‌ی «هیچ‌کدام»: همیشه محو می‌شود (کفش و انگشتان پا)
const NO_REGION = 'none';

function regionOfBoneName(name) {
  if (!name) return NO_REGION;
  for (const [re, region] of BONE_REGION_RULES) {
    if (re.test(name)) return region;
  }
  return NO_REGION;
}

// ---------------------------------------------------------------------------
// وضعیت داخلی
// ---------------------------------------------------------------------------
const originals = new Map(); // uuid → { mat, isGhost }
const regionMeshes = [];     // ریشه‌های ناحیه‌ای ساخته‌شده
let currentFocus = null;
let prepared = false;

// ---------------------------------------------------------------------------
// شکستن مش‌ها به نواحی
// ---------------------------------------------------------------------------

/**
 * هر SkinnedMesh را به زیرمش‌های ناحیه‌ای می‌شکند.
 * @returns {number} تعداد زیرمش‌های ساخته‌شده
 */
export function prepareRegionMeshes(root) {
  if (prepared) return regionMeshes.length;
  rootNode = root;

  const sourceMeshes = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh && o.geometry && o.geometry.attributes.skinIndex) sourceMeshes.push(o);
  });

  let created = 0;

  for (const src of sourceMeshes) {
    const geo = src.geometry;
    const index = geo.index;
    if (!index) continue;

    const skinIndex = geo.attributes.skinIndex;
    const skinWeight = geo.attributes.skinWeight;
    if (!skinIndex || !skinWeight) continue;

    const bones = src.skeleton.bones;
    const nVerts = geo.attributes.position.count;

    // نقشه‌ی نرم‌شدن شبح (`focusFade`): مقدار ۱ یعنی شبحِ نمایانِ نزدیکِ مرکزِ تمرکز،
    // ۰ یعنی کاملاً محو. همه‌ی زیرمش‌های همین مش به‌صورت مشترک به این attribute نگاه
    // می‌کنند و با هر تمرکز جدید به‌روزرسانی می‌شود.
    if (!geo.attributes.focusFade) {
      const fade = new THREE.BufferAttribute(new Float32Array(nVerts), 1);
      fade.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < nVerts; i++) fade.setX(i, 1);
      geo.setAttribute('focusFade', fade);
    }

    // ناحیه‌ی هر رأس بر اساس استخوان غالب
    const vertRegion = new Array(nVerts);
    for (let v = 0; v < nVerts; v++) {
      let bestK = 0;
      let bestW = -1;
      for (let k = 0; k < 4; k++) {
        const w = skinWeight.getComponent(v, k);
        if (w > bestW) { bestW = w; bestK = k; }
      }
      const boneIdx = skinIndex.getComponent(v, bestK);
      vertRegion[v] = regionOfBoneName(bones[boneIdx] && bones[boneIdx].name);
    }

    // دسته‌بندی مثلث‌ها بر اساس رأی اکثریت سه رأس
    const groups = new Map(); // region → number[]
    const triCount = index.count / 3;
    for (let t = 0; t < triCount; t++) {
      const a = index.getX(t * 3);
      const b = index.getX(t * 3 + 1);
      const c = index.getX(t * 3 + 2);
      const votes = [vertRegion[a], vertRegion[b], vertRegion[c]];
      // رای اکثریت؛ در تساوی، رأس a
      const region = votes[0] === votes[1] || votes[0] === votes[2] ? votes[0]
        : (votes[1] === votes[2] ? votes[1] : votes[0]);
      if (!groups.has(region)) groups.set(region, []);
      groups.get(region).push(a, b, c);
    }

    if (groups.size <= 1) {
      // کل مش یک ناحیه است (مثلاً سر یا کفش) — همان‌جا نگهش می‌داریم
      src.userData.region = groups.size === 1 ? [...groups.keys()][0] : NO_REGION;
      regionMeshes.push(src);
      continue;
    }

    const parent = src.parent;
    if (!parent) continue;

    for (const [region, idxList] of groups) {
      const sub = new THREE.BufferGeometry();
      for (const name of Object.keys(geo.attributes)) {
        sub.setAttribute(name, geo.attributes[name]); // اشتراک داده، بدون کپی
      }
      sub.setIndex(new THREE.BufferAttribute(new Uint32Array(idxList), 1));
      sub.boundingBox = geo.boundingBox;
      sub.boundingSphere = geo.boundingSphere;

      const mesh = new THREE.SkinnedMesh(sub, src.material);
      // نام اصلی حفظ می‌شود: skin.js بر اساس نام مش، پوست/لباس را تشخیص می‌دهد
      // و افزودن پسوند ناحیه («…::arm») لباس را اشتباهاً پوست می‌کرد.
      mesh.name = src.name;
      mesh.position.copy(src.position);
      mesh.quaternion.copy(src.quaternion);
      mesh.scale.copy(src.scale);
      mesh.castShadow = src.castShadow;
      mesh.receiveShadow = src.receiveShadow;
      mesh.frustumCulled = src.frustumCulled;
      mesh.userData.region = region;

      parent.add(mesh);
      mesh.bind(src.skeleton, src.bindMatrix);
      mesh.bindMatrixInverse.copy(src.bindMatrixInverse);

      regionMeshes.push(mesh);
      created++;
    }

    parent.remove(src);
    // هندسه‌ی مبدأ dispose نمی‌شود: زیرمش‌ها همان BufferAttributeها را شریک‌اند
    // و dispose بافرهای GPU مشترک را پاک می‌کند.
  }

  // مش‌هایی که اصلاً اسکین نشده‌اند (مثل مانکن پیش‌فرض) هم در فهرست باشند
  root.traverse((o) => {
    if (o.isMesh && o.userData.region === undefined) {
      o.userData.region = NO_REGION;
      regionMeshes.push(o);
    }
  });

  prepared = true;
  return created;
}

/** فهرست مش‌های ناحیه‌ای (برایraycast و پوست) */
export function getRegionMeshes() {
  return regionMeshes;
}

// ---------------------------------------------------------------------------
// گوست / بازگردانی
// ---------------------------------------------------------------------------

function makeGhostMaterial(orig, geometry) {
  const mat = new THREE.MeshStandardMaterial({
    name: (orig.name || 'mat') + '_ghost',
    color: orig.color ? orig.color.clone() : new THREE.Color(0xffffff),
    map: orig.map || null,
    roughness: orig.roughness ?? 0.6,
    metalness: orig.metalness ?? 0,
    transparent: true,
    opacity: GHOST_OPACITY,
    depthWrite: false,
    side: orig.side,
  });
  // مش بدون نقشه‌ی نرم‌شدن (مثل مانکن پیش‌فرض غیراسکین) رفتار قبلی را دارد
  if (!geometry || !geometry.attributes || !geometry.attributes.focusFade) return mat;

  // شفافیت هر رأس از نقشه‌ی focusFade: نزدیک مرکزِ تمرکز نمایان‌تر تا مرزِ تیزِ
  // برشِ هندسی به محویِ گرادیانی تبدیل شود.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nattribute float focusFade;\nvarying float vFocusFade;',
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vFocusFade = focusFade;\n#include <begin_vertex>',
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nvarying float vFocusFade;',
    );
    const base = GHOST_OPACITY.toFixed(3);
    const edge = GHOST_EDGE_OPACITY.toFixed(3);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `diffuseColor.a = mix( ${base}, ${edge}, pow( clamp( vFocusFade, 0.0, 1.0 ), ${GHOST_FADE_POW.toFixed(3)} ) );\n#include <opaque_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => 'ghost-fade';
  return mat;
}

// مرکز غلظت (میانگین موقعیت جهانی رأس‌ها) ناحیه‌ی تمرکز و دورترین فاصله از آن در
// بقیه‌ی بدن — این دو پارامتر دامنه‌ی گرادیان نرمِ شبح را می‌سازند.
function computeGhostGradient(regionId) {
  const pivot = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let count = 0;
  let maxDist = 1e-3;

  for (const mesh of regionMeshes) {
    if (!mesh.isMesh || mesh.userData.region !== regionId) continue;
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const n = index ? index.count : pos.count;
    for (let v = 0; v < n; v++) {
      tmp.fromBufferAttribute(pos, index ? index.getX(v) : v).applyMatrix4(mesh.matrixWorld);
      pivot.add(tmp);
      count++;
    }
  }
  if (count > 0) pivot.divideScalar(count);

  for (const mesh of regionMeshes) {
    if (!mesh.isMesh || mesh.userData.region === regionId) continue;
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const n = index ? index.count : pos.count;
    for (let v = 0; v < n; v++) {
      tmp.fromBufferAttribute(pos, index ? index.getX(v) : v).applyMatrix4(mesh.matrixWorld);
      const d = tmp.distanceTo(pivot);
      if (d > maxDist) maxDist = d;
    }
  }

  return { pivot, maxDist };
}

export function focusRegion(regionId) {
  currentFocus = regionId;
  if (rootNode) rootNode.updateMatrixWorld(true);
  const { pivot, maxDist } = computeGhostGradient(regionId);

  const tmp = new THREE.Vector3();
  for (const mesh of regionMeshes) {
    if (!mesh.isMesh) continue;
    if (!originals.has(mesh.uuid)) {
      originals.set(mesh.uuid, { mat: mesh.material, isGhost: false });
    }
    const entry = originals.get(mesh.uuid);
    const isTarget = mesh.userData.region === regionId;

    if (isTarget) {
      if (entry.isGhost) {
        mesh.material = entry.mat;
        entry.isGhost = false;
      }
    } else if (!entry.isGhost) {
      mesh.material = makeGhostMaterial(entry.mat, mesh.geometry);
      entry.isGhost = true;
    }

    // به‌روزرسانی نقشه‌ی نرم‌شدن: ناحیه‌ی هدف = ۱ (کامل)، شبح‌ها افت تدریجی از مرکز
    const fade = mesh.geometry && mesh.geometry.attributes.focusFade;
    if (!fade) continue;
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const n = index ? index.count : pos.count;
    let touched = false;
    for (let v = 0; v < n; v++) {
      const vi = index ? index.getX(v) : v;
      if (isTarget) {
        fade.setX(vi, 1);
      } else {
        tmp.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld);
        fade.setX(vi, Math.max(0, 1 - tmp.distanceTo(pivot) / maxDist));
      }
      touched = true;
    }
    if (touched) fade.needsUpdate = true;
  }
}

export function resetFocus() {
  currentFocus = null;
  for (const mesh of regionMeshes) {
    const entry = originals.get(mesh.uuid);
    if (!entry) continue;
    if (entry.isGhost) {
      mesh.material = entry.mat;
      entry.isGhost = false;
    }
    // نقشه‌ی نرم‌شدن را به حالت کامل برگردان (شبحی در کار نیست)
    const fade = mesh.geometry && mesh.geometry.attributes.focusFade;
    if (!fade) continue;
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const n = index ? index.count : pos.count;
    let touched = false;
    for (let v = 0; v < n; v++) {
      fade.setX(index ? index.getX(v) : v, 1);
      touched = true;
    }
    if (touched) fade.needsUpdate = true;
  }
}

export function isFocused() {
  return currentFocus !== null;
}

export function getFocusedRegion() {
  return currentFocus;
}

/** ناحیه‌ی یک مش را برمی‌گرداند (null اگر ناحیه‌ی قابل تمرکز نداشته باشد) */
export function regionOfMesh(mesh) {
  const r = mesh && mesh.userData && mesh.userData.region;
  return r && r !== NO_REGION ? r : null;
}

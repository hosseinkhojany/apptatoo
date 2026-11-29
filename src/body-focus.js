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

function makeGhostMaterial(orig) {
  return new THREE.MeshStandardMaterial({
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
}

export function focusRegion(regionId) {
  currentFocus = regionId;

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
      mesh.material = makeGhostMaterial(entry.mat);
      entry.isGhost = true;
    }
  }
}

export function resetFocus() {
  currentFocus = null;
  for (const mesh of regionMeshes) {
    const entry = originals.get(mesh.uuid);
    if (!entry) continue;
    mesh.material = entry.mat;
    entry.isGhost = false;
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

// بارگذاری بدن: مرد/زن داروینا، یا هر GLB دیگر، یا مانکن پیش‌فرض؛ به‌همراه متریال پوست، سطح تتو و انیمیشن‌ها.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prepareRegionMeshes, clearRegionMeshes, GHOST } from './body-focus.js?v=5';
import { createRelaxedIdleClip, narrowStance } from './idle-motion.js?v=2';
import { alignedRestMap, retargetClip } from './retarget.js?v=2';
import { fitShadowCamera, createShadowCatcher } from './studio.js?v=2';
import {
  createSkinMaterial, classifySkinMaterial, averageTextureColor, estimateMetersPerUv, setSkinMean, setInkMaps,
} from './skin.js?v=3';
import { buildSkinSurface, settleSurface, poseSurface, raycastSurface, anchorFromHit, inkUvOf } from './rest-surface.js';

export const BODIES = [
  { id: 'male', label: 'مرد', url: 'assets/models/body-male.glb' },
  { id: 'female', label: 'زن', url: 'assets/models/body-female.glb' },
];
const ANIMATIONS_URL = 'assets/models/animations.glb';
// سقف انتظار برای بارگذاری مدل: اگر شبکه کند باشد، کاربر بی‌نهایت صبر نمی‌کند
// و برنامه با مانکن پیش‌فرض ادامه می‌یابد (همان مسیر خطای GLB).
const MODEL_TIMEOUT_MS = 25000;
const DEFAULT_ANIMATION = 'idle';
const RELAXED_IDLE = 'idle_relaxed';
// کلیپ‌هایی که نباید در لیست انیمیشن‌ها بیایند
const EXCLUDED_CLIPS = new Set(['sad_pose', 'sneak_pose']);

// ---------- مانکن پیش‌فرض ----------
function createMannequin() {
  const group = new THREE.Group();
  group.name = 'mannequin';
  const skin = new THREE.MeshStandardMaterial({ name: 'skin', color: 0xd3a184, roughness: 0.65, metalness: 0 });

  const add = (geometry, x, y, z, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, skin);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rz;
    group.add(mesh);
    return mesh;
  };

  add(new THREE.SphereGeometry(0.115, 48, 32), 0, 1.63, 0);        // سر
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 24), 0, 1.5, 0); // گردن
  add(new THREE.CapsuleGeometry(0.16, 0.42, 8, 32), 0, 1.17, 0);   // تنه
  add(new THREE.SphereGeometry(0.155, 32, 24), 0, 0.93, 0);        // لگن

  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.052, 0.26, 8, 24), s * 0.245, 1.32, 0, s * -0.28); // بازو
    add(new THREE.CapsuleGeometry(0.045, 0.24, 8, 24), s * 0.315, 1.0, 0, s * -0.12);  // ساعد
    add(new THREE.SphereGeometry(0.05, 24, 16), s * 0.345, 0.85, 0);                   // دست
    add(new THREE.CapsuleGeometry(0.075, 0.38, 8, 24), s * 0.09, 0.62, 0);             // ران
    add(new THREE.CapsuleGeometry(0.06, 0.36, 8, 24), s * 0.095, 0.24, 0);             // ساق
    add(new THREE.SphereGeometry(0.06, 24, 16), s * 0.095, 0.045, 0.05)                // پا
      .scale.set(1, 0.55, 1.7);
  }
  return group;
}

async function loadModel(url, setStatus) {
  const load = new GLTFLoader().loadAsync(url);
  const timeout = new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), MODEL_TIMEOUT_MS); });
  try {
    const gltf = await Promise.race([load, timeout]);
    setStatus('');
    return gltf;
  } catch (err) {
    const why = err && err.message === 'timeout' ? 'بارگذاری مدل بیش از حد طول کشید' : 'بارگذاری مدل ناموفق بود';
    setStatus('مدل: ' + why + '؛ مانکن پیش‌فرض نمایش داده می‌شود');
    return { scene: createMannequin(), animations: [] };
  }
}

let extraAnimations = null;
// کلیپ‌های اضافی یک‌بار بارگذاری و برای هر بدن جداگانه منتقل می‌شوند. نبود فایل مشکلی ایجاد نمی‌کند.
function loadExtraAnimations() {
  extraAnimations ||= new GLTFLoader().loadAsync(ANIMATIONS_URL).catch(() => { extraAnimations = null; return null; });
  return extraAnimations;
}

// باکس مدل در پوز فعلی. روی همه‌ی رأس‌ها می‌گردد، پس فقط یک‌بار بعد از بارگذاری حساب می‌شود.
function computeModelBox(root) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const seen = new Set();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || seen.has(o.geometry.attributes.position)) return;
    seen.add(o.geometry.attributes.position);
    for (let i = 0; i < o.geometry.attributes.position.count; i += 3) {
      o.getVertexPosition(i, v);
      box.expandByPoint(v.applyMatrix4(o.matrixWorld));
    }
  });
  return box;
}

/** محور بازوها و پاها در پوز فعلی — برای بازوبند و آستین */
function findLimbs(root) {
  const bones = [];
  root.traverse((o) => { if (o.isBone) bones.push(o); });
  const at = (name) => {
    const bone = bones.find((b) => new RegExp('^mixamorig:?' + name + '(_\\d+)?$').test(b.name));
    return bone && bone.getWorldPosition(new THREE.Vector3());
  };
  const limbs = [];
  for (const side of ['Left', 'Right']) {
    for (const [kind, names] of [['arm', ['Arm', 'ForeArm', 'Hand']], ['leg', ['UpLeg', 'Leg', 'Foot']]]) {
      const joints = names.map((n) => at(side + n));
      if (joints.every(Boolean)) limbs.push({ kind, tile: kind + side[0], joints });
    }
  }
  return limbs;
}

/** مش‌های پوست یک مدل ناشناس: نام متریال یا، اگر نامش گویا نیست، بزرگ‌ترین مش */
function guessSkinMeshes(meshes) {
  let biggest = null;
  let volume = -1;
  const box = new THREE.Box3(); const size = new THREE.Vector3();
  for (const o of meshes) {
    box.setFromObject(o).getSize(size);
    if (size.x * size.y * size.z > volume) { volume = size.x * size.y * size.z; biggest = o; }
  }
  return meshes.filter((o) => {
    if (Array.isArray(o.material)) return false;
    const verdict = classifySkinMaterial(o.material, o);
    return verdict === 'skin' || (verdict === 'maybe' && o === biggest);
  });
}

/**
 * @param {ReturnType<import('./renderer.js').createStage>} stage
 * @param {{url: string, setStatus: (text: string) => void}} opts
 */
export async function loadBody(stage, { url, setStatus }) {
  const [gltf, extra] = await Promise.all([loadModel(url, setStatus), loadExtraAnimations()]);
  const { renderer, scene, studioLights, quality } = stage;
  const root = gltf.scene;
  let own = false; // بدن داروینا: متر واقعی، پوست و لباس و ناحیه از قبل مشخص
  root.traverse((o) => { if (o.userData.darvinaBody) own = true; });

  clearRegionMeshes();
  root.updateMatrixWorld(true);
  if (!own) {
    // قد مدل ناشناس به ۱.۷۵ متر می‌رسد تا اندازه‌ی تتو به سانتی‌متر معنا پیدا کند
    const height = computeModelBox(root).getSize(new THREE.Vector3()).y;
    if (height > 0.001) root.scale.multiplyScalar(1.75 / height);
    root.updateMatrixWorld(true);
  }
  // در try/catch تا خطای احتمالی روی مدل ناشناس، کل بارگذاری برنامه را قفل نکند
  try {
    prepareRegionMeshes(root);
  } catch (err) {
    console.warn('تقسیم نواحی بدن انجام نشد؛ تمرکز روی ناحیه غیرفعال است:', err);
  }
  root.updateMatrixWorld(true);

  // ---------- پوست ----------
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const skinMeshes = own ? meshes.filter((o) => o.userData.kind === 'skin') : guessSkinMeshes(meshes);
  const garments = meshes.filter((o) => o.userData.kind === 'garment');
  const mean = own ? skinMeshes[0].material.userData.mean : null;
  const texture = !mean && skinMeshes[0] ? skinMeshes[0].material.map : null;
  setSkinMean(mean || (texture ? averageTextureColor(texture) : skinMeshes[0].material.color).toArray());

  const tiles = new Map(); // کاشی جوهر → {متریال‌ها، اندازه‌ی کاشی به متر}
  for (const o of meshes) {
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // باکس مش اسکین‌شده با انیمیشن به‌روز نمی‌شود
    if (o.material.alphaTest > 0) o.material.alphaToCoverage = true; // لبه‌ی مو نرم شود
  }
  for (const o of skinMeshes) {
    const metres = o.userData.inkMetres || estimateMetersPerUv(o, inkUvOf(o));
    const name = o.userData.inkTile || o.material.name || 'skin';
    o.material = createSkinMaterial(o, { renderer, lite: quality.lite, inkMetres: metres, ghost: GHOST });
    if (!tiles.has(name)) tiles.set(name, { materials: [], metres });
    tiles.get(name).materials.push(o.material);
  }
  const surface = buildSkinSurface(skinMeshes);

  // ---------- انیمیشن ----------
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map(); // name -> AnimationAction
  for (const clip of gltf.animations) if (!EXCLUDED_CLIPS.has(clip.name)) actions.set(clip.name, mixer.clipAction(clip));
  if (extra && root.getObjectByName('mixamorigHips')) {
    const rest = alignedRestMap(extra.scene, root);
    for (const clip of extra.animations) {
      if (actions.has(clip.name) || EXCLUDED_CLIPS.has(clip.name)) continue;
      // خروجی فقط ترک چرخش دارد، پس مدل درجا حرکت می‌کند
      const moved = retargetClip(clip, extra.scene, root, rest);
      if (moved.tracks.length === 0) continue;
      if (own && clip.name === DEFAULT_ANIMATION) narrowStance(moved, 5);
      actions.set(clip.name, mixer.clipAction(moved));
    }
  }
  if (actions.has(DEFAULT_ANIMATION) && !actions.has(RELAXED_IDLE)) {
    const clip = createRelaxedIdleClip(actions.get(DEFAULT_ANIMATION).getClip(), RELAXED_IDLE,
      (bone) => Boolean(root.getObjectByName('mixamorig' + bone)));
    actions.set(clip.name, mixer.clipAction(clip));
  }

  let active = null;
  let still = true;
  function playAnimation(name) {
    const next = actions.get(name);
    if (!next || next === active) return;
    next.reset().play();
    if (active) { next.fadeIn(0.2); active.fadeOut(0.2); }
    active = next;
    still = false;
  }
  const firstClip = actions.has(DEFAULT_ANIMATION) ? DEFAULT_ANIMATION : actions.keys().next().value;
  if (firstClip) {
    playAnimation(firstClip);
    mixer.update(0); // پوز اول همین حالا اعمال شود، نه در اولین فریم
  }
  root.updateMatrixWorld(true);
  // کف پا در حالت ایستاده روی زمین بنشیند، نه بالاتر یا پایین‌تر
  const box = computeModelBox(root);
  root.position.y -= box.min.y;
  box.translate(new THREE.Vector3(0, -box.min.y, 0));
  root.updateMatrixWorld(true);
  settleSurface(surface, poseSurface(surface));
  surface.limbs = findLimbs(root);
  scene.add(root);
  fitShadowCamera(studioLights.key, box);
  const catcher = createShadowCatcher(box);
  scene.add(catcher);

  // ---------- برخورد با بدن ----------
  function pick(raycaster) {
    root.updateMatrixWorld(true);
    const posed = poseSurface(surface);
    const hit = raycastSurface(surface, posed, raycaster.ray.origin, raycaster.ray.direction);
    const cloth = raycaster.intersectObjects(garments, false)[0];
    if (cloth && (!hit || cloth.distance < hit.distance)) return { kind: 'garment', point: cloth.point };
    if (!hit) return null;
    const { mesh } = surface.parts[surface.part[hit.tri]];
    return { kind: 'skin', point: hit.point, mesh, anchorFor: (worldUp) => anchorFromHit(surface, posed, hit, worldUp) };
  }

  /** موقع قرارگیری، پوست کمی روشن می‌شود تا کاربر ببیند کجا می‌تواند ضربه بزند */
  function highlightSkin(on) {
    for (const { materials } of tiles.values()) for (const m of materials) m.emissive.setHex(on ? 0x0a1322 : 0x000000);
    stage.invalidate();
  }

  function dispose() {
    mixer.stopAllAction();
    clearRegionMeshes();
    scene.remove(root, catcher);
    catcher.geometry.dispose(); catcher.material.dispose();
    const seen = new Set();
    for (const o of meshes) {
      o.geometry.dispose();
      for (const key of ['map', 'normalMap']) {
        const t = o.material[key];
        if (t && !seen.has(t)) { seen.add(t); t.dispose(); }
      }
      o.material.dispose();
      if (o.skeleton) o.skeleton.dispose();
    }
  }

  return {
    root, box, surface, tiles, skinMeshes, garments, actions, mixer, pick, playAnimation, highlightSkin, dispose,
    get animation() { return active ? active.getClip().name : null; },
    /** میانگین رنگ پوست مدل، پیش از اعمال رنگ پوست انتخابی */
    skinMean: mean || [0.6, 0.4, 0.3],
    setInk: (tile, maps) => { if (tiles.has(tile)) tiles.get(tile).materials.forEach((m) => setInkMaps(m, maps)); },
    /** حرکت بدن را متوقف یا دوباره آغاز می‌کند (برای صرفه‌جویی یا تصویر ثابت) */
    setStill: (value) => { still = value; },
    /** @returns {boolean} آیا پوز در این فریم عوض شد */
    update(delta) {
      if (still || !active) return false;
      mixer.update(delta);
      return true;
    },
  };
}

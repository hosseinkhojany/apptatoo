import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { buildWrapDecalGeometry } from './decal-wrap.js';
import { prepareRegionMeshes, focusRegion, resetFocus, isFocused, getFocusedRegion, regionOfMesh } from './body-focus.js?v=4';
import { createRelaxedIdleClip } from './idle-motion.js';
import { restWorldMap, retargetClip, checkBindPoseMatch } from './retarget.js';
import { buildStudioEnvironment, setupStudioLights, fitShadowCamera, createShadowCatcher } from './studio.js';
import { createCameraNav, fullBodyView, VIEW_DIRECTIONS, BODY_REGIONS } from './camera-nav.js';
import { applySkinMaterial, classifySkinMaterial, averageTextureColor, setSkinParam, skinUniforms, getSkinDetailMap } from './skin.js?v=2';
import { createInkMaterial, updateInkGeometryUniforms, setInkPreset, setInkParam, detectArtColor, INK_PRESETS } from './ink.js';
import { loadLocalPack, getItems, subscribe } from './tattoo-library.js?v=5';
import { api } from './api-client.js?v=1';

const MODEL_URL = 'assets/models/standing_man.glb';
// سقف انتظار برای بارگذاری مدل: اگر شبکه کند باشد، کاربر بی‌نهایت صبر نمی‌کند
// و برنامه با مانکن پیش‌فرض ادامه می‌یابد (همان مسیر خطای GLB).
const MODEL_TIMEOUT_MS = 25000;
// پوز ثابت برای قرارگیری دقیق تتو (اگر مدل چنین کلیپی دارد)
const PLACEMENT_POSE = 'TPose';
const DEFAULT_ANIMATION = 'idle';
const ANIMATIONS_URL = 'assets/models/animations.glb';
const RELAXED_IDLE = 'idle_relaxed';
const ANIMATION_LABELS = {
  idle: 'ایستادن', idle_relaxed: 'ایستادن آرام', SambaDance: 'رقص سامبا', TPose: 'T-Pose',
  walk: 'راه رفتن', run: 'دویدن', agree: 'تأیید',
  headShake: 'رد با سر',
  // کلیپ داخلی خروجی Sketchfab/Mixamo همیشه همین نام را دارد
  'mixamo.com': 'ایستادن',
};
const CLIP_ORDER = ['mixamo.com', 'idle', 'idle_relaxed', 'SambaDance', 'TPose', 'walk', 'run', 'agree', 'headShake'];
// کلیپ‌هایی که نباید در لیست انیمیشن‌ها بیایند
const EXCLUDED_CLIPS = new Set(['sad_pose', 'sneak_pose']);

// ---------- المان‌های UI ----------
const viewport = document.getElementById('viewport');
const hintEl = document.getElementById('hint');
const modelStatusEl = document.getElementById('model-status');
const tattooListEl = document.getElementById('tattoo-list');
const placedListEl = document.getElementById('placed-list');
const placedEmptyEl = document.getElementById('placed-empty');
const editorEl = document.getElementById('editor');
const sizeInput = document.getElementById('size');
const rotationInput = document.getElementById('rotation');
const opacityInput = document.getElementById('opacity');
const sizeVal = document.getElementById('size-val');
const rotationVal = document.getElementById('rotation-val');
const opacityVal = document.getElementById('opacity-val');
const moveBtn = document.getElementById('move-btn');
const deleteBtn = document.getElementById('delete-btn');
const animationSection = document.getElementById('animation-section');
const animationListEl = document.getElementById('animation-list');
const skinDetailInput = document.getElementById('skin-detail');
const skinSssInput = document.getElementById('skin-sss');
const skinGlossInput = document.getElementById('skin-gloss');
const skinDetailVal = document.getElementById('skin-detail-val');
const skinSssVal = document.getElementById('skin-sss-val');
const skinGlossVal = document.getElementById('skin-gloss-val');
const inkDensityInput = document.getElementById('ink-density');
const inkSpreadInput = document.getElementById('ink-spread');
const inkDensityVal = document.getElementById('ink-density-val');
const inkSpreadVal = document.getElementById('ink-spread-val');
const inkPresetListEl = document.getElementById('ink-preset-list');
const viewDirListEl = document.getElementById('view-dir-list');
const viewRegionListEl = document.getElementById('view-region-list');

function setHint(text) { hintEl.textContent = text; }

// ---------- رندرر، صحنه، دوربین ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (err) {
  // بدون WebGL کل ماژول نمی‌تواند ادامه دهد؛ به گالری خبر بدهیم که به‌جای
  // دکمه‌ی همیشه‌غیرفعال، پیام و دکمه‌ی تلاش دوباره نشان داده شود.
  modelStatusEl.textContent = 'مدل سه‌بعدی در این مرورگر/دستگاه در دسترس نیست (WebGL روشن نیست)';
  window.dispatchEvent(new Event('app:model-error'));
  throw err;
}
// سقف ۲: روی موبایل‌های با devicePixelRatio سه به بالا، رندر بی‌دلیل سنگین می‌شود
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20232a);

const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.85;
// زوم به سمت مکان‌نما، نه به سمت مرکز مدل — بیشترِ نیاز به pan را حذف می‌کند
controls.zoomToCursor = true;
// دوربین زیر کف نرود (نمای وارونه گیج‌کننده است) و داخل بدن یا خیلی دور نیفتد
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 0.22;
controls.maxDistance = 6;

const studioLights = setupStudioLights(scene);
studioLights.key.castShadow = true;
// روی موبایل سایه‌ی ۱۰۲۴ کافی است؛ ۲۰۴۸ فقط روی دسکتاپ (صرفه‌جویی در VRAM/زمان فریم)
const lowSpecDevice = window.matchMedia('(max-width: 860px)').matches || navigator.maxTouchPoints > 0;
studioLights.key.shadow.mapSize.set(lowSpecDevice ? 1024 : 2048, lowSpecDevice ? 1024 : 2048);
studioLights.key.shadow.bias = -0.0004;
studioLights.key.shadow.normalBias = 0.02;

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

// ---------- بارگذاری مدل و انیمیشن ----------
const bodyMeshes = [];
const skinnedMeshes = [];
let mixer = null;
const animationActions = new Map(); // name -> AnimationAction
let activeAction = null;

async function loadModel() {
  const load = new GLTFLoader().loadAsync(MODEL_URL);
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), MODEL_TIMEOUT_MS));
  try {
    const gltf = await Promise.race([load, timeout]);
    modelStatusEl.textContent = 'مدل: ' + MODEL_URL.split('/').pop();
    if (gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(gltf.scene);
      for (const clip of gltf.animations) {
        if (EXCLUDED_CLIPS.has(clip.name)) continue;
        animationActions.set(clip.name, mixer.clipAction(clip));
      }
    }
    return gltf.scene;
  } catch (err) {
    const why = err && err.message === 'timeout'
      ? 'بارگذاری مدل بیش از حد طول کشید'
      : 'بارگذاری مدل ناموفق بود';
    modelStatusEl.textContent = 'مدل: ' + why + '؛ مانکن پیش‌فرض (برای استفاده از مدل خودتان، فایل GLB را در assets/models قرار دهید)';
    return createMannequin();
  }
}

// باکس واقعی مدل با در نظر گرفتن پوز فعلی مش‌های اسکین‌شده
function computeModelBox(root) {
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) {
      o.computeBoundingBox();
      tmp.copy(o.boundingBox);
    } else {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      tmp.copy(o.geometry.boundingBox);
    }
    tmp.applyMatrix4(o.matrixWorld);
    box.union(tmp);
  });
  return box;
}

function frameModel(object) {
  const view = fullBodyView(computeModelBox(object), camera);
  camera.position.copy(view.position);
  camera.near = Math.max(0.01, view.dist / 100);
  camera.far = view.dist * 20;
  camera.updateProjectionMatrix();
  controls.target.copy(view.target);
  controls.update();
}

const modelRoot = await loadModel();
scene.add(modelRoot);
scene.environment = buildStudioEnvironment(renderer);

// نرمال‌سازی مقیاس: قد مدل به ~۱.۷۵ متر تا اندازه تتو به سانتی‌متر معنا پیدا کند
const initialBox = computeModelBox(modelRoot);
const initialHeight = initialBox.getSize(new THREE.Vector3()).y;
if (initialHeight > 0.001) {
  modelRoot.scale.multiplyScalar(1.75 / initialHeight);
}

modelRoot.updateMatrixWorld(true);

// شکستن مش‌های اسکین‌شده به نواحی بدن (سر، تنه، بازو، …) برای قابلیت «تمرکز روی ناحیه».
// در try/catch تا خطای احتمالی روی مدل ناشناس، کل بارگذاری برنامه را قفل نکند.
try {
  prepareRegionMeshes(modelRoot);
} catch (err) {
  console.warn('تقسیم نواحی بدن انجام نشد؛ تمرکز روی ناحیه غیرفعال است:', err);
}

modelRoot.updateMatrixWorld(true);
modelRoot.traverse((o) => {
  if (o.isMesh) bodyMeshes.push(o);
  if (o.isSkinnedMesh) skinnedMeshes.push(o);
});

// ---------- ارتقای متریال به پوست واقع‌گرایانه ----------
// بزرگ‌ترین مش به‌عنوان بدن در نظر گرفته می‌شود، تا روی مدل ناشناس هم چشم و مو و لباس وصله نخورند
let skinMaterial = null;
const skinMeshes = [];
const patchedNames = [];
{
  let biggest = null;
  let biggestVolume = -1;
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  for (const o of bodyMeshes) {
    box.setFromObject(o);
    box.getSize(size);
    const v = size.x * size.y * size.z;
    if (v > biggestVolume) { biggestVolume = v; biggest = o; }
  }
  for (const o of bodyMeshes) {
    o.castShadow = true;
    o.receiveShadow = true;
    const verdict = classifySkinMaterial(o.material, o);
    if (verdict === 'other') continue;
    if (verdict === 'maybe' && o !== biggest) continue;
    const res = applySkinMaterial(o, renderer);
    if (!res.patched) continue;
    patchedNames.push(res.material.name || o.name || '(بی‌نام)');
    skinMeshes.push(o);
    if (!skinMaterial) skinMaterial = res.material;
  }
  console.info('پوست واقع‌گرایانه روی این متریال‌ها اعمال شد:', patchedNames.join('، ') || '—');
}

// سطوحی که هدف تتو نیستند: چشم، دندان، مژه، ابرو، ناخن، مو.
// لباس عمداً کنار گذاشته نشده — مدل‌های پوشیده پوست زیر لباس را ندارند، پس اگر لباس هم
// هدف نباشد بخش بزرگی از بدن اصلاً قابل کلیک نیست.
const NON_TARGET = /eye|cornea|iris|sclera|lash|brow|teeth|tooth|gum|tongue|nail|hair/i;
const placementMeshes = bodyMeshes.filter((o) => {
  const name = ((o.material && o.material.name) || '') + ' ' + (o.name || '');
  return !NON_TARGET.test(name);
});

const skinTint = skinMaterial ? (skinMaterial.map ? averageTextureColor(skinMaterial.map) : skinMaterial.color.clone())
  : new THREE.Color(0xd3a184);

frameModel(modelRoot);
fitShadowCamera(studioLights.key, computeModelBox(modelRoot));
scene.add(createShadowCatcher(computeModelBox(modelRoot)));

// پوز rest مدل. تا اینجا هیچ کلیپی پخش نشده (حلقه‌ی رندر بعداً شروع می‌شود و clipAction فقط
// اکشن می‌سازد و چیزی روی استخوان نمی‌نویسد)، پس چرخش‌های فعلیِ گراف همان rest هستند.
const restTarget = restWorldMap(modelRoot);

// راستی‌آزمایی با boneInverses که داده‌ی پخته‌شده‌ی فایل است و به مقیاس زمان اجرا کاری ندارد
function verifyRestAgainstBindMatrices() {
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const seen = new Set();
  for (const mesh of skinnedMeshes) {
    const { bones, boneInverses } = mesh.skeleton;
    for (let i = 0; i < bones.length; i++) {
      const rest = restTarget.get(bones[i]);
      if (!rest) continue;
      // چند مش یک اسکلت مشترک دارند؛ هر استخوان فقط یک‌بار گزارش شود
      if (seen.has(bones[i])) continue;
      seen.add(bones[i]);
      // استخوان برگ (نوک انگشت، پنجه) فرزندی ندارد، پس چرخش rest آن روی هیچ‌چیز اثر نمی‌گذارد
      if (!bones[i].children.some((c) => c.isBone)) continue;
      m.copy(boneInverses[i]).invert().decompose(p, q, s);
      const deg = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(q.dot(rest)))));
      if (deg > 0.5) {
        console.warn(`retarget: پوز rest استخوان ${bones[i].name} با bind matrix ${deg.toFixed(2)} درجه فرق دارد`);
      }
    }
  }
}
verifyRestAgainstBindMatrices();

// کلیپ‌های انیمیشن اضافی از فایل جداگانه (اختیاری) — با نام استخوان روی مدل بایند می‌شوند
let animationSourceRoot = null;
async function loadExtraAnimations() {
  try {
    const gltf = await new GLTFLoader().loadAsync(ANIMATIONS_URL);
    if (gltf.animations.length === 0) return;
    animationSourceRoot = gltf.scene;
    if (!mixer) mixer = new THREE.AnimationMixer(modelRoot);
    // مانکن پیش‌فرض استخوان ندارد؛ در آن حالت کاری از retarget برنمی‌آید
    const canRetarget = skinnedMeshes.length > 0;
    if (canRetarget) checkBindPoseMatch(gltf.scene, modelRoot);
    for (const clip of gltf.animations) {
      if (animationActions.has(clip.name) || EXCLUDED_CLIPS.has(clip.name)) continue;
      // ریگ این فایل با ریگ مدل یکی نیست؛ کلیپ باید به دستگاه استخوان‌های مقصد برده شود.
      // خروجی فقط ترک چرخش دارد، پس مدل مثل قبل درجا حرکت می‌کند.
      const retargeted = canRetarget
        ? retargetClip(clip, gltf.scene, modelRoot, restTarget)
        : clip;
      // اگر نام استخوان‌های مدل با ریگ فایل انیمیشن یکی نباشد، هیچ ترکی منتقل نمی‌شود.
      // در آن حالت دکمه‌ی بی‌اثر نسازیم.
      if (retargeted.tracks.length === 0) continue;
      animationActions.set(clip.name, mixer.clipAction(retargeted));
    }
  } catch {
    // فایل اختیاری است؛ نبود آن مشکلی ایجاد نمی‌کند
  }
}
await loadExtraAnimations();

// کلیپ «ایستادن آرام»: از روی idle در همین‌جا ساخته می‌شود (بدون فایل اضافه)
function registerRelaxedIdle() {
  const baseAction = animationActions.get(DEFAULT_ANIMATION);
  if (!mixer || !baseAction || animationActions.has(RELAXED_IDLE)) return;
  try {
    const clip = createRelaxedIdleClip(baseAction.getClip(), RELAXED_IDLE, (bone) =>
      Boolean(modelRoot.getObjectByName('mixamorig' + bone)));
    animationActions.set(clip.name, mixer.clipAction(clip));
  } catch {
    // نبود این کلیپ مانع کار برنامه نیست
  }
}
registerRelaxedIdle();

// ---------- کنترل انیمیشن ----------
function playAnimation(name) {
  const next = animationActions.get(name);
  if (!next || next === activeAction) return;
  next.reset().fadeIn(0.2).play();
  if (activeAction) activeAction.fadeOut(0.2);
  activeAction = next;
  document.querySelectorAll('.anim-item').forEach((el) => {
    el.classList.toggle('selected', el.dataset.name === name);
  });
}

if (animationActions.size > 0) {
  animationSection.hidden = false;
  const orderedNames = [...animationActions.keys()].sort((a, b) => {
    const ia = CLIP_ORDER.indexOf(a);
    const ib = CLIP_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  for (const name of orderedNames) {
    const btn = document.createElement('button');
    btn.className = 'anim-item';
    btn.dataset.name = name;
    btn.textContent = ANIMATION_LABELS[name] || name;
    btn.addEventListener('click', () => playAnimation(name));
    animationListEl.appendChild(btn);
  }
  playAnimation(animationActions.has(DEFAULT_ANIMATION) ? DEFAULT_ANIMATION : animationActions.keys().next().value);
}

// آوردن مدل به پوز ثابت برای قرارگیری دقیق تتو
function ensurePlacementPose() {
  if (animationActions.has(PLACEMENT_POSE)) playAnimation(PLACEMENT_POSE);
}

// ---------- لیست طرح‌های تتو ----------
let placingSrc = null;
let movingTattoo = null;

// لباس هم هدف تتو هست، ولی نتیجه روی پوست واقعی طبیعی‌تر درمی‌آید (سایه‌زنی جوهر با رنگ
// پوست تنظیم شده). موقع قرارگیری، نواحی پوست کمی روشن می‌شوند تا کاربر ترجیح را ببیند.
const skinEmissiveBackup = new Map();
function highlightSkin(on) {
  for (const mesh of skinMeshes) {
    const mat = mesh.material;
    if (!mat || !mat.emissive) continue;
    if (on) {
      if (!skinEmissiveBackup.has(mat)) skinEmissiveBackup.set(mat, mat.emissive.clone());
      mat.emissive.setHex(0x14243f);
    } else if (skinEmissiveBackup.has(mat)) {
      mat.emissive.copy(skinEmissiveBackup.get(mat));
    }
  }
}

// مسلح‌کردن حالت قرارگیری: کلیک بعدی روی بدن، این طرح را می‌نشاند
function armPlacement(src) {
  placingSrc = src;
  movingTattoo = null;
  highlightSkin(true);
  ensurePlacementPose();
  document.querySelectorAll('.tattoo-item').forEach((el) => {
    el.classList.toggle('selected', el.dataset.src === src);
  });
  setHint('روی نقطه‌ی دلخواه بدن ضربه بزنید');
  renderer.domElement.style.cursor = 'crosshair';
}

// پنل کناری همان مخزنی را نشان می‌دهد که گالری صفحه‌ی اول پر می‌کند،
// پس طرح اینترنتی یا آپلودی هم بلافاصله اینجا در دسترس است
subscribe((items) => {
  tattooListEl.innerHTML = '';
  const panelItems = items.filter((item) => !item.id.startsWith('uploads:'));
  for (const item of panelItems) {
    const btn = document.createElement('button');
    btn.className = 'tattoo-item' + (item.src === placingSrc ? ' selected' : '');
    btn.title = item.label;
    btn.dataset.src = item.src;
    const img = document.createElement('img');
    img.src = item.src;
    img.alt = item.label;
    btn.appendChild(img);
    btn.addEventListener('click', () => armPlacement(item.src));
    tattooListEl.appendChild(btn);
  }
});
await loadLocalPack();

// انتخاب از صفحه‌ی گالری: مستقیم وارد حالت قرارگیری می‌شویم
window.addEventListener('tattoo:apply', (e) => {
  armPlacement(e.detail.item.src);
  if (e.detail.warning) setHint(e.detail.warning);
});

// ---------- ناوبری دوربین ----------
// بعد از همه‌ی awaitها ساخته می‌شود: شنونده‌ها بلافاصله وصل می‌شوند و isBusy به
// placingSrc/movingTattoo نگاه می‌کند که باید تا آن لحظه مقداردهی شده باشند.
const cameraNav = createCameraNav({
  camera,
  controls,
  dom: renderer.domElement,
  root: modelRoot,
  box: () => computeModelBox(modelRoot),
  pickMeshes: () => (placementMeshes.length > 0 ? placementMeshes : bodyMeshes),
  isBusy: () => Boolean(placingSrc || movingTattoo),
});

// نمایش/پنهان‌کردن دکمه‌ی بازنشانی تمرکز
function syncFocusUi() {
  document.getElementById('view-focus-row').style.display = isFocused() ? 'flex' : 'none';
}

function buildViewTools() {
  const makeBtn = (label, onClick, cls = 'vt-btn') => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  };
  for (const dir of VIEW_DIRECTIONS) {
    viewDirListEl.appendChild(makeBtn(dir.label, () => cameraNav.goDirection(dir.id)));
  }
  viewDirListEl.appendChild(makeBtn('نمای کامل', () => {
    cameraNav.reset();
    resetFocus();
    syncFocusUi();
    setHint('نمای کامل بدن');
  }, 'vt-btn vt-primary'));
  // دکمه‌ی هر عضو: دوربین نزدیک می‌شود و همان عضو تنها قسمت واضح بدن می‌شود
  for (const region of cameraNav.availableRegions()) {
    viewRegionListEl.appendChild(makeBtn(region.label, () => {
      cameraNav.goRegion(region.id);
      focusRegion(region.id);
      syncFocusUi();
      setHint('فقط «' + region.label + '» واضح است؛ بقیه‌ی بدن محو شد');
    }));
  }
}
buildViewTools();

// ---------- دکمه بازنشانی تمرکز بدن ----------
document.getElementById('focus-reset-btn').addEventListener('click', () => {
  resetFocus();
  syncFocusUi();
  setHint('نمای کامل بدن بازگشت');
});

// ---------- دکال تتو ----------
const decals = [];
let selectedDecal = null;
let nextId = 1;
const textureLoader = new THREE.TextureLoader();

// جوهر باید ذره‌ای بالاتر از پوست بنشیند وگرنه با آن z-fight می‌کند. این بلندکردن
// در فضای جهانی ثابت است (۰.۳ میلی‌متر) و به زاویه‌ی دید ربطی ندارد، پس هیچ‌وقت از
// پوسته‌ی مو یا لباس که چند میلی‌متر جلوتر از پوست‌اند رد نمی‌شود.
const DECAL_LIFT = 0.0003;

function liftAlongNormals(geometry, amount) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  if (!pos || !nrm) return geometry;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nrm.getX(i) * amount,
      pos.getY(i) + nrm.getY(i) * amount,
      pos.getZ(i) + nrm.getZ(i) * amount,
    );
  }
  pos.needsUpdate = true;
  return geometry;
}

function computeOrientation(normal, rotation) {
  const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rotation);
  return new THREE.Euler().setFromQuaternion(qAlign.multiply(qSpin));
}

// ساخت یک کپی استاتیک (در مختصات جهانی) از مش اسکین‌شده در پوز فعلی،
// به‌عنوان سطح مرجع برای ساخت دکال
function bakeMesh(skinnedMesh) {
  skinnedMesh.updateWorldMatrix(true, false);
  const geo = skinnedMesh.geometry.clone();
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    skinnedMesh.getVertexPosition(i, v);
    v.applyMatrix4(skinnedMesh.matrixWorld);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, skinnedMesh.material);
}

// پیدا کردن استخوان غالبِ مثلث برخورد، تا تتو با آن عضو حرکت کند
function findDominantBone(skinnedMesh, face) {
  const si = skinnedMesh.geometry.attributes.skinIndex;
  const sw = skinnedMesh.geometry.attributes.skinWeight;
  if (!si || !sw) return null;
  let bestBone = null;
  let bestWeight = -1;
  for (const vi of [face.a, face.b, face.c]) {
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(vi, k);
      if (w > bestWeight) {
        bestWeight = w;
        bestBone = skinnedMesh.skeleton.bones[si.getComponent(vi, k)];
      }
    }
  }
  return bestBone;
}

function rebuildDecal(t) {
  if (!t.target) return;
  // تراکم منافذ روی جوهر با اندازه‌ی فیزیکی تتو گره خورده، پس با هر تغییر اندازه به‌روز می‌شود
  if (t.material) updateInkGeometryUniforms(t.material, { size: t.size, aspect: t.aspect });
  const w = t.size;
  const h = t.size / (t.aspect || 1);
  const size = new THREE.Vector3(w, h, Math.max(w, h));
  // پیچیدن روی سطح (UV = طول کمان) تا طرح روی عضو خمیده تغییر شکل ندهد.
  // اگر ناحیه‌ی سطح مناسب نبود (مش خیلی درشت یا پاره)، تصویر تخت جای خالی را پر می‌کند.
  let geometry = buildWrapDecalGeometry(t.target, t.position, t.normal, t.rotation, size);
  t.wrapped = Boolean(geometry);
  if (!geometry) {
    geometry = new DecalGeometry(
      t.target,
      t.position,
      computeOrientation(t.normal, t.rotation),
      size,
    );
  }
  liftAlongNormals(geometry, DECAL_LIFT);
  if (t.mesh) {
    // فقط تعویض هندسه؛ اتصال به استخوان حفظ می‌شود
    t.mesh.geometry.dispose();
    t.mesh.geometry = geometry;
  } else {
    t.mesh = new THREE.Mesh(geometry, t.material);
    t.mesh.renderOrder = 10;
    t.mesh.castShadow = false;   // دکال ۰.۱ میلی‌متر بالای پوست است؛ سایه‌اش آکنه می‌سازد
    t.mesh.receiveShadow = true; // ولی باید همراه پوست تاریک شود
    scene.add(t.mesh);
    if (t.bone) t.bone.attach(t.mesh);
  }
}

function addTattoo(src, point, normal, target, bone, targetBaked, opts = {}) {
  const t = {
    id: nextId++,
    src,
    target,
    bone,
    targetBaked,
    position: point.clone(),
    normal: normal.clone(),
    rotation: opts.rotation != null ? Number(opts.rotation) : 0,
    size: opts.size != null ? Number(opts.size) : 0.15,
    opacity: opts.opacity != null ? Number(opts.opacity) : 0.9,
    aspect: 1,
    texture: null,
    material: null,
    mesh: null,
  };
  t.texture = textureLoader.load(src, (tex) => {
    t.aspect = tex.image.width / tex.image.height || 1;
    const u = t.material.userData.uniforms;
    u.uInkTexel.value.set(1 / tex.image.width, 1 / tex.image.height);
    u.uInkUseArtColor.value = detectArtColor(tex.image);
    rebuildDecal(t);
  });
  t.texture.colorSpace = THREE.SRGBColorSpace;
  t.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.material = createInkMaterial({
    texture: t.texture,
    renderer,
    skinTint,
    skinRoughness: skinMaterial ? skinMaterial.roughness : 0.52,
    opacity: t.opacity,
  });
  if (opts.preset) setInkPreset(t.material, opts.preset);
  t.preset = t.material.userData.preset;
  if (opts.inkDensity != null) setInkParam(t.material, 'uInkDensity', Number(opts.inkDensity));
  if (opts.inkSpread != null) setInkParam(t.material, 'uInkSpread', Number(opts.inkSpread));
  rebuildDecal(t);
  decals.push(t);
  selectDecal(t);
}

function removeDecal(t) {
  if (t.mesh) {
    t.mesh.removeFromParent();
    t.mesh.geometry.dispose();
  }
  if (t.targetBaked && t.target) t.target.geometry.dispose();
  t.material.dispose();
  t.texture.dispose();
  decals.splice(decals.indexOf(t), 1);
}

// ---------- پنل تتوهای اعمال‌شده ----------
function renderPlacedList() {
  placedListEl.innerHTML = '';
  placedEmptyEl.hidden = decals.length > 0;
  for (const t of decals) {
    const item = document.createElement('button');
    item.className = 'placed-item' + (t === selectedDecal ? ' selected' : '');
    const img = document.createElement('img');
    img.src = t.src;
    const label = document.createElement('span');
    label.textContent = 'تتو ' + t.id;
    item.append(img, label);
    item.addEventListener('click', () => selectDecal(t));
    placedListEl.appendChild(item);
  }
}

function updateEditorLabels() {
  sizeVal.textContent = sizeInput.value + ' سانتی‌متر';
  rotationVal.textContent = rotationInput.value + '°';
  opacityVal.textContent = opacityInput.value + '٪';
  inkDensityVal.textContent = inkDensityInput.value + '٪';
  inkSpreadVal.textContent = inkSpreadInput.value + '٪';
}

function renderInkPresets() {
  inkPresetListEl.innerHTML = '';
  for (const p of INK_PRESETS) {
    const btn = document.createElement('button');
    btn.className = 'ink-item' + (selectedDecal && selectedDecal.material.userData.preset === p.id ? ' selected' : '');
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      if (!selectedDecal) return;
      setInkPreset(selectedDecal.material, p.id);
      selectDecal(selectedDecal);
    });
    inkPresetListEl.appendChild(btn);
  }
}

function selectDecal(t) {
  selectedDecal = t;
  editorEl.hidden = false;
  sizeInput.value = Math.round(t.size * 100);
  rotationInput.value = Math.round(THREE.MathUtils.radToDeg(t.rotation));
  opacityInput.value = Math.round(t.opacity * 100);
  const u = t.material.userData.uniforms;
  inkDensityInput.value = Math.round(u.uInkDensity.value * 100);
  inkSpreadInput.value = Math.round(u.uInkSpread.value * 100);
  updateEditorLabels();
  renderInkPresets();
  renderPlacedList();
}

sizeInput.addEventListener('input', () => {
  if (!selectedDecal) return;
  selectedDecal.size = Number(sizeInput.value) / 100;
  scheduleDecalRebuild();
  updateEditorLabels();
});
rotationInput.addEventListener('input', () => {
  if (!selectedDecal) return;
  selectedDecal.rotation = THREE.MathUtils.degToRad(Number(rotationInput.value));
  scheduleDecalRebuild();
  updateEditorLabels();
});
opacityInput.addEventListener('input', () => {
  if (!selectedDecal) return;
  selectedDecal.opacity = Number(opacityInput.value) / 100;
  selectedDecal.material.opacity = selectedDecal.opacity;
  updateEditorLabels();
});
inkDensityInput.addEventListener('input', () => {
  if (!selectedDecal) return;
  setInkParam(selectedDecal.material, 'uInkDensity', Number(inkDensityInput.value) / 100);
  updateEditorLabels();
});
inkSpreadInput.addEventListener('input', () => {
  if (!selectedDecal) return;
  setInkParam(selectedDecal.material, 'uInkSpread', Number(inkSpreadInput.value) / 100);
  updateEditorLabels();
});

// ---------- اسلایدرهای پوست (روی همه‌ی متریال‌های پوست و همه‌ی تتوها اثر دارند) ----------
// بازسازی هندسه‌ی دکال ژئودزیک سنگین است؛ موقع درگ اسلایدر، به‌جای بازسازی در هر
// رویداد، یک بار در فریم بعدی انجام می‌شود. نتیجه‌ی نهایی با حالت قبلی یکی است.
let decalRebuildQueued = false;
function scheduleDecalRebuild() {
  if (decalRebuildQueued) return;
  decalRebuildQueued = true;
  requestAnimationFrame(() => {
    decalRebuildQueued = false;
    if (selectedDecal) rebuildDecal(selectedDecal);
  });
}

function updateSkinLabels() {
  skinDetailVal.textContent = skinDetailInput.value + '٪';
  skinSssVal.textContent = skinSssInput.value + '٪';
  skinGlossVal.textContent = skinGlossInput.value + '٪';
}
skinDetailInput.addEventListener('input', () => {
  setSkinParam('detailScale', Number(skinDetailInput.value) / 100);
  updateSkinLabels();
});
skinSssInput.addEventListener('input', () => {
  setSkinParam('sssStrength', Number(skinSssInput.value) / 100);
  updateSkinLabels();
});
skinGlossInput.addEventListener('input', () => {
  // اسلایدر براقی، زبری پایه را جابه‌جا می‌کند: براقی بیشتر = زبری کمتر
  setSkinParam('roughBias', (0.48 - Number(skinGlossInput.value) / 100) * 0.6);
  updateSkinLabels();
});
updateSkinLabels();

// بازنشانی پوست به مقادیر پیش‌فرض. فقط روی متریال پوست/جوهر اثر دارد و جای
// تتوها، اندازه/چرخش/شفافیت یا زاویه‌ی دوربین را تغییر نمی‌دهد.
document.getElementById('skin-reset-btn').addEventListener('click', () => {
  skinDetailInput.value = '0';
  skinSssInput.value = '55';
  skinGlossInput.value = '48';
  setSkinParam('detailScale', 0);
  setSkinParam('sssStrength', 0.55);
  setSkinParam('roughBias', 0);
  updateSkinLabels();
});

moveBtn.addEventListener('click', () => {
  if (!selectedDecal) return;
  movingTattoo = selectedDecal;
  placingSrc = null;
  highlightSkin(true);
  ensurePlacementPose();
  document.querySelectorAll('.tattoo-item').forEach((el) => el.classList.remove('selected'));
  setHint('برای جابجایی، روی نقطه‌ی جدید بدن کلیک کنید');
  renderer.domElement.style.cursor = 'crosshair';
});

deleteBtn.addEventListener('click', () => {
  if (!selectedDecal) return;
  removeDecal(selectedDecal);
  selectedDecal = null;
  editorEl.hidden = true;
  renderPlacedList();
});

// ---------- قرارگیری با کلیک ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downX = 0;
let downY = 0;

renderer.domElement.addEventListener('pointerdown', (e) => {
  downX = e.clientX;
  downY = e.clientY;
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const dx = e.clientX - downX;
  const dy = e.clientY - downY;
  if (dx * dx + dy * dy > 25) return; // درگ بوده، کلیک نبوده

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, camera);
  // پوست و لباس هر دو هدف‌اند؛ چشم و دندان و مژه نه
  const hits = raycaster.intersectObjects(placementMeshes.length > 0 ? placementMeshes : bodyMeshes, false);

  // حالت عادی (نه قرارگیری، نه جابجایی): کلیک روی بدن = تمرکز روی همان ناحیه؛
  // باقی بدن کمی محو می‌شود. کلیک دوباره روی همان ناحیه = بازگشت به نمای کامل.
  if (!placingSrc && !movingTattoo) {
    if (hits.length === 0) return;
    const hitRegion = regionOfMesh(hits[0].object);
    if (!hitRegion) return;
    if (isFocused() && getFocusedRegion() === hitRegion) {
      resetFocus();
      setHint('نمای کامل بدن بازگشت. برای تمرکز، روی هر قسمت بدن کلیک کنید');
    } else {
      const label = BODY_REGIONS.find((r) => r.id === hitRegion)?.label || hitRegion;
      focusRegion(hitRegion);
      setHint('فقط «' + label + '» واضح است. دوباره روی همان قسمت کلیک کنید تا نمای کامل برگردد');
    }
    syncFocusUi();
    return;
  }

  if (hits.length === 0) {
    setHint('اینجا سطحی برای تتو نیست. روی خود بدن بزنید');
    return;
  }

  const hit = hits[0];
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
  const bone = hit.object.isSkinnedMesh ? findDominantBone(hit.object, hit.face) : null;

  // تمرکز روی ناحیه‌ی کلیک‌شده هنگام قرار دادن تتو هم اعمال شود
  const tattooRegion = regionOfMesh(hit.object);
  if (tattooRegion) {
    focusRegion(tattooRegion);
    syncFocusUi();
  }

  if (movingTattoo) {
    const t = movingTattoo;
    t.position.copy(hit.point);
    t.normal.copy(normal);
    t.bone = bone;
    if (t.targetBaked && t.target) t.target.geometry.dispose();
    if (bone) {
      t.target = bakeMesh(hit.object);
      t.targetBaked = true;
    } else {
      t.target = hit.object;
      t.targetBaked = false;
    }
    // بازسازی مش با اتصال به استخوان جدید
    const oldMesh = t.mesh;
    t.mesh = null;
    rebuildDecal(t);
    if (oldMesh) {
      oldMesh.removeFromParent();
      oldMesh.geometry.dispose();
    }
    selectDecal(t);
    movingTattoo = null;
    setHint('تتو جابجا شد. برای افزودن تتوی جدید، طرحی را انتخاب کنید');
  } else {
    const target = bone ? bakeMesh(hit.object) : hit.object;
    addTattoo(placingSrc, hit.point, normal, target, bone, Boolean(bone));
    placingSrc = null;
    document.querySelectorAll('.tattoo-item').forEach((el) => el.classList.remove('selected'));
    setHint('تتو اضافه شد. حالا می‌توانید انیمیشن را پخش کنید تا تتو با بدن حرکت کند');
  }
  highlightSkin(false);
  renderer.domElement.style.cursor = '';
});

// لغو حالت قرارگیری/جابجایی با Escape
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!placingSrc && !movingTattoo) return;
  placingSrc = null;
  movingTattoo = null;
  highlightSkin(false);
  document.querySelectorAll('.tattoo-item').forEach((el) => el.classList.remove('selected'));
  renderer.domElement.style.cursor = '';
  setHint('لغو شد. یک طرح تتو را از لیست انتخاب کنید');
});

// ---------- تغییر اندازه پنجره ----------
function onResize() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);
onResize();

// ---------- حلقه رندر ----------
// تا وقتی گالری روی صفحه است، ادیتور نامرئی و بلور است. رندرکردن پشت یک لایه‌ی
// blur یعنی مرورگر هر فریم کل canvas را دوباره تار می‌کند — بسیار سنگین و بی‌فایده.
let renderPaused = true;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  if (renderPaused) return;
  const delta = clock.getDelta();
  if (mixer) mixer.update(delta);
  // ناوبری خودش controls.update() را صدا می‌زند، مگر وقتی در حال tween باشد
  cameraNav.update(delta);
  renderer.render(scene, camera);
});

window.addEventListener('tattoo:apply', () => {
  if (!renderPaused) return;
  renderPaused = false;
  clock.getDelta(); // دور انداختن زمان انباشته، وگرنه انیمیشن با یک پرش شروع می‌شود
  onResize();
});

// ---------- ورود مستقیم از حساب کاربری به ادیتور (بدون عبور از انتخاب گالری) ----------
function revealEditor() {
  const g = document.getElementById('screen-gallery');
  const e = document.getElementById('screen-editor');
  if (g && !g.classList.contains('hidden')) g.classList.add('hidden');
  if (e) e.classList.add('revealed');
  if (renderPaused) {
    renderPaused = false;
    clock.getDelta(); // دور انداختن زمان انباشته
    onResize();
  }
}

// اسنپ‌شات canvas به‌صورت dataURL (برای بندانگشتی طرح ذخیره‌شده)
function captureThumb() {
  try {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', 0.72);
  } catch (e) {
    return '';
  }
}

// ساخت payload صحنه: پارامترهای پوست (اسلایدر)، دوربین و لیست تتوها با تنظیمات کامل
function buildScenePayload() {
  const skin = {
    detailPct: Number(skinDetailInput.value),
    sssPct: Number(skinSssInput.value),
    glossPct: Number(skinGlossInput.value),
  };
  const decalData = [];
  for (const t of decals) {
    const u = t.material.userData.uniforms;
    decalData.push({
      src: t.src,
      position: t.position.toArray(),
      normal: t.normal.toArray(),
      rotation: t.rotation,
      size: t.size,
      opacity: t.opacity,
      inkDensity: u.uInkDensity ? u.uInkDensity.value : 0.6,
      inkSpread: u.uInkSpread ? u.uInkSpread.value : 0.3,
      preset: t.material.userData.preset || null,
      aspect: t.aspect || 1,
    });
  }
  return {
    version: 1,
    skin,
    camera: { position: camera.position.toArray(), target: controls.target.toArray() },
    decals: decalData,
  };
}

// بازسازی یک تتو از روی داده‌ی ذخیره‌شده: برخورد با سطح بدن در همان نقطه و اتصال به استخوان غالب
function placeDecalFromScene(it) {
  if (!it || !it.src) return false;
  const pos = Array.isArray(it.position) ? new THREE.Vector3(...it.position) : null;
  const nrm = Array.isArray(it.normal) ? new THREE.Vector3(...it.normal).normalize() : null;
  if (!pos || !nrm) return false;
  const meshes = placementMeshes.length ? placementMeshes : bodyMeshes;
  const rRay = new THREE.Raycaster();
  const probe = pos.clone().addScaledVector(nrm, 0.005);
  rRay.set(probe, nrm.clone().negate());
  let hits = rRay.intersectObjects(meshes, false);
  if (!hits.length) {
    // تلاش دوم: از راستای دوربین
    const dir = camera.position.clone().sub(pos).normalize();
    rRay.set(pos.clone().addScaledVector(dir, 0.01), dir);
    hits = rRay.intersectObjects(meshes, false);
  }
  if (!hits.length) return false;
  const hit = hits[0];
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
  const bone = hit.object.isSkinnedMesh ? findDominantBone(hit.object, hit.face) : null;
  const target = bone ? bakeMesh(hit.object) : hit.object;
  addTattoo(it.src, hit.point, normal, target, bone, Boolean(bone), {
    rotation: it.rotation != null ? Number(it.rotation) : 0,
    size: it.size != null ? Number(it.size) : 0.15,
    opacity: it.opacity != null ? Number(it.opacity) : 0.9,
    inkDensity: it.inkDensity != null ? Number(it.inkDensity) : undefined,
    inkSpread: it.inkSpread != null ? Number(it.inkSpread) : undefined,
    preset: it.preset || null,
  });
  return true;
}

// بارگذاری یک صحنه‌ی کامل: حذف تتوهای فعلی، اعمال پوست، بازسازی تتوها و دوربین
function loadScene(json) {
  if (!json || typeof json !== 'object') return false;

  for (const t of decals.slice()) removeDecal(t);
  selectedDecal = null;
  editorEl.hidden = true;

  const s = json.skin || {};
  const detailPct = s.detailPct != null ? Number(s.detailPct) : 0;
  const sssPct = s.sssPct != null ? Number(s.sssPct) : 55;
  const glossPct = s.glossPct != null ? Number(s.glossPct) : 48;
  skinDetailInput.value = String(detailPct);
  skinSssInput.value = String(sssPct);
  skinGlossInput.value = String(glossPct);
  setSkinParam('detailScale', detailPct / 100);
  setSkinParam('sssStrength', sssPct / 100);
  setSkinParam('roughBias', (0.48 - glossPct / 100) * 0.6);
  updateSkinLabels();

  ensurePlacementPose();

  const items = Array.isArray(json.decals) ? json.decals : [];
  let placed = 0;
  for (const it of items) {
    if (placeDecalFromScene(it)) placed++;
  }

  const cam = json.camera || {};
  if (cam.position) camera.position.fromArray(cam.position);
  if (cam.target) controls.target.fromArray(cam.target);
  controls.update();
  renderPlacedList();
  return placed;
}

// دکمه‌ی «ذخیرهٔ طرح» — ورود لازم است
const saveSceneBtn = document.getElementById('save-scene-btn');
if (saveSceneBtn) {
  saveSceneBtn.addEventListener('click', async () => {
    if (decals.length === 0) {
      setHint('ابتدا یک طرح را روی مدل اعمال کنید.');
      return;
    }
    let me = null;
    try {
      me = await api('auth.php?action=me');
    } catch {
      me = null;
    }
    if (!me) {
      setHint('برای ذخیرهٔ طرح باید وارد حساب کاربری شوید.');
      return;
    }
    const payload = buildScenePayload();
    const thumb = captureThumb();
    saveSceneBtn.disabled = true;
    try {
      const r = await api('saved-designs.php?action=save', {
        json: {
          title: 'طرح ' + new Date().toISOString().slice(0, 16).replace('T', ' '),
          scene_json: JSON.stringify(payload),
          thumb,
        },
      });
      setHint('طرح ذخیره شد' + (r && r.id ? ' (کد ' + r.id + ')' : '') + '. از «حساب من → طرح‌های من» در دسترس است.');
    } catch (e) {
      setHint('ذخیرهٔ طرح ناموفق بود: ' + ((e && e.message) || 'خطای ناشناخته'));
    } finally {
      saveSceneBtn.disabled = false;
    }
  });
}

// مدل و صحنه آماده‌اند؛ صفحه‌ی گالری از این به بعد اجازه‌ی ورود به ادیتور را می‌دهد
window.__modelReady = true;
window.dispatchEvent(new Event('app:model-ready'));

// موقت: برای تست خودکار
window.__debug = {
  scene, modelRoot, camera, controls, THREE, decals, animationActions, mixer,
  animationSourceRoot, retargetClip, restWorldMap,
  renderer, skinUniforms, skinDetailMap: getSkinDetailMap(renderer), skinMaterial, skinMeshes, placementMeshes, skinTint,
  studioLights, inkPresets: INK_PRESETS, cameraNav,
  // نقشه‌ی rest همان لحظه‌ی بارگذاری گرفته شده؛ بعد از پخش انیمیشن دیگر نمی‌شود بازسازی‌اش کرد
  restTargetMap: restTarget,
  restTarget: Object.fromEntries([...restTarget].filter(([n]) => n.name).map(([n, q]) => [n.name, q.toArray()])),
  restTargetLocals: Object.fromEntries(
    [...restTarget].filter(([n]) => n.name).map(([n]) => [n.name, n.quaternion.toArray()])),
};

// رابط عمومی برای پنل کاربری و تست
window.__apptatoo = {
  saveScene: buildScenePayload,
  loadScene,
  captureThumb,
  revealEditor,
  api,
};

// بارگذاری طرح ذخیره‌شده از پنل کاربری (index.html#saved=ID)
const savedMatch = /^#saved=(\d{1,10})$/.exec(location.hash);
if (savedMatch) {
  revealEditor();
  setHint('در حال بارگذاری طرح ذخیره‌شده…');
  (async () => {
    try {
      const d = await api('saved-designs.php?id=' + savedMatch[1]);
      if (!d || !d.scene_json) throw new Error('طرح پیدا نشد');
      const placed = loadScene(JSON.parse(d.scene_json));
      hintEl.textContent = 'طرح ذخیره‌شده بارگذاری شد (' + placed + ' تتو).';
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      setHint('بارگذاری طرح ذخیره‌شده ناموفق بود: ' + ((e && e.message) || 'خطای ناشناخته'));
    }
  })();
}

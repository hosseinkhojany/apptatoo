// ناوبری دوربین: فوکوس روی نقطه‌ی ضربه، پریست نما و ناحیه‌ی بدن، و مهار محدوده.
//
// مشکلی که این فایل حل می‌کند: OrbitControls هدف (target) را همان‌جایی نگه می‌دارد که
// اول کار ست شده — مرکز مدل. یعنی هر چرخش دور شکم می‌چرخد و هر زوم به سمت شکم می‌رود.
// برای دیدن ساق پا کاربر باید زوم کند و بعد pan کند؛ روی موبایل pan دوانگشتی است و با
// pinch قاطی می‌شود. راه‌حل: هدف را قابل جابجایی کنیم — با دابل‌تپ و با دکمه‌ی ناحیه.
import * as THREE from 'three';

const TWEEN_SECONDS = 0.38;
// ۴۵۰ میلی‌ثانیه: هم‌تراز با آستانه‌ی دابل‌کلیک ویندوز. سخت‌گیرتر از این، روی
// دستگاه کند (فریم سنگین، ورودی صف‌شده) دابل‌تپ درست کاربر رد می‌شود.
const DOUBLE_TAP_MS = 450;
const DOUBLE_TAP_PX = 26;
// هدف نباید بیرون از این حاشیه‌ی دور مدل برود، وگرنه کاربر گم می‌شود
const TARGET_MARGIN = 0.35;

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// مدل رو به +Z می‌ایستد، پس «راست» بدن در جهت -X است.
// مؤلفه‌ی y کوچک: دوربین کمی بالاتر از هدف بایستد تا نما تخت و بی‌روح نشود.
export const VIEW_DIRECTIONS = [
  { id: 'front', label: 'جلو', dir: [0, 0.12, 1] },
  { id: 'back', label: 'پشت', dir: [0, 0.12, -1] },
  { id: 'right', label: 'راست', dir: [-1, 0.12, 0] },
  { id: 'left', label: 'چپ', dir: [1, 0.12, 0] },
];

// dist بر حسب متر است و چون قد مدل همیشه به ۱.۷۵ متر نرمال می‌شود، ثابت می‌ماند.
// h نسبت ارتفاع برای مدل بدون استخوان (مانکن پیش‌فرض)؛ ناحیه‌ای که با نسبت ارتفاع
// قابل حدس نیست (بازو و ساعد روی محور مرکزی نیستند) generic ندارد و بدون ریگ پنهان می‌شود.
export const BODY_REGIONS = [
  { id: 'head', label: 'سر', bone: 'Head', dist: 0.55, h: 0.94, generic: true },
  { id: 'chest', label: 'تنه', bone: 'Spine2', dist: 1.05, h: 0.78, generic: true },
  { id: 'arm', label: 'بازو', bone: 'RightArm', dist: 0.75 },
  { id: 'forearm', label: 'ساعد', bone: 'RightForeArm', dist: 0.65 },
  { id: 'hand', label: 'دست', bone: 'RightHand', dist: 0.5 },
  { id: 'thigh', label: 'ران', bone: 'RightUpLeg', dist: 0.85, h: 0.45, generic: true },
  { id: 'calf', label: 'ساق', bone: 'RightLeg', dist: 0.7, h: 0.25, generic: true },
  { id: 'foot', label: 'پا', bone: 'RightFoot', dist: 0.5 },
];

// GLTFLoader کاراکترهای رزرو‌شده (از جمله «:») را از نام گره حذف می‌کند و خروجی
// Sketchfab پسوند عددی دارد، پس «mixamorig:LeftArm» در صحنه «mixamorigLeftArm_09» است.
function findBone(root, name) {
  const re = new RegExp('^mixamorig:?' + name + '(_\\d+)?$', 'i');
  let found = null;
  root.traverse((o) => {
    if (!found && o.isBone && re.test(o.name)) found = o;
  });
  return found;
}

/** نمای کامل بدن — همان چیدمانی که موقع لود اعمال می‌شود */
export function fullBodyView(box, camera) {
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5;
  const dist = radius / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 1.15;
  return {
    position: new THREE.Vector3(center.x + dist * 0.35, center.y + radius * 0.15, center.z + dist * 0.92),
    target: center.clone(),
    dist,
    radius,
  };
}

/**
 * @param {object} opts
 * @param {THREE.PerspectiveCamera} opts.camera
 * @param {import('three/addons/controls/OrbitControls.js').OrbitControls} opts.controls
 * @param {HTMLElement} opts.dom بوم رندرر (شنونده‌ی دابل‌تپ)
 * @param {() => THREE.Object3D} opts.root ریشه‌ی مدل فعلی
 * @param {() => THREE.Box3} opts.box باکس فعلی مدل
 * @param {(raycaster: THREE.Raycaster) => THREE.Vector3 | null} opts.pick نقطه‌ی برخورد پرتو با بدن
 * @param {() => boolean} opts.isBusy وقتی حالت قرارگیری/جابجایی مسلح است، دابل‌تپ نباید فوکوس کند
 */
export function createCameraNav({ camera, controls, dom, root, box, pick, isBusy }) {
  const fromPos = new THREE.Vector3();
  const fromTarget = new THREE.Vector3();
  const toPos = new THREE.Vector3();
  const toTarget = new THREE.Vector3();
  let elapsed = 0;
  let tweening = false;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const limit = new THREE.Box3();
  const tmpDir = new THREE.Vector3();
  const shift = new THREE.Vector3();

  function startTween(position, target) {
    fromPos.copy(camera.position);
    fromTarget.copy(controls.target);
    toPos.copy(position);
    toTarget.copy(target);
    elapsed = 0;
    tweening = true;
  }

  function cancel() {
    tweening = false;
  }

  // جهت فعلی دید (از هدف به دوربین). اگر دوربین دقیقاً روی هدف باشد، جلوی مدل فرض می‌شود.
  function viewDirection() {
    tmpDir.subVectors(camera.position, controls.target);
    if (tmpDir.lengthSq() < 1e-8) tmpDir.set(0, 0, 1);
    return tmpDir.normalize();
  }

  // نگه‌داشتن هدف داخل حاشیه‌ی مدل. دوربین هم به همان اندازه جابجا می‌شود تا نما نپرد.
  function clampTarget() {
    limit.copy(box()).expandByScalar(TARGET_MARGIN);
    const t = controls.target;
    shift.set(
      THREE.MathUtils.clamp(t.x, limit.min.x, limit.max.x) - t.x,
      THREE.MathUtils.clamp(t.y, limit.min.y, limit.max.y) - t.y,
      THREE.MathUtils.clamp(t.z, limit.min.z, limit.max.z) - t.z,
    );
    if (shift.lengthSq() < 1e-12) return;
    t.add(shift);
    camera.position.add(shift);
  }

  /** @returns {boolean} آیا دوربین در این فریم جابه‌جا شد */
  function update(delta) {
    if (!tweening) {
      const moved = controls.update();
      clampTarget();
      return moved;
    }
    elapsed += delta;
    const k = easeInOut(Math.min(1, elapsed / TWEEN_SECONDS));
    camera.position.lerpVectors(fromPos, toPos, k);
    controls.target.lerpVectors(fromTarget, toTarget, k);
    camera.lookAt(controls.target);
    if (k >= 1) {
      tweening = false;
      controls.update(); // همگام‌سازی وضعیت داخلی کنترل با موقعیت جدید
    }
    return true;
  }

  /** هدف را روی نقطه می‌برد و زاویه و فاصله‌ی فعلی را حفظ می‌کند */
  function focusPoint(point) {
    const dir = viewDirection().clone();
    const dist = THREE.MathUtils.clamp(
      camera.position.distanceTo(controls.target),
      controls.minDistance + 0.05,
      controls.maxDistance,
    );
    startTween(point.clone().addScaledVector(dir, dist), point.clone());
  }

  // مرکز عضو، نه مفصل: نقطه‌ی وسط استخوان و اولین فرزند استخوانی‌اش
  function regionPoint(def) {
    root().updateMatrixWorld(true);
    const bone = findBone(root(), def.bone);
    if (bone) {
      const p = bone.getWorldPosition(new THREE.Vector3());
      const child = bone.children.find((c) => c.isBone);
      if (child) p.lerp(child.getWorldPosition(new THREE.Vector3()), 0.5);
      return p;
    }
    const b = box();
    const center = b.getCenter(new THREE.Vector3());
    return new THREE.Vector3(center.x, b.min.y + (b.max.y - b.min.y) * (def.h ?? 0.5), center.z);
  }

  function goRegion(id) {
    const def = BODY_REGIONS.find((r) => r.id === id);
    if (!def) return;
    const point = regionPoint(def);
    const dir = viewDirection().clone();
    startTween(point.clone().addScaledVector(dir, def.dist), point);
  }

  function goDirection(id) {
    const def = VIEW_DIRECTIONS.find((d) => d.id === id);
    if (!def) return;
    const dist = camera.position.distanceTo(controls.target) || 2;
    const dir = new THREE.Vector3(...def.dir).normalize();
    startTween(controls.target.clone().addScaledVector(dir, dist), controls.target.clone());
  }

  function reset() {
    const view = fullBodyView(box(), camera);
    startTween(view.position, view.target);
  }

  /** ناحیه‌هایی که روی این مدل معنا دارند (مدل بدون ریگ فقط ناحیه‌های محوری) */
  function availableRegions() {
    return BODY_REGIONS.filter((def) => def.generic || Boolean(findBone(root(), def.bone)));
  }

  // ---------- دابل‌تپ ----------
  let lastTime = 0;
  let lastX = 0;
  let lastY = 0;

  dom.addEventListener('pointerdown', cancel);
  dom.addEventListener('pointerup', (e) => {
    // e.timeStamp لحظه‌ی خودِ رویداد است نه لحظه‌ی رسیدگی؛ روی فریم سنگین، هندلر با
    // تأخیر صدا زده می‌شود و performance.now() دابل‌تپ درست را رد می‌کند
    const now = e.timeStamp;
    const isDouble = now - lastTime < DOUBLE_TAP_MS
      && Math.hypot(e.clientX - lastX, e.clientY - lastY) < DOUBLE_TAP_PX;
    lastTime = now;
    lastX = e.clientX;
    lastY = e.clientY;
    if (!isDouble) return;
    lastTime = 0; // ضربه‌ی سوم دوباره فوکوس نکند
    if (isBusy()) return; // حالت قرارگیری تتو مسلح است؛ همان کلیک باید تتو بگذارد

    const rect = dom.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const point = pick(raycaster);
    if (point) focusPoint(point);
  });

  return { update, focusPoint, goRegion, goDirection, reset, availableRegions, cancel };
}

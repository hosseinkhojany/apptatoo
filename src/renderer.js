// رندرر، صحنه، دوربین، نور و حلقه‌ی رندر ادیتور.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setupStudioLights, buildStudioEnvironment } from './studio.js?v=2';

/**
 * سه سطح کیفیت. گوشی مبنای طراحی است؛ دسکتاپ جوهر تیزتر و سایه‌ی بهتر می‌گیرد و رندر نرم‌افزاری
 * (سیستم بدون درایور گرافیک) سبک می‌ماند. با ?quality=phone|desktop|software می‌شود دستی انتخاب کرد.
 */
const TIERS = {
  software: { pixelRatio: 1, shadow: 1024, inkTile: 2048, lite: true },
  phone: { pixelRatio: 2, shadow: 1024, inkTile: 2048, lite: true },
  desktop: { pixelRatio: 2, shadow: 2048, inkTile: 4096, lite: false },
};

function detectTier(renderer) {
  const wanted = new URLSearchParams(location.search).get('quality');
  if (TIERS[wanted]) return wanted;
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|basic render|llvmpipe|software/i.test(name)) return 'software';
  const small = window.matchMedia('(max-width: 860px)').matches || navigator.maxTouchPoints > 0;
  return small || renderer.capabilities.maxTextureSize < 8192 ? 'phone' : 'desktop';
}

/**
 * اگر WebGL در دسترس نباشد خطا پرتاب می‌شود؛ main.js آن را به پیام گالری تبدیل می‌کند.
 * @param {HTMLElement} viewport
 */
export function createStage(viewport) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const tier = detectTier(renderer);
  const quality = { tier, ...TIERS[tier] };
  // سقف ۲: روی موبایل‌های با devicePixelRatio سه به بالا، رندر بی‌دلیل سنگین می‌شود
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // سایه فقط وقتی بدن تکان خورده باشد دوباره ساخته می‌شود (حلقه‌ی رندر پایین)
  renderer.shadowMap.autoUpdate = false;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x20232a);
  scene.environment = buildStudioEnvironment(renderer);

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
  studioLights.key.shadow.mapSize.set(quality.shadow, quality.shadow);
  studioLights.key.shadow.bias = -0.0004;
  studioLights.key.shadow.normalBias = 0.02;
  studioLights.key.shadow.radius = 3;

  // ---------- تغییر اندازه پنجره ----------
  function onResize() {
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    invalidate();
  }
  window.addEventListener('resize', onResize);

  // ---------- حلقه رندر ----------
  // تا وقتی گالری روی صفحه است، ادیتور نامرئی و بلور است. رندرکردن پشت یک لایه‌ی
  // blur یعنی مرورگر هر فریم کل canvas را دوباره تار می‌کند — بسیار سنگین و بی‌فایده.
  let renderPaused = true;
  // اگر نه بدن تکان بخورد، نه دوربین و نه تنظیمی عوض شود، فریم تازه‌ای رندر نمی‌شود
  let pending = 2;
  const clock = new THREE.Clock();
  const frameCallbacks = [];

  /** @param {boolean} [shapeChanged] بدن یا پوز عوض شده و سایه هم باید تازه شود */
  function invalidate(shapeChanged = false) {
    pending = 2;
    if (shapeChanged) renderer.shadowMap.needsUpdate = true;
  }

  renderer.setAnimationLoop(() => {
    if (renderPaused) return;
    const delta = Math.min(0.1, clock.getDelta());
    for (const cb of frameCallbacks) cb(delta);
    if (pending <= 0) return;
    pending--;
    renderer.render(scene, camera);
  });

  function resume() {
    if (!renderPaused) return;
    renderPaused = false;
    clock.getDelta(); // دور انداختن زمان انباشته، وگرنه انیمیشن با یک پرش شروع می‌شود
    onResize();
    invalidate(true);
  }

  onResize();
  return {
    renderer, scene, camera, controls, studioLights, quality, resume, invalidate,
    /** هر فریم پیش از رندر صدا زده می‌شود */
    onFrame: (cb) => { frameCallbacks.push(cb); },
  };
}

// نقطه‌ی ورود ادیتور سه‌بعدی: ماژول‌ها را به هم وصل می‌کند.
import * as THREE from 'three';
import { createStage } from './renderer.js';
import { loadBody, BODIES } from './body-loader.js';
import { createCameraNav, fullBodyView } from './camera-nav.js?v=2';
import { createTattooStore } from './tattoo-store.js';
import { createEditorUi, setHint } from './editor-ui.js';
import { createSceneIo } from './scene-io.js';
import { loadLocalPack } from './tattoo-library.js?v=6';
import { skinUniforms } from './skin.js?v=3';
import { api } from './api-client.js?v=2';

const modelStatusEl = document.getElementById('model-status');
const setStatus = (text) => { modelStatusEl.textContent = text; modelStatusEl.hidden = !text; };

let stage;
try {
  stage = createStage(document.getElementById('viewport'));
} catch (err) {
  // بدون WebGL کل ماژول نمی‌تواند ادامه دهد؛ به گالری خبر بدهیم که به‌جای
  // دکمه‌ی همیشه‌غیرفعال، پیام و دکمه‌ی تلاش دوباره نشان داده شود.
  setStatus('مدل سه‌بعدی در این مرورگر/دستگاه در دسترس نیست (WebGL روشن نیست)');
  window.dispatchEvent(new Event('app:model-error'));
  throw err;
}

const savedMatch = /^#saved=(\d{1,10})$/.exec(location.hash);
let current = { id: 'male', body: await loadBody(stage, { url: BODIES[0].url, setStatus }) };

{
  const view = fullBodyView(current.body.box, stage.camera);
  stage.camera.position.copy(view.position);
  stage.camera.near = Math.max(0.01, view.dist / 100);
  stage.camera.far = view.dist * 20;
  stage.camera.updateProjectionMatrix();
  stage.controls.target.copy(view.target);
  stage.controls.update();
}

let ui = null;
// پیش از رابط کاربری ساخته می‌شود تا شنونده‌ی دابل‌تپ قبل از شنونده‌ی قرارگیری اجرا شود
const cameraNav = createCameraNav({
  camera: stage.camera,
  controls: stage.controls,
  dom: stage.renderer.domElement,
  root: () => current.body.root,
  box: () => current.body.box,
  pick: (raycaster) => current.body.pick(raycaster)?.point || null,
  isBusy: () => Boolean(ui && ui.isBusy()),
});

const store = createTattooStore(stage);
store.setBody(current.body);

let switching = null;
/** بدن را عوض می‌کند؛ تتوها در همان نقطه‌ی بدن تازه می‌نشینند */
function switchBody(id) {
  const wanted = BODIES.find((b) => b.id === id);
  if (!wanted || id === current.id) return Promise.resolve();
  if (switching) return switching.then(() => switchBody(id));
  ui.setBusy(true);
  setStatus('در حال بارگذاری بدن…');
  switching = (async () => {
    const { animation } = current.body;
    const next = await loadBody(stage, { url: wanted.url, setStatus });
    current.body.dispose();
    current = { id, body: next };
    if (animation) next.playAnimation(animation);
    store.setBody(next);
    ui.setBody(next, id);
    stage.invalidate(true);
  })().finally(() => { switching = null; ui.setBusy(false); });
  return switching;
}

ui = createEditorUi({ stage, store, cameraNav, bodies: BODIES, onBody: switchBody });
ui.setBody(current.body, current.id);
const sceneIo = createSceneIo({ stage, store, ui, currentBody: () => current, switchBody });
await loadLocalPack();

stage.onFrame((delta) => {
  const posed = current.body.update(delta);
  // ناوبری خودش controls.update() را صدا می‌زند، مگر وقتی در حال tween باشد
  const moved = cameraNav.update(delta);
  if (posed || moved) stage.invalidate(posed);
});
// تا وقتی گالری روی صفحه است رندر متوقف می‌ماند
window.addEventListener('tattoo:apply', () => stage.resume());

// مدل و صحنه آماده‌اند؛ صفحه‌ی گالری از این به بعد اجازه‌ی ورود به ادیتور را می‌دهد
window.__modelReady = true;
window.dispatchEvent(new Event('app:model-ready'));

// برای تست خودکار
window.__debug = {
  THREE, stage, store, ui, cameraNav, skinUniforms, switchBody,
  scene: stage.scene, camera: stage.camera, controls: stage.controls, renderer: stage.renderer, studioLights: stage.studioLights,
  get body() { return current.body; },
  get modelRoot() { return current.body.root; },
  get mixer() { return current.body.mixer; },
  get animationActions() { return current.body.actions; },
};

// رابط عمومی برای پنل کاربری و تست
window.__apptatoo = {
  saveScene: sceneIo.buildScenePayload,
  loadScene: sceneIo.loadScene,
  captureThumb: sceneIo.captureThumb,
  revealEditor: sceneIo.revealEditor,
  api,
};

// بارگذاری طرح ذخیره‌شده از پنل کاربری (index.html#saved=ID)
if (savedMatch) {
  sceneIo.revealEditor();
  setHint('در حال بارگذاری طرح ذخیره‌شده…');
  (async () => {
    try {
      const d = await api('saved-designs.php?id=' + savedMatch[1]);
      if (!d || !d.scene_json) throw new Error('طرح پیدا نشد');
      const placed = await sceneIo.loadScene(JSON.parse(d.scene_json));
      setHint('طرح ذخیره‌شده بارگذاری شد (' + placed + ' تتو).');
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      setHint('بارگذاری طرح ذخیره‌شده ناموفق بود: ' + ((e && e.message) || 'خطای ناشناخته'));
    }
  })();
}

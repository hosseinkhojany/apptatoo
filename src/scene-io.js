// ذخیره و بازخوانی صحنه‌ی ادیتور (بدن، پوست، دوربین، تتوها) و دکمه‌ی «ذخیرهٔ طرح».
import * as THREE from 'three';
import { setHint, SKIN_SLIDER_DEFAULTS } from './editor-ui.js';
import { getSkinTone, setSkinTone } from './skin.js?v=3';
import { DEFAULT_TONE } from './skin-tone.js';
import { presetById } from './ink-ageing.js';
import { api } from './api-client.js?v=2';

const num = (value, fallback) => (value != null && Number.isFinite(Number(value)) ? Number(value) : fallback);

/**
 * صحنه‌ی خام (نسخه‌ی ۱ یا ۲) → شکل واحد. نسخه‌ی ۱ برای بدن قبلی ساخته شده و جای تتو در آن نقطه‌ی جهانی
 * است (where.world)؛ نسخه‌ی ۲ جای تتو را در UV پوست نگه می‌دارد.
 */
export function readScene(json) {
  if (!json || typeof json !== 'object') return null;
  const old = num(json.version, 1) < 2;
  const s = json.skin || {};
  // پیش‌فرض‌های نسخه‌ی ۱ (ریزبافت ۰ و پخش ۵۵) انتخاب کاربر نبوده‌اند؛ با پیش‌فرض تازه جایگزین می‌شوند
  const slider = (key, oldDefault) => {
    const v = num(s[key], null);
    return v === null || (old && v === oldDefault) ? SKIN_SLIDER_DEFAULTS[key] : v;
  };
  const list = Array.isArray(json.decals) ? json.decals : [];
  return {
    body: json.body === 'female' ? 'female' : 'male',
    tone: num(s.tone, DEFAULT_TONE),
    skin: { detailPct: slider('detailPct', 0), sssPct: slider('sssPct', 55), glossPct: slider('glossPct', 48) },
    camera: json.camera || {},
    tattoos: list.filter((it) => it && typeof it.src === 'string' && it.src).map((it) => {
      const preset = presetById(it.preset);
      const where = Array.isArray(it.uv) && Array.isArray(it.up)
        ? { uv: it.uv.map(Number), up: it.up.map(Number) }
        : { world: it.position, normal: it.normal };
      return {
        src: it.src,
        where,
        opts: {
          size: num(it.size, 0.15), rotation: num(it.rotation, 0), opacity: num(it.opacity, 0.9),
          preset: preset.id, age: num(it.age, preset.age), wrap: it.wrap,
          inkDensity: old ? preset.density : num(it.inkDensity, preset.density),
          inkSpread: old ? preset.spread : num(it.inkSpread, preset.spread),
        },
      };
    }).filter((it) => it.where.uv || (Array.isArray(it.where.world) && Array.isArray(it.where.normal))),
  };
}

export function createSceneIo({ stage, store, ui, currentBody, switchBody }) {
  const { renderer, scene, camera, controls } = stage;

  // ورود مستقیم از حساب کاربری به ادیتور (بدون عبور از انتخاب گالری)
  function revealEditor() {
    document.getElementById('screen-gallery')?.classList.add('hidden');
    document.getElementById('screen-editor')?.classList.add('revealed');
    stage.resume();
  }

  // اسنپ‌شات canvas به‌صورت dataURL (برای بندانگشتی طرح ذخیره‌شده)
  function captureThumb() {
    try {
      store.flush();
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/jpeg', 0.72);
    } catch {
      return '';
    }
  }

  function buildScenePayload() {
    return {
      version: 2,
      body: currentBody().id,
      skin: { tone: getSkinTone(), ...ui.skinSliders.read() },
      camera: { position: camera.position.toArray(), target: controls.target.toArray() },
      decals: store.tattoos.map((t) => ({
        src: t.src, uv: t.place.uv, up: t.place.up,
        size: t.size, rotation: t.rotation, opacity: t.opacity, wrap: t.wrap,
        preset: t.preset, age: t.age, inkDensity: t.inkDensity, inkSpread: t.inkSpread,
      })),
    };
  }

  /** نقطه‌ی جهانیِ صحنه‌ی قدیمی را به نزدیک‌ترین پوست بدن فعلی می‌برد */
  function anchorFromWorld({ world, normal }) {
    const point = new THREE.Vector3(...world.map(Number));
    const out = new THREE.Vector3(...normal.map(Number)).normalize();
    const { body } = currentBody();
    const ray = new THREE.Raycaster(point.clone().addScaledVector(out, 0.12), out.clone().negate());
    const hit = body.pick(ray);
    if (hit && hit.kind === 'skin' && hit.point.distanceTo(point) < 0.14) return hit.anchorFor(new THREE.Vector3(0, 1, 0));
    // عضو کمی جابه‌جاست: از چند زاویه‌ی نزدیک هم نگاه می‌کنیم
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = i * 2.399963; const r = 0.02 + 0.11 * Math.sqrt(i / 24);
      const side = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out));
      ray.ray.origin.copy(point).addScaledVector(out, 0.15).addScaledVector(side, r);
      const near = body.pick(ray);
      const d = near && near.kind === 'skin' ? near.point.distanceTo(point) : Infinity;
      if (d < 0.16 && (!best || d < best.d)) best = { d, near };
    }
    return best && best.near.anchorFor(new THREE.Vector3(0, 1, 0));
  }

  /**
   * بارگذاری یک صحنه‌ی کامل: بدن، پوست، تتوها و دوربین.
   * @returns {Promise<number | false>} تعداد تتوهای نشانده‌شده
   */
  async function loadScene(json) {
    const data = readScene(json);
    if (!data) return false;
    for (const t of store.tattoos.slice()) store.remove(t);
    ui.clearSelection();
    if (data.body !== currentBody().id) await switchBody(data.body);
    setSkinTone(data.tone);
    ui.syncTone();
    ui.skinSliders.write(data.skin);

    const jobs = [];
    for (const { src, where, opts } of data.tattoos) {
      const place = where.uv ? where : anchorFromWorld(where);
      if (!place) continue;
      const t = store.add(src, place, opts);
      ui.select(t);
      jobs.push(t.ready.then(() => 1, () => { store.remove(t); return 0; }));
    }
    const { position, target } = data.camera;
    if (Array.isArray(position)) camera.position.fromArray(position);
    if (Array.isArray(target)) controls.target.fromArray(target);
    controls.update();
    const placed = (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
    store.flush();
    if (store.tattoos.length === 0) ui.clearSelection(); else ui.renderPlacedList();
    stage.invalidate();
    return placed;
  }

  // دکمه‌ی «ذخیرهٔ طرح» — ورود لازم است
  const saveSceneBtn = document.getElementById('save-scene-btn');
  if (saveSceneBtn) {
    saveSceneBtn.addEventListener('click', async () => {
      if (store.tattoos.length === 0) {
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
      saveSceneBtn.disabled = true;
      try {
        const r = await api('saved-designs.php?action=save', {
          json: {
            title: 'طرح ' + new Date().toISOString().slice(0, 16).replace('T', ' '),
            scene_json: JSON.stringify(buildScenePayload()),
            thumb: captureThumb(),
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

  return { buildScenePayload, loadScene, captureThumb, revealEditor };
}

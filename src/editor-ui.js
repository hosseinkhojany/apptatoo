// پنل و تعامل‌های ادیتور: فهرست طرح‌ها، بدن و رنگ پوست، اسلایدرها، انیمیشن، نماها و قراردادن تتو با کلیک.
import * as THREE from 'three';
import { focusRegion, resetFocus, isFocused, getFocusedRegion, regionOfMesh } from './body-focus.js?v=5';
import { VIEW_DIRECTIONS, BODY_REGIONS } from './camera-nav.js?v=2';
import { setSkinParam, setSkinTone, getSkinTone, SKIN_DEFAULTS } from './skin.js?v=3';
import { SKIN_TONES, toneSwatch } from './skin-tone.js';
import { INK_PRESETS, ageLabel } from './ink-ageing.js';
import { subscribe } from './tattoo-library.js?v=6';

const ANIMATION_LABELS = {
  idle: 'ایستادن', idle_relaxed: 'ایستادن آرام', SambaDance: 'رقص سامبا', TPose: 'T-Pose',
  walk: 'راه رفتن', run: 'دویدن', agree: 'تأیید',
  headShake: 'رد با سر',
  // کلیپ داخلی خروجی Sketchfab/Mixamo همیشه همین نام را دارد
  'mixamo.com': 'ایستادن',
};
const CLIP_ORDER = ['mixamo.com', 'idle', 'idle_relaxed', 'SambaDance', 'TPose', 'walk', 'run', 'agree', 'headShake'];
const WRAP_MODES = [
  { id: 'single', label: 'تکی' },
  { id: 'band', label: 'بازوبند' },
  { id: 'sleeve', label: 'آستین کامل' },
];
// اسلایدر براقی: ۴۸ یعنی زبری طبیعی پوست
const GLOSS_NEUTRAL = 48;
export const SKIN_SLIDER_DEFAULTS = {
  detailPct: Math.round(SKIN_DEFAULTS.detailScale * 100),
  sssPct: Math.round(SKIN_DEFAULTS.sssStrength * 100),
  glossPct: GLOSS_NEUTRAL,
};

const $ = (id) => document.getElementById(id);

export function setHint(text) { $('hint').textContent = text; }

function button(label, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

/**
 * @param {object} opts
 * @param {ReturnType<import('./renderer.js').createStage>} opts.stage
 * @param {ReturnType<import('./tattoo-store.js').createTattooStore>} opts.store
 * @param {{id: string, label: string}[]} opts.bodies
 * @param {(id: string) => void} opts.onBody
 */
export function createEditorUi({ stage, store, cameraNav, bodies, onBody }) {
  const { renderer, camera } = stage;
  let body = null;
  let selected = null;

  // ---------- بدن و رنگ پوست ----------
  const bodyButtons = bodies.map((b) => {
    const btn = button(b.label, 'pick-item', () => onBody(b.id));
    btn.dataset.id = b.id;
    $('body-list').appendChild(btn);
    return btn;
  });
  const toneButtons = SKIN_TONES.map((tone) => {
    const btn = button('', 'tone-item', () => { setSkinTone(tone.id); syncTone(); stage.invalidate(); });
    btn.dataset.id = tone.id;
    btn.title = tone.label;
    btn.setAttribute('aria-label', 'رنگ پوست: ' + tone.label);
    btn.style.background = toneSwatch(tone);
    $('tone-list').appendChild(btn);
    return btn;
  });
  function syncTone() {
    toneButtons.forEach((b) => b.classList.toggle('selected', Number(b.dataset.id) === getSkinTone()));
  }
  syncTone();

  /** بعد از بارگذاری هر بدن صدا زده می‌شود */
  function setBody(next, id) {
    body = next;
    bodyButtons.forEach((b) => b.classList.toggle('selected', b.dataset.id === id));
    renderAnimations();
    renderRegions();
    syncFocus();
    if (selected) select(selected);
  }

  function setBusy(busy) { bodyButtons.forEach((b) => { b.disabled = busy; }); }

  // ---------- انیمیشن ----------
  function renderAnimations() {
    const order = (name) => (CLIP_ORDER.includes(name) ? CLIP_ORDER.indexOf(name) : 99);
    const names = [...body.actions.keys()].sort((a, b) => order(a) - order(b));
    $('animation-section').hidden = names.length === 0;
    $('animation-list').replaceChildren(...names.map((name) => button(ANIMATION_LABELS[name] || name,
      'anim-item' + (name === body.animation ? ' selected' : ''), () => { body.playAnimation(name); renderAnimations(); })));
  }

  // ---------- لیست طرح‌های تتو ----------
  let placingSrc = null;
  let movingTattoo = null;

  // مسلح‌کردن حالت قرارگیری: کلیک بعدی روی بدن، این طرح را می‌نشاند
  function armPlacement(src) {
    placingSrc = src;
    movingTattoo = null;
    if (body) body.highlightSkin(true);
    markDesign(src);
    setHint('روی نقطه‌ی دلخواه بدن ضربه بزنید');
    renderer.domElement.style.cursor = 'crosshair';
  }

  function disarm() {
    placingSrc = null;
    movingTattoo = null;
    body.highlightSkin(false);
    markDesign(null);
    renderer.domElement.style.cursor = '';
  }

  function markDesign(src) {
    document.querySelectorAll('.tattoo-item').forEach((el) => el.classList.toggle('selected', el.dataset.src === src));
  }

  // پنل کناری همان مخزنی را نشان می‌دهد که گالری صفحه‌ی اول پر می‌کند،
  // پس طرح اینترنتی یا آپلودی هم بلافاصله اینجا در دسترس است
  subscribe((items) => {
    $('tattoo-list').replaceChildren(...items.filter((item) => !item.id.startsWith('uploads:')).map((item) => {
      const btn = button('', 'tattoo-item' + (item.src === placingSrc ? ' selected' : ''), () => armPlacement(item.src));
      btn.title = item.label;
      btn.dataset.src = item.src;
      const img = document.createElement('img');
      img.src = item.thumb || item.src;
      img.alt = item.label;
      img.loading = 'lazy';
      btn.appendChild(img);
      return btn;
    }));
  });

  // انتخاب از صفحه‌ی گالری: مستقیم وارد حالت قرارگیری می‌شویم
  window.addEventListener('tattoo:apply', (e) => {
    armPlacement(e.detail.item.src);
    if (e.detail.warning) setHint(e.detail.warning);
  });

  // ---------- ناوبری نما ----------
  function syncFocus() {
    $('view-focus-row').style.display = isFocused() ? 'flex' : 'none';
    stage.invalidate();
  }
  const regionLabel = (id) => BODY_REGIONS.find((r) => r.id === id)?.label || id;

  for (const dir of VIEW_DIRECTIONS) $('view-dir-list').appendChild(button(dir.label, 'vt-btn', () => cameraNav.goDirection(dir.id)));
  $('view-dir-list').appendChild(button('نمای کامل', 'vt-btn vt-primary', () => {
    cameraNav.reset();
    resetFocus();
    syncFocus();
    setHint('نمای کامل بدن');
  }));

  // دکمه‌ی هر عضو: دوربین نزدیک می‌شود و همان عضو تنها قسمت واضح بدن می‌شود
  function renderRegions() {
    $('view-region-list').replaceChildren(...cameraNav.availableRegions().map((region) => button(region.label, 'vt-btn', () => {
      cameraNav.goRegion(region.id);
      focusRegion(region.id);
      syncFocus();
      setHint('فقط «' + region.label + '» واضح است؛ بقیه‌ی بدن محو شد');
    })));
  }

  $('focus-reset-btn').addEventListener('click', () => {
    resetFocus();
    syncFocus();
    setHint('نمای کامل بدن بازگشت');
  });

  // ---------- پنل تتوهای اعمال‌شده ----------
  function renderPlacedList() {
    $('placed-empty').hidden = store.tattoos.length > 0;
    $('placed-list').replaceChildren(...store.tattoos.map((t) => {
      const item = button('', 'placed-item' + (t === selected ? ' selected' : ''), () => select(t));
      const img = document.createElement('img');
      img.src = t.src;
      const label = document.createElement('span');
      label.textContent = 'تتو ' + t.id + (t.anchor ? '' : ' (زیر لباس این بدن)');
      item.append(img, label);
      return item;
    }));
  }

  // ---------- تنظیمات تتوی انتخاب‌شده ----------
  const percent = (v) => v + '٪';
  const SLIDERS = [
    { id: 'size', text: (v) => v + ' سانتی‌متر', read: (t) => t.size * 100, write: (v) => ({ size: v / 100 }) },
    { id: 'rotation', text: (v) => v + '°', read: (t) => THREE.MathUtils.radToDeg(t.rotation), write: (v) => ({ rotation: THREE.MathUtils.degToRad(v) }) },
    { id: 'age', text: (v) => ageLabel(v / 100), read: (t) => t.age * 100, write: (v) => ({ age: v / 100 }) },
    { id: 'opacity', text: percent, read: (t) => t.opacity * 100, write: (v) => ({ opacity: v / 100 }) },
    { id: 'ink-density', text: percent, read: (t) => t.inkDensity * 100, write: (v) => ({ inkDensity: v / 100 }) },
    { id: 'ink-spread', text: percent, read: (t) => t.inkSpread * 100, write: (v) => ({ inkSpread: v / 100 }) },
  ];
  for (const s of SLIDERS) {
    $(s.id).addEventListener('input', () => {
      const v = Number($(s.id).value);
      $(s.id + '-val').textContent = s.text(v);
      if (selected) store.update(selected, s.write(v));
    });
  }

  function select(t) {
    selected = t;
    $('editor').hidden = false;
    for (const s of SLIDERS) {
      const v = Math.round(s.read(t));
      $(s.id).value = v;
      $(s.id + '-val').textContent = s.text(v);
    }
    $('ink-preset-list').replaceChildren(...INK_PRESETS.map((p) => button(p.label, 'ink-item' + (t.preset === p.id ? ' selected' : ''), () => {
      store.update(t, { preset: p.id, inkDensity: p.density, inkSpread: p.spread, age: p.age });
      select(t);
    })));
    const canWrap = store.canWrap(t);
    $('wrap-list').replaceChildren(...WRAP_MODES.map((m) => {
      const btn = button(m.label, 'pick-item' + (t.wrap === m.id ? ' selected' : ''), () => {
        // اندازه در بازوبند یعنی ارتفاع نوار؛ مقدار تتوی تکی معمولاً برای آن بزرگ است
        store.update(t, { wrap: m.id, ...(m.id === 'band' && t.wrap === 'single' ? { size: Math.min(t.size, 0.06) } : {}) });
        if (m.id !== 'single') { resetFocus(); syncFocus(); }
        select(t);
      });
      btn.disabled = m.id !== 'single' && !canWrap;
      return btn;
    }));
    $('wrap-note').hidden = canWrap;
    renderPlacedList();
  }

  function clearSelection() {
    selected = null;
    $('editor').hidden = true;
    renderPlacedList();
  }

  $('move-btn').addEventListener('click', () => {
    if (!selected) return;
    movingTattoo = selected;
    placingSrc = null;
    body.highlightSkin(true);
    markDesign(null);
    setHint('برای جابجایی، روی نقطه‌ی جدید بدن کلیک کنید');
    renderer.domElement.style.cursor = 'crosshair';
  });
  $('delete-btn').addEventListener('click', () => {
    if (!selected) return;
    store.remove(selected);
    clearSelection();
  });

  // ---------- اسلایدرهای پوست (روی همه‌ی پوست و همه‌ی تتوها اثر دارند) ----------
  const SKIN_SLIDERS = [
    { id: 'skin-detail', key: 'detailPct', apply: (v) => setSkinParam('detailScale', v / 100) },
    { id: 'skin-sss', key: 'sssPct', apply: (v) => setSkinParam('sssStrength', v / 100) },
    // براقی بیشتر = زبری کمتر
    { id: 'skin-gloss', key: 'glossPct', apply: (v) => setSkinParam('roughBias', ((GLOSS_NEUTRAL - v) / 100) * 0.6) },
  ];
  const skinSliders = {
    read: () => Object.fromEntries(SKIN_SLIDERS.map((s) => [s.key, Number($(s.id).value)])),
    write: (values) => {
      for (const s of SKIN_SLIDERS) {
        $(s.id).value = String(values[s.key]);
        $(s.id + '-val').textContent = percent(values[s.key]);
        s.apply(values[s.key]);
      }
      stage.invalidate();
    },
  };
  for (const s of SKIN_SLIDERS) $(s.id).addEventListener('input', () => skinSliders.write(skinSliders.read()));
  skinSliders.write(SKIN_SLIDER_DEFAULTS);
  // فقط ظاهر پوست را برمی‌گرداند؛ تتوها، رنگ پوست و زاویه‌ی دوربین دست‌نخورده می‌مانند
  $('skin-reset-btn').addEventListener('click', () => skinSliders.write(SKIN_SLIDER_DEFAULTS));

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
    if (!body || dx * dx + dy * dy > 25) return; // درگ بوده، کلیک نبوده

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = body.pick(raycaster);

    // حالت عادی (نه قرارگیری، نه جابجایی): کلیک روی بدن = تمرکز روی همان ناحیه؛
    // باقی بدن کمی محو می‌شود. کلیک دوباره روی همان ناحیه = بازگشت به نمای کامل.
    if (!placingSrc && !movingTattoo) {
      const region = hit && hit.kind === 'skin' ? regionOfMesh(hit.mesh) : null;
      if (!region) return;
      if (isFocused() && getFocusedRegion() === region) {
        resetFocus();
        setHint('نمای کامل بدن بازگشت. برای تمرکز، روی هر قسمت بدن کلیک کنید');
      } else {
        focusRegion(region);
        setHint('فقط «' + regionLabel(region) + '» واضح است. دوباره روی همان قسمت کلیک کنید تا نمای کامل برگردد');
      }
      syncFocus();
      return;
    }

    if (!hit) { setHint('اینجا سطحی برای تتو نیست. روی خود بدن بزنید'); return; }
    if (hit.kind === 'garment') { setHint('اینجا لباس است. روی پوست بزنید'); return; }

    // «بالا»ی طرح همان بالای صفحه از دید کاربر است
    const anchor = hit.anchorFor(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
    let t = movingTattoo;
    if (t) {
      store.move(t, anchor);
      setHint('تتو جابجا شد. برای افزودن تتوی جدید، طرحی را انتخاب کنید');
    } else {
      t = store.add(placingSrc, anchor);
      setHint('تتو اضافه شد. حالا می‌توانید انیمیشن را پخش کنید تا تتو با بدن حرکت کند');
    }
    disarm();
    select(t);
    t.ready.then(() => {
      store.flush();
      // تتویی که از مرز ناحیه رد شده نباید نصفه محو شود
      const [region, ...others] = t.shape.regions;
      if (region && others.length === 0) focusRegion(region); else resetFocus();
      syncFocus();
    }).catch(() => {
      store.remove(t);
      if (selected === t) clearSelection();
      setHint('بارگذاری این طرح ناموفق بود. طرح دیگری را امتحان کنید');
    });
  });

  // لغو حالت قرارگیری/جابجایی با Escape
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || (!placingSrc && !movingTattoo)) return;
    disarm();
    setHint('لغو شد. یک طرح تتو را از لیست انتخاب کنید');
  });

  renderPlacedList();
  return {
    select, clearSelection, renderPlacedList, skinSliders, syncTone, setBody, setBusy,
    isBusy: () => Boolean(placingSrc || movingTattoo),
  };
}

// تتوهای روی بدن. هر تتو فقط داده است (طرح، جای UV، اندازه، سن و…)؛ چاپ در پوست کار ink-atlas.js است.
import { anchorToUv, anchorFromUv } from './rest-surface.js';
import { buildMap, buildPatch, buildWrap, limbAt, reachFor } from './ink-patch.js';
import { createInkAtlas } from './ink-atlas.js';
import { loadArt, releaseArt } from './ink-art.js';
import { inkLook, presetById, HEALED } from './ink-ageing.js';
import { getSkinDetailMap } from './skin.js?v=3';

/**
 * @typedef {object} Tattoo
 * @property {number} id
 * @property {string} src
 * @property {{uv: number[], up: number[]}} place جای تتو در UV پوست؛ بین بدن مرد و زن مشترک است
 * @property {number} size پهنا به متر (در حالت بازوبند: ارتفاع نوار)
 * @property {number} rotation رادیان
 * @property {number} opacity
 * @property {number} inkDensity
 * @property {number} inkSpread
 * @property {string} preset
 * @property {number} age صفر (تازه) تا یک (۱۰ سال و بیشتر)
 * @property {'single'|'band'|'sleeve'} wrap
 */

const SHAPE_KEYS = ['size', 'rotation', 'wrap'];
// وقتی تتو از نقشه‌ی ساخته‌شده بزرگ‌تر می‌شود، نقشه‌ی تازه این‌قدر بعد از آخرین حرکت اسلایدر ساخته می‌شود
const REMAP_DELAY_MS = 220;

export function createTattooStore(stage) {
  /** @type {Tattoo[]} */
  const tattoos = [];
  const { renderer, quality } = stage;
  const tileSize = Math.min(quality.inkTile, renderer.capabilities.maxTextureSize);
  let body = null;
  let nextId = 1;

  const atlas = createInkAtlas({
    renderer, tileSize, grain: getSkinDetailMap(renderer),
    onTile: (tile, maps) => { if (body) body.setInk(tile, maps); },
  });

  // تغییرهای پشت‌سرهم (مثلاً کشیدن اسلایدر) در یک فریم جمع می‌شوند
  const waiting = new Set();
  let queued = false;
  function schedule(t, shape) {
    t.reshape = t.reshape || shape;
    waiting.add(t);
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => work(false));
  }

  /** کارهای مانده را همین حالا و کامل انجام می‌دهد (پیش از گرفتن تصویر یا وقتی صفحه پنهان است) */
  function flush() {
    for (const t of tattoos) if (t.remap) { t.reshape = true; waiting.add(t); }
    work(true);
  }

  function work(complete) {
    queued = false;
    for (const t of waiting) if (t.art && tattoos.includes(t)) print(t, complete);
    waiting.clear();
    if (atlas.flush() > 0) stage.invalidate();
  }

  /** نقشه‌ی پوست دور تتو؛ موقع کشیدن اسلایدر موقتاً همان نقشه‌ی قبلی استفاده می‌شود */
  function mapFor(t, reach, complete) {
    clearTimeout(t.remap);
    t.remap = 0;
    const usable = t.map && t.map.anchor === t.anchor;
    if (usable && t.map.reach >= reach) return t.map;
    if (usable && !complete) {
      t.remap = setTimeout(() => { t.reshape = true; waiting.add(t); work(true); }, REMAP_DELAY_MS);
      return t.map;
    }
    // کمی بزرگ‌تر از نیاز، تا بزرگ‌کردن‌های کوچک نقشه‌ی تازه نخواهد
    t.map = buildMap(body.surface, t.anchor, reach * (reach > 0.3 ? 1.05 : 1.25));
    return t.map;
  }

  function print(t, complete) {
    const job = { art: t.art, look: inkLook(t) };
    if (t.reshape) {
      t.reshape = false;
      const wrapped = t.wrap !== 'single' && t.anchor
        ? buildWrap(body.surface, t.anchor, { mode: t.wrap, size: t.size, aspect: t.art.aspect, rotation: t.rotation }) : null;
      if (wrapped) {
        t.shape = { patch: wrapped.tiles, widthMm: wrapped.girth * 1000, heightMm: wrapped.height * 1000, repeat: wrapped.repeat, stretch: wrapped.stretch, regions: wrapped.regions };
      } else if (t.anchor) {
        const height = t.size / t.art.aspect;
        const patch = buildPatch(body.surface, mapFor(t, reachFor(t.size, height), complete), { width: t.size, height, rotation: t.rotation });
        t.shape = { patch: patch.tiles, widthMm: t.size * 1000, heightMm: height * 1000, repeat: undefined, stretch: patch.stretch, regions: patch.regions };
      } else {
        t.shape = { patch: new Map(), widthMm: 1, heightMm: 1, repeat: undefined, stretch: 0, regions: new Set() };
      }
      job.patch = t.shape.patch;
    }
    const metres = [...t.shape.patch.keys()].map((name) => body.tiles.get(name).metres);
    job.mmPerPixel = (metres.length ? Math.min(...metres) : 1) * 1000 / tileSize;
    Object.assign(job, { widthMm: t.shape.widthMm, heightMm: t.shape.heightMm, repeat: t.shape.repeat });
    atlas.set(t.id, job);
  }

  /**
   * @param {string} src
   * @param {import('./rest-surface.js').Anchor | {uv: number[], up: number[]}} where
   * @param {Partial<Tattoo>} [opts]
   * @returns {Tattoo} ready وقتی برآورده می‌شود که طرح بارگذاری و چاپ شده باشد
   */
  function add(src, where, opts = {}) {
    const preset = presetById(opts.preset);
    const pickNumber = (value, fallback) => (Number.isFinite(value) ? value : fallback);
    const t = {
      id: nextId++, src, art: null, reshape: true, shape: null, map: null, remap: 0,
      ...locate(where),
      size: pickNumber(opts.size, 0.15),
      rotation: pickNumber(opts.rotation, 0),
      opacity: pickNumber(opts.opacity, 0.9),
      preset: preset.id,
      inkDensity: pickNumber(opts.inkDensity, preset.density),
      inkSpread: pickNumber(opts.inkSpread, preset.spread),
      age: pickNumber(opts.age, preset.age ?? HEALED),
      wrap: opts.wrap === 'band' || opts.wrap === 'sleeve' ? opts.wrap : 'single',
    };
    tattoos.push(t);
    t.ready = loadArt(src).then((art) => {
      if (!tattoos.includes(t)) { releaseArt(src, art); return; } // تا بارگذاری تمام شود حذف شده است
      t.art = art;
      schedule(t, true);
    });
    t.ready.catch(() => {}); // خطا را فراخوان از روی ready می‌فهمد
    return t;
  }

  function locate(where) {
    if (where.uv) return { place: { uv: where.uv, up: where.up }, anchor: anchorFromUv(body.surface, where) };
    return { place: anchorToUv(body.surface, where), anchor: where };
  }

  function move(t, anchor) {
    Object.assign(t, locate(anchor));
    if (t.wrap !== 'single' && !limbAt(body.surface, anchor)) t.wrap = 'single';
    schedule(t, true);
  }

  /** @param {Partial<Tattoo>} changes */
  function update(t, changes) {
    Object.assign(t, changes);
    schedule(t, SHAPE_KEYS.some((key) => key in changes));
  }

  function remove(t) {
    const i = tattoos.indexOf(t);
    if (i < 0) return;
    tattoos.splice(i, 1);
    waiting.delete(t);
    clearTimeout(t.remap);
    atlas.remove(t.id);
    if (t.art) releaseArt(t.src, t.art);
    if (atlas.flush() > 0) stage.invalidate();
  }

  /** همه‌ی تتوها روی بدن تازه، در همان نقطه‌ی آناتومیک، دوباره چاپ می‌شوند */
  function setBody(next) {
    body = next;
    atlas.reset();
    atlas.setDermis(next.skinMean);
    for (const t of tattoos) {
      t.anchor = anchorFromUv(next.surface, t.place);
      schedule(t, true);
    }
  }

  return {
    tattoos, add, move, update, remove, setBody, flush, atlas,
    /** بازوبند و آستین فقط روی بازو و پا معنا دارد */
    canWrap: (t) => Boolean(t.anchor && limbAt(body.surface, t.anchor)),
  };
}

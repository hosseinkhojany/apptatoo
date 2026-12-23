// مخزن مشترک طرح‌های تتو. هم گالری (صفحه اول) و هم پنل ادیتور از همین لیست می‌خوانند،
// پس طرحی که از اینترنت یا گالری گوشی اضافه شود، بلافاصله در هر دو جا دیده می‌شود.

import { uploadUrl } from './uploads-config.js?v=2';

export const TATTOO_DIR = 'assets/tattoos/';

// اگر manifest.json خوانده نشود
const FALLBACK_FILES = ['dotwork-mandala.webp', 'moon-mountains.webp', 'shaded-rose.webp', 'geometric-wolf.webp'];

/** @typedef {{id: string, src: string, thumb?: string, label: string, colour?: boolean, origin: 'local'|'online'|'upload', credit?: string, link?: string}} TattooItem */

/** @type {TattooItem[]} */
const items = [];
const listeners = new Set();

export function getItems() {
  return items.slice();
}

/** @param {(items: TattooItem[]) => void} fn */
export function subscribe(fn) {
  listeners.add(fn);
  fn(items.slice());
  return () => listeners.delete(fn);
}

function emit() {
  const snapshot = items.slice();
  for (const fn of listeners) fn(snapshot);
}

/** @param {TattooItem} item */
export function addItem(item) {
  const existing = items.find((i) => i.id === item.id);
  if (existing) return existing;
  items.push(item);
  emit();
  return item;
}

/** @param {TattooItem[]} batch */
export function addItems(batch) {
  let changed = false;
  for (const item of batch) {
    if (items.some((i) => i.id === item.id)) continue;
    items.push(item);
    changed = true;
  }
  if (changed) emit();
}

export function findItem(id) {
  return items.find((i) => i.id === id) || null;
}

let localPackPromise = null;
let colourPack = [];

/** طرح‌های همراه اپلیکیشن را از manifest.json می‌خواند (یک‌بار). */
export function loadLocalPack() {
  if (localPackPromise) return localPackPromise;
  localPackPromise = (async () => {
    let files = FALLBACK_FILES;
    try {
      const res = await fetch(TATTOO_DIR + 'manifest.json');
      if (res.ok) files = await res.json();
    } catch {
      // بدون manifest هم لیست پیش‌فرض کار می‌کند
    }
    const items = files.map((entry) => {
      const { file, thumb, label, colour } = typeof entry === 'string' ? { file: entry } : entry;
      return {
        id: 'local:' + file,
        src: TATTOO_DIR + file,
        thumb: thumb ? TATTOO_DIR + thumb : undefined,
        label: label || file.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        colour: Boolean(colour),
        origin: 'local',
      };
    });
    addItems(items.filter((item) => !item.colour));
    colourPack = items.filter((item) => item.colour);
    await loadSiteUploads();
    return getItems();
  })();
  return localPackPromise;
}

/** طرح‌های رنگی همراه اپ فقط وقتی اضافه می‌شوند که قفل طرح‌های رنگی باز باشد. */
export async function unlockColourPack() {
  await loadLocalPack();
  addItems(colourPack);
}

/** عکس‌های /uploads سایت را به طرح‌های آماده اضافه می‌کند. */
async function loadSiteUploads() {
  let files = [];
  try {
    const res = await fetch('uploads-list.php');
    if (!res.ok) return;
    files = await res.json();
  } catch {
    return;
  }
  if (!Array.isArray(files)) return;
  addItems(files.filter((file) => typeof file === 'string').map((file) => {
    const src = uploadUrl(file);
    const name = file.split('/').pop() || file;
    return {
      id: 'uploads:' + file,
      src,
      label: name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
      origin: 'local',
    };
  }));
}

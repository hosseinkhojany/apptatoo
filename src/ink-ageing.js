// سن تتو → پارامترهای جوهر. تابع خالص، بدون وابستگی به Three.js.
//
// عددها برآورد دیداری‌اند، نه پیش‌بینی پزشکی: رنگدانه با گذشت زمان پخش می‌شود (لبه نرم‌تر)، بخشی از آن
// پاک می‌شود (کم‌رنگ‌تر) و زیر بافت بیشتری دیده می‌شود (خاکستری-آبی‌تر). زرد و قرمز و سفید زودتر از
// مشکی و آبی می‌پرند.

/** ایست‌های اسلایدر «سن تتو»؛ at بین ۰ و ۱ */
export const AGE_STOPS = [
  { id: 'fresh', at: 0, label: 'تازه', spreadMm: 0.08, density: 1.0, haze: 0.1, warmFade: 1.0, coolFade: 1.0, fresh: 1 },
  { id: 'healed', at: 1 / 3, label: 'ترمیم‌شده', spreadMm: 0.16, density: 0.88, haze: 0.32, warmFade: 0.95, coolFade: 0.98, fresh: 0 },
  { id: 'years5', at: 2 / 3, label: '۵ سال', spreadMm: 0.32, density: 0.7, haze: 0.6, warmFade: 0.72, coolFade: 0.9, fresh: 0 },
  { id: 'years10', at: 1, label: '۱۰ سال و بیشتر', spreadMm: 0.55, density: 0.54, haze: 0.8, warmFade: 0.5, coolFade: 0.8, fresh: 0 },
];

export const HEALED = AGE_STOPS[1].at;

const KEYS = ['spreadMm', 'density', 'haze', 'warmFade', 'coolFade'];

/** @param {number} age صفر تا یک */
export function ageing(age) {
  const a = Math.min(1, Math.max(0, Number.isFinite(age) ? age : HEALED));
  let k = 1;
  while (k < AGE_STOPS.length - 1 && a > AGE_STOPS[k].at) k++;
  const from = AGE_STOPS[k - 1]; const to = AGE_STOPS[k];
  const s = (a - from.at) / (to.at - from.at);
  const out = {};
  for (const key of KEYS) out[key] = from[key] + (to[key] - from[key]) * s;
  // سرخی و برق فقط چند هفته‌ی اول است و سریع‌تر از بقیه محو می‌شود
  out.fresh = Math.max(0, 1 - a / (HEALED * 0.75));
  return out;
}

export function ageLabel(age) {
  return AGE_STOPS.reduce((best, s) => (Math.abs(s.at - age) < Math.abs(best.at - age) ? s : best)).label;
}

/** پریست‌های قدیمی «نوع جوهر»؛ مقدار ذخیره‌شده در صحنه‌های قبلی هم همین شناسه‌هاست */
export const INK_PRESETS = [
  { id: 'fresh', label: 'جوهر تازه', density: 0.92, spread: 0.30, age: HEALED, tint: [1, 0.985, 0.955] },
  { id: 'aged', label: 'جوهر کهنه', density: 0.92, spread: 0.34, age: 1, tint: [1, 0.985, 0.955] },
  { id: 'grey', label: 'سایه‌ی خاکستری', density: 0.60, spread: 0.30, age: HEALED, tint: [1, 0.96, 0.90] },
];

export const presetById = (id) => INK_PRESETS.find((p) => p.id === id) || INK_PRESETS[0];

/**
 * همه‌ی تنظیمات یک تتو → عددهایی که ink-atlas.js لازم دارد.
 * @param {{age: number, inkDensity: number, inkSpread: number, opacity: number, preset: string}} t
 */
export function inkLook(t) {
  const a = ageing(t.age);
  return {
    // اسلایدر «نرمی لبه»: ۳۰٪ یعنی همان پخش طبیعیِ سن تتو
    spreadMm: a.spreadMm * (0.25 + 2.5 * t.inkSpread),
    density: a.density * (t.inkDensity / 0.92) * (t.opacity / 0.9),
    haze: a.haze, warmFade: a.warmFade, coolFade: a.coolFade, fresh: a.fresh,
    tint: presetById(t.preset).tint,
  };
}

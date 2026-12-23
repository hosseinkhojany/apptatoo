// رنگ پوست. رنگدانه‌ی ملانین در لایه‌ی رویی پوست و بالای جوهر است؛ پس همین ضریب هم رنگ پوست را می‌سازد
// و هم رنگ جوهرِ زیر آن را تیره و گرم می‌کند. یک بافت پوست برای همه‌ی رنگ‌ها کافی است.

/** target: بازتاب میانگین پوست در نور خطی */
export const SKIN_TONES = [
  { id: 1, label: 'خیلی روشن', target: [0.70, 0.455, 0.345] },
  { id: 2, label: 'روشن', target: [0.60, 0.355, 0.240] },
  { id: 3, label: 'گندمی', target: [0.485, 0.262, 0.160] },
  { id: 4, label: 'سبزه', target: [0.340, 0.172, 0.096] },
  { id: 5, label: 'قهوه‌ای', target: [0.165, 0.079, 0.044] },
  { id: 6, label: 'تیره', target: [0.062, 0.032, 0.021] },
];

export const DEFAULT_TONE = 2;

export const toneById = (id) => SKIN_TONES.find((t) => t.id === Number(id)) || SKIN_TONES[DEFAULT_TONE - 1];

/** ضریب لایه‌ی رویی نسبت به میانگین بافت پوست مدل */
export function toneFilter(id, textureMean) {
  return toneById(id).target.map((v, i) => v / Math.max(0.02, textureMean[i]));
}

/** رنگ نمونه برای دکمه‌ی انتخاب (sRGB) */
export function toneSwatch(tone) {
  const css = tone.target.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
  return `rgb(${css.join(',')})`;
}

// صحنه‌های ثابت برای مقایسه‌ی قبل و بعد. جای تتو با نقطه‌ی جهانی داده شده و روی نزدیک‌ترین پوست می‌نشیند.
const chart = './chart.svg';
const colour = './chart-colour.svg';
const design = (name) => '../../assets/tattoos/' + name + '.webp';
const at = (src, position, normal, size, more = {}) => ({ src: new URL(src, import.meta.url).href, position, normal, size, preset: 'fresh', age: 1 / 3, ...more });
const view = (position, target) => ({ position, target });

export const scenes = {
  chest: { decals: [at(chart, [0.02, 1.3, 0.14], [0, 0, 1], 0.1)], camera: view([0.03, 1.31, 0.52], [0.015, 1.3, 0.08]) },
  elbow: { decals: [at(chart, [-0.25, 1.13, 0.06], [0, 0, 1], 0.1)], camera: view([-0.3, 1.14, 0.46], [-0.25, 1.13, 0]) },
  back: { decals: [at(chart, [0, 1.3, -0.14], [0, 0, -1], 0.3)], camera: view([0.05, 1.34, -0.85], [0, 1.28, 0]) },
  thigh: { decals: [at(chart, [-0.11, 0.62, 0.1], [0, 0, 1], 0.12)], camera: view([-0.16, 0.66, 0.62], [-0.11, 0.62, 0]) },
  calf: { decals: [at(chart, [-0.13, 0.32, -0.08], [0, 0, -1], 0.1)], camera: view([-0.2, 0.36, -0.5], [-0.13, 0.32, 0]) },
  band: { decals: [at(chart, [-0.22, 1.26, 0.06], [-0.3, 0, 1], 0.05, { wrap: 'band' })], camera: view([-0.5, 1.28, 0.45], [-0.21, 1.25, 0]) },
  sleeve: { decals: [at(chart, [-0.22, 1.26, 0.06], [-0.3, 0, 1], 0.12, { wrap: 'sleeve' })], camera: view([-0.85, 1.2, 0.7], [-0.24, 1.1, 0]) },
  fresh: { decals: [at(chart, [0.02, 1.3, 0.14], [0, 0, 1], 0.1, { age: 0 })], camera: view([0.03, 1.31, 0.52], [0.015, 1.3, 0.08]) },
  years10: { decals: [at(chart, [0.02, 1.3, 0.14], [0, 0, 1], 0.1, { age: 1 })], camera: view([0.03, 1.31, 0.52], [0.015, 1.3, 0.08]) },
  colourLight: { skin: { tone: 2 }, decals: [at(colour, [0.02, 1.3, 0.14], [0, 0, 1], 0.1)], camera: view([0.03, 1.31, 0.52], [0.015, 1.3, 0.08]) },
  colourDark: { skin: { tone: 6 }, decals: [at(colour, [0.02, 1.3, 0.14], [0, 0, 1], 0.1)], camera: view([0.03, 1.31, 0.52], [0.015, 1.3, 0.08]) },
  showChest: { decals: [at(design('dotwork-mandala'), [0, 1.33, 0.14], [0, 0, 1], 0.17), at(design('moon-mountains'), [-0.26, 1.02, 0.07], [0, 0, 1], 0.085), at(design('star-sleeve'), [0.23, 1.25, 0.05], [0.4, 0, 1], 0.13, { wrap: 'sleeve' })], camera: view([0.18, 1.32, 1.05], [0, 1.2, 0]) },
  showBack: { decals: [at(design('winged-back'), [0, 1.3, -0.14], [0, 0, -1], 0.4), at(design('blackwork-band'), [0.24, 1.2, -0.05], [0.3, 0, -1], 0.055, { wrap: 'band' })], camera: view([-0.1, 1.32, -1.05], [0, 1.2, 0]) },
  showArm: { decals: [at(design('shaded-rose'), [-0.24, 1.33, 0.05], [-0.8, 0, 0.6], 0.12), at(design('geometric-wolf'), [-0.27, 1.02, 0.06], [-0.2, 0, 1], 0.09)], camera: view([-0.72, 1.24, 0.48], [-0.22, 1.18, 0]) },
  showLeg: { decals: [at(design('colour-lotus'), [-0.13, 0.62, 0.1], [-0.2, 0, 1], 0.14), at(design('colour-butterfly'), [0.13, 0.34, 0.08], [0.2, 0, 1], 0.09), at(design('fine-botanical'), [-0.13, 0.3, 0.08], [-0.2, 0, 1], 0.13)], camera: view([-0.1, 0.55, 1.05], [0, 0.45, 0]) },
  body: { decals: [], camera: view([0.75, 1.15, 2.35], [0, 0.93, 0]) },
};

/** صحنه را در پنجره‌ی ادیتور می‌چیند: پنل‌ها پنهان، بدن بی‌حرکت، دوربین ثابت */
export async function show(win, name, body = 'male') {
  const { [name]: scene } = scenes;
  const { __debug: d, __apptatoo: app } = win;
  app.revealEditor();
  for (const id of ['panel', 'view-tools', 'hint', 'model-status']) win.document.getElementById(id).style.display = 'none';
  win.dispatchEvent(new win.Event('resize'));
  if (d.body) { d.mixer.setTime(0.5); d.body.setStill(true); }
  await d.switchBody(body);
  d.mixer.setTime(0.5);
  d.body.setStill(true);
  d.modelRoot.updateMatrixWorld(true);
  const placed = await app.loadScene({ version: 2, body, ...scene });
  win.document.getElementById('focus-reset-btn').click();
  d.stage.invalidate(true);
  return placed;
}

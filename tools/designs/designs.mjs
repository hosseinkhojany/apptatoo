// The ten bundled sample designs. All original, drawn in code. 1000 units wide unless noted.
import {
  random, TAU, rad, f, pt, lerp, polar, line, stroke, solid, cover, circle, bezier, petal, inside, bounds, stipple, shade, wash, tint, clip, feather,
} from './draw.mjs';

const ring = (n, fn, offset = 0) => Array.from({ length: n }, (_, i) => fn(((i + offset) / n) * TAU - Math.PI / 2, i)).join('');

// ---------- 1. dotwork mandala ----------
export function mandala(cx = 500, cy = 500, k = 1, seed = 11) {
  const rnd = random(seed);
  const R = (r) => r * k;
  let s = '';
  // outer crown
  s += ring(16, (a) => { const p = petal(cx, cy, a, R(300), R(470), R(52), { base: 0.75, belly: 0.4 }); return cover(line(p, true), 4.5 * k) + shade(rnd, p, polar(cx, cy, R(296), a), R(150), { gap: 4 * k, dot: 2.6 * k }) + stroke(line([polar(cx, cy, R(330), a), polar(cx, cy, R(446), a)]), 2.4 * k) + circle(...polar(cx, cy, R(484), a), R(5)); }, 0.5);
  s += ring(16, (a) => { const p = petal(cx, cy, a, R(262), R(412), R(58), { base: 0.8, belly: 0.42 }); const q = petal(cx, cy, a, R(300), R(384), R(25), { base: 0.3 }); return cover(line(p, true), 5.5 * k) + shade(rnd, p, polar(cx, cy, R(258), a), R(120), { from: 1, power: 1.1, gap: 3.7 * k, dot: 2.8 * k }) + `<path d="${line(q, true)}" fill="#111"/>` + stroke(line([polar(cx, cy, R(412), a), polar(cx, cy, R(440), a)]), 3 * k); });
  s += `<circle cx="${cx}" cy="${cy}" r="${R(272)}" fill="#fff" stroke="#111" stroke-width="${f(9 * k)}"/>` + circle(cx, cy, R(259), 2.4 * k);
  // lace ring
  s += ring(32, (a) => { const c = polar(cx, cy, R(243), a); return circle(...c, R(12), 2.6 * k) + circle(...c, R(4.4)); });
  s += circle(cx, cy, R(226), 4.5 * k);
  s += ring(12, (a) => { const p = petal(cx, cy, a, R(112), R(222), R(48), { base: 0.7 }); const q = petal(cx, cy, a, R(128), R(196), R(27), { base: 0.6 }); return cover(line(p, true), 4.5 * k) + `<path d="${line(q, true)}" fill="none" stroke="#111" stroke-width="${f(2 * k)}"/>` + shade(rnd, p, polar(cx, cy, R(108), a), R(92), { gap: 3.6 * k, dot: 2.7 * k }) + solid(line(petal(cx, cy, a, R(198), R(220), R(9)), true)); }, 0.5);
  s += ring(12, (a) => solid(line(petal(cx, cy, a, R(112), R(178), R(13), { base: 0.5 }), true)));
  s += `<circle cx="${cx}" cy="${cy}" r="${R(112)}" fill="#fff" stroke="#111" stroke-width="${f(7 * k)}"/>` + circle(cx, cy, R(101), 2 * k);
  s += ring(24, (a) => circle(...polar(cx, cy, R(91), a), R(3.6)));
  s += ring(8, (a) => { const p = petal(cx, cy, a, R(20), R(82), R(28), { base: 0.4 }); return cover(line(p, true), 3.4 * k) + shade(rnd, p, [cx, cy], R(66), { gap: 3.4 * k, dot: 2.5 * k }); });
  s += ring(8, (a) => solid(line(petal(cx, cy, a, R(20), R(56), R(7)), true)), 0.5);
  return s + `<circle cx="${cx}" cy="${cy}" r="${R(21)}" fill="#fff" stroke="#111" stroke-width="${f(4 * k)}"/>` + circle(cx, cy, R(9));
}

// ---------- 2. moon over mountains ----------
function moonMountains() {
  const rnd = random(5);
  const [cx, cy, R] = [500, 500, 392];
  const disc = `M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
  let sky = wash(disc, cx + 260, cy + 280, 640, 0.95, 0.5);
  for (let i = 0; i < 30; i++) { // craters: a shallow bowl, darker on the side facing the light, with a thin lit rim
    const [x, y] = polar(cx - 20, cy - 80, Math.sqrt(rnd()) * 300, rnd() * TAU); const r = 9 + rnd() ** 2 * 58;
    const bowl = `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    sky += wash(bowl, x - r * 0.7, y - r * 0.7, r * 1.5, 0.3, 0.45) + stroke(line(Array.from({ length: 9 }, (_, k) => polar(x, y, r, 2.6 + k * 0.25))), 1.6, 'stroke-opacity="0.5"');
  }
  sky += stipple(rnd, [100, 100, 900, 900], (x, y) => { const d = Math.hypot(x - cx, y - cy); if (d > R) return 0; const lit = Math.hypot(x - cx + 170, y - cy + 160) / (R * 1.7); return Math.max(0, lit - 0.25) ** 1.5 * 1.1; }, { gap: 4.4, dot: 3.2 });
  const ridge = (points, rough, seed) => { // fractal ridge line
    const r = random(seed); let p = points;
    for (let k = 0; k < 5; k++) p = p.flatMap(([x, y], i) => { if (i === p.length - 1) return [[x, y]]; const [u, v] = p[i + 1]; return [[x, y], [(x + u) / 2 + (r() - 0.5) * rough / 2 ** k, (y + v) / 2 + (r() - 0.5) * rough / 2 ** k]]; });
    return p;
  };
  const range = (points, peaks, base, dark, seed) => {
    const top = ridge(points, 46, seed); const area = line([...top, [950, 990], [50, 990]], true);
    let s = `<path d="${area}" fill="#fff"/>`;
    for (const [px, py, h] of peaks) { // shaded side falls to the right of every summit
      const side = ridge([[px, py], [px + h * 0.05, py + h * 0.3], [px - h * 0.08, py + h * 0.62], [px + h * 0.06, py + h]], 26, seed + px);
      const face = line([...side, [px + h * 1.25, py + h], [px + h * 0.62, py + h * 0.45]], true);
      s += clip(area, wash(face, px, py, h * 1.35, dark, 0.8));
      const r = random(seed + py); let d = '';
      for (let i = 0; i < 46; i++) { const t = 0.05 + r() * 0.9; const x = px + h * t * (0.05 + r() * 0.85); const y = py + h * t; const l = 14 + r() * 34; d += `M${pt(x, y)}l${pt(l * 0.5, l)}`; }
      s += clip(area, clip(face, `<path d="${d}" stroke="#111" stroke-width="3" stroke-opacity="0.85" fill="none" stroke-linecap="round"/>`));
    }
    return s + stroke(line(top), 5);
  };
  let s = sky;
  s += range([[90, 660], [230, 500], [330, 590], [470, 380], [600, 560], [700, 470], [910, 680]], [[230, 500, 230], [470, 380, 330], [700, 470, 250]], 990, 0.72, 3);
  s += range([[80, 760], [260, 640], [400, 740], [560, 600], [720, 730], [920, 690]], [[260, 640, 200], [560, 600, 260]], 990, 0.95, 8);
  for (let i = 0; i < 44; i++) { // pines
    const x = 120 + i * 18 + rnd() * 9; const h = 70 + rnd() * 74; const y = 890 - Math.sqrt(Math.max(0, 1 - ((x - 500) / 400) ** 2)) * 26 + rnd() * 14;
    let d = `M${pt(x, y - h)}`; const n = 7;
    for (let j = 1; j <= n; j++) { const w = (j / n) ** 1.1 * h * 0.21; d += `L${pt(x + w, y - h + (j / n) * h)}L${pt(x + w * 0.42, y - h + (j / n) * h - 3)}`; }
    for (let j = n; j >= 1; j--) { const w = (j / n) ** 1.1 * h * 0.21; d += `L${pt(x - w * 0.42, y - h + (j / n) * h - 3)}L${pt(x - w, y - h + (j / n) * h)}`; }
    s += solid(d + 'Z');
  }
  s += solid('M60 862Q500 838 940 862V1000H60Z');
  s = clip(disc, s) + stroke(disc, 9) + circle(cx, cy, R + 16, 2.6);
  s += ring(48, (a, i) => { const long = i % 4 === 0; const r0 = R + 30; const r1 = r0 + (long ? 46 : i % 2 ? 14 : 24); return stroke(line([polar(cx, cy, r0, a), polar(cx, cy, r1, a)]), long ? 5 : 3) + (long ? solid(line(petal(cx, cy, a, r1 - 4, r1 + 26, 6), true)) : ''); });
  return s;
}

// ---------- 3. fine-line botanical ----------
function botanical() {
  const rnd = random(21);
  const stem = [...bezier([[430, 985], [640, 760], [330, 560], [500, 330]], 60), ...bezier([[500, 330], [560, 270], [520, 200], [540, 130]], 30).slice(1)];
  const dir = (i) => { const [a, b] = [stem[Math.max(0, i - 1)], stem[Math.min(stem.length - 1, i + 1)]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  const leaf = (x, y, a, L, w) => {
    const at = (t, s) => { const bend = Math.sin(t * Math.PI) * L * 0.09; return [x + t * L * Math.cos(a) - (s + bend) * Math.sin(a), y + t * L * Math.sin(a) + (s + bend) * Math.cos(a)]; };
    const half = (t) => w * Math.sin(Math.PI * t ** 0.78) ** 0.95 * 0.5;
    const n = 22; const up = []; const down = [];
    for (let i = 0; i <= n; i++) { up.push(at(i / n, -half(i / n))); down.push(at(i / n, half(i / n))); }
    const poly = [...up, ...down.reverse()]; const d = line(poly, true);
    let veins = ''; let hatch = '';
    for (let i = 1; i < 8; i++) { const t = i / 8.6; for (const s of [-1, 1]) veins += `M${pt(...at(t, 0))}Q${pt(...at(t + 0.07, s * half(t) * 0.55))} ${pt(...at(Math.min(0.98, t + 0.13), s * half(t + 0.1) * 0.9))}`; }
    for (let i = 2; i < 46; i++) { const t = i / 48; const l = 0.25 + rnd() * 0.45; hatch += `M${pt(...at(t, half(t) * 0.06))}L${pt(...at(Math.min(0.99, t + 0.05), half(t) * l))}`; }
    return cover(d, 0.1) + clip(d, `<path d="${hatch}" stroke="#111" stroke-width="1.5" stroke-opacity="0.8" fill="none"/>`) + shade(rnd, poly, [x, y], L * 0.42, { from: 0.8, gap: 4.6, dot: 2.3 }) + stroke(veins, 1.7) + stroke(line(Array.from({ length: 14 }, (_, i) => at((i / 13) * 0.96, 0))), 2.6) + stroke(d, 3.4);
  };
  let s = '';
  const spots = [[6, 1], [12, -1], [19, 1], [26, -1], [33, 1], [40, -1], [47, 1], [53, -1], [60, 1], [66, -1], [72, 1], [78, -1]];
  spots.forEach(([i, side], k) => {
    const [x, y] = stem[i]; const size = 1 - (k / spots.length) * 0.58; const a = dir(i) + side * (0.95 - k * 0.022);
    s += leaf(x, y, a, 300 * size, 118 * size);
  });
  s += stroke(line(stem), 5.5);
  for (const i of [15, 29, 44, 57, 69]) { // berries on thin stalks
    const side = i % 2 ? 1 : -1; const [x, y] = stem[i]; const a = dir(i) + side * 0.62; const l = 120 - i * 0.7;
    const tip = polar(x, y, l, a); s += stroke(`M${pt(x, y)}Q${pt(...polar(x, y, l * 0.6, a - side * 0.25))} ${pt(...tip)}`, 2.6);
    for (const [q, r] of [[0, 13], [0.9, 10], [-0.9, 10]]) { const c = polar(...tip, q ? 22 : 8, a + q * side); s += `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${r}" fill="#fff" stroke="#111" stroke-width="3"/>` + wash(`M${f(c[0] - r)} ${f(c[1])}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, c[0] + r * 0.4, c[1] + r * 0.5, r * 1.5, 0.95, 0.6); }
  }
  return s + leaf(540, 138, dir(stem.length - 1), 100, 38);
}

// ---------- 4. shaded rose ----------
function rose() {
  const rnd = random(31);
  const [cx, cy] = [500, 400];
  let s = '';
  const leaf = (a, L, w) => {
    const p = petal(cx, cy, a, 235, 235 + L, w, { base: 0.25, belly: 0.4, tip: 0.05 }); const d = line(p, true); const root = polar(cx, cy, 235, a);
    let v = '';
    for (let i = 1; i < 8; i++) { const c = polar(cx, cy, 235 + (L * i) / 8.5, a); for (const side of [-1, 1]) v += `M${pt(...c)}L${pt(...polar(...c, w * (1.05 - i * 0.1), a + side * 0.72))}`; }
    return cover(d, 6) + wash(d, ...root, L * 0.85, 0.96, 0.75) + clip(d, stroke(v, 3)) + stroke(line([root, polar(cx, cy, 235 + L * 0.96, a)]), 5) + stroke(d, 6);
  };
  for (const [a, L, w] of [[rad(62), 330, 88], [rad(118), 330, 88], [rad(20), 250, 74], [rad(160), 250, 74], [rad(90), 335, 80]]) s += leaf(a, L, w);
  const blade = (a, len, width, seed) => { // one petal: broad, wavy, with a rolled lip
    const r = random(seed); const wave = [0, 1, 2, 3].map(() => (r() - 0.5) * 0.11);
    const rim = (t, k) => { const u = t * 2 - 1; const reach = len * k * (1 - 0.2 * Math.abs(u) ** 2.4 + 0.045 * Math.cos(u * 5 + seed) + wave[Math.floor(t * 3.99)] * 0.35); const spread = u * (width / len) * 0.92; return polar(cx, cy, reach, a + spread); };
    const n = 40; const outer = Array.from({ length: n + 1 }, (_, i) => rim(i / n, 1)); const lip = Array.from({ length: n + 1 }, (_, i) => rim(i / n, 0.9 - 0.07 * Math.sin((i / n) * Math.PI * 2 + seed)));
    const base = [polar(cx, cy, len * 0.12, a + 0.9), polar(cx, cy, len * 0.12, a - 0.9)];
    const d = line([...outer, ...base], true); const under = line([...lip, ...base], true);
    let whip = '';
    for (let i = 0; i < 90; i++) { const t = r(); const b = a + (t * 2 - 1) * (width / len) * 0.8; const l = len * (0.45 + r() * 0.36) * (1 - 0.25 * Math.abs(t * 2 - 1)); whip += `M${pt(...polar(cx, cy, len * 0.2, b))}L${pt(...polar(cx, cy, l, b + (r() - 0.5) * 0.03))}`; }
    return cover(d, 6) + wash(under, cx, cy, len * 0.93, 1, 0.8) + clip(under, `<path d="${whip}" stroke="#111" stroke-width="2.2" stroke-opacity="0.34" fill="none"/>`)
      + wash(under, ...polar(cx, cy, len * 0.84, a + (width / len) * 0.8), len * 0.42, 0.55, 0.45) + stroke(line(lip), 3) + stroke(d, 6);
  };
  const row = (n, len, width, turn, seed) => { for (let i = 0; i < n; i++) s += blade(rad(turn) + (i / n) * TAU, len, width, seed + i * 7); };
  row(5, 345, 262, -90, 2); row(5, 268, 212, -54, 40); row(4, 200, 166, -80, 77); row(3, 140, 126, -30, 120);
  // the bud: overlapping hoods that lean against each other, each darker towards the middle
  for (const [a, len, width, lean] of [[-1.9, 92, 104, 0.35], [0.4, 84, 96, -0.3], [2.4, 78, 92, 0.25], [-0.9, 60, 76, -0.35], [1.6, 52, 66, 0.3], [-2.6, 38, 50, 0]]) {
    const root = polar(cx, cy, len * 0.42, a + Math.PI); const n = 22;
    const rim = Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * 2 - 1; return polar(...root, len * (1.15 - 0.28 * u * u + lean * u * 0.25), a + u * (width / len) * 0.78); });
    const lip = Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * 2 - 1; return polar(...root, len * (0.93 - 0.3 * u * u + lean * u * 0.25), a + u * (width / len) * 0.72); });
    const d = line([...rim, root], true);
    s += cover(d, 5) + clip(line([...lip, root], true), wash(d, ...root, len * 1.05, 1, 0.95)) + stroke(line(lip), 2.6) + stroke(d, 5);
  }
  return s;
}

// ---------- 5. geometric wolf ----------
function wolf() {
  const rnd = random(9);
  // right half of the face; x is mirrored for the left
  const P = { ear: [64, -124], earOut: [90, -40], earIn: [24, -66], top: [0, -56], brow: [0, -14], eyeIn: [14, 0], eyeOut: [48, -17], eyeLow: [34, 5], ridge: [58, -34], cheek: [104, 20], mid: [62, 20], fur: [84, 60], jaw: [50, 74], bridge: [11, 30], side: [31, 48], nose: [0, 52], wing: [17, 58], tip: [0, 76], lip: [29, 82], chin: [0, 108], chinS: [21, 100], e1: [58, -92], e2: [70, -48], e3: [38, -62] };
  const T = [['ear', 'earOut', 'e2', 0.55], ['ear', 'e2', 'e1', 0.95], ['e1', 'e2', 'e3', 1], ['ear', 'e1', 'earIn', 0.25], ['e1', 'e3', 'earIn', 0.7], ['earIn', 'e3', 'ridge', 0.35], ['e3', 'e2', 'ridge', 0.75], ['e2', 'earOut', 'ridge', 0.45], ['top', 'earIn', 'ridge', 0.12], ['top', 'ridge', 'brow', 0.3], ['ridge', 'eyeOut', 'brow', 0.6], ['brow', 'eyeOut', 'eyeIn', 0.92], ['earOut', 'cheek', 'ridge', 0.3], ['ridge', 'cheek', 'eyeOut', 0.15], ['eyeOut', 'cheek', 'mid', 0.42], ['eyeOut', 'mid', 'eyeLow', 0.72], ['eyeLow', 'mid', 'bridge', 0.28], ['eyeIn', 'eyeLow', 'bridge', 0.55], ['brow', 'eyeIn', 'bridge', 0.2], ['cheek', 'fur', 'mid', 0.62], ['mid', 'fur', 'jaw', 0.32], ['mid', 'jaw', 'side', 0.5], ['bridge', 'mid', 'side', 0.14], ['bridge', 'side', 'wing', 0.36], ['brow', 'bridge', 'nose', 0.08], ['bridge', 'wing', 'nose', 0.22], ['nose', 'wing', 'tip', 1], ['wing', 'side', 'lip', 0.24], ['side', 'jaw', 'lip', 0.7], ['wing', 'lip', 'tip', 0.6], ['tip', 'lip', 'chinS', 0.88], ['tip', 'chinS', 'chin', 0.5], ['jaw', 'lip', 'chinS', 0.95]];
  const K = 3.65; const place = ([x, y], m) => [500 + m * x * K, 505 + y * K];
  let s = '';
  s += circle(500, 500, 470, 3) + circle(500, 500, 482, 1.6);
  const tri = (r, turn) => line([0, 1, 2].map((i) => polar(500, 500, r, rad(turn) + (i / 3) * TAU)), true);
  s += stroke(tri(470, -90), 2.6) + stroke(tri(470, 90), 2.6) + ring(6, (a) => circle(...polar(500, 500, 470, a), 9));
  const outline = ['top', 'earIn', 'ear', 'earOut', 'cheek', 'fur', 'jaw', 'chinS', 'chin'];
  s += `<path d="${line([...outline.map((n) => place(P[n], 1)), ...outline.slice(1, -1).reverse().map((n) => place(P[n], -1))], true)}" fill="#fff"/>`;
  for (const m of [1, -1]) {
    for (const [a, b, c, tone] of T) {
      const poly = [a, b, c].map((n) => place(P[n], m)); const d = line(poly, true);
      const g = Math.min(1, Math.max(0, tone + (m < 0 ? 0.1 : -0.04))); // light comes from the right
      if (g > 0.86) s += solid(d);
      else {
        const [bx, by] = poly[1];
        s += `<path d="${d}" fill="#111" fill-opacity="${f(g * 0.42 * 10) / 10}"/>` + stipple(rnd, bounds(poly), (x, y) => (inside(poly, x, y) ? g * (0.55 + 0.75 * Math.max(0, 1 - Math.hypot(x - bx, y - by) / 210)) : 0), { gap: 4.1, dot: 2.9 });
      }
      s += stroke(d, 3.4);
    }
    const eye = [P.eyeIn, P.eyeOut, P.eyeLow].map((p) => place(p, m)); const c = [0, 1].map((k) => (eye[0][k] + eye[1][k] + eye[2][k]) / 3);
    s += cover(line(eye, true), 5) + circle(c[0], c[1] - 2, 15) + `<circle cx="${f(c[0] + 5)}" cy="${f(c[1] - 7)}" r="4.5" fill="#fff"/>`;
  }
  return s;
}

// ---------- 6. blackwork band, repeats sideways (1200 x 400) ----------
function band() {
  const rnd = random(17);
  const cell = 200; let s = '';
  for (const y of [0, 352]) s += `<rect x="-10" y="${y}" width="1220" height="48" fill="#111"/>`;
  for (const y of [62, 332]) s += `<rect x="-10" y="${y}" width="1220" height="6" fill="#111"/>`;
  for (let i = -1; i <= 6; i++) {
    const x = i * cell; const c = x + cell / 2;
    const diamond = (r, q) => line([[c, 200 - r], [c + q, 200], [c, 200 + r], [c - q, 200]], true);
    s += solid(line([[x - 62, 82], [x + 62, 82], [x, 160]], true)) + solid(line([[x - 62, 318], [x + 62, 318], [x, 240]], true));
    s += cover(diamond(112, 92), 8) + stroke(diamond(90, 74), 3) + solid(diamond(66, 54)) + `<path d="${diamond(40, 33)}" fill="#fff"/>` + solid(diamond(20, 16));
    s += circle(x, 200, 15) + circle(x, 200, 25, 3.4);
    for (const [dx, dy] of [[-34, 0], [34, 0]]) s += circle(x + dx + Math.sign(dx) * 4, 200 + dy, 4.5);
  }
  const periodic = (x, y) => { const u = ((x % cell) + cell) % cell; const near = Math.min(u, cell - u); const out = Math.abs(y - 200) / 112 + Math.abs(u - 100) / 92; return out > 1.08 && !(near < 62 * (1 - (Math.min(y - 82, 318 - y)) / 78)) && Math.hypot(near, y - 200) > 40 ? 0.8 * (Math.abs(y - 200) / 125) ** 1.7 : 0; };
  // one cell of dots, repeated, so the ends match exactly
  const dots = stipple(rnd, [6, 78, cell - 6, 322], periodic, { gap: 4.6, dot: 3.4 });
  for (let i = 0; i < 6; i++) s += `<g transform="translate(${i * cell} 0)">${dots}</g>`;
  return s;
}

// ---------- 7. eight-pointed star sleeve, repeats in both directions ----------
function sleeve() {
  const rnd = random(23);
  const C = 500; const R = C / 2;
  const star = (cx, cy, k, turn = 0) => line(Array.from({ length: 16 }, (_, i) => polar(cx, cy, (i % 2 ? R * 0.7654 : R) * k, (i / 16) * TAU + turn)), true);
  const cellArt = (() => {
    const c = R; let s = '';
    s += solid(star(c, c, 0.985)) + `<path d="${star(c, c, 0.9)}" fill="#fff"/>`;
    const p = Array.from({ length: 16 }, (_, i) => polar(c, c, (i % 2 ? R * 0.7654 : R) * 0.9, (i / 16) * TAU));
    s += stipple(rnd, bounds(p), (x, y) => { const d = Math.hypot(x - c, y - c) / R; return inside(p, x, y) ? Math.max(0, (d - 0.42) / 0.5) ** 1.5 : 0; }, { gap: 4.3, dot: 3 });
    s += stroke(star(c, c, 0.8), 3);
    s += ring(8, (a) => { const q = petal(c, c, a, 52, 150, 32, { base: 0.4 }); return cover(line(q, true), 4) + solid(line(petal(c, c, a, 62, 124, 14, { base: 0.3 }), true)); }, 0.5);
    s += ring(8, (a) => { const q = petal(c, c, a, 40, 112, 25, { base: 0.4 }); return cover(line(q, true), 4) + shade(rnd, q, polar(c, c, 40, a), 62, { gap: 3.6, dot: 2.6 }); });
    return s + `<circle cx="${c}" cy="${c}" r="42" fill="#fff" stroke="#111" stroke-width="6"/>` + ring(8, (a) => circle(...polar(c, c, 27, a), 4.5)) + circle(c, c, 11);
  })();
  const cross = (() => { // sits on the corners between four stars
    const arm = (a) => { const q = petal(0, 0, a, 14, R * 0.93, 36, { base: 0.5, belly: 0.3 }); return cover(line(q, true), 4) + shade(rnd, q, [0, 0], 110, { from: 1, power: 1.2, gap: 3.7, dot: 2.8 }) + stroke(line([polar(0, 0, 60, a), polar(0, 0, 176, a)]), 2.6); };
    return ring(4, arm, 0) + `<rect x="-26" y="-26" width="52" height="52" transform="rotate(45)" fill="#111"/><rect x="-11" y="-11" width="22" height="22" transform="rotate(45)" fill="#fff"/>`;
  })();
  let s = '';
  for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) s += `<g transform="translate(${i * C} ${j * C})">${cross}</g>`;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) s += `<g transform="translate(${i * C} ${j * C})">${cellArt}</g>`;
  return s;
}

// ---------- 8. full back piece (1000 x 1100) ----------
function backPiece() {
  const rnd = random(41);
  let wing = '';
  const bone = bezier([[560, 420], [640, 190], [800, 90], [968, 150]], 60);
  const row = (n, from, to, a0, a1, l0, l1, w, dark) => {
    for (let i = n - 1; i >= 0; i--) {
      const t = i / (n - 1); const [x, y] = bone[Math.round(lerp(from, to, t) * 60)];
      wing += feather(rnd, x, y, rad(lerp(a0, a1, t)), lerp(l0, l1, t), w * lerp(0.92, 1.05, t), { dark, line: 3.2 });
    }
  };
  row(11, 0.14, 1, 104, 66, 360, 560, 58, 0.95);
  row(12, 0.1, 0.98, 100, 60, 250, 330, 50, 0.9);
  row(13, 0.06, 0.97, 96, 52, 160, 190, 42, 0.8);
  row(14, 0.04, 0.96, 92, 46, 96, 104, 34, 0.7);
  for (let i = 0; i <= 26; i++) { const [x, y] = bone[Math.round((i / 26) * 60)]; const r = 19 - Math.abs(i / 26 - 0.35) * 9; wing += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#fff" stroke="#111" stroke-width="3.2"/>` + wash(`M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`, x - 4, y + r * 0.7, r * 1.4, 0.9, 0.5); }
  const fitted = `<g transform="translate(112 70) scale(0.776)">${wing}</g>`;
  let s = `<g transform="translate(1000 0) scale(-1 1)">${fitted}</g>${fitted}`;
  // spine ornament
  let y = 512;
  for (let i = 0; i < 9; i++) {
    const k = 1 - i * 0.082; const h = 62 * k;
    for (const m of [-1, 1]) { const q = petal(500, y, m > 0 ? rad(38) : rad(142), 6, 92 * k, 22 * k, { base: 0.4 }); s += cover(line(q, true), 3.4) + shade(rnd, q, [500, y], 74 * k, { gap: 3.8, dot: 2.7 }); }
    s += cover(line([[500, y - h * 0.55], [500 + 20 * k, y], [500, y + h * 0.55], [500 - 20 * k, y]], true), 4) + solid(line([[500, y - h * 0.3], [500 + 9 * k, y], [500, y + h * 0.3], [500 - 9 * k, y]], true));
    y += h;
  }
  s += solid(line(petal(500, y - 22, Math.PI / 2, 0, 96, 12), true)) + circle(500, y + 86, 5);
  s += mandala(500, 350, 0.36, 77);
  s += solid(line(petal(500, 176, -Math.PI / 2, 0, 96, 15), true)) + ring(5, (a, i) => circle(500 + (i - 2) * 26, 164 - Math.abs(i - 2) * -9, 4.4));
  return s;
}

// ---------- 9. colour butterfly ----------
function butterfly() {
  const rnd = random(51);
  const P = (d) => d; const half = [];
  const upper = P('M512 430C560 300 690 130 868 96C948 82 968 140 950 214C926 318 846 412 742 462C660 500 560 500 512 470Z');
  const lower = P('M514 480C600 492 720 500 792 574C858 642 846 744 776 800C716 848 640 836 598 768C556 700 520 590 512 520Z');
  const veins = { up: 'M512 446C600 380 700 240 852 112M512 450C640 400 780 300 944 190M512 456C640 440 780 390 902 318M512 462C620 470 700 470 800 424M640 336C690 250 760 170 840 104M690 396C780 330 860 260 950 222', low: 'M514 492C610 520 720 560 822 640M514 498C600 560 690 660 760 806M514 506C560 600 610 690 660 818M620 540C700 560 770 600 836 690' };
  const wing = (d, x, y, r, vein) => tint(d, x, y, r, [[0, '#7a1f0a'], [0.28, '#d4460f'], [0.62, '#f08a1c'], [1, '#f7c33a']])
    + clip(d, stroke(vein, 9)) + clip(d, `<path d="${d}" fill="none" stroke="#111" stroke-width="86"/>`) + stroke(d, 9);
  half.push(wing(upper, 520, 450, 460, veins.up), wing(lower, 520, 500, 350, veins.low));
  const spots = [[884, 128, 9], [914, 150, 11], [930, 184, 10], [930, 222, 9], [918, 258, 8], [900, 292, 8], [876, 326, 7], [846, 356, 7], [812, 384, 7], [846, 120, 7], [806, 134, 6], [806, 622, 8], [820, 658, 9], [820, 696, 9], [808, 734, 8], [786, 766, 8], [754, 790, 8], [716, 804, 7], [678, 800, 7], [776, 594, 7]];
  half.push(spots.map(([x, y, r]) => `<circle class="white" cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join(''));
  const right = half.join('');
  let s = `<g transform="translate(1000 0) scale(-1 1)">${right}</g>${right}`;
  const body = petal(500, 0, Math.PI / 2, 372, 716, 25, { base: 0.6, belly: 0.3, tip: 0.05 });
  s += solid(line(body, true)) + circle(500, 372, 25);
  for (let i = 0; i < 7; i++) s += `<path d="M${484 + i} ${470 + i * 30}h${32 - 2 * i}" stroke="#d4460f" stroke-width="5" stroke-linecap="round"/>`;
  s += stroke('M494 356C470 280 420 230 372 214M506 356C530 280 580 230 628 214', 6) + circle(370, 212, 9) + circle(630, 212, 9);
  return s + stipple(rnd, [120, 780, 880, 980], (x, y) => { const d = Math.hypot((x - 500) / 330, (y - 850) / 110); return d < 1 && y > 830 ? 0.16 * (1 - d) : 0; }, { gap: 5, dot: 4 });
}

// ---------- 10. colour lotus ----------
function lotus() {
  const rnd = random(61);
  const [cx, cy] = [500, 640];
  let s = '';
  const sun = `M${cx - 300} 420a300 300 0 1 0 600 0a300 300 0 1 0 -600 0Z`;
  s += tint(sun, cx, 520, 360, [[0, '#ffd65a'], [0.55, '#f39a2d'], [1, '#d9541e', 0.9]]) + stroke(sun, 6) + circle(cx, 420, 316, 2.6);
  s += ring(36, (a, i) => (Math.sin(a) < 0.55 ? stroke(line([polar(cx, 420, 330, a), polar(cx, 420, i % 3 ? 350 : 384, a)]), i % 3 ? 3 : 5) : ''));
  const leaf = (m) => { const d = `M${cx + m * 60} ${cy + 96}C${cx + m * 190} ${cy + 10} ${cx + m * 390} ${cy + 20} ${cx + m * 452} ${cy + 104}C${cx + m * 370} ${cy + 176} ${cx + m * 190} ${cy + 190} ${cx + m * 60} ${cy + 96}Z`; let v = ''; for (let i = 1; i < 7; i++) v += `M${cx + m * (70 + i * 42)} ${cy + 98}L${cx + m * (112 + i * 50)} ${cy + 56 + i * 3}M${cx + m * (70 + i * 42)} ${cy + 100}L${cx + m * (112 + i * 50)} ${cy + 146 - i * 3}`; return tint(d, cx + m * 90, cy + 100, 380, [[0, '#0c3b2e'], [0.5, '#1d7a55'], [1, '#6fbf73']]) + clip(d, stroke(v, 3)) + stroke(`M${cx + m * 66} ${cy + 97}L${cx + m * 440} ${cy + 104}`, 4) + stroke(d, 7); };
  s += leaf(-1) + leaf(1);
  const blade = (a, L, w) => { const p = petal(cx, cy + 70, rad(a), 10, L, w, { base: 0.35, belly: 0.5, tip: 0.1 }); const d = line(p, true); let v = ''; for (let i = -3; i <= 3; i++) v += `M${pt(cx, cy + 70)}L${pt(...polar(cx, cy + 70, L * (0.93 - Math.abs(i) * 0.05), rad(a) + i * (w / L) * 0.2))}`; return `<path d="${d}" fill="#fff"/>` + tint(d, cx, cy + 70, L, [[0, '#fbe7a1'], [0.3, '#f7b7c6'], [0.72, '#e2518a'], [1, '#a3174f']]) + clip(d, stroke(v, 1.8, 'stroke-opacity="0.55"')) + stroke(d, 7); };
  for (const [a, L, w] of [[-172, 330, 62], [-8, 330, 62], [-154, 360, 70], [-26, 360, 70], [-134, 390, 78], [-46, 390, 78], [-112, 410, 84], [-68, 410, 84], [-90, 430, 90], [-146, 270, 62], [-34, 270, 62], [-122, 292, 66], [-58, 292, 66], [-100, 300, 62], [-80, 300, 62], [-90, 236, 58]]) s += blade(a, L, w);
  s += ring(9, (a, i) => { const x = cx + (i - 4) * 13; return stroke(`M${x} ${cy + 60}L${x + (i - 4) * 4} ${cy + 18 - (4 - Math.abs(i - 4)) * 5}`, 4) + `<circle cx="${x + (i - 4) * 4}" cy="${cy + 14 - (4 - Math.abs(i - 4)) * 5}" r="6" fill="#f6b21b" stroke="#111" stroke-width="3"/>`; });
  for (let i = 0; i < 4; i++) { const y = cy + 214 + i * 30; const w = 340 - i * 76; s += stroke(`M${cx - w} ${y}Q${cx - w / 2} ${y - 16} ${cx} ${y}T${cx + w} ${y}`, 5 - i * 0.8, 'style="stroke:#1b5f8c"'); }
  return s + stipple(rnd, [cx - 300, 120, cx + 300, 720], (x, y) => { const d = Math.hypot(x - cx, y - 420); return d < 300 && y < 430 ? Math.max(0, (d - 170) / 130) ** 2 * 0.55 : 0; }, { gap: 5, dot: 3.4 });
}

export const DESIGNS = [
  { file: 'dotwork-mandala', label: 'ماندالای نقطه‌کاری', art: () => mandala() },
  { file: 'moon-mountains', label: 'ماه و کوهستان', art: moonMountains },
  { file: 'shaded-rose', label: 'رز سایه‌دار', art: rose },
  { file: 'geometric-wolf', label: 'گرگ هندسی', art: wolf },
  { file: 'fine-botanical', label: 'شاخه‌ی ظریف', art: botanical },
  { file: 'blackwork-band', label: 'بازوبند بلک‌ورک', art: band, size: [1200, 400] },
  { file: 'star-sleeve', label: 'آستین شمسه', art: sleeve },
  { file: 'winged-back', label: 'بال و ماندالا (کمر)', art: backPiece, size: [1000, 1100] },
  { file: 'colour-butterfly', label: 'پروانه‌ی رنگی', art: butterfly, colour: true },
  { file: 'colour-lotus', label: 'نیلوفر رنگی', art: lotus, colour: true },
];

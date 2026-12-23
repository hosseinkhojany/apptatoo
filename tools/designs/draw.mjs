// Small helpers for drawing tattoo art as SVG: seeded randomness, petals, feathers and blue-noise stippling.
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TAU = Math.PI * 2;
export const rad = (deg) => (deg * Math.PI) / 180;
export const f = (n) => (Math.round(n * 10) / 10).toString();
export const pt = (x, y) => `${f(x)} ${f(y)}`;
export const lerp = (a, b, t) => a + (b - a) * t;
export const polar = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

export const line = (points, close = false) => 'M' + points.map(([x, y]) => pt(x, y)).join('L') + (close ? 'Z' : '');
export const stroke = (d, w, more = '') => `<path d="${d}" fill="none" stroke="#111" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
export const solid = (d, more = '') => `<path d="${d}" fill="#111" ${more}/>`;
/** White fill hides whatever lies behind; white means bare skin in the finished design. */
export const cover = (d, w = 4) => `<path d="${d}" fill="#fff" stroke="#111" stroke-width="${f(w)}" stroke-linejoin="round"/>`;
export const circle = (x, y, r, w = 0) => (w ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="#111" stroke-width="${f(w)}"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#111"/>`);

export function bezier([a, b, c, d], n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n; const s = 1 - t;
    return [0, 1].map((k) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]);
  });
}

/** Symmetric pointed petal on an axis: points from base (r0) to tip (r1), half-width w at its widest place. */
export function petal(cx, cy, angle, r0, r1, w, { base = 0.45, belly = 0.45, tip = 0.12 } = {}) {
  const place = (r, side) => [cx + r * Math.cos(angle) - side * Math.sin(angle), cy + r * Math.sin(angle) + side * Math.cos(angle)];
  const L = r1 - r0;
  const half = (s) => bezier([place(r0, s * w * base), place(r0 + L * belly * 0.55, s * w * 1.35), place(r0 + L * (0.98 - tip), s * w * 0.55), place(r1, 0)]);
  return [...half(-1), ...half(1).reverse().slice(1)];
}

export function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export function bounds(poly) {
  const xs = poly.map((p) => p[0]); const ys = poly.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Blue-noise dots. density(x, y) in 0..1 sets the spacing; 0 leaves the area empty.
 * Returns one SVG path of round dots.
 */
export function stipple(rnd, [x0, y0, x1, y1], density, { dot = 3, gap = 4.2, tries = 14 } = {}) {
  const cell = gap;
  const grid = new Map();
  const key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  const want = Math.round(((x1 - x0) * (y1 - y0)) / (gap * gap)) * tries;
  let d = '';
  for (let i = 0; i < want; i++) {
    const x = lerp(x0, x1, rnd()); const y = lerp(y0, y1, rnd());
    const p = density(x, y);
    if (p <= 0.02) continue;
    const space = gap / Math.sqrt(Math.min(1, p));
    const reach = Math.ceil(space / cell);
    const gx = Math.floor(x / cell); const gy = Math.floor(y / cell);
    let free = true;
    for (let a = -reach; a <= reach && free; a++) for (let b = -reach; b <= reach && free; b++) {
      for (const [px, py] of grid.get(gx + a + ',' + (gy + b)) || []) if ((px - x) ** 2 + (py - y) ** 2 < space * space) { free = false; break; }
    }
    if (!free) continue;
    const k = key(x, y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push([x, y]);
    d += `M${pt(x, y)}h.1`;
  }
  return d ? `<path d="${d}" stroke="#111" stroke-width="${dot}" stroke-linecap="round" fill="none"/>` : '';
}

/** Dots inside a polygon, density falling from `from` at the base point to 0 at distance `reach`. */
export function shade(rnd, poly, [bx, by], reach, { from = 1, power = 1.4, ...more } = {}) {
  return stipple(rnd, bounds(poly), (x, y) => {
    const t = 1 - Math.hypot(x - bx, y - by) / reach;
    return t > 0 && inside(poly, x, y) ? from * t ** power : 0;
  }, more);
}

let ids = 0;
/** Smooth grey wash inside a shape: black at (x, y), clear at distance r. */
export function wash(d, x, y, r, strength = 0.9, middle = 0.35) {
  const id = 'g' + ids++;
  return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"><stop offset="0" stop-color="#111" stop-opacity="${strength}"/><stop offset="0.45" stop-color="#111" stop-opacity="${f(strength * middle * 10) / 10}"/><stop offset="1" stop-color="#111" stop-opacity="0"/></radialGradient><path d="${d}" fill="url(#${id})"/>`;
}

/** Radial gradient fill with any colour stops: [[offset, colour, opacity], ...] */
export function tint(d, x, y, r, stops) {
  const id = 'g' + ids++;
  return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(x)}" cy="${f(y)}" r="${f(r)}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient><path d="${d}" fill="url(#${id})"/>`;
}

export function clip(d, inner) {
  const id = 'c' + ids++;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`;
}

/** Feather with rachis, barbs and a dark base. (x, y) is the root, angle its direction. */
export function feather(rnd, x, y, angle, length, width, { line: lw = 3, dark = 0.8 } = {}) {
  const at = (t, s) => { const bend = Math.sin(t * Math.PI * 0.9) * length * 0.035; return [x + t * length * Math.cos(angle) - (s + bend) * Math.sin(angle), y + t * length * Math.sin(angle) + (s + bend) * Math.cos(angle)]; };
  const profile = (t) => width * Math.min(1, (t / 0.16) ** 0.6) * (1 - Math.max(0, (t - 0.72) / 0.28) ** 2.2) ** 0.5;
  const left = []; const right = [];
  for (let i = 0; i <= 26; i++) { const t = i / 26; left.push(at(t, -profile(t) * 0.42)); right.push(at(t, profile(t) * 0.58)); }
  const d = line([...left, ...right.reverse()], true);
  let barbs = '';
  for (let i = 2; i < 30; i++) {
    const t = i / 31;
    for (const s of [-0.42, 0.58]) {
      if (rnd() < 0.12) continue; // small gaps, as in real feathers
      const a = at(t, 0); const b = at(Math.min(1, t + 0.085), profile(t) * s * (0.78 + rnd() * 0.2));
      barbs += `M${pt(...a)}L${pt(...b)}`;
    }
  }
  return cover(d, lw) + wash(d, x, y, length * 0.75, dark) + clip(d, `<path d="${barbs}" stroke="#111" stroke-width="1.1" stroke-opacity="0.75" fill="none"/>`)
    + stroke(line(Array.from({ length: 12 }, (_, i) => at((i / 11) * 0.95, 0))), lw * 0.75) + stroke(d, lw);
}

// Second UV set for ink. The skin is cut into body-part tiles; every tile gets the whole 0..1 square,
// all charts in a tile share one real-world scale, so ink is equally sharp everywhere on that part.
import { sub, cross, dot, len } from './mesh.mjs';

const GUTTER = 10 / 2048; // empty border around each chart, as a fraction of the tile

/** Groups triangles that share chart vertices. A chart vertex is tri.c[k]. */
function chartsOf(tris) {
  const parent = new Map();
  const find = (i) => { while (parent.get(i) !== i) { parent.set(i, parent.get(parent.get(i))); i = parent.get(i); } return i; };
  for (const { c } of tris) {
    for (const i of c) if (!parent.has(i)) parent.set(i, i);
    parent.set(find(c[1]), find(c[0])); parent.set(find(c[2]), find(c[0]));
  }
  const charts = new Map();
  for (const tri of tris) {
    const root = find(tri.c[0]);
    if (!charts.has(root)) charts.set(root, []);
    charts.get(root).push(tri);
  }
  return [...charts.values()];
}

/**
 * As-rigid-as-possible flattening (Liu et al. 2008): keeps every triangle close to its real size and shape.
 * Starts from the given flat coordinates and returns coordinates in metres.
 */
function flatten(chart, positions, start, rounds) {
  const ids = [...new Set(chart.flatMap((t) => t.c))];
  const at = new Map(ids.map((c, i) => [c, i]));
  const n = ids.length;
  const T = chart.length;
  const edge = new Int32Array(T * 6); const w = new Float64Array(T * 3); const dx = new Float64Array(T * 6);
  let world = 0; let flat = 0;
  chart.forEach(({ v, c }, t) => {
    const [A, B, C] = v.map((i) => positions[i]);
    const ab = sub(B, A); const ac = sub(C, A); const l = len(ab) || 1e-9;
    const cx = dot(ab, ac) / l; const cy = Math.sqrt(Math.max(1e-16, dot(ac, ac) - cx * cx));
    const U = c.map((i) => start(i));
    const turn = (U[1][0] - U[0][0]) * (U[2][1] - U[0][1]) - (U[2][0] - U[0][0]) * (U[1][1] - U[0][1]);
    world += l * cy / 2; flat += turn / 2;
    const q = [[0, 0], [l, 0], [cx, cy]];
    for (let k = 0; k < 3; k++) {
      const i = q[k]; const j = q[(k + 1) % 3]; const o = q[(k + 2) % 3];
      const cot = ((i[0] - o[0]) * (j[0] - o[0]) + (i[1] - o[1]) * (j[1] - o[1])) / (l * cy);
      w[t * 3 + k] = Math.min(8, Math.max(0.05, cot));
      dx[t * 6 + k * 2] = i[0] - j[0]; dx[t * 6 + k * 2 + 1] = i[1] - j[1];
      edge[t * 6 + k * 2] = at.get(c[k]); edge[t * 6 + k * 2 + 1] = at.get(c[(k + 1) % 3]);
    }
  });
  // charts seen from behind have the opposite winding; mirror the template triangles to match
  if (flat < 0) for (let i = 1; i < dx.length; i += 2) dx[i] = -dx[i];
  const s = Math.sqrt(world / Math.abs(flat));
  const u = [new Float64Array(n), new Float64Array(n)];
  ids.forEach((c, i) => { const p = start(c); u[0][i] = p[0] * s; u[1][i] = p[1] * s; });
  const diag = new Float64Array(n);
  for (let e = 0; e < T * 3; e++) { diag[edge[e * 2]] += w[e]; diag[edge[e * 2 + 1]] += w[e]; }
  const apply = (x, y) => {
    y.fill(0);
    for (let e = 0; e < T * 3; e++) { const i = edge[e * 2]; const j = edge[e * 2 + 1]; const d = w[e] * (x[i] - x[j]); y[i] += d; y[j] -= d; }
    for (let i = 0; i < n; i++) y[i] += 1e-9 * x[i];
  };
  const b = [new Float64Array(n), new Float64Array(n)];
  const r = new Float64Array(n); const z = new Float64Array(n); const p = new Float64Array(n); const q = new Float64Array(n);
  for (let round = 0; round < rounds; round++) {
    b[0].fill(0); b[1].fill(0);
    for (let t = 0; t < T; t++) {
      let co = 0; let si = 0;
      for (let k = 0; k < 3; k++) {
        const i = edge[t * 6 + k * 2]; const j = edge[t * 6 + k * 2 + 1];
        const ux = u[0][i] - u[0][j]; const uy = u[1][i] - u[1][j]; const ex = dx[t * 6 + k * 2]; const ey = dx[t * 6 + k * 2 + 1];
        co += w[t * 3 + k] * (ux * ex + uy * ey); si += w[t * 3 + k] * (uy * ex - ux * ey);
      }
      const l = Math.hypot(co, si) || 1; co /= l; si /= l;
      for (let k = 0; k < 3; k++) {
        const i = edge[t * 6 + k * 2]; const j = edge[t * 6 + k * 2 + 1]; const ex = dx[t * 6 + k * 2]; const ey = dx[t * 6 + k * 2 + 1];
        const gx = w[t * 3 + k] * (co * ex - si * ey); const gy = w[t * 3 + k] * (si * ex + co * ey);
        b[0][i] += gx; b[0][j] -= gx; b[1][i] += gy; b[1][j] -= gy;
      }
    }
    for (let c = 0; c < 2; c++) { // conjugate gradient with a diagonal preconditioner
      const x = u[c];
      apply(x, q); let rz = 0;
      for (let i = 0; i < n; i++) { r[i] = b[c][i] - q[i]; z[i] = r[i] / diag[i]; p[i] = z[i]; rz += r[i] * z[i]; }
      for (let it = 0; it < 45 && rz > 1e-12; it++) {
        apply(p, q); let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i];
        const a = rz / pq; let next = 0;
        for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * q[i]; z[i] = r[i] / diag[i]; next += r[i] * z[i]; }
        const g = next / rz; rz = next;
        for (let i = 0; i < n; i++) p[i] = z[i] + g * p[i];
      }
    }
  }
  return new Map(ids.map((c, i) => [c, [u[0][i], u[1][i]]]));
}

/** Number of cells of a 700-cell grid that the flat chart covers more than once. */
function selfOverlap(chart, flat) {
  const N = 700;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const [x, y] of flat.values()) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const k = N / Math.max(x1 - x0, y1 - y0);
  const grid = new Uint8Array(N * N);
  let twice = 0;
  for (const { c } of chart) {
    twice += raster(c.map((i) => (flat.get(i)[0] - x0) * k), c.map((i) => (flat.get(i)[1] - y0) * k), N, (cell) => (grid[cell]++ === 1 ? 1 : 0));
  }
  return twice;
}

/** Visits every grid cell whose centre lies strictly inside the triangle (with its corner weights) and sums the callback. */
export function raster(X, Y, N, visit) {
  const D = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
  if (Math.abs(D) < 1e-9) return 0;
  let sum = 0;
  for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(N - 1, Math.max(...Y)); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(N - 1, Math.max(...X)); x++) {
      const px = x + 0.5; const py = y + 0.5;
      const w0 = ((X[1] - px) * (Y[2] - py) - (X[2] - px) * (Y[1] - py)) / D;
      const w1 = ((X[2] - px) * (Y[0] - py) - (X[0] - px) * (Y[2] - py)) / D;
      if (w0 > 1e-3 && w1 > 1e-3 && 1 - w0 - w1 > 1e-3) sum += visit(y * N + x, w0, w1, 1 - w0 - w1);
    }
  }
  return sum;
}

/** Places rectangles in the smallest square it can find, trying every order and 90-degree turn. */
function pack(rects) {
  let best = null;
  const n = rects.length;
  const tryOrder = (order, mask) => {
    const placed = [];
    let side = 0;
    for (const i of order) {
      const turned = Boolean(mask & (1 << i));
      const w = turned ? rects[i].h : rects[i].w;
      const h = turned ? rects[i].w : rects[i].h;
      let spot = null;
      for (const x of [0, ...placed.map((p) => p.x + p.w)]) {
        for (const y of [0, ...placed.map((p) => p.y + p.h)]) {
          if (placed.some((p) => x < p.x + p.w - 1e-9 && p.x < x + w - 1e-9 && y < p.y + p.h - 1e-9 && p.y < y + h - 1e-9)) continue;
          const s = Math.max(side, x + w, y + h);
          if (!spot || s < spot.s - 1e-9 || (s < spot.s + 1e-9 && x + y < spot.x + spot.y)) spot = { s, x, y };
        }
      }
      side = spot.s;
      if (best && side >= best.side) return;
      placed.push({ i, x: spot.x, y: spot.y, w, h, turned });
    }
    best = { side, placed };
  };
  const permute = (rest, order) => {
    if (rest.length === 0) { for (let m = 0; m < 1 << n; m++) tryOrder(order, m); return; }
    rest.forEach((r, k) => permute([...rest.slice(0, k), ...rest.slice(k + 1)], [...order, r]));
  };
  permute(rects.map((_, i) => i), []);
  return best;
}

/**
 * tri.c are chart vertices, start(c) their rough flat position (any scale).
 * Returns lookup(tile, c) -> [u, v] and a report per tile. In the head tile, charts smaller than
 * minArea (mouth, eye sockets) are parked on one unused point and never take ink.
 */
export function buildInkUv({ tris, positions, start, minArea = 0.012 }) {
  const byTile = new Map();
  for (const tri of tris) {
    if (!byTile.has(tri.tile)) byTile.set(tri.tile, []);
    byTile.get(tri.tile).push(tri);
  }
  const maps = new Map();
  const report = {};
  for (const [tile, list] of byTile) {
    const out = new Map();
    const rects = [];
    let parked = 0;
    for (const chart of chartsOf(list)) {
      const world = chart.reduce((s, { v }) => s + len(cross(sub(positions[v[1]], positions[v[0]]), sub(positions[v[2]], positions[v[0]]))) / 2, 0);
      if (tile === 'head' && world < minArea) { parked += world; for (const t of chart) for (const i of t.c) out.set(i, [1 - GUTTER / 4, 1 - GUTTER / 4]); continue; }
      // the most relaxed version without self-overlap wins; ears and toes need fewer rounds
      let flat = null;
      for (const rounds of [10, 3, 1, 0]) {
        flat = flatten(chart, positions, start, rounds);
        if (selfOverlap(chart, flat) === 0) break;
      }
      let turn = null;
      for (let deg = 0; deg < 90; deg += 1) {
        const c = Math.cos(deg * Math.PI / 180); const s = Math.sin(deg * Math.PI / 180);
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        for (const [a, b] of flat.values()) {
          const x = a * c - b * s; const y = a * s + b * c;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        const area = (x1 - x0) * (y1 - y0);
        if (!turn || area < turn.area) turn = { area, c, s, x0, y0, w: x1 - x0, h: y1 - y0 };
      }
      rects.push({ flat, turn, w: turn.w, h: turn.h });
    }
    // the gutter depends on the final size, so pack twice
    let result = pack(rects);
    const pad = result.side * GUTTER * 1.05;
    result = pack(rects.map((r) => ({ w: r.w + 2 * pad, h: r.h + 2 * pad })));
    for (const p of result.placed) {
      const { flat, turn } = rects[p.i];
      for (const [i, [a, b]] of flat) {
        let x = a * turn.c - b * turn.s - turn.x0 + pad;
        let y = a * turn.s + b * turn.c - turn.y0 + pad;
        if (p.turned) [x, y] = [turn.h + 2 * pad - y, x]; // a real rotation, never a mirror image
        out.set(i, [(p.x + x) / result.side, (p.y + y) / result.side]);
      }
    }
    maps.set(tile, out);
    report[tile] = { parked, charts: rects.length, metres: result.side, sizes: rects.map((r) => `${Math.round(r.w * 100)}x${Math.round(r.h * 100)}`) };
  }
  return { lookup: (tile, c) => maps.get(tile).get(c), report };
}

/** Real millimetres per texel at 2048 px (95th percentile) and the share of texels used twice. */
export function measureInkUv({ tris, positions, lookup, minArea = 1e-12 }) {
  const N = 1024;
  const stats = {};
  for (const tri of tris) {
    const s = (stats[tri.tile] = stats[tri.tile] || { size: [], area: 0, grid: new Uint8Array(N * N), used: 0, twice: 0 });
    const P = tri.v.map((i) => positions[i]);
    const U = tri.c.map((i) => lookup(tri.tile, i));
    const world = len(cross(sub(P[1], P[0]), sub(P[2], P[0]))) / 2;
    const det = (U[1][0] - U[0][0]) * (U[2][1] - U[0][1]) - (U[2][0] - U[0][0]) * (U[1][1] - U[0][1]);
    if (Math.abs(det) < minArea) continue;
    // largest singular value of the map from ink UV to skin
    const e1 = sub(P[1], P[0]); const e2 = sub(P[2], P[0]);
    const du = [0, 1, 2].map((c) => (e1[c] * (U[2][1] - U[0][1]) - e2[c] * (U[1][1] - U[0][1])) / det);
    const dv = [0, 1, 2].map((c) => (e2[c] * (U[1][0] - U[0][0]) - e1[c] * (U[2][0] - U[0][0])) / det);
    const a = du[0] ** 2 + du[1] ** 2 + du[2] ** 2; const c = dv[0] ** 2 + dv[1] ** 2 + dv[2] ** 2;
    const b = du[0] * dv[0] + du[1] * dv[1] + du[2] * dv[2];
    const big = Math.sqrt((a + c + Math.sqrt((a - c) ** 2 + 4 * b * b)) / 2);
    s.size.push([big / 2048 * 1000, world]); s.area += world;
    raster(U.map((q) => q[0] * N), U.map((q) => q[1] * N), N, (cell) => {
      if (s.grid[cell] === 0) s.used++; else if (s.grid[cell] === 1) s.twice++;
      s.grid[cell]++;
      return 0;
    });
  }
  return Object.fromEntries(Object.entries(stats).map(([tile, s]) => {
    s.size.sort((p, q) => p[0] - q[0]);
    let run = 0; let p95 = 0;
    for (const [mm, w] of s.size) { run += w; p95 = mm; if (run >= 0.95 * s.area) break; }
    return [tile, { mmPerTexel2048: +p95.toFixed(3), filled: +(s.used / N / N).toFixed(2), overlap: +(s.twice / Math.max(1, s.used)).toFixed(4), area: +s.area.toFixed(3) }];
  }));
}

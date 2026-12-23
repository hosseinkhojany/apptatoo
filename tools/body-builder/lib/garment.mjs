// Opaque sportswear cut from the body surface itself: a smooth fabric shell a few millimetres above the skin.
import { sub, add, mul, dot, norm, vertexNormals, neighbours } from './mesh.mjs';

const THICKNESS = 0.0035;
export const SKIN_MARGIN = 0.012; // skin continues this far under the hem

/**
 * Positive inside the garment, in metres from its border.
 * bust: the two bust points of a female body (adds the sports top), or null for shorts only.
 */
export function garmentField({ bust, positions, weights, joints, index, regionOf }) {
  const J = (n) => joints[index.get('mixamorig:' + n)].head;
  const hips = J('Hips'); const spine = J('Spine'); const neck = J('Neck');
  const armShare = weights.map((w) => { let s = 0; for (const [b, v] of w) if (/^(arm|forearm|hand)$/.test(regionOf(b)) && !/Shoulder/.test(joints[b].name)) s += v; return s; });
  const waist = hips[1] + 0.42 * (spine[1] - hips[1]);
  const hem = bust ? 0.30 : 0.44;
  const leg = ['Left', 'Right'].map((s) => {
    const a = J(s + 'UpLeg'); const d = sub(J(s + 'Leg'), a); const l = Math.hypot(...d);
    return { a, d: mul(d, 1 / l), l };
  });

  return positions.map((p, i) => {
    // the armhole follows the blend between torso and arm weights, so its edge is a smooth curve
    const armhole = (0.42 - armShare[i]) * 0.07;
    if (armhole < -0.03) return armhole;
    const { a, d, l } = leg[p[0] >= 0 ? 0 : 1];
    const shorts = Math.min(waist - p[1], hem * l - dot(sub(p, a), d));
    if (!bust) return Math.min(shorts, armhole);
    const x = Math.abs(p[0]);
    const y = (bust[0][1] + bust[1][1]) / 2;
    const apart = Math.abs(bust[0][0] - bust[1][0]) / 2;
    const under = p[1] - (y - 0.092);
    // scooped neckline well above the bust points; it rises into the straps and drops a little under the arms
    const neckline = y + 0.066 + 0.030 * Math.min(1, (x / 0.078) ** 2) - Math.max(0, x - apart - 0.05) * 0.6;
    const band = Math.min(under, neckline - p[1]);
    const strap = Math.min(under, 0.016 - Math.abs(x - 0.080), neck[1] + 0.045 - p[1]);
    const blend = 0.012; // rounds the corner between band and strap
    const h = Math.max(0, blend - Math.abs(band - strap)) / blend;
    return Math.min(armhole, Math.max(shorts, Math.max(band, strap) + h * h * blend * 0.25));
  });
}

/** Cuts the shell exactly along field = 0, offsets and smooths it, and closes the hem down to the skin. */
export function buildGarment({ positions, normals, weights, tris, field }) {
  const verts = []; // { p, n, w, f }
  const lookup = new Map();
  const corner = (i) => {
    if (!lookup.has(i)) { lookup.set(i, verts.length); verts.push({ p: positions[i], n: normals[i], w: weights[i], f: field[i] }); }
    return lookup.get(i);
  };
  const cut = (i, j) => {
    const key = i < j ? i + '_' + j : j + '_' + i;
    if (!lookup.has(key)) {
      const s = field[i] / (field[i] - field[j]);
      const w = new Map();
      for (const [b, v] of weights[i]) w.set(b, (w.get(b) || 0) + v * (1 - s));
      for (const [b, v] of weights[j]) w.set(b, (w.get(b) || 0) + v * s);
      lookup.set(key, verts.length);
      verts.push({ p: add(mul(positions[i], 1 - s), mul(positions[j], s)), n: norm(add(mul(normals[i], 1 - s), mul(normals[j], s))), w, f: 0 });
    }
    return lookup.get(key);
  };
  const faces = [];
  for (const { v } of tris) {
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const i = v[k]; const j = v[(k + 1) % 3];
      if (field[i] >= 0) poly.push(corner(i));
      if ((field[i] >= 0) !== (field[j] >= 0)) poly.push(cut(i, j));
    }
    for (let k = 1; k + 1 < poly.length; k++) faces.push({ v: [poly[0], poly[k], poly[k + 1]] });
  }

  let shell = verts.map((q) => add(q.p, mul(q.n, THICKNESS * (0.55 + 0.45 * Math.min(1, q.f / 0.01)))));
  const near = neighbours(verts.length, faces);
  for (let pass = 0; pass < 14; pass++) {
    shell = shell.map((s, i) => {
      if (verts[i].f <= 1e-9) return s; // hem stays put
      const avg = mul(near[i].reduce((q, j) => add(q, shell[j]), [0, 0, 0]), 1 / near[i].length);
      const next = add(mul(s, 0.45), mul(avg, 0.55));
      // skin still exists near the hem: there fabric may only move straight up or down, never below its minimum gap
      if (verts[i].f < SKIN_MARGIN * 3.5) return add(verts[i].p, mul(verts[i].n, Math.max(THICKNESS * 0.7, dot(sub(next, verts[i].p), verts[i].n))));
      return next;
    });
  }

  const outP = shell.slice();
  const outW = verts.map((q) => q.w);
  const count = new Map();
  for (const { v } of faces) for (let k = 0; k < 3; k++) {
    const a = v[k]; const b = v[(k + 1) % 3];
    const key = Math.min(a, b) + '_' + Math.max(a, b);
    if (count.has(key)) count.get(key).n++; else count.set(key, { a, b, n: 1 });
  }
  const shellNormals = vertexNormals(shell, faces);
  const outN = shellNormals.slice();
  const hemFaces = [];
  for (const { a, b, n } of count.values()) {
    if (n !== 1) continue;
    const base = outP.length;
    for (const i of [a, b]) { // top edge again, with an outward normal, then its foot just under the skin
      outP.push(shell[i], add(verts[i].p, mul(verts[i].n, -0.0012)));
      outW.push(verts[i].w, verts[i].w);
    }
    const side = norm([0, 1, 2].map((c) => 0)
      .map((_, c) => { const e = sub(shell[b], shell[a]); const d = verts[a].n; return e[(c + 1) % 3] * d[(c + 2) % 3] - e[(c + 2) % 3] * d[(c + 1) % 3]; }));
    outN.push(side, side, side, side);
    hemFaces.push({ v: [base, base + 1, base + 2] }, { v: [base + 2, base + 1, base + 3] });
  }
  return { positions: outP, normals: outN, weights: outW, faces: [...faces, ...hemFaces] };
}

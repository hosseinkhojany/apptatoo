// Mixamo-named skeleton and skin weights from the MPFB rig files.
import fs from 'node:fs';

/** Joint heads and tails in metres, computed from the shaped mesh, parents first. */
export function buildJoints(rigFile, base, toMetres) {
  const { bones } = JSON.parse(fs.readFileSync(rigFile, 'utf8'));
  const mean = (ids) => {
    const s = [0, 0, 0];
    for (const i of ids) for (let c = 0; c < 3; c++) s[c] += base.positions[i][c] / ids.length;
    return toMetres(s);
  };
  const locate = (end) => {
    if (end.strategy === 'MEAN') return mean(end.vertex_indices);
    if (end.strategy === 'CUBE') {
      const faces = base.groups.get(end.cube_name);
      if (!faces) throw new Error(`joint cube ${end.cube_name} is missing`);
      return mean([...new Set(faces.flatMap((f) => f.v))]);
    }
    throw new Error(`unknown joint strategy ${end.strategy}`);
  };
  const joints = [];
  const index = new Map();
  const visit = (name) => {
    if (index.has(name)) return;
    const b = bones[name];
    if (b.parent) visit(b.parent);
    index.set(name, joints.length);
    joints.push({ name, parent: b.parent ? index.get(b.parent) : -1, head: locate(b.head), tail: locate(b.tail) });
  };
  Object.keys(bones).forEach(visit);
  return { joints, index };
}

/** One Map(joint -> weight) per mesh vertex, normalised to 1. */
export function readWeights(file, index, count) {
  const { weights } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = Array.from({ length: count }, () => new Map());
  for (const [bone, list] of Object.entries(weights)) {
    for (const [v, w] of list) if (w > 0) out[v].set(index.get(bone), (out[v].get(index.get(bone)) || 0) + w);
  }
  for (const m of out) {
    let s = 0;
    for (const w of m.values()) s += w;
    if (s > 0) for (const [b, w] of m) m.set(b, w / s);
  }
  return out;
}

/**
 * The source weights change abruptly around the shoulders and hips, which creases the skin (and any tattoo on it)
 * when the arms come down. Averaging along the surface spreads the change. Hands and head keep their own weights:
 * there the bones are only millimetres apart.
 */
export function smoothWeights(weights, faces, joints, passes = 7) {
  const near = new Map();
  for (const { v } of faces) v.forEach((a, k) => {
    const b = v[(k + 1) % v.length];
    if (!near.has(a)) near.set(a, new Set());
    if (!near.has(b)) near.set(b, new Set());
    near.get(a).add(b); near.get(b).add(a);
  });
  const fixed = joints.map((j) => /Hand|Head/.test(j.name));
  const amount = new Map();
  for (const i of near.keys()) {
    let held = 0;
    for (const [b, w] of weights[i]) if (fixed[b]) held += w;
    amount.set(i, 0.6 * Math.max(0, 1 - 2 * held));
  }
  let now = weights;
  for (let pass = 0; pass < passes; pass++) {
    const next = now.slice();
    for (const [i, ring] of near) {
      const k = amount.get(i);
      if (k <= 0) continue;
      const m = new Map();
      for (const [b, w] of now[i]) m.set(b, w * (1 - k));
      for (const j of ring) for (const [b, w] of now[j]) m.set(b, (m.get(b) || 0) + (w * k) / ring.size);
      next[i] = m;
    }
    now = next;
  }
  return now;
}

/** The four strongest influences as bytes that add up to exactly 255. */
export function packWeights(map) {
  const top = [...map].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
  const joints = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];
  let left = 255;
  top.forEach(([b, w], k) => { joints[k] = b; weights[k] = Math.floor((w / sum) * 255); left -= weights[k]; });
  weights[0] += left;
  return { joints, weights };
}

// Same rules and order as BONE_REGION_RULES in src/body-focus.js, plus feet.
const REGION_RULES = [
  [/ForeArm/, 'forearm'], [/Hand/, 'hand'], [/Shoulder|Arm/, 'arm'], [/Head|Neck/, 'head'],
  [/UpLeg/, 'thigh'], [/Foot|Toe/, 'foot'], [/Leg/, 'calf'], [/Spine|Hips/, 'chest'],
];
export const regionOfBone = (name) => REGION_RULES.find(([re]) => re.test(name))[1];

/** Ink tile: one texture per body part, so a single tattoo needs one or two of them. */
export function tileOfBone(name) {
  if (/Head|Neck/.test(name)) return 'head';
  if (/Spine|Hips|Shoulder/.test(name)) return 'torso';
  const side = /Left/.test(name) ? 'L' : 'R';
  if (/Hand/.test(name)) return 'hand' + side;
  if (/Foot|Toe/.test(name)) return 'foot' + side;
  return (/Arm/.test(name) ? 'arm' : 'leg') + side;
}

export function dominantBone(faceVerts, weights) {
  const sum = new Map();
  for (const i of faceVerts) for (const [b, w] of weights[i]) sum.set(b, (sum.get(b) || 0) + w);
  return [...sum].sort((a, b) => b[1] - a[1])[0][0];
}

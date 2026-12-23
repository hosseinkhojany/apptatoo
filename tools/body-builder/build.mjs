// Builds assets/models/body-male.glb and body-female.glb from the CC0 sources in ./sources.
//   node fetch.mjs && node build.mjs [male|female]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  parseObj, applyTarget, subdivide, triangulate, vertexNormals, neighbours, curvature, ambientOcclusion, norm, sub, add, mul, dot, cross, len,
} from './lib/mesh.mjs';
import { buildJoints, readWeights, smoothWeights, packWeights, regionOfBone, tileOfBone, dominantBone } from './lib/rig.mjs';
import { buildInkUv, measureInkUv, raster } from './lib/ink-uv.mjs';
import { garmentField, buildGarment, SKIN_MARGIN } from './lib/garment.mjs';
import { fitClothes } from './lib/fit.mjs';
import { Glb } from './lib/glb.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = (f) => path.join(here, 'sources', f);
const outDir = path.join(here, '../../assets/models');

const macro = (sex, muscle, ideal) => [
  [`${'caucasian'}-${sex}-young.target.gz`, 0.7],
  [`asian-${sex}-young.target.gz`, 0.3],
  [`universal-${sex}-young-maxmuscle-averageweight.target.gz`, muscle],
  [`proportions/${sex}-young-averagemuscle-averageweight-idealproportions.target.gz`, ideal * (1 - muscle)],
  [`proportions/${sex}-young-maxmuscle-averageweight-idealproportions.target.gz`, ideal * muscle],
].map(([f, w]) => [src('targets/macrodetails/' + f), w]);

const BODIES = {
  male: {
    height: 1.78, targets: macro('male', 0.45, 0.6), relief: 0.42,
    skin: 'skins/young_caucasian_male/young_lightskinned_male_diffuse.png',
    brow: 'eyebrows/eyebrow001/eyebrow001', lash: null, hair: null, scalp: [46, 36, 31], iris: ['#6b4a2b', '#3a2413'],
  },
  female: {
    height: 1.68, targets: macro('female', 0.28, 0.6), relief: 0.16,
    skin: 'skins/young_caucasian_female/young_lightskinned_female_diffuse.png',
    brow: 'eyebrows/eyebrow001/eyebrow001', lash: 'eyelashes/eyelashes02/eyelashes02', hair: 'hair/ponytail01/ponytail01', scalp: [66, 42, 32], iris: ['#74542f', '#3d2815'],
  },
};
// Coarsest allowed ink detail per tile, in mm per pixel at 2048 px (phones). Desktops use 4096 px.
const LIMITS = { armL: 0.35, armR: 0.35, handL: 0.35, handR: 0.35, chest: 0.55, back: 0.55, legL: 0.55, legR: 0.55, footL: 0.45, footR: 0.45, head: 0.55 };
// --draft skips ambient occlusion, which takes most of the time. Never commit a draft file.
const draft = process.argv.includes('--draft');

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

function sphereFit(points) { // centre and radius by least squares
  const m = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
  for (const [x, y, z] of points) {
    const row = [x, y, z, 1]; const r = x * x + y * y + z * z;
    for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) m[i][j] += row[i] * row[j]; m[i][4] += row[i] * r; }
  }
  for (let i = 0; i < 4; i++) {
    let p = i; for (let r = i; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < 4; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 5; c++) m[r][c] -= f * m[i][c]; }
  }
  const s = m.map((r, i) => r[4] / r[i]);
  const c = [s[0] / 2, s[1] / 2, s[2] / 2];
  return { centre: c, radius: Math.sqrt(s[3] + dot(c, c)) };
}

function eyeSvg([light, dark]) {
  let rays = '';
  for (let i = 0; i < 90; i++) {
    const a = i * 4 * Math.PI / 180; const r = 22 + ((i * 37) % 11); const e = 48 + ((i * 53) % 9);
    rays += `<line x1="${256 + r * Math.cos(a)}" y1="${256 + r * Math.sin(a)}" x2="${256 + e * Math.cos(a)}" y2="${256 + e * Math.sin(a)}"/>`;
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs>
<radialGradient id="s"><stop offset="0.25" stop-color="#dcd6d0"/><stop offset="0.55" stop-color="#d3c4bb"/><stop offset="1" stop-color="#c39a90"/></radialGradient>
<radialGradient id="i"><stop offset="0.25" stop-color="${light}"/><stop offset="0.8" stop-color="${dark}"/><stop offset="1" stop-color="#120c08"/></radialGradient></defs>
<rect width="512" height="512" fill="#c39a90"/><circle cx="256" cy="256" r="256" fill="url(#s)"/>
<circle cx="256" cy="256" r="58" fill="url(#i)"/><g stroke="${light}" stroke-opacity="0.35" stroke-width="1.2">${rays}</g>
<circle cx="256" cy="256" r="58" fill="none" stroke="#0e0906" stroke-opacity="0.65" stroke-width="4"/><circle cx="256" cy="256" r="21" fill="#050404"/></svg>`);
}

/** Continues the colours at the chart borders outwards, so texture filtering never picks up a foreign colour. */
function padEdges(px, mask, size, width) {
  const filled = Uint8Array.from(mask);
  let front = [];
  for (let i = 0; i < filled.length; i++) if (filled[i]) front.push(i);
  for (let step = 0; step < width; step++) {
    const next = new Map();
    for (const i of front) {
      const x = i % size;
      for (const j of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
        if (j < 0 || j >= filled.length || filled[j]) continue;
        const s = next.get(j) || next.set(j, [0, 0, 0, 0]).get(j);
        for (let c = 0; c < 3; c++) s[c] += px[i * 3 + c];
        s[3]++;
      }
    }
    front = [];
    for (const [j, s] of next) {
      for (let c = 0; c < 3; c++) px[j * 3 + c] = Math.round(s[c] / s[3]);
      filled[j] = 1;
      front.push(j);
    }
  }
}

/**
 * The source skins are much redder on the legs and knees than on the arms. The slow colour drift is measured on
 * the body surface itself (not in the texture, where the back is split along the spine) and mostly divided out;
 * pores, veins and freckles stay.
 */
function evenTone(px, size, tris, uvs, near) {
  const local = near.map(() => [0, 0, 0, 0]);
  for (const { v, t } of tris) {
    for (let k = 0; k < 3; k++) {
      const x0 = Math.round(uvs[t[k]][0] * size); const y0 = Math.round((1 - uvs[t[k]][1]) * size);
      for (let dy = -6; dy <= 6; dy += 3) for (let dx = -6; dx <= 6; dx += 3) {
        const i = (Math.min(size - 1, Math.max(0, y0 + dy)) * size + Math.min(size - 1, Math.max(0, x0 + dx))) * 3;
        for (let c = 0; c < 3; c++) local[v[k]][c] += px[i + c];
        local[v[k]][3]++;
      }
    }
  }
  let field = local.map((s) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3], 1] : [0, 0, 0, 0]));
  const mean = [0, 1, 2].map((c) => field.reduce((s, q) => s + q[c], 0) / field.reduce((s, q) => s + q[3], 0));
  for (let pass = 0; pass < 90; pass++) { // about 5 cm of blur along the skin
    field = field.map((q, i) => {
      if (!q[3]) return q;
      const s = [q[0], q[1], q[2], 1];
      for (const j of near[i]) if (field[j][3]) { for (let c = 0; c < 3; c++) s[c] += field[j][c]; s[3]++; }
      return [s[0] / s[3], s[1] / s[3], s[2] / s[3], 1];
    });
  }
  const gain = field.map((q) => (q[3] ? [0, 1, 2].map((c) => (mean[c] / q[c]) ** 0.8) : [1, 1, 1]));
  const done = new Uint8Array(size * size);
  for (const { v, t } of tris) {
    raster(t.map((i) => uvs[i][0] * size), t.map((i) => (1 - uvs[i][1]) * size), size, (cell, a, b, c) => {
      if (done[cell]) return 0;
      done[cell] = 1;
      for (let k = 0; k < 3; k++) px[cell * 3 + k] = Math.min(255, Math.round(px[cell * 3 + k] * (gain[v[0]][k] * a + gain[v[1]][k] * b + gain[v[2]][k] * c)));
      return 0;
    });
  }
  return done;
}

/**
 * Paints a close-cropped hair cap on the scalp. The head chart is the same in every MakeHuman skin, so the
 * hairline is given in texture pixels: distance from the face's centre row -> column where hair starts.
 */
function paintScalp(px, size, colour, headMask) {
  const line = [[0, 1572], [70, 1574], [130, 1584], [190, 1598], [221, 1640], [253, 1664], [316, 1664], [360, 1707], [404, 1795], [530, 1830], [720, 1836]];
  const row = 1057;
  const hash = (x, y) => { const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return h - Math.floor(h); };
  for (let y = 350; y < 1770; y++) {
    const d = Math.abs(y - row);
    const k = line.findIndex(([at]) => at >= d);
    if (k < 1 && d > 0) continue;
    const [d0, x0] = line[Math.max(0, k - 1)]; const [d1, x1] = line[Math.max(1, k)];
    const edge = x0 + (x1 - x0) * ((d - d0) / (d1 - d0));
    for (let x = 1295; x < edge + 26; x++) {
      if (!headMask[y * size + x]) continue;
      const i = (y * size + x) * 3;
      const fade = Math.min(1, Math.max(0, (edge + 20 - x + (hash(x >> 1, y >> 1) - 0.5) * 34) / 46));
      const strand = 0.62 + 0.76 * hash(x, Math.floor(y / 3) * 7 + (x >> 3)); // short strokes along the growth direction
      const shade = (px[i] + px[i + 1] + px[i + 2]) / 560;
      const m = fade * fade * (3 - 2 * fade) * 0.88;
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c] * (1 - m) + Math.min(255, colour[c] * strand * (0.5 + shade * 0.6)) * m);
    }
  }
}

/** Smooths the bust points before the top is cut from the surface, so the fabric shows a plain sports shape. */
function flattenBust(P, faces, joints, index) {
  const apexes = [];
  const top = joints[index.get('mixamorig:Neck')].head[1] - 0.05; const low = joints[index.get('mixamorig:Spine1')].head[1];
  const near = P.map(() => new Set());
  for (const { v } of faces) v.forEach((a, k) => { near[a].add(v[(k + 1) % 4]); near[v[(k + 1) % 4]].add(a); });
  for (const s of [-1, 1]) {
    let apex = null;
    for (const p of P) if (p[0] * s > 0.04 && p[0] * s < 0.14 && p[1] > low && p[1] < top && (!apex || p[2] > apex[2])) apex = p.slice();
    apexes.push(apex);
    const part = P.map((p, i) => [i, len(sub(p, apex))]).filter(([, d]) => d < 0.075);
    for (let pass = 0; pass < 110; pass++) {
      const next = part.map(([i, d]) => {
        const avg = mul([...near[i]].reduce((q, j) => add(q, P[j]), [0, 0, 0]), 1 / near[i].size);
        const w = 0.5 * Math.min(1, (0.075 - d) / 0.035);
        return add(mul(P[i], 1 - w), mul(avg, w));
      });
      part.forEach(([i], k) => { P[i] = next[k]; });
    }
  }
  return apexes;
}

/** Skin colour map without the areas that clothing hides, plus the mean skin colour in linear light. */
async function skinTexture(file, hiddenTris, visibleTris, uvs, scalp, near) {
  const size = 2048;
  const shape = (list) => {
    const mask = new Uint8Array(size * size);
    for (const { t } of list) raster(t.map((i) => uvs[i][0] * size), t.map((i) => (1 - uvs[i][1]) * size), size, (cell) => { mask[cell] = 255; return 0; });
    return mask;
  };
  const px = await sharp(file).flatten({ background: '#e8b490' }).removeAlpha().resize(size, size).raw().toBuffer();
  const visible = evenTone(px, size, visibleTris, uvs, near);
  const hidden = shape(hiddenTris);
  const sum = [0, 0, 0]; const lin = [0, 0, 0]; let n = 0;
  for (let i = 0; i < size * size; i++) {
    if (!visible[i] || hidden[i]) continue;
    n++;
    for (let c = 0; c < 3; c++) { sum[c] += px[i * 3 + c]; lin[c] += toLinear(px[i * 3 + c] / 255); }
  }
  // everything that is not visible skin becomes plain skin colour: under the clothes and between the charts
  for (let i = 0; i < size * size; i++) {
    if (!visible[i]) for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.round(sum[c] / n);
  }
  paintScalp(px, size, scalp, shape(visibleTris.filter((t) => t.region === 'head')));
  padEdges(px, visible, size, 12);
  const image = sharp(px, { raw: { width: size, height: size, channels: 3 } });
  return { webp: await image.clone().webp({ quality: 88 }).toBuffer(), png: await image.png().toBuffer(), mean: lin.map((v) => +(v / n).toFixed(4)) };
}

async function build(name) {
  const cfg = BODIES[name];
  const started = Date.now();
  let last = started;
  const lap = (what) => { const now = Date.now(); if (now - last > 1500) console.log(`  ...  ${what} ${((now - last) / 1000).toFixed(1)} s`); last = now; };
  const fail = [];
  const check = (ok, text) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fail.push(text); };
  console.log(`\n${name}`);

  // ---------- shape, scale to metres, stand on the ground ----------
  const base = parseObj(src('3dobjs/base.obj'));
  for (const [file, w] of cfg.targets) applyTarget(base.positions, file, w);
  const bodyFaces = base.groups.get('body');
  const used = new Set(bodyFaces.flatMap((f) => f.v));
  let lo = Infinity; let hi = -Infinity;
  for (const i of used) { lo = Math.min(lo, base.positions[i][1]); hi = Math.max(hi, base.positions[i][1]); }
  const scale = cfg.height / (hi - lo);
  const toMetres = (p) => [p[0] * scale, (p[1] - lo) * scale, p[2] * scale];

  // ---------- skeleton and weights ----------
  const { joints, index } = buildJoints(src('rigs/standard/rig.mixamo.json'), base, toMetres);
  const rawWeights = readWeights(src('rigs/standard/weights.mixamo.json'), index, base.positions.length);
  check(joints.length === 52 && joints.every((j) => j.name.startsWith('mixamorig:')), `${joints.length} Mixamo bones`);
  check([...used].every((i) => rawWeights[i].size > 0), 'every skin vertex has bone weights');
  const baseWeights = smoothWeights(rawWeights, bodyFaces, joints);

  // ---------- smooth skin surface ----------
  const faces = bodyFaces.map((f) => {
    const bone = joints[dominantBone(f.v, rawWeights)].name; // regions and ink tiles follow the original borders
    return { v: f.v, t: f.t, region: regionOfBone(bone), tile: tileOfBone(bone) };
  });
  const fine = subdivide({ positions: base.positions.map(toMetres), uvs: base.uvs, faces, weights: baseWeights });
  const P = fine.positions;
  const bust = name === 'female' ? flattenBust(P, fine.faces, joints, index) : null;
  const tris = triangulate(fine.faces, P);
  const N = vertexNormals(P, tris);
  const near = neighbours(P.length, tris);
  const bend = curvature(P, N, near);

  lap('shape and smooth');
  // ---------- sportswear; skin under it is removed ----------
  const field = garmentField({ bust, positions: P, weights: fine.weights, joints, index, regionOf: (b) => regionOfBone(joints[b].name) });
  const garment = buildGarment({ positions: P, normals: N, weights: fine.weights, tris, field });
  const hidden = tris.filter(({ v }) => v.every((i) => field[i] > SKIN_MARGIN));
  const skin = tris.filter(({ v }) => !v.every((i) => field[i] > SKIN_MARGIN));
  const onSkin = new Uint8Array(P.length);
  for (const { v } of skin) for (const i of v) onSkin[i] = 1;
  const garmentTris = garment.faces;
  if (bust) {
    const bare = P.filter((p, i) => field[i] < SKIN_MARGIN && bust.some((b) => len(sub(p, b)) < 0.055));
    check(bare.length === 0, `sportswear covers the whole chest (${bare.length} points left bare)`);
  }
  // Every remaining skin point under the garment (corners, edge middles and centres) must see fabric just above it.
  const covered = [];
  for (const { v } of skin) {
    if (!v.some((i) => field[i] > 0.003)) continue;
    for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]) {
      const mix = (list) => v.reduce((s, i, k) => add(s, mul(list[i], w[k])), [0, 0, 0]);
      if (v.reduce((s, i, k) => s + field[i] * w[k], 0) > 0.003) covered.push({ p: mix(P), n: norm(mix(N)), f: v.reduce((s, i, k) => s + field[i] * w[k], 0) });
    }
  }
  const none = garment.positions.map(() => false);
  const open = ambientOcclusion([...garment.positions, ...covered.map((q) => add(q.p, mul(q.n, 0.0002)))], [...garment.positions, ...covered.map((q) => q.n)], garmentTris,
    { rays: 1, reach: 0.03, only: [...none, ...covered.map(() => true)] }).slice(none.length);
  const poking = covered.filter((_, i) => open[i] > 0);
  check(poking.length === 0, `sportswear stays above the skin (${poking.length} of ${covered.length} points poke through)`);
  for (const q of poking.slice(0, 5)) console.log(`       at ${q.p.map((v) => (v * 100).toFixed(1)).join(' ')} cm, ${(q.f * 1000).toFixed(1)} mm inside the hem`);
  const ao = draft ? P.map(() => 1) : ambientOcclusion(P, N, tris, { only: onSkin });

  lap('sportswear and occlusion');
  // ---------- ink UV set ----------
  // Torso, arms and legs are cut into front and back halves (limbs also at the elbow and knee) and flattened from
  // the 3D surface, which removes the skin texture's seam along the spine. Head, hands and feet keep its charts.
  const J = (n) => joints[index.get('mixamorig:' + n)].head;
  const starts = new Map();
  for (const tri of skin) {
    const c = mul(tri.v.reduce((s, i) => add(s, P[i]), [0, 0, 0]), 1 / 3);
    let a; let b; let part = '';
    if (/^(arm|leg)/.test(tri.tile)) {
      const side = tri.tile.endsWith('L') ? 'Left' : 'Right';
      const chain = tri.tile.startsWith('arm') ? ['Arm', 'ForeArm', 'Hand'] : ['UpLeg', 'Leg', 'Foot'];
      const [p, q, r] = chain.map((n) => J(side + n));
      // the bend is split where the bisecting plane of both bones passes
      const lower = dot(sub(c, q), add(norm(sub(q, p)), norm(sub(r, q)))) > 0;
      [a, b] = lower ? [q, r] : [p, q];
      part = lower ? 'lower' : 'upper';
      // the cap of the shoulder belongs with the chest and back: it cannot be unrolled around the arm
      if (tri.tile.startsWith('arm') && !lower && dot(sub(c, a), norm(sub(b, a))) < 0.012) { tri.tile = 'torso'; part = ''; }
    }
    const torso = tri.tile === 'torso';
    if (torso) { a = J('LeftUpLeg').slice(); b = J('LeftArm').slice(); a[0] = 0; b[0] = 0; }
    if (!torso && !part) { tri.c = tri.t.map((i) => 't' + i); continue; }
    const axis = norm(sub(b, a));
    const front = norm(sub([0, 0, 1], mul(axis, axis[2])));
    const across = cross(axis, front);
    const isFront = dot(sub(c, a), front) > 0;
    const face = isFront ? 1 : -1;
    if (torso) tri.tile = isFront ? 'chest' : 'back';
    const radius = tri.tile.startsWith('arm') ? 0.045 : 0.07;
    tri.c = tri.v.map((i) => {
      const id = `v${i}_${tri.tile}${part}${isFront ? 'f' : 'b'}`;
      if (!starts.has(id)) {
        const d = sub(P[i], a);
        const x = dot(d, across) * face; const z = dot(d, front) * face;
        starts.set(id, [dot(d, axis), torso ? x : radius * Math.atan2(x, z)]); // torso seen flat, limbs unrolled
      }
      return id;
    });
  }
  const start = (c) => (c[0] === 't' ? fine.uvs[+c.slice(1)] : starts.get(c));
  const ink = buildInkUv({ tris: skin, positions: P, start });
  const blank = Object.entries(ink.report).filter(([tile, r]) => tile !== 'head' && r.parked > 0);
  check(blank.length === 0 && ink.report.head.parked < 0.05, `all skin takes ink except mouth and eye sockets (${(ink.report.head.parked * 1e4).toFixed(0)} cm2)`);
  const sharpness = measureInkUv({ tris: skin, positions: P, lookup: ink.lookup });
  for (const [tile, s] of Object.entries(sharpness)) {
    check(s.mmPerTexel2048 <= LIMITS[tile] && s.overlap < 0.002,
      `ink tile ${tile.padEnd(5)} ${s.mmPerTexel2048} mm/px at 2048 (limit ${LIMITS[tile]}), ${Math.round(s.filled * 100)}% used, overlap ${(s.overlap * 100).toFixed(2)}%, charts ${ink.report[tile].sizes.join(' ')} cm`);
  }

  lap('ink UV');
  // ---------- write ----------
  const glb = new Glb('CC0-1.0. Derived from MakeHuman/MPFB assets, makehumancommunity.org');
  const jointNodes = joints.map((j) => glb.push('nodes', {
    name: j.name, translation: j.parent < 0 ? j.head : sub(j.head, joints[j.parent].head),
  }));
  joints.forEach((j, i) => {
    if (j.parent >= 0) (glb.json.nodes[jointNodes[j.parent]].children ||= []).push(jointNodes[i]);
  });
  const skinId = glb.push('skins', {
    joints: jointNodes, skeleton: jointNodes[0],
    inverseBindMatrices: glb.accessor(joints.map((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.head[0], -j.head[1], -j.head[2], 1]), 'f32', 'MAT4', { target: null }),
  });
  const root = glb.push('nodes', { name: 'body-' + name, extras: { darvinaBody: 1, sex: name }, children: [jointNodes[0]] });
  glb.json.scenes[0].nodes.push(root);
  const addMesh = (meshName, primitive, extras) => {
    const mesh = glb.push('meshes', { name: meshName, primitives: [primitive], extras });
    glb.json.nodes[root].children.push(glb.push('nodes', { name: meshName, mesh, skin: skinId }));
  };
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const snorm = (v) => v.map((c) => Math.max(-127, Math.min(127, Math.round(c * 127))));
  const unorm16 = ([u, v]) => [u, v].map((c) => Math.round(Math.max(0, Math.min(1, c)) * 65535));
  const attributes = (verts) => {
    const packed = verts.map((q) => packWeights(q.w));
    const a = {
      POSITION: glb.accessor(verts.map((q) => q.p), 'f32', 'VEC3', { bounds: true }),
      NORMAL: glb.accessor(verts.map((q) => snorm(q.n)), 'i8', 'VEC3', { normalized: true }),
      JOINTS_0: glb.accessor(packed.map((q) => q.joints), 'u8', 'VEC4'),
      WEIGHTS_0: glb.accessor(packed.map((q) => q.weights), 'u8', 'VEC4', { normalized: true }),
    };
    if (verts[0].uv) a.TEXCOORD_0 = glb.accessor(verts.map((q) => unorm16([q.uv[0], 1 - q.uv[1]])), 'u16', 'VEC2', { normalized: true });
    if (verts[0].ink) a.TEXCOORD_1 = glb.accessor(verts.map((q) => unorm16(q.ink)), 'u16', 'VEC2', { normalized: true });
    if (verts[0].skin) a._SKIN = glb.accessor(verts.map((q) => q.skin), 'u8', 'VEC4', { normalized: true });
    return a;
  };
  const indices = (list, count) => glb.accessor(list, count < 65536 ? 'u16' : 'u32', 'SCALAR', { target: 34963 });

  const verts = []; const ids = new Map(); const parts = new Map();
  for (const tri of skin) {
    const key = tri.region + '|' + tri.tile;
    if (!parts.has(key)) parts.set(key, []);
    tri.v.forEach((v, k) => {
      const id = v + '_' + tri.t[k] + '_' + tri.tile + '_' + tri.c[k];
      if (!ids.has(id)) {
        ids.set(id, verts.length);
        verts.push({ p: P[v], n: N[v], w: fine.weights[v], uv: fine.uvs[tri.t[k]], ink: ink.lookup(tri.tile, tri.c[k]), skin: [byte(bend[v] / 250), byte(ao[v]), 0, 0] });
      }
      parts.get(key).push(ids.get(id));
    });
  }
  const tex = await skinTexture(src(cfg.skin), hidden, skin, fine.uvs, cfg.scalp, near);
  const reliefFile = path.join(here, 'preview', 'relief.webp'); // same for both bodies and slow to encode
  if (!fs.existsSync(reliefFile)) {
    fs.mkdirSync(path.dirname(reliefFile), { recursive: true });
    const webp = await sharp(src('skins/mindfront_aksel_skin/Aksel_Skin_NRM.png')).removeAlpha().webp({ quality: 90, smartSubsample: true }).toBuffer();
    fs.writeFileSync(reliefFile, webp);
  }
  const relief = fs.readFileSync(reliefFile);
  lap('textures');
  const skinMat = glb.push('materials', {
    name: 'skin', extras: { mean: tex.mean },
    pbrMetallicRoughness: { baseColorTexture: { index: glb.texture(tex.webp) }, metallicFactor: 0, roughnessFactor: 0.5 },
    normalTexture: { index: glb.texture(relief), scale: cfg.relief },
  });
  const shared = attributes(verts);
  for (const [key, list] of parts) {
    const [region, tile] = key.split('|');
    addMesh(`skin_${region}_${tile}`, { attributes: shared, indices: indices(list, verts.length), material: skinMat }, { kind: 'skin', region, inkTile: tile, inkMetres: +ink.report[tile].metres.toFixed(4) });
  }

  addMesh('sportswear', {
    attributes: attributes(garment.positions.map((p, i) => ({ p, n: garment.normals[i], w: garment.weights[i] }))),
    indices: indices(garmentTris.flatMap((f) => f.v), garment.positions.length),
    material: glb.push('materials', { name: 'sportswear', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.028, 0.031, 0.038, 1], metallicFactor: 0, roughnessFactor: 0.88 } }),
  }, { kind: 'garment', region: 'chest' });

  // ---------- eyes, brows, lashes, hair: rigid with the head ----------
  const head = new Map([[index.get('mixamorig:Head'), 1]]);
  const eyeMat = glb.push('materials', { name: 'eye', pbrMetallicRoughness: { baseColorTexture: { index: glb.texture(await sharp(eyeSvg(cfg.iris)).webp({ quality: 90 }).toBuffer()) }, metallicFactor: 0, roughnessFactor: 0.12 } });
  for (const side of ['l', 'r']) {
    const pts = [...new Set(base.groups.get(`helper-${side}-eye`).flatMap((f) => f.v))].map((i) => toMetres(base.positions[i]));
    const { centre, radius } = sphereFit(pts);
    check(radius > 0.009 && radius < 0.017, `${side} eye radius ${(radius * 1000).toFixed(1)} mm`);
    const rows = 14; const cols = 24; const reach = 110 * Math.PI / 180; const ev = []; const et = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const a = (r / rows) * reach; const b = (c / cols) * 2 * Math.PI;
      const n = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)];
      ev.push({ p: add(centre, mul(n, radius)), n, w: head, uv: [0.5 + 0.5 * (r / rows) * Math.cos(b), 0.5 + 0.5 * (r / rows) * Math.sin(b)] });
      if (r < rows && c < cols) { const i = r * (cols + 1) + c; et.push(i, i + cols + 1, i + 1, i + 1, i + cols + 1, i + cols + 2); }
    }
    addMesh('eye_' + side, { attributes: attributes(ev), indices: indices(et, ev.length), material: eyeMat }, { kind: 'detail', region: 'head' });
  }
  const addFitted = async (asset, kind, material, width) => {
    const fit = fitClothes(src(asset + '.obj'), base.positions);
    const pos = fit.positions.map(toMetres); const nrm = vertexNormals(pos, fit.tris);
    const fv = []; const map = new Map(); const fi = [];
    for (const { v, t } of fit.tris) v.forEach((i, k) => {
      const id = i + '_' + t[k];
      if (!map.has(id)) { map.set(id, fv.length); fv.push({ p: pos[i], n: nrm[i], w: head, uv: fit.uvs[t[k]] }); }
      fi.push(map.get(id));
    });
    const image = fs.existsSync(src(asset + '.png')) ? asset + '.png' : asset + '_diffuse.png';
    const webp = await sharp(src(image)).resize(width, width, { fit: 'inside' }).webp({ quality: 86, alphaQuality: 95 }).toBuffer();
    material.pbrMetallicRoughness = { baseColorTexture: { index: glb.texture(webp) }, metallicFactor: 0, roughnessFactor: 0.62 };
    addMesh(kind, { attributes: attributes(fv), indices: indices(fi, fv.length), material: glb.push('materials', { name: kind, doubleSided: true, ...material }) }, { kind: 'detail', region: 'head' });
  };
  await addFitted(cfg.brow, 'brow', { alphaMode: 'BLEND' }, 512);
  if (cfg.lash) await addFitted(cfg.lash, 'lash', { alphaMode: 'BLEND' }, 512);
  if (cfg.hair) await addFitted(cfg.hair, 'hair', { alphaMode: 'MASK', alphaCutoff: 0.42 }, 1024);

  const area = skin.reduce((s, { v }) => s + len(cross(sub(P[v[1]], P[v[0]]), sub(P[v[2]], P[v[0]]))) / 2, 0);
  check(area > 1.0, `${area.toFixed(2)} m2 of visible skin to tattoo`);
  check(verts.length < 65536, `${verts.length} skin vertices, ${skin.length} triangles, ${parts.size} parts`);
  if (fail.length) throw new Error(`${name}: ${fail.length} check(s) failed, file not written`);
  const file = path.join(outDir, `body-${name}.glb`);
  const size = glb.write(file);
  console.log(`  ${path.relative(process.cwd(), file)} ${(size / 1048576).toFixed(2)} MB in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  fs.mkdirSync(path.join(here, 'preview'), { recursive: true });
  await sharp(tex.png).resize(1024).png().toFile(path.join(here, 'preview', `skin-${name}.png`));
}

const wanted = process.argv.slice(2).filter((a) => a in BODIES);
for (const name of wanted.length ? wanted : Object.keys(BODIES)) await build(name);

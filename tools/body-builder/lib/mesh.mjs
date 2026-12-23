// Mesh basics: OBJ and target parsing, Catmull-Clark smoothing, normals, curvature and ambient occlusion.
import fs from 'node:fs';
import zlib from 'node:zlib';

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Polygons keep position and UV indices per corner; groups are the OBJ "g" names. */
export function parseObj(file) {
  const positions = [];
  const uvs = [];
  const groups = new Map();
  let group = 'default';
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') positions.push([+p[1], +p[2], +p[3]]);
    else if (p[0] === 'vt') uvs.push([+p[1], +p[2]]);
    else if (p[0] === 'g') group = p[1];
    else if (p[0] === 'f') {
      if (!groups.has(group)) groups.set(group, []);
      const corners = p.slice(1).map((c) => c.split('/').map((n) => Number(n) - 1));
      groups.get(group).push({ v: corners.map((c) => c[0]), t: corners.map((c) => c[1]) });
    }
  }
  return { positions, uvs, groups };
}

/** Adds weight * target offsets to the positions in place. */
export function applyTarget(positions, file, weight) {
  if (!weight) return;
  for (const line of zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split(/\r?\n/)) {
    if (!line || line[0] === '#') continue;
    const [i, x, y, z] = line.trim().split(/\s+/).map(Number);
    if (!Number.isFinite(z)) continue;
    const p = positions[i];
    p[0] += x * weight; p[1] += y * weight; p[2] += z * weight;
  }
}

/**
 * One Catmull-Clark step on a closed quad mesh. UVs are interpolated linearly per corner,
 * skin weights (Map bone -> weight per vertex) and face tags are carried along.
 */
export function subdivide({ positions, uvs, faces, weights }) {
  const n = positions.length;
  const facePoint = faces.map((f) => mul(f.v.reduce((s, i) => add(s, positions[i]), [0, 0, 0]), 1 / f.v.length));
  const edges = new Map();
  const edgeKey = (a, b) => (a < b ? a * n + b : b * n + a);
  faces.forEach((f, fi) => f.v.forEach((a, k) => {
    const b = f.v[(k + 1) % 4];
    const key = edgeKey(a, b);
    if (!edges.has(key)) edges.set(key, { a, b, faces: [], id: 0 });
    edges.get(key).faces.push(fi);
  }));

  const outP = positions.map((p) => p.slice());
  const outW = weights.slice();
  const mixW = (ids) => {
    const m = new Map();
    for (const i of ids) for (const [b, w] of weights[i]) m.set(b, (m.get(b) || 0) + w / ids.length);
    return m;
  };
  const vFace = positions.map(() => [0, 0, 0, 0]);
  const vEdge = positions.map(() => [0, 0, 0, 0]);
  faces.forEach((f, fi) => f.v.forEach((i) => {
    const s = vFace[i]; const p = facePoint[fi];
    s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
  }));
  for (const e of edges.values()) {
    if (e.faces.length !== 2) throw new Error('subdivide needs a closed quad mesh');
    const mid = mul(add(positions[e.a], positions[e.b]), 0.5);
    for (const i of [e.a, e.b]) { const s = vEdge[i]; s[0] += mid[0]; s[1] += mid[1]; s[2] += mid[2]; s[3]++; }
    e.id = outP.length;
    outP.push(mul(add(add(positions[e.a], positions[e.b]), add(facePoint[e.faces[0]], facePoint[e.faces[1]])), 0.25));
    outW.push(mixW([e.a, e.b]));
  }
  for (let i = 0; i < n; i++) {
    const k = vFace[i][3];
    if (!k) continue; // helper vertex that no body face uses
    for (let c = 0; c < 3; c++) {
      outP[i][c] = (vFace[i][c] / k + (2 * vEdge[i][c]) / k + (k - 3) * positions[i][c]) / k;
    }
  }
  const faceId = faces.map((f, fi) => { outP.push(facePoint[fi]); outW.push(mixW(f.v)); return outP.length - 1; });

  const outT = uvs.map((t) => t.slice());
  const uvEdge = new Map();
  const uvMid = (a, b) => {
    const key = a < b ? a + '_' + b : b + '_' + a;
    if (!uvEdge.has(key)) {
      uvEdge.set(key, outT.length);
      outT.push([(uvs[a][0] + uvs[b][0]) / 2, (uvs[a][1] + uvs[b][1]) / 2]);
    }
    return uvEdge.get(key);
  };
  const outF = [];
  faces.forEach((f, fi) => {
    const e = f.v.map((a, k) => edges.get(edgeKey(a, f.v[(k + 1) % 4])).id);
    const te = f.t.map((a, k) => uvMid(a, f.t[(k + 1) % 4]));
    const tc = outT.length;
    outT.push([0, 1].map((c) => f.t.reduce((s, i) => s + uvs[i][c], 0) / 4));
    for (let k = 0; k < 4; k++) {
      const prev = (k + 3) % 4;
      outF.push({ ...f, v: [f.v[k], e[k], faceId[fi], e[prev]], t: [f.t[k], te[k], tc, te[prev]] });
    }
  });
  return { positions: outP, uvs: outT, faces: outF, weights: outW };
}

/** Splits each quad along its shorter diagonal. */
export function triangulate(faces, positions) {
  const tris = [];
  for (const f of faces) {
    const [a, b, c, d] = f.v;
    const flip = len(sub(positions[a], positions[c])) > len(sub(positions[b], positions[d]));
    for (const k of flip ? [[0, 1, 3], [1, 2, 3]] : [[0, 1, 2], [0, 2, 3]]) {
      tris.push({ ...f, v: k.map((i) => f.v[i]), t: k.map((i) => f.t[i]) });
    }
  }
  return tris;
}

export function vertexNormals(positions, tris) {
  const out = positions.map(() => [0, 0, 0]);
  for (const { v } of tris) {
    const n = cross(sub(positions[v[1]], positions[v[0]]), sub(positions[v[2]], positions[v[0]]));
    for (const i of v) { out[i][0] += n[0]; out[i][1] += n[1]; out[i][2] += n[2]; }
  }
  return out.map(norm);
}

export function neighbours(count, tris) {
  const out = Array.from({ length: count }, () => new Set());
  for (const { v: [a, b, c] } of tris) { out[a].add(b).add(c); out[b].add(a).add(c); out[c].add(a).add(b); }
  return out.map((s) => [...s]);
}

/** Mean curvature in 1/m, smoothed so shading does not show single vertices. */
export function curvature(positions, normals, adjacency) {
  let k = positions.map((p, i) => {
    let s = 0;
    for (const j of adjacency[i]) {
      const e = sub(positions[j], p);
      s += dot(sub(normals[j], normals[i]), e) / Math.max(dot(e, e), 1e-10);
    }
    return adjacency[i].length ? Math.max(0, s / adjacency[i].length) : 0;
  });
  for (let pass = 0; pass < 4; pass++) {
    k = k.map((v, i) => (adjacency[i].length ? 0.5 * v + 0.5 * adjacency[i].reduce((s, j) => s + k[j], 0) / adjacency[i].length : v));
  }
  return k;
}

/** Cosine-weighted ambient occlusion per vertex, traced through a small BVH. 1 = open, 0 = closed. */
export function ambientOcclusion(positions, normals, tris, { rays = 48, reach = 0.22, only = null } = {}) {
  const T = tris.length;
  const box = new Float32Array(T * 6);
  const mid = new Float32Array(T * 3);
  tris.forEach(({ v }, t) => {
    for (let c = 0; c < 3; c++) {
      const a = positions[v[0]][c]; const b = positions[v[1]][c]; const d = positions[v[2]][c];
      box[t * 6 + c] = Math.min(a, b, d); box[t * 6 + 3 + c] = Math.max(a, b, d); mid[t * 3 + c] = (a + b + d) / 3;
    }
  });
  const order = Int32Array.from({ length: T }, (_, i) => i);
  const nodes = []; // [min3, max3, left | -start-1, right | count]
  const build = (start, end) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i++) {
      for (let c = 0; c < 3; c++) {
        b[c] = Math.min(b[c], box[order[i] * 6 + c]); b[c + 3] = Math.max(b[c + 3], box[order[i] * 6 + 3 + c]);
      }
    }
    const id = nodes.length;
    nodes.push([...b, 0, 0]);
    if (end - start <= 6) { nodes[id][6] = -start - 1; nodes[id][7] = end - start; return id; }
    const ext = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
    const axis = ext.indexOf(Math.max(...ext));
    const half = (start + end) >> 1;
    order.subarray(start, end).sort((p, q) => mid[p * 3 + axis] - mid[q * 3 + axis]);
    nodes[id][6] = build(start, half); nodes[id][7] = build(half, end);
    return id;
  };
  build(0, T);
  const flat = new Float64Array(nodes.length * 8);
  nodes.forEach((n, i) => flat.set(n, i * 8));
  const stack = new Int32Array(128);
  const hit = (o, d) => {
    const inv = [1 / (d[0] || 1e-12), 1 / (d[1] || 1e-12), 1 / (d[2] || 1e-12)];
    let sp = 0; stack[sp++] = 0;
    while (sp) {
      const q = stack[--sp] * 8;
      let lo = 0; let hi = reach;
      for (let c = 0; c < 3; c++) {
        const t0 = (flat[q + c] - o[c]) * inv[c]; const t1 = (flat[q + 3 + c] - o[c]) * inv[c];
        lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      }
      if (lo > hi) continue;
      if (flat[q + 6] >= 0) { stack[sp++] = flat[q + 6]; stack[sp++] = flat[q + 7]; continue; }
      for (let i = -flat[q + 6] - 1, e = i + flat[q + 7]; i < e; i++) {
        const { v } = tris[order[i]];
        const a = positions[v[0]]; const e1 = sub(positions[v[1]], a); const e2 = sub(positions[v[2]], a);
        const h = cross(d, e2); const det = dot(e1, h);
        if (Math.abs(det) < 1e-14) continue;
        const s = sub(o, a); const u = dot(s, h) / det;
        if (u < 0 || u > 1) continue;
        const qv = cross(s, e1); const w = dot(d, qv) / det;
        if (w < 0 || u + w > 1) continue;
        const t = dot(e2, qv) / det;
        if (t > 1e-4 && t < reach) return true;
      }
    }
    return false;
  };
  const dirs = Array.from({ length: rays }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / rays); const a = i * 2.399963;
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
  return positions.map((p, i) => {
    if (only && !only[i]) return 1;
    const n = normals[i];
    const t = norm(Math.abs(n[1]) < 0.9 ? cross([0, 1, 0], n) : cross([1, 0, 0], n));
    const b = cross(n, t);
    const o = add(p, mul(n, 4e-4));
    let open = 0;
    for (const d of dirs) {
      if (!hit(o, [t[0] * d[0] + b[0] * d[1] + n[0] * d[2], t[1] * d[0] + b[1] * d[1] + n[1] * d[2], t[2] * d[0] + b[2] * d[1] + n[2] * d[2]])) open++;
    }
    return open / rays;
  });
}

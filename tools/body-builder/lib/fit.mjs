// MakeHuman ".mhclo" fitting: hair, brows and lashes follow the shaped head.
import fs from 'node:fs';
import { parseObj } from './mesh.mjs';

export function fitClothes(objFile, basePositions) {
  const obj = parseObj(objFile);
  const scale = [1, 1, 1];
  const fitted = [];
  let reading = false;
  for (const raw of fs.readFileSync(objFile.replace(/\.obj$/, '.mhclo'), 'utf8').split(/\r?\n/)) {
    const p = raw.trim().split(/\s+/);
    const axis = { x_scale: 0, y_scale: 1, z_scale: 2 }[p[0]];
    if (axis !== undefined) scale[axis] = Math.abs(basePositions[+p[1]][axis] - basePositions[+p[2]][axis]) / +p[3];
    else if (p[0] === 'verts') reading = true;
    else if (reading && fitted.length < obj.positions.length && /^-?\d/.test(p[0])) {
      if (p.length === 1) { fitted.push(basePositions[+p[0]].slice()); continue; }
      const [a, b, c, wa, wb, wc, dx, dy, dz] = p.map(Number);
      fitted.push([0, 1, 2].map((k) => wa * basePositions[a][k] + wb * basePositions[b][k] + wc * basePositions[c][k]
        + [dx, dy, dz][k] * scale[k]));
    }
  }
  if (fitted.length !== obj.positions.length) throw new Error(`${objFile}: fitted ${fitted.length} of ${obj.positions.length} vertices`);
  const tris = [];
  for (const faces of obj.groups.values()) {
    for (const f of faces) for (let k = 1; k + 1 < f.v.length; k++) tris.push({ v: [f.v[0], f.v[k], f.v[k + 1]], t: [f.t[0], f.t[k], f.t[k + 1]] });
  }
  return { positions: fitted, uvs: obj.uvs, tris };
}

// Minimal GLB writer: only what the body files need.
import fs from 'node:fs';

const TYPES = { f32: [5126, Float32Array], u16: [5123, Uint16Array], u32: [5125, Uint32Array], u8: [5121, Uint8Array], i8: [5120, Int8Array] };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export class Glb {
  constructor(copyright) {
    this.json = {
      asset: { version: '2.0', generator: 'darvina-body-builder', copyright },
      extensionsUsed: ['KHR_mesh_quantization', 'EXT_texture_webp'],
      extensionsRequired: ['KHR_mesh_quantization', 'EXT_texture_webp'],
      scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], skins: [], materials: [],
      textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
      accessors: [], bufferViews: [], buffers: [],
    };
    this.chunks = [];
    this.size = 0;
  }

  view(bytes, extra = {}) {
    const pad = (4 - (this.size % 4)) % 4;
    if (pad) { this.chunks.push(Buffer.alloc(pad)); this.size += pad; }
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.size, byteLength: bytes.length, ...extra });
    this.chunks.push(bytes); this.size += bytes.length;
    return this.json.bufferViews.length - 1;
  }

  /** rows: array of numbers (SCALAR) or arrays; rows are padded to 4 bytes as glTF requires. */
  accessor(rows, kind, type, { normalized = false, target = 34962, bounds = false } = {}) {
    const [componentType, Arr] = TYPES[kind];
    const n = SIZES[type];
    const width = target === 34962 ? Math.ceil((n * Arr.BYTES_PER_ELEMENT) / 4) * 4 / Arr.BYTES_PER_ELEMENT : n;
    const data = new Arr(rows.length * width);
    rows.forEach((r, i) => { if (n === 1) data[i * width] = r; else for (let k = 0; k < n; k++) data[i * width + k] = r[k]; });
    const extra = {};
    if (target) extra.target = target;
    if (width !== n) extra.byteStride = width * Arr.BYTES_PER_ELEMENT;
    const accessor = { bufferView: this.view(Buffer.from(data.buffer), extra), componentType, count: rows.length, type };
    if (normalized) accessor.normalized = true;
    if (bounds) {
      accessor.min = Array.from({ length: n }, (_, k) => Math.min(...chunkedExtreme(rows, k, Math.min)));
      accessor.max = Array.from({ length: n }, (_, k) => Math.max(...chunkedExtreme(rows, k, Math.max)));
    }
    this.json.accessors.push(accessor);
    return this.json.accessors.length - 1;
  }

  texture(webp) {
    this.json.images.push({ bufferView: this.view(webp), mimeType: 'image/webp' });
    this.json.textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: this.json.images.length - 1 } } });
    return this.json.textures.length - 1;
  }

  push(list, item) { this.json[list].push(item); return this.json[list].length - 1; }

  write(file) {
    this.json.buffers = [{ byteLength: this.size }];
    let json = Buffer.from(JSON.stringify(this.json));
    json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
    const tail = Buffer.alloc((4 - (this.size % 4)) % 4);
    const bin = Buffer.concat([...this.chunks, tail]);
    const head = Buffer.alloc(20);
    head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + bin.length, 8);
    head.writeUInt32LE(json.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
    const binHead = Buffer.alloc(8);
    binHead.writeUInt32LE(bin.length, 0); binHead.writeUInt32LE(0x004e4942, 4);
    fs.writeFileSync(file, Buffer.concat([head, json, binHead, bin]));
    return 28 + json.length + bin.length;
  }
}

function chunkedExtreme(rows, k, pick) {
  const out = [];
  for (let i = 0; i < rows.length; i += 5000) out.push(pick(...rows.slice(i, i + 5000).map((r) => r[k])));
  return out;
}

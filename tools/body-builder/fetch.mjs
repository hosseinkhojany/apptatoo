// Downloads the pinned CC0 source files the body builder needs into ./sources (git-ignored).
// Zip packs are read with HTTP range requests, so only the listed entries are transferred.
//   node fetch.mjs            download and verify
//   node fetch.mjs --pin      download and rewrite the hashes in sources.json (after reviewing new files)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'sources');
const manifestPath = path.join(here, 'sources.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const pin = process.argv.includes('--pin');
const headers = { 'user-agent': 'node' };

async function get(url, range) {
  const r = await fetch(url, { headers: range ? { ...headers, range: `bytes=${range[0]}-${range[1]}` } : headers });
  if (!r.ok || (range && r.status !== 206)) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

async function zipIndex(url) {
  const head = await fetch(url, { method: 'HEAD', headers });
  const size = Number(head.headers.get('content-length'));
  const tail = await get(url, [Math.max(0, size - 66000), size - 1]);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const dirSize = tail.readUInt32LE(end + 12);
  const dirStart = tail.readUInt32LE(end + 16);
  const cd = await get(url, [dirStart, dirStart + dirSize - 1]);
  const entries = new Map();
  for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50;) {
    const nameLen = cd.readUInt16LE(p + 28);
    entries.set(cd.subarray(p + 46, p + 46 + nameLen).toString(), {
      method: cd.readUInt16LE(p + 10), packed: cd.readUInt32LE(p + 20), offset: cd.readUInt32LE(p + 42),
    });
    p += 46 + nameLen + cd.readUInt16LE(p + 30) + cd.readUInt16LE(p + 32);
  }
  return entries;
}

async function zipEntry(url, index, name) {
  const e = index.get(name);
  if (!e) throw new Error(`${name} is not in ${url}`);
  const raw = await get(url, [e.offset, e.offset + 30 + 1024 + e.packed]);
  const start = 30 + raw.readUInt16LE(26) + raw.readUInt16LE(28);
  const data = raw.subarray(start, start + e.packed);
  return e.method === 8 ? zlib.inflateRawSync(data) : Buffer.from(data);
}

function save(file, data) {
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  const known = manifest.sha256[file];
  if (!pin && known !== hash) throw new Error(`hash mismatch for ${file}\n  expected ${known}\n  got      ${hash}`);
  manifest.sha256[file] = hash;
  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
  return data.length;
}

const present = (file) => {
  const target = path.join(dir, file);
  return !pin && fs.existsSync(target)
    && crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') === manifest.sha256[file];
};

let total = 0;
const jobs = [];
for (const file of manifest.mpfb.files) {
  if (present(file)) continue;
  jobs.push(get(`https://raw.githubusercontent.com/${manifest.mpfb.repo}/${manifest.mpfb.commit}/src/mpfb/data/${file}`)
    .then((d) => { total += save(file, d); }));
}
for (const pack of manifest.packs) {
  const missing = pack.files.filter((f) => !present(f));
  if (missing.length === 0) continue;
  jobs.push(zipIndex(pack.url).then((index) => Promise.all(missing.map((f) =>
    zipEntry(pack.url, index, f).then((d) => { total += save(f, d); })))));
}
await Promise.all(jobs);
if (pin) fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`sources ready, ${(total / 1048576).toFixed(1)} MB downloaded`);

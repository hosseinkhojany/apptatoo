// Renders the sample designs to assets/tattoos: transparent WebP plus a small thumbnail each, and manifest.json.
//   node build.mjs [name ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { DESIGNS } from './designs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '../../assets/tattoos');
fs.mkdirSync(path.join(out, 'thumbs'), { recursive: true });
fs.mkdirSync(path.join(here, 'preview'), { recursive: true });
const wanted = process.argv.slice(2);
const LONG = 1536;

/** Art on white paper -> ink on transparency. Anything drawn with class="white" stays as opaque white ink. */
async function render({ art, size = [1000, 1000] }) {
  const [w, h] = size;
  const k = LONG / Math.max(w, h);
  const body = art();
  const svg = (inner, paper) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * k)}" height="${Math.round(h * k)}" viewBox="0 0 ${w} ${h}">${paper}${inner}</svg>`);
  const { data, info } = await sharp(svg(body, `<rect width="${w}" height="${h}" fill="#fff"/>`), { unlimited: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const whites = body.match(/<circle class="white"[^>]*>/g) || [];
  const mirrored = `<g transform="translate(${w} 0) scale(-1 1)">${whites.join('')}</g>${whites.join('')}`;
  const white = whites.length ? await sharp(svg(mirrored, `<rect width="${w}" height="${h}" fill="#000"/>`)).extractChannel(0).raw().toBuffer() : null;
  const rgba = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i++) {
    const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    let a = 1 - Math.min(r, g, b) / 255;
    const undo = (v) => (a > 0.003 ? Math.max(0, Math.min(255, Math.round((v - 255 * (1 - a)) / a))) : 0);
    let rgb = [undo(r), undo(g), undo(b)];
    if (white && white[i] > 0) { a = Math.max(a, white[i] / 255); rgb = [r, g, b]; }
    rgba.set([...rgb, Math.round(a * 255)], i * 4);
  }
  return sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } });
}

await Promise.all(DESIGNS.filter((d) => !wanted.length || wanted.includes(d.file)).map(async (d) => {
  const image = await render(d);
  const [full, thumb] = await Promise.all([
    image.clone().webp({ quality: 88, alphaQuality: 92, effort: 5 }).toBuffer(),
    image.clone().resize(320, 320, { fit: 'inside' }).webp({ quality: 80 }).toBuffer(),
  ]);
  fs.writeFileSync(path.join(out, d.file + '.webp'), full);
  fs.writeFileSync(path.join(out, 'thumbs', d.file + '.webp'), thumb);
  console.log(`${d.file.padEnd(18)} ${(full.length / 1024).toFixed(0).padStart(4)} KB, thumb ${(thumb.length / 1024).toFixed(0)} KB`);
}));
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(DESIGNS.map(({ file, label, colour }) => ({
  file: file + '.webp', thumb: 'thumbs/' + file + '.webp', label, ...(colour ? { colour: true } : {}),
})), null, 2) + '\n');

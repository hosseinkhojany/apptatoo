// منطق اصلی تتو بدون مرورگر: دقت پیچیدن روی پوست، سن جوهر، حفظ سایه‌ها و خواندن صحنه‌های قدیمی.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.window ??= { addEventListener() {} };
globalThis.document ??= { baseURI: 'http://localhost/', getElementById: () => null };
const { buildSkinSurface, poseSurface, raycastSurface, anchorFromHit, anchorToUv, anchorFromUv } = await import('../../src/rest-surface.js');
const { buildMap, buildPatch, reachFor } = await import('../../src/ink-patch.js');
const { ageing, HEALED } = await import('../../src/ink-ageing.js');
const { liftFromPaper } = await import('../../src/tattoo-source.js?v=2');
const { readScene } = await import('../../src/scene-io.js');

function limb() { // استوانه‌ای به شعاع ۴ سانتی‌متر، مثل ساعد
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 64, 60, true), new THREE.MeshStandardMaterial({ name: 'skin' }));
  const surface = buildSkinSurface([mesh]);
  surface.lum = null;
  const posed = poseSurface(surface);
  const hit = raycastSurface(surface, posed, new THREE.Vector3(0.003, 0.002, 1), new THREE.Vector3(0, 0, -1));
  return { surface, anchor: anchorFromHit(surface, posed, hit, new THREE.Vector3(0, 1, 0)) };
}

test('طرح ۱۰ سانتی‌متری روی عضو استوانه‌ای اندازه‌ی واقعی خود را نگه می‌دارد', () => {
  const { surface, anchor } = limb();
  const map = buildMap(surface, anchor, reachFor(0.1, 0.1));
  const patch = buildPatch(surface, map, { width: 0.1, height: 0.1, rotation: 0 });
  assert.ok(patch.stretch < 0.02, `کشش ${patch.stretch}`);
  assert.ok(Math.abs(patch.covered - 0.01) < 0.0025, `سطح ${patch.covered}`);
});

test('جای تتو از راه UV بدون جابه‌جایی برمی‌گردد', () => {
  const { surface, anchor } = limb();
  const back = anchorFromUv(surface, anchorToUv(surface, anchor));
  assert.ok(back.point.distanceTo(anchor.point) < 1e-4);
  assert.ok(back.up.dot(anchor.up) > 0.999);
});

test('با گذشت سن، جوهر پخش‌تر و کم‌رنگ‌تر می‌شود و سرخی فقط اول کار است', () => {
  const steps = [0, 0.2, HEALED, 0.6, 1].map(ageing);
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i].spreadMm > steps[i - 1].spreadMm);
    assert.ok(steps[i].density < steps[i - 1].density);
  }
  assert.equal(steps[0].fresh, 1);
  assert.equal(ageing(HEALED).fresh, 0);
});

test('خاکستری‌ها هنگام حذف کاغذ یکدست نمی‌شوند', () => {
  const w = 40; const h = 40; const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i++) data.set([243, 239, 230, 255], i * 4);
  const tones = [0, 60, 120, 180];
  tones.forEach((v, k) => data.set([v, v, v, 255], (20 * w + 8 + k * 6) * 4));
  liftFromPaper(data, w, h);
  const alpha = tones.map((_, k) => data[(20 * w + 8 + k * 6) * 4 + 3]);
  assert.ok(alpha.every((a, i) => i === 0 || a < alpha[i - 1] - 30), alpha.join());
  assert.equal(data[3], 0);
});

test('صحنه‌ی نسخه‌ی ۱ با پیش‌فرض‌های تازه خوانده می‌شود', () => {
  const s = readScene({ version: 1, skin: { detailPct: 0, sssPct: 55, glossPct: 60 }, decals: [{ src: 'a.svg', position: [0, 1, 0], normal: [0, 0, 1], preset: 'aged', size: 0.2 }, { src: '' }] });
  assert.equal(s.body, 'male');
  assert.equal(s.tattoos.length, 1);
  assert.equal(s.tattoos[0].opts.age, 1);
  assert.ok(s.skin.detailPct > 0);
  assert.equal(s.skin.glossPct, 60);
  assert.equal(readScene(null), null);
});

// دو نسخه‌ی ?v= از یک ماژول یعنی دو نمونه‌ی موازی با وضعیت جدا (در changelog دو بار رخ داده است).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

function sources() {
  const files = ['index.html', 'admin/index.html', 'account/index.html', 'site/index.html'];
  for (const dir of ['src', 'admin/js', 'account/js']) {
    for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith('.js')) files.push(dir + '/' + f);
  }
  return files.filter((f) => fs.existsSync(path.join(root, f)));
}

function imports(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const found = [];
  const re = /(?:from\s*|import\s*\(?\s*|src=)["'](\.{1,2}\/[^"']+\.js)(\?v=\d+)?["']/g;
  for (const m of text.matchAll(re)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1]));
    found.push({ target, version: m[2] || '(none)', file });
  }
  return found;
}

test('هر ماژول فقط با یک شماره‌ی نسخه import می‌شود', () => {
  const byTarget = new Map();
  for (const file of sources()) {
    for (const i of imports(file)) {
      if (!byTarget.has(i.target)) byTarget.set(i.target, new Map());
      const versions = byTarget.get(i.target);
      versions.set(i.version, [...(versions.get(i.version) || []), i.file]);
    }
  }
  assert.ok(byTarget.size > 10, 'import‌ها پیدا نشدند؛ الگوی جست‌وجو خراب است');
  for (const [target, versions] of byTarget) {
    assert.equal(versions.size, 1, `${target}: ${JSON.stringify([...versions])}`);
  }
});

test('هر import به فایلی اشاره می‌کند که وجود دارد', () => {
  for (const file of sources()) {
    for (const i of imports(file)) {
      assert.ok(fs.existsSync(path.join(root, i.target)), `${file} → ${i.target}`);
    }
  }
});

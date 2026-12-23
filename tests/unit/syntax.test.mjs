// «node --check» روی فایل .js بدون package.json خطای نحوی ماژول را نمی‌گیرد؛
// این تست هر فایل را واقعاً به‌عنوان ES Module پارس می‌کند (بدون اجرا).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('همه‌ی فایل‌های JS به‌عنوان ES Module پارس می‌شوند', () => {
  const files = [];
  for (const dir of ['src', 'admin/js', 'account/js']) {
    for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith('.js')) files.push(path.join(root, dir, f));
  }
  const script = `
    const vm = require('node:vm'); const fs = require('node:fs'); const bad = [];
    for (const f of process.argv.slice(1)) {
      try { new vm.SourceTextModule(fs.readFileSync(f, 'utf8'), { identifier: f }); }
      catch { bad.push(f); }
    }
    console.log(JSON.stringify(bad));`;
  const r = spawnSync(process.execPath, ['--no-warnings', '--experimental-vm-modules', '-e', script, ...files], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  // خطای SourceTextModule شماره‌ی خط ندارد؛ فقط برای فایل‌های خراب، محل خطا از کپی .mjs خوانده می‌شود
  const details = JSON.parse(r.stdout).map((f) => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'syntax-')), path.basename(f, '.js') + '.mjs');
    fs.copyFileSync(f, tmp);
    return f + '\n' + spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' }).stderr.split('\n').slice(0, 5).join('\n');
  });
  assert.equal(details.length, 0, '\n' + details.join('\n\n'));
});

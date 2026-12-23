// سرور لوکال tools/run.mjs: فایل‌ها، امنیت مسیرها و پروکسی بک‌اند
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createFrontend, databaseAddress } from '../../tools/run.mjs';

const start = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

// درخواست خام؛ fetch مسیرهای «..» را پیش از ارسال ساده می‌کند
const request = (port, url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: url, method, headers }, (res) => {
    let text = '';
    res.setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
  });
  req.on('error', reject);
  req.end(body);
});

let dir, root, front, php, port, phpPort;
let backendPort = null;

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'run-server-'));
  root = path.join(dir, 'app');
  for (const sub of ['admin', 'api', '.git']) mkdirSync(path.join(root, sub), { recursive: true });
  writeFileSync(path.join(dir, 'outside.txt'), 'outside');
  writeFileSync(path.join(root, 'index.html'), 'home');
  writeFileSync(path.join(root, 'body.glb'), 'glb');
  writeFileSync(path.join(root, 'admin', 'index.html'), 'admin');
  writeFileSync(path.join(root, 'api', 'auth.php'), '<?php secret');
  writeFileSync(path.join(root, '.git', 'config'), 'git');
  front = createFrontend(root, () => backendPort);
  port = await start(front);
  php = http.createServer((req, res) => {
    let body = '';
    req.on('data', (part) => { body += part; }).on('end', () => {
      res.writeHead(201, [['Set-Cookie', 'a=1'], ['Set-Cookie', 'b=2']].flat());
      res.end(JSON.stringify({ method: req.method, url: req.url, host: req.headers.host, cookie: req.headers.cookie, body }));
    });
  });
  phpPort = await start(php);
});

after(() => {
  front.close();
  php.close();
  rmSync(dir, { recursive: true, force: true });
});

test('فایل‌ها با نوع درست سرو می‌شوند', async () => {
  assert.equal((await request(port, '/')).text, 'home');
  assert.equal((await request(port, '/index.html?v=2')).headers['content-type'], 'text/html; charset=utf-8');
  assert.equal((await request(port, '/body.glb')).headers['content-type'], 'model/gltf-binary');
  assert.equal((await request(port, '/admin/')).text, 'admin');
  assert.equal((await request(port, '/admin')).headers.location, './admin/');
  assert.equal((await request(port, '/missing.js')).status, 404);
});

test('بیرون از پروژه و پوشه‌های پنهان در دسترس نیستند', async () => {
  for (const url of ['/../outside.txt', '/%2e%2e/outside.txt', '/..%5coutside.txt', '/.git/config', '/%00', '/api/auth.php.', '/api/auth.php%20', '/api/auth.php::$DATA']) {
    const reply = await request(port, url);
    assert.equal(reply.status, 404, url);
  }
  assert.equal((await request(port, '/%zz')).status, 400);
});

test('بدون PHP، کد منبع لو نمی‌رود و پاسخ JSON است', async () => {
  backendPort = null;
  for (const url of ['/api/auth.php', '/api/auth.PHP', '/api/auth.php/x']) {
    const reply = await request(port, url);
    assert.ok([404, 503].includes(reply.status), url);
    assert.equal(JSON.parse(reply.text).ok, false);
    assert.ok(!reply.text.includes('secret'));
  }
});

test('درخواست PHP کامل به بک‌اند می‌رسد', async () => {
  backendPort = phpPort;
  const reply = await request(port, '/api/auth.php?action=login', {
    method: 'POST', headers: { Cookie: 's=1', Host: 'app.test' }, body: 'سلام',
  });
  assert.equal(reply.status, 201);
  assert.deepEqual(reply.headers['set-cookie'], ['a=1', 'b=2']);
  assert.deepEqual(JSON.parse(reply.text), {
    method: 'POST', url: '/api/auth.php?action=login', host: 'app.test', cookie: 's=1', body: 'سلام',
  });
  assert.equal((await request(port, '/index.php/controller_api/x')).status, 404);
});

test('آدرس دیتابیس از فایل تنظیمات یا محیط خوانده می‌شود', () => {
  assert.deepEqual(databaseAddress(root, { DB_PORT: '3307' }), { configured: false, host: '127.0.0.1', port: 3307 });
  writeFileSync(path.join(root, 'api', 'config.local.php'), "<?php\ndefine('DB_HOST', 'db.local');\ndefine('DB_PORT', '3310');\n");
  assert.deepEqual(databaseAddress(root, { DB_PORT: '3307' }), { configured: true, host: 'db.local', port: 3310 });
});

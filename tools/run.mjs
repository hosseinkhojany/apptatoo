/*
 * اجرای لوکال کل پروژه با یک دستور:  node tools/run.mjs   (در ویندوز: run.cmd)
 *
 *   فرانت   فایل‌های استاتیک را همین اسکریپت سرو می‌کند.
 *   بک‌اند  اگر PHP پیدا شود، سرور داخلی PHP در پشت صحنه بالا می‌آید و همه‌ی
 *           درخواست‌های ‎.php به آن فرستاده می‌شود؛ پس فرانت و API یک آدرس دارند.
 *
 * بدون PHP، گالری و ادیتور با fallback خودشان کار می‌کنند و API پاسخ 503 می‌دهد.
 * فقط برای توسعه است: روی 127.0.0.1 گوش می‌دهد و از شبکه دیده نمی‌شود.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WINDOWS = process.platform === 'win32';
const PHP_EXTENSIONS = ['openssl', 'curl', 'mbstring', 'pdo_mysql'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/* ---------- فرانت + پروکسی بک‌اند ---------- */

function sendError(res, status, message) {
  const body = JSON.stringify({ ok: false, error: message });
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function proxy(req, res, port) {
  const upstream = http.request(
    { host: HOST, port, method: req.method, path: req.url, headers: req.headers },
    (reply) => {
      res.writeHead(reply.statusCode, reply.rawHeaders);
      reply.pipe(res);
      reply.on('error', () => res.destroy());
    },
  );
  upstream.on('error', () => {
    if (res.headersSent) res.destroy();
    else sendError(res, 502, 'سرور PHP پاسخ نداد.');
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

/** سرور فرانت. getBackendPort درگاه PHP را برمی‌گرداند، یا null اگر بک‌اند نیست. */
export function createFrontend(root, getBackendPort) {
  return http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(req.url.split('?')[0]);
    } catch {
      return sendError(res, 400, 'bad request');
    }
    const file = path.join(root, pathname);
    const inside = file === root || file.startsWith(root + path.sep) || file === root + path.sep;
    // پوشه‌های پنهان (مثل ‎.git) سرو نمی‌شوند؛ ویندوز «a.php.» و «a.php::$DATA» را هم همان a.php باز می‌کند
    const hidden = pathname.split(/[\\/]/).some((part) => part.startsWith('.') || /[. ]$|:/.test(part));
    if (!inside || hidden || pathname.includes('\0')) return sendError(res, 404, 'not found');

    // ‎.php هرگز به‌صورت متن فرستاده نمی‌شود؛ حتی وقتی PHP نصب نیست
    const script = pathname.match(/^(.*?\.php)(?:\/|$)/i);
    if (script) {
      if (!existsSync(path.join(root, script[1]))) return sendError(res, 404, 'not found');
      const port = getBackendPort();
      return port ? proxy(req, res, port) : sendError(res, 503, 'بک‌اند اجرا نشده است (PHP در دسترس نیست).');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(res, 405, 'method not allowed');

    let target = file;
    let info = statSync(target, { throwIfNoEntry: false });
    if (info?.isDirectory()) {
      if (!pathname.endsWith('/')) {
        // مسیر نسبی، تا «//host» به سایت دیگری هدایت نشود
        res.writeHead(302, { Location: './' + encodeURIComponent(path.basename(file)) + '/' });
        return res.end();
      }
      target = path.join(target, 'index.html');
      info = statSync(target, { throwIfNoEntry: false });
    }
    if (!info?.isFile()) return sendError(res, 404, 'not found');

    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(target).on('error', () => res.destroy()).pipe(res);
  });
}

/* ---------- درگاه‌ها ---------- */

function canConnect(host, port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.off('error', reject);
      resolve(server.address().port);
    });
  });
}

async function listenOnFreePort(server, first) {
  for (let port = first; port < first + 20 && port < 65536; port++) {
    // ویندوز اجازه می‌دهد دو برنامه یک درگاه را روی IPv4 و IPv6 جدا بگیرند؛ هر دو بررسی می‌شود
    const busy = await Promise.all([canConnect(HOST, port, 300), canConnect('::1', port, 300)]);
    if (busy.includes(true)) continue;
    try {
      return await listen(server, port);
    } catch (e) {
      if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
    }
  }
  throw new Error(`No free port from ${first} to ${first + 19}. Use --port.`);
}

async function freePort() {
  const probe = net.createServer();
  const port = await listen(probe, 0);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/* ---------- PHP ---------- */

function subfolders(dir, prefix = '') {
  try {
    return readdirSync(dir)
      .filter((name) => name.toLowerCase().startsWith(prefix))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

/** PHP نسخه‌ی ۸ به بالا را پیدا می‌کند: PHP_BIN، بعد PATH، بعد جاهای معمول ویندوز. */
function findPhp() {
  const candidates = process.env.PHP_BIN ? [process.env.PHP_BIN] : ['php'];
  if (WINDOWS && !process.env.PHP_BIN) {
    const packages = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    const folders = [
      'C:\\xampp\\php',
      ...subfolders('C:\\laragon\\bin\\php', 'php'),
      ...subfolders('C:\\wamp64\\bin\\php', 'php'),
      ...subfolders(packages, 'php.php'),
      'C:\\php',
      'C:\\tools\\php',
    ];
    candidates.push(...folders.map((dir) => path.join(dir, 'php.exe')).filter((file) => existsSync(file)));
  }
  for (const bin of candidates) {
    const run = spawnSync(bin, ['-r', 'echo PHP_VERSION, "\\n", PHP_BINARY;'], { encoding: 'utf8', windowsHide: true });
    const [version, binary] = (run.stdout || '').trim().split(/\r?\n/).slice(-2);
    if (run.status === 0 && parseInt(version, 10) >= 8) return { bin: binary || bin, version };
  }
  return null;
}

/** افزونه‌هایی را که php.ini روشن نکرده، فقط برای همین اجرا روشن می‌کند. */
function phpOptions(bin) {
  const loaded = (options) => {
    const run = spawnSync(bin, [...options, '-m'], { encoding: 'utf8', windowsHide: true });
    return new Set((run.stdout || '').toLowerCase().split(/\r?\n/));
  };
  // سقف پیش‌فرض آپلود PHP (۲ مگابایت) از سقف ۱۵ مگابایتی پنل کمتر است
  const options = ['-d', 'upload_max_filesize=16M', '-d', 'post_max_size=20M'];
  const before = loaded(options);
  const missing = PHP_EXTENSIONS.filter((name) => !before.has(name));
  if (!missing.length) return { options, missing };

  const extDir = path.join(path.dirname(bin), 'ext');
  if (existsSync(extDir)) options.push('-d', `extension_dir=${extDir}`);
  for (const name of missing) options.push('-d', `extension=${name}`);
  const after = loaded(options);
  return { options, missing: missing.filter((name) => !after.has(name)) };
}

async function startPhp(php, options) {
  const port = await freePort();
  const child = spawn(php.bin, [...options, '-S', `${HOST}:${port}`, '-t', ROOT], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, PHP_CLI_SERVER_WORKERS: process.env.PHP_CLI_SERVER_WORKERS || '4' },
  });
  // از گزارش PHP فقط خطاها نشان داده می‌شود، نه تک‌تک درخواست‌ها
  child.stderr.setEncoding('utf8').on('data', (text) => {
    for (const line of text.split(/\r?\n/)) {
      if (/PHP (Fatal|Parse|Warning|Notice|Deprecated)|Failed to listen/i.test(line)) console.error('[php]', line);
    }
  });
  let alive = true;
  child.once('error', () => { alive = false; });
  child.once('exit', () => { alive = false; });
  for (let i = 0; i < 50 && alive; i++) {
    if (await canConnect(HOST, port, 200)) return { child, port };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill();
  return null;
}

/* ---------- دیتابیس ---------- */

/** فقط میزبان و درگاه را می‌خواند؛ نام کاربری و رمز لازم نیست. */
export function databaseAddress(root, env = process.env) {
  const file = path.join(root, 'api', 'config.local.php');
  const configured = existsSync(file);
  const text = configured ? readFileSync(file, 'utf8') : '';
  const read = (name, fallback) =>
    text.match(new RegExp(`^\\s*define\\(\\s*['"]${name}['"]\\s*,\\s*['"]([^'"]*)['"]`, 'm'))?.[1]
    || (!configured && env[name]) || fallback;
  return { configured, host: read('DB_HOST', '127.0.0.1'), port: Number(read('DB_PORT', '3306')) };
}

/* ---------- شروع ---------- */

function openBrowser(url) {
  const [command, args] = WINDOWS
    ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

function parseArgs(argv) {
  const options = { port: 8080, open: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--no-open') options.open = false;
    else if (argv[i] === '--port') options.port = Number(argv[++i]);
    else options.help = true;
  }
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) options.help = true;
  return options;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node tools/run.mjs [--port 8080] [--no-open]\n\nPHP_BIN=<path to php> selects a specific PHP.');
    return;
  }

  let backend = null;
  const php = findPhp();
  if (php) {
    const { options, missing } = phpOptions(php.bin);
    if (missing.length) console.warn(`Warning: PHP extensions not available: ${missing.join(', ')}`);
    backend = await startPhp(php, options);
    backend?.child.once('exit', () => {
      backend = null;
      console.error('Backend stopped. The front end keeps running.');
    });
  }
  const stop = () => {
    backend?.child.removeAllListeners('exit');
    backend?.child.kill();
    process.exit(0);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, stop);
  process.on('exit', () => backend?.child.kill());

  const database = databaseAddress(ROOT);
  const databaseUp = await canConnect(database.host, database.port);
  const port = await listenOnFreePort(createFrontend(ROOT, () => backend?.port ?? null), args.port);
  const url = `http://${HOST}:${port}/`;

  console.log(`\nFront end   ${url}`);
  if (backend) {
    console.log(`Backend     running (PHP ${php.version})`);
    console.log(`Admin       ${url}admin/`);
    console.log(`Account     ${url}account/`);
  } else if (php) {
    console.log(`Backend     PHP ${php.version} was found but did not start`);
  } else {
    console.log('Backend     off: PHP 8 or newer was not found');
    if (WINDOWS) console.log('            Install it: winget install --id PHP.PHP.8.4 -e');
  }
  console.log(`Database    ${databaseUp ? 'server answers' : 'no server'} at ${database.host}:${database.port}`);
  if (backend && databaseUp && !database.configured) console.log(`First run   set up the database at ${url}api/install.php`);
  console.log('\nPress Ctrl+C to stop.\n');

  if (args.open) openBrowser(url);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

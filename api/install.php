<?php
/*
 * نصب‌کننده‌ی وب داروینا.
 *
 * گام ۱: اتصال دیتابیس → در صورت موفقیت فایل api/config.local.php ساخته می‌شود.
 * گام ۲: ساخت جدول‌ها از schema.sql + داده‌ی اولیه (تنظیمات/دسته‌ها/محتوا) + ساخت ادمین اول.
 *
 * پس از نصب کامل، برای ایمنی این فایل را از روی هاست پاک کنید (یا دسترسی نداشته). 
 * بدون فایل config.local.php، این صفحه فقط فرم اتصال دیتابیس را نشان می‌دهد.
 */
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

$hasLocal = is_file(__DIR__ . '/config.local.php');
$error = '';
$success = '';

function esc(string $v): string
{
    return htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
}

function schema_statements(): array
{
    $sql = file_get_contents(__DIR__ . '/../schema.sql');
    if ($sql === false) {
        return array();
    }
    // حذف خطوط کامنت/خالی
    $lines = preg_split('/\R/', $sql);
    $clean = array();
    foreach ($lines as $line) {
        $t = ltrim($line);
        if ($t === '' || strpos($t, '--') === 0) {
            continue;
        }
        $clean[] = $line;
    }
    $sql = implode("\n", $clean) . "\n";
    $parts = preg_split('/;\s*\R/', $sql);
    $out = array();
    foreach ($parts as $p) {
        $p = trim($p);
        if ($p === '') {
            continue;
        }
        $out[] = $p . ';';
    }
    return $out;
}

function write_local_config(array $d): void
{
    $e = function ($v) {
        return str_replace(array('\\', "'"), array('\\\\', "\\'"), (string)$v);
    };
    $php  = "<?php\n";
    $php .= "// تولید خودکار توسط install.php — اطلاعات دیتابیس محلی\n";
    $php .= "define('APP_ENV', 'local');\n";
    $php .= "define('DB_HOST', '" . $e($d['host']) . "');\n";
    $php .= "define('DB_PORT', '" . $e($d['port']) . "');\n";
    $php .= "define('DB_NAME', '" . $e($d['name']) . "');\n";
    $php .= "define('DB_USER', '" . $e($d['user']) . "');\n";
    $php .= "define('DB_PASS', '" . $e($d['pass']) . "');\n";
    file_put_contents(__DIR__ . '/config.local.php', $php, LOCK_EX);
}

function schema_exists(): bool
{
    try {
        $st = db()->query('SHOW TABLES LIKE "users"');
        return (bool)$st->fetchColumn();
    } catch (Throwable $e) {
        return false;
    }
}

function seed_settings(): void
{
    $defaults = array(
        'color_locked' => '1',
        'site_name'    => 'داروینا',
        'site_tagline' => 'پیش‌نمایش تتو روی مدل سه‌بعدی',
        'site_phone'   => '',
        'site_email'   => '',
        'site_address' => '',
        'site_hours'   => '',
        'currency'     => 'تومان',
        'price_note'   => '',
        'announcement' => '',
    );
    $st = db()->prepare('REPLACE INTO settings (skey, svalue) VALUES (?, ?)');
    foreach ($defaults as $k => $v) {
        $st->execute([$k, json_encode($v, JSON_UNESCAPED_UNICODE)]);
    }
}

function seed_categories(): void
{
    $cats = array(
        array('تتو', 'tattoo', 10),
        array('حیوانات', 'tattoo', 20),
        array('ماندالا و هندسی', 'tattoo', 30),
        array('گل‌ها', 'tattoo', 40),
        array('طرح‌های رنگی', 'color', 50),
    );
    $st = db()->prepare(
        'INSERT INTO categories (title, grp, sort_order, is_active) ' .
        'SELECT ?, ?, ?, 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM categories WHERE title = ? AND grp = ?)'
    );
    foreach ($cats as $c) {
        $st->execute(array($c[0], $c[1], $c[2], $c[0], $c[1]));
    }
}

function seed_content(): void
{
    $items = array(
        array('price', 'تعرفه‌ی تتو خطی', 'شروع از ۵۰۰٬۰۰۰ تومان — قیمت نهایی بسته به اندازه و جزئیات طرح پس از مشاوره اعلام می‌شود.'),
        array('price', 'تعرفه‌ی تتو نیمه‌رنگی', 'شروع از ۸۰۰٬۰۰۰ تومان — بسته به پیچیدگی و وسعت طرح.'),
        array('faq', 'بهترین زمان رزرو نوبت چیست؟', 'برای طرح‌های بزرگ و سفارشی حداقل دو هفته قبل رزرو کنید.'),
        array('faq', 'آیا قبل از نوبت مشاوره لازم است؟', 'بله؛ پیش‌نمایش سه‌بعدی طرح روی بدن و انتخاب جزئیات ابتدا در مشاوره انجام می‌شود.'),
        array('contact', 'راه‌های ارتباط', 'تلفن و آدرس استودیو را از بخش تماس تکمیل کنید.'),
        array('site', 'درباره‌ی استودیو', 'داروینا — پیش‌نمایش تتو روی مدل سه‌بعدی پیش از اجرای واقعی.'),
    );
    $st = db()->prepare(
        'INSERT INTO content_items (ctype, title, body, sort_order, is_active) ' .
        'SELECT ?, ?, ?, 0, 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM content_items WHERE ctype = ? AND title = ?)'
    );
    foreach ($items as $it) {
        $st->execute(array($it[0], $it[1], $it[2], $it[0], $it[1]));
    }
}

function create_admin(string $name, string $email, string $phone, string $pass): ?string
{
    $name  = trim($name);
    $email = trim($email);
    $phone = trim($phone);
    if ($name === '' || ($email === '' && $phone === '') || strlen($pass) < 6) {
        return 'نام، ایمیل/تلفن و رمز (حداقل ۶ نویسه) را کامل وارد کنید.';
    }
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return 'ایمیل معتبر نیست.';
    }
    $stmt = db()->prepare('SELECT id FROM users WHERE (email <> \'\' AND email = ?) OR (phone <> \'\' AND phone = ?)');
    $stmt->execute([$email, $phone]);
    if ($stmt->fetch()) {
        return 'کاربری با این ایمیل/تلفن وجود دارد.';
    }
    db()->prepare("INSERT INTO users (email, phone, password_hash, name, role) VALUES (?, ?, ?, ?, 'admin')")
        ->execute([
            $email !== '' ? $email : null,
            $phone !== '' ? $phone : null,
            password_hash($pass, PASSWORD_DEFAULT),
            $name,
        ]);
    return null;
}

/* ---------- پردازش فرم‌ها ---------- */
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $do = $_POST['do'] ?? '';

    if ($do === 'connect') {
        $d = array(
            'host' => trim((string)($_POST['db_host'] ?? '127.0.0.1')),
            'port' => trim((string)($_POST['db_port'] ?? '3306')),
            'name' => trim((string)($_POST['db_name'] ?? 'darvina')),
            'user' => trim((string)($_POST['db_user'] ?? 'root')),
            'pass' => (string)($_POST['db_pass'] ?? ''),
        );
        try {
            if (isset($_POST['create_db']) && $d['name'] !== '') {
                $admin = new PDO(
                    'mysql:host=' . $d['host'] . ';port=' . $d['port'] . ';charset=utf8mb4',
                    $d['user'], $d['pass'],
                    array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION)
                );
                $admin->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '', $d['name']) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                $admin = null;
            }
            // تست اتصال
            $c = db_with($d['host'], $d['port'], $d['name'], $d['user'], $d['pass']);
            $c->query('SELECT 1');
            write_local_config($d);
            header('Location: ' . str_replace('&', '&amp;', $_SERVER['PHP_SELF']));
            exit;
        } catch (Throwable $e) {
            $error = 'اتصال برقرار نشد: ' . $e->getMessage() . ' — اگر پایگاه داده ساخته نشده، گزینه‌ی «ساخت خودکار پایگاه داده» را علامت بزنید.';
        }
    }

    if ($do === 'setup') {
        try {
            db(); // اتصال با config.local.php فعلی
            $ran = 0;
            foreach (schema_statements() as $st) {
                db()->exec($st);
                $ran++;
            }
            seed_settings();
            seed_categories();
            seed_content();
            $adminErr = create_admin(
                (string)($_POST['admin_name'] ?? ''),
                (string)($_POST['admin_email'] ?? ''),
                (string)($_POST['admin_phone'] ?? ''),
                (string)($_POST['admin_password'] ?? '')
            );
            if ($adminErr) {
                $error = $adminErr . ' (جدول‌ها ساخته شدند؛ دوباره فرم ادمین را پر کنید یا از همین فرم یک ادمین بسازید.)';
            } else {
                $success = 'نصب با موفقیت انجام شد (' . $ran . ' دستور جدول‌سازی، داده‌ی اولیه و ادمین اول). برای ایمنی بهتر است این فایل (install.php) را پاک کنید.';
            }
        } catch (Throwable $e) {
            $error = 'خطا در نصب: ' . $e->getMessage();
        }
    }
}

/* ---------- وضعیت فعلی ---------- */
$connected = false;
$installed = false;
if ($hasLocal) {
    try {
        db()->query('SELECT 1');
        $connected = true;
        $installed = schema_exists();
    } catch (Throwable $e) {
        $error = 'اتصال با تنظیمات فعلی برقرار نیست: ' . $e->getMessage();
    }
}
?>
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>نصب داروینا</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Tahoma, "Segoe UI", sans-serif; background: #1b1e25; color: #e8e9ec; margin: 0; padding: 24px 12px; }
  .wrap { max-width: 640px; margin: 0 auto; background: #262a33; border: 1px solid #343945; border-radius: 14px; padding: 20px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p.hint { font-size: 12px; color: #8f97a6; line-height: 1.8; }
  .msg { padding: 12px 14px; border-radius: 10px; font-size: 13px; margin-bottom: 14px; }
  .msg.ok { background: #243b2b; border: 1px solid #3a7a4a; color: #c9f0d2; }
  .msg.err { background: #3b2424; border: 1px solid #a04a4a; color: #ffd9d9; }
  label { display: block; font-size: 13px; margin: 12px 0 4px; }
  input[type=text], input[type=password] { width: 100%; padding: 10px 12px; border: 1px solid #3d4553; border-radius: 10px; background: #1b1e25; color: #e8e9ec; font-family: inherit; font-size: 14px; }
  .row { display: grid; grid-template-columns: 1fr 120px; gap: 10px; }
  button { margin-top: 16px; width: 100%; padding: 12px; border: none; border-radius: 10px; background: #5b7fd4; color: #fff; font-size: 14px; font-weight: bold; cursor: pointer; }
  fieldset { border: 1px solid #343945; border-radius: 10px; margin-top: 14px; padding: 4px 14px 14px; }
  legend { font-size: 13px; color: #aab0bd; padding: 0 6px; }
  .chk { display: flex; align-items: center; gap: 8px; font-size: 13px; margin-top: 10px; }
  a { color: #7ea2ff; }
</style>
</head>
<body>
<div class="wrap">
  <h1>نصب و راه‌اندازی داروینا</h1>
  <p class="hint">این صفحه جدول‌های دیتابیس و ادمین اول را می‌سازد. پس از نصب، فایل <b>install.php</b> را برای ایمنی پاک کنید.</p>

  <?php if ($error !== ''): ?><div class="msg err"><?php echo esc($error); ?></div><?php endif; ?>
  <?php if ($success !== ''): ?><div class="msg ok"><?php echo esc($success); ?></div><?php endif; ?>

  <?php if ($connected && $installed): ?>
    <div class="msg ok">دیتابیس متصل است و جدول‌ها ساخته شده‌اند. برای افزودن ادمین/کاربر دیگر از پنل ادمین پس از ورود اقدام کنید.</div>
    <fieldset>
      <legend>ساخت ادمین اضافه</legend>
      <form method="post">
        <input type="hidden" name="do" value="setup" />
        <label>نام</label><input type="text" name="admin_name" required />
        <label>ایمیل</label><input type="text" name="admin_email" />
        <label>تلفن</label><input type="text" name="admin_phone" />
        <label>رمز عبور (حداقل ۶ نویسه)</label><input type="password" name="admin_password" required />
        <button type="submit">ساخت ادمین</button>
      </form>
    </fieldset>

  <?php elseif ($connected && !$installed): ?>
    <div class="msg ok">اتصال دیتابیس برقرار است. حالا سازنده‌ی نصب را اجرا کنید:</div>
    <form method="post">
      <input type="hidden" name="do" value="setup" />
      <fieldset>
        <legend>ادمین اول</legend>
        <label>نام</label><input type="text" name="admin_name" required />
        <label>ایمیل</label><input type="text" name="admin_email" />
        <label>تلفن</label><input type="text" name="admin_phone" />
        <label>رمز عبور (حداقل ۶ نویسه)</label><input type="password" name="admin_password" required />
      </fieldset>
      <button type="submit">نصب و ساخت ادمین</button>
    </form>

  <?php else: ?>
    <form method="post">
      <input type="hidden" name="do" value="connect" />
      <fieldset>
        <legend>اتصال دیتابیس MySQL</legend>
        <div class="row">
          <div><label>میزبان</label><input type="text" name="db_host" value="127.0.0.1" /></div>
          <div><label>پورت</label><input type="text" name="db_port" value="3306" /></div>
        </div>
        <label>نام پایگاه داده</label><input type="text" name="db_name" value="darvina" />
        <label>نام کاربری</label><input type="text" name="db_user" value="root" />
        <label>رمز عبور</label><input type="password" name="db_pass" value="" />
        <label class="chk"><input type="checkbox" name="create_db" value="1" checked /> ساخت خودکار پایگاه داده در صورت نبودن</label>
      </fieldset>
      <button type="submit">اتصال و ادامه</button>
    </form>
  <?php endif; ?>
</div>
</body>
</html>

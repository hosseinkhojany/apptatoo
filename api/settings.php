<?php
/*
 * API تنظیمات سایت (معادل tattoo_panel + تنظیمات عمومی).
 *
 *   GET  api/settings.php?action=get    → تنظیمات عمومی (بدون ورود) — هم‌نام‌هایی که گالری می‌خواند
 *   GET  api/settings.php?action=all    → همه‌ی تنظیمات (ادمین)
 *   POST api/settings.php?action=set    → ذخیره‌ی تنظیمات (ادمین، CSRF) — body: {key: value, ...}
 */
require_once __DIR__ . '/helpers.php';
require_csrf();

$action = $_GET['action'] ?? 'get';

$PUBLIC_KEYS = array(
    'color_locked', // '1' قفل بودن تب طرح‌های رنگی | '0' باز بودن (مثل tattoo_panel.color_locked)
    'site_name', 'site_tagline', 'site_phone', 'site_email',
    'site_address', 'site_hours', 'currency', 'price_note', 'announcement',
);

$DEFAULTS = array(
    'color_locked'  => '1',
    'site_name'     => 'داروینا',
    'site_tagline'  => 'پیش‌نمایش تتو روی مدل سه‌بعدی',
    'site_phone'    => '',
    'site_email'    => '',
    'site_address'  => '',
    'site_hours'    => '',
    'currency'      => 'تومان',
    'price_note'    => '',
    'announcement'  => '',
);

function settings_all(): array
{
    $out = array();
    try {
        foreach (db()->query('SELECT skey, svalue FROM settings') as $row) {
            $out[$row['skey']] = json_decode((string)$row['svalue'], true);
            if ($out[$row['skey']] === null && $row['svalue'] !== 'null') {
                $out[$row['skey']] = $row['svalue'];
            }
        }
    } catch (Throwable $e) {
        // دیتابیس در دسترس نیست؛ مقادیر پیش‌فرض برمی‌گردد
    }
    return $out;
}

switch ($action) {

    case 'get':
        $all = settings_all();
        $out = array();
        foreach ($GLOBALS['PUBLIC_KEYS'] as $k) {
            $out[$k] = array_key_exists($k, $all) ? $all[$k] : $GLOBALS['DEFAULTS'][$k];
        }
        json_ok($out);

    case 'all':
        require_admin();
        $out = array();
        foreach ($GLOBALS['PUBLIC_KEYS'] as $k) {
            $out[$k] = array_key_exists($k, settings_all()) ? settings_all()[$k] : $GLOBALS['DEFAULTS'][$k];
        }
        json_ok($out);

    case 'set':
        require_admin();
        require_method('POST');
        $d = body();
        $changed = array();
        $stmt = db()->prepare('REPLACE INTO settings (skey, svalue) VALUES (?, ?)');
        foreach ($GLOBALS['PUBLIC_KEYS'] as $k) {
            if (array_key_exists($k, $d)) {
                $v = is_scalar($d[$k]) ? $d[$k] : json_encode($d[$k]);
                $v = (string)$v;
                // color_locked فقط ۰/۱ منطقی است
                if ($k === 'color_locked') {
                    $v = ($v === '1' || $v === 'true' || strtolower($v) === 'on') ? '1' : '0';
                }
                $stmt->execute([$k, json_encode($v, JSON_UNESCAPED_UNICODE)]);
                $changed[] = $k;
            }
        }
        json_ok(['updated' => $changed]);

    default:
        json_error('اکشن ناشناخته.', 404);
}

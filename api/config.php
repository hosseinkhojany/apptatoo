<?php
/*
 * تنظیمات اصلی بک‌اند داروینا.
 *
 * اگر فایل config.local.php وجود داشته باشد (که install.php می‌سازد) همان به‌کار
 * می‌رود؛ وگرنه مقادیر از متغیرهای محیطی خوانده می‌شوند تا در هر محیط (لوکال/هاست)
 * بدون تغییر کد مقداردهی شوند.
 */

function env_or(string $name, string $default): string
{
    $v = getenv($name);
    return ($v === false || $v === '') ? $default : $v;
}

if (is_file(__DIR__ . '/config.local.php')) {
    // فایل محلی توسط install.php یا دستی ساخته می‌شود؛ شامل defineهای کامل است.
    require __DIR__ . '/config.local.php';
    return;
}

define('APP_ENV', env_or('APP_ENV', 'local'));
define('DB_HOST', env_or('DB_HOST', '127.0.0.1'));
define('DB_PORT', env_or('DB_PORT', '3306'));
define('DB_NAME', env_or('DB_NAME', 'darvina'));
define('DB_USER', env_or('DB_USER', 'root'));
define('DB_PASS', env_or('DB_PASS', ''));

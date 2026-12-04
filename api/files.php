<?php
/*
 * ابزارهای ذخیره‌ی فایل‌های آپلودی (طرح‌های تتو) در پوشه‌ی /uploads.
 */

function uploads_root(): string
{
    $dir = __DIR__ . '/../uploads';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

/** بررسی فایل آپلودی؛ در صورت خطا پیام فارسی برمی‌گرداند وگرنه '' */
function validate_image_upload(array $f, int $maxBytes = 15728640): string
{
    if (empty($f) || !isset($f['error'])) {
        return 'فایلی ارسال نشد.';
    }
    if ($f['error'] === UPLOAD_ERR_NO_FILE) {
        return '';
    }
    if ($f['error'] !== UPLOAD_ERR_OK) {
        return 'آپلود فایل ناموفق بود (کد ' . $f['error'] . ').';
    }
    if ($f['size'] > $maxBytes) {
        return 'حجم فایل بیشتر از حد مجاز است.';
    }
    $allowed = array('png', 'jpg', 'jpeg', 'webp', 'gif', 'svg');
    $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
    if (!in_array($ext, $allowed, true)) {
        return 'نوع فایل مجاز نیست (PNG, JPG, WEBP, GIF, SVG).';
    }
    return '';
}

/** فایل آپلودی را با نام تصادفی در /uploads ذخیره می‌کند؛ نام فایل یا null برمی‌گرداند. */
function store_upload(array $f): ?string
{
    $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
    $name = bin2hex(random_bytes(10)) . '.' . $ext;
    $target = uploads_root() . '/' . $name;
    $ok = is_uploaded_file($f['tmp_name'])
        ? move_uploaded_file($f['tmp_name'], $target)
        : copy($f['tmp_name'], $target);
    return $ok ? $name : null;
}

/** حذف فایل از پوشه‌ی uploads فقط اگر داخل همان پوشه باشد (ضد path traversal). */
function delete_upload_file(string $rel): void
{
    $rel = str_replace('\\', '/', $rel);
    if ($rel === '' || strpos($rel, '..') !== false || strpos($rel, '/') !== false) {
        return;
    }
    $p = uploads_root() . '/' . $rel;
    if (is_file($p)) {
        @unlink($p);
    }
}

/** آدرس هم‌مبدأ (پروکسی) برای یک فایل طرح. */
function design_src(string $filename): string
{
    return 'uploads-image.php?f=' . rawurlencode($filename);
}

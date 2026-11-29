<?php
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

/*
 * فهرست طرح‌های داخل پوشه‌ی uploads را برمی‌گرداند.
 *
 * طرح‌های دسته‌بندی‌شده روی این دامنه نگه‌داری نمی‌شوند و در اپلیکیشن طراحی روی
 * دامنه‌ی darnial.ir در مسیر /design/uploads قرار دارند. مسیرهای زیر به ترتیب
 * بررسی می‌شوند و اولین پوشه‌ی موجود استفاده می‌شود.
 */
$candidates = [
    '/home/darnia/domains/darnial.ir/public_html/design/uploads',
    dirname(__DIR__) . '/uploads',
    __DIR__ . '/uploads',
];

$allowed = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'];

$base = null;
foreach ($candidates as $path) {
    if (is_dir($path)) { $base = $path; break; }
}

if ($base === null) {
    echo '[]';
    exit;
}

$files = [];
try {
    $iterator = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($base, FilesystemIterator::SKIP_DOTS)
    );
    foreach ($iterator as $file) {
        if (!$file->isFile()) continue;
        $ext = strtolower($file->getExtension());
        if (!in_array($ext, $allowed, true)) continue;
        $rel = str_replace('\\', '/', $iterator->getSubPathname());
        if ($rel === '' || strpos($rel, '..') !== false) continue;
        $files[] = $rel;
    }
} catch (Exception $e) {
    echo '[]';
    exit;
}

sort($files, SORT_STRING);
echo json_encode($files, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

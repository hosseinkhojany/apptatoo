<?php
/*
 * ثبت بازدید صفحه (برای آمار). عمومی — فقط مسیر sanitize شده ذخیره می‌شود.
 * گالری/صفحات سایت در پس‌زمینه صدا می‌زنند.
 *
 *   GET/POST  api/track.php  (query: path)
 */
require_once __DIR__ . '/helpers.php';

if (!isset($_SERVER['HTTP_X_CSRF_TOKEN']) && !empty($_GET['skip'])) {
    // درخواست ردیابی می‌تواند بدون CSRF بیاید؛ فقط یک ردیف با مسیر پاک‌شده می‌نویسد.
}

$path = (string)($_GET['path'] ?? $_POST['path'] ?? '');
$path = substr($path, 0, 200);

try {
    $u = current_user();
    $sid = substr((string)(session_id()), 0, 64);
    db()->prepare('INSERT INTO page_views (path, user_id, session_id) VALUES (?, ?, ?)')
        ->execute([$path !== '' ? $path : '/', $u ? (int)$u['id'] : null, $sid !== '' ? $sid : null]);
} catch (Throwable $e) {
    // ردیابی اختیاری است؛ خطای آن نباید چیزی را بشکند
}

json_ok(['ok' => true]);

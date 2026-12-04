<?php
/*
 * پروکسی تصاویر طرح‌ها.
 *
 * طرح‌ها روی دامنه‌ی darnial.ir در /design/uploads نگه‌داری می‌شوند و آن سرور هدر
 * CORS نمی‌فرستد؛ بدون CORS، بافت تصویر در WebGL بارگذاری نمی‌شود و تتو روی مدل
 * سه‌بعدی اعمال نمی‌شود. این فایل تصویر را از مسیر محلی یا با cURL می‌خواند و از
 * همین دامنه سرو می‌کند، پس هم CORS مشکلی ندارد و هم نیازی به تغییر تنظیمات نیست.
 */

$file = isset($_GET['f']) ? (string) $_GET['f'] : '';
$file = str_replace('\\', '/', $file);

// فقط مسیرهای نسبی امن
if ($file === '' || strpos($file, '..') !== false || $file[0] === '/'
    || !preg_match('#^[A-Za-z0-9._/\-]+$#', $file)) {
    http_response_code(400);
    echo 'bad request';
    exit;
}

$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
$mimes = [
    'png'  => 'image/png',
    'jpg'  => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'webp' => 'image/webp',
    'gif'  => 'image/gif',
    'svg'  => 'image/svg+xml',
];
if (!isset($mimes[$ext])) {
    http_response_code(403);
    echo 'forbidden';
    exit;
}

$mime = $mimes[$ext];

// ۱) مسیر محلی: اول طرح‌های مدیریت‌شده در پوشه‌ی uploads همین پروژه (پنل ادمین)،
//    بعد کاتالوگ darnial (اگر پروژه داخل ریشه‌ی وب نصب شده باشد).
$localCandidates = [
    __DIR__ . '/uploads/' . $file,
    dirname(__DIR__) . '/design/uploads/' . $file,
    '/home/darnia/domains/darnial.ir/public_html/design/uploads/' . $file,
];
foreach ($localCandidates as $local) {
    if (is_file($local) && is_readable($local)) {
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($local));
        header('Cache-Control: public, max-age=86400');
        header('Access-Control-Allow-Origin: *');
        header('X-Content-Type-Options: nosniff');
        if ($ext === 'svg') header('Content-Security-Policy: sandbox');
        readfile($local);
        exit;
    }
}

$remotePath = '/design/uploads/' . $file;

// ۲) واکشی از دامنه‌ی دیگر
if (function_exists('curl_init')) {
    $ch = curl_init('https://darnial.ir' . $remotePath);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT        => 20,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_USERAGENT      => 'apptatoo/1.0',
    ]);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($body !== false && $code === 200) {
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . strlen($body));
        header('Cache-Control: public, max-age=86400');
        header('Access-Control-Allow-Origin: *');
        header('X-Content-Type-Options: nosniff');
        if ($ext === 'svg') header('Content-Security-Policy: sandbox');
        echo $body;
        exit;
    }
}

http_response_code(404);
echo 'not found';

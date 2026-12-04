<?php
/*
 * نشست، توکن CSRF و ابزارهای احراز هویت.
 * این فایل را همه‌ی endpointهای api/ بارگذاری می‌کنند.
 */
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/response.php';

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_name('apptatoo_sess');
    session_start();
}

if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
}

function csrf_token(): string
{
    return $_SESSION['csrf'];
}

/** همه‌ی درخواست‌های تغییردهنده باید توکن CSRF داشته باشند. */
function require_csrf(): void
{
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        return;
    }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? (body()['csrf'] ?? '');
    if ($sent === '' || !hash_equals($_SESSION['csrf'] ?? '', (string)$sent)) {
        json_error('توکن امنیتی نامعتبر است. صفحه را رفرش کنید.', 403);
    }
}

function current_user(): ?array
{
    static $user = false;
    if ($user !== false) {
        return $user;
    }
    $id = $_SESSION['user_id'] ?? null;
    if (!$id) {
        $user = null;
        return null;
    }
    try {
        $stmt = db()->prepare('SELECT id, email, phone, name, role, status, created_at, last_login_at FROM users WHERE id = ?');
        $stmt->execute([$id]);
        $user = $stmt->fetch();
    } catch (Throwable $e) {
        // دیتابیس در دسترس نیست: مثل «وارد نشده» رفتار کن تا JSON سالم برگردد (نه Fatal)
        $user = null;
        return null;
    }
    if (!$user || $user['status'] !== 'active') {
        $user = null;
        return null;
    }
    return $user;
}

function require_login(): array
{
    $u = current_user();
    if (!$u) {
        json_error('ابتدا وارد شوید.', 401);
    }
    return $u;
}

function require_admin(): array
{
    $u = require_login();
    if ($u['role'] !== 'admin') {
        json_error('دسترسی ادمین لازم است.', 403);
    }
    return $u;
}

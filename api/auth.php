<?php
/*
 * API احراز هویت: ثبت‌نام، ورود، خروج، پروفایل، تغییر رمز و توکن CSRF.
 *
 *   GET  api/auth.php?action=csrf                → {token}
 *   GET  api/auth.php?action=me                  → کاربر یا null
 *   POST api/auth.php?action=register            → ثبت‌نام و ورود خودکار
 *   POST api/auth.php?action=login               → ورود
 *   POST api/auth.php?action=logout              → خروج
 *   POST api/auth.php?action=change-password     → تغییر رمز (ورود لازم)
 *   GET  api/auth.php?action=user                → (ادمین) لیست/جست‌وجوی کاربران
 *   POST api/auth.php?action=update-user         → (ادمین) وضعیت/نقش کاربر
 *   GET  api/auth.php?action=users               → (ادمین) فهرست کامل کاربران
 */
require_once __DIR__ . '/helpers.php';
require_csrf();

$action = $_GET['action'] ?? 'csrf';

switch ($action) {

    case 'csrf':
        json_ok(['token' => csrf_token()]);
        // no break

    case 'me':
        $u = current_user();
        json_ok($u ? array(
            'id'      => (int)$u['id'],
            'email'   => $u['email'],
            'phone'   => $u['phone'],
            'name'    => $u['name'],
            'role'    => $u['role'],
            'created' => $u['created_at'],
        ) : null);

    case 'register':
        require_method('POST');
        $d = body();
        $name  = trim((string)($d['name'] ?? ''));
        $email = trim((string)($d['email'] ?? ''));
        $phone = trim((string)($d['phone'] ?? ''));
        $pass  = (string)($d['password'] ?? '');

        if (mb_strlen($name) < 2 || mb_strlen($name) > 100) {
            json_error('نام باید بین ۲ تا ۱۰۰ نویسه باشد.');
        }
        if ($email === '' && $phone === '') {
            json_error('ایمیل یا شماره تلفن را وارد کنید.');
        }
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            json_error('ایمیل واردشده معتبر نیست.');
        }
        if ($phone !== '' && !preg_match('/^[0-9+\- ]{7,15}$/', $phone)) {
            json_error('شماره تلفن واردشده معتبر نیست.');
        }
        if (strlen($pass) < 6) {
            json_error('رمز عبور باید حداقل ۶ نویسه باشد.');
        }

        $db = db();
        $stmt = $db->prepare('SELECT id FROM users WHERE (email <> \'\' AND email = ?) OR (phone <> \'\' AND phone = ?)');
        $stmt->execute([$email, $phone]);
        if ($stmt->fetch()) {
            json_error('حساب کاربری با این ایمیل/تلفن از قبل وجود دارد.', 409);
        }

        $hash = password_hash($pass, PASSWORD_DEFAULT);
        $db->prepare('INSERT INTO users (email, phone, password_hash, name, role) VALUES (?, ?, ?, ?, \'user\')')
            ->execute([$email !== '' ? $email : null, $phone !== '' ? $phone : null, $hash, $name]);
        $_SESSION['user_id'] = (int)$db->lastInsertId();
        json_ok(['message' => 'ثبت‌نام انجام شد.'], 201);

    case 'login':
        require_method('POST');
        $d = body();
        $identifier = trim((string)($d['identifier'] ?? ''));
        $pass       = (string)($d['password'] ?? '');
        if ($identifier === '' || $pass === '') {
            json_error('نام کاربری/ایمیل/تلفن و رمز عبور را وارد کنید.');
        }

        // محدودیت ساده‌ی تلاش‌های ناموفق (۵ بار → ۵ دقیقه قفل)
        $lk = 'lock_' . md5($identifier . '|' . (isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : ''));
        $now = time();
        if (isset($_SESSION[$lk]) && $_SESSION[$lk] > $now) {
            json_error('تلاش‌های زیاد. چند دقیقه دیگر دوباره امتحان کنید.', 429);
        }

        $db = db();
        $stmt = $db->prepare('SELECT id, email, phone, password_hash, status FROM users WHERE (email <> \'\' AND email = ?) OR (phone <> \'\' AND phone = ?)');
        $stmt->execute([$identifier, $identifier]);
        $row = $stmt->fetch();

        if (!$row || !password_verify($pass, $row['password_hash'])) {
            $fail = (int)($_SESSION[$lk . '_n'] ?? 0) + 1;
            if ($fail >= 5) {
                $_SESSION[$lk] = $now + 300; // ۵ دقیقه
                unset($_SESSION[$lk . '_n']);
            } else {
                $_SESSION[$lk . '_n'] = $fail;
            }
            json_error('نام کاربری یا رمز عبور درست نیست.', 401);
        }
        if ($row['status'] !== 'active') {
            json_error('حساب شما مسدود است. با پشتیبانی تماس بگیرید.', 403);
        }

        unset($_SESSION[$lk], $_SESSION[$lk . '_n']);
        $_SESSION['user_id'] = (int)$row['id'];
        $db->prepare('UPDATE users SET last_login_at = NOW() WHERE id = ?')->execute([$row['id']]);
        $name = $db->prepare('SELECT name, role FROM users WHERE id = ?');
        $name->execute([$row['id']]);
        $u = $name->fetch();
        json_ok(array('id' => (int)$row['id'], 'name' => $u['name'], 'role' => $u['role']));

    case 'logout':
        require_method('POST');
        $_SESSION = array();
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
        json_ok(['message' => 'خروج انجام شد.']);

    case 'change-password':
        require_method('POST');
        $u = require_login();
        $d = body();
        $old = (string)($d['old_password'] ?? '');
        $new = (string)($d['new_password'] ?? '');
        if (strlen($new) < 6) {
            json_error('رمز جدید باید حداقل ۶ نویسه باشد.');
        }
        $stmt = db()->prepare('SELECT password_hash FROM users WHERE id = ?');
        $stmt->execute([$u['id']]);
        $row = $stmt->fetch();
        if (!$row || !password_verify($old, $row['password_hash'])) {
            json_error('رمز فعلی درست نیست.', 401);
        }
        db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($new, PASSWORD_DEFAULT), $u['id']]);
        json_ok(['message' => 'رمز عبور تغییر کرد.']);

    case 'users':
        require_admin();
        $q = trim((string)($_GET['q'] ?? ''));
        $sql = 'SELECT id, email, phone, name, role, status, created_at, last_login_at FROM users';
        $params = array();
        if ($q !== '') {
            $sql .= ' WHERE name LIKE ? OR email LIKE ? OR phone LIKE ?';
            $like = '%' . $q . '%';
            $params = array($like, $like, $like);
        }
        $sql .= ' ORDER BY id DESC LIMIT 200';
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
        json_ok(array_map(function ($r) {
            return array(
                'id'         => (int)$r['id'],
                'email'      => $r['email'],
                'phone'      => $r['phone'],
                'name'       => $r['name'],
                'role'       => $r['role'],
                'status'     => $r['status'],
                'created_at' => $r['created_at'],
                'last_login' => $r['last_login_at'],
            );
        }, $stmt->fetchAll()));

    case 'update-user':
        require_admin();
        require_method('POST');
        $d = body();
        $id  = (int)($d['id'] ?? 0);
        $status = (string)($d['status'] ?? '');
        $role   = (string)($d['role'] ?? '');
        if ($id <= 0 || !in_array($status, array('active', 'blocked'), true) || !in_array($role, array('admin', 'user'), true)) {
            json_error('داده‌ی نامعتبر.');
        }
        $me = current_user();
        if ($id === (int)$me['id'] && ($status !== 'active' || $role !== 'admin')) {
            json_error('نمی‌توانید حساب خودتان را تغییر دهید.');
        }
        db()->prepare('UPDATE users SET status = ?, role = ? WHERE id = ?')->execute([$status, $role, $id]);
        json_ok(['message' => 'کاربر به‌روزرسانی شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

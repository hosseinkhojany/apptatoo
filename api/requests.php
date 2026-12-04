<?php
/*
 * API درخواست‌ها و رزرو نوبت.
 *
 *   POST api/requests.php?action=create       → ثبت درخواست (عمومی؛ اگر وارد باشید user_id هم ثبت می‌شود)
 *   GET  api/requests.php?action=mine         → درخواست‌های من (ورود لازم)
 *   GET  api/requests.php?action=list         → فهرست همه (ادمین) با فیلتر وضعیت
 *   POST api/requests.php?action=update       → تغییر وضعیت/یادداشت (ادمین)
 */
require_once __DIR__ . '/helpers.php';
require_csrf();

$action = $_GET['action'] ?? 'create';

$TYPES = array('booking', 'consult', 'quote');
$STATUSES = array('new', 'in_progress', 'done', 'rejected', 'canceled');
$STATUS_FA = array(
    'new'         => 'جدید',
    'in_progress' => 'در حال بررسی',
    'done'        => 'انجام‌شده',
    'rejected'    => 'رد شده',
    'canceled'    => 'لغو شده',
);

function request_row(array $r): array
{
    return array(
        'id'             => (int)$r['id'],
        'user_id'        => $r['user_id'] !== null ? (int)$r['user_id'] : null,
        'name'           => $r['name'],
        'phone'          => $r['phone'],
        'type'           => $r['type'],
        'type_fa'        => array('booking' => 'رزرو نوبت', 'consult' => 'مشاوره', 'quote' => 'استعلام قیمت')[$r['type']] ?? $r['type'],
        'design_id'      => $r['design_id'] !== null ? (int)$r['design_id'] : null,
        'design_label'   => $r['design_label'] ?? null,
        'message'        => $r['message'],
        'preferred_date' => $r['preferred_date'],
        'status'         => $r['status'],
        'status_fa'      => $GLOBALS['STATUS_FA'][$r['status']] ?? $r['status'],
        'admin_note'     => $r['admin_note'],
        'created_at'     => $r['created_at'],
        'updated_at'     => $r['updated_at'],
    );
}

switch ($action) {

    case 'create':
        require_method('POST');
        $d = body();
        $name  = trim((string)($d['name'] ?? ''));
        $phone = trim((string)($d['phone'] ?? ''));
        $type  = (string)($d['type'] ?? 'booking');
        $msg   = trim((string)($d['message'] ?? ''));
        $date  = trim((string)($d['preferred_date'] ?? ''));
        $designId = (int)($d['design_id'] ?? 0);

        $u = current_user();
        if ($u) {
            if ($name === '') {
                $name = $u['name'];
            }
            if ($phone === '') {
                $phone = (string)$u['phone'];
            }
        }
        if ($name === '' || mb_strlen($name) > 100) {
            json_error('نام را وارد کنید.');
        }
        if (!preg_match('/^[0-9+\- ]{7,15}$/', $phone)) {
            json_error('شماره تلفن معتبر نیست.');
        }
        if (!in_array($type, $TYPES, true)) {
            json_error('نوع درخواست نامعتبر است.');
        }
        if ($date !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            json_error('تاریخ ترجیحی نامعتبر است (قالب YYYY-MM-DD).');
        }

        $db = db();
        if ($designId > 0) {
            $st = $db->prepare('SELECT id FROM designs WHERE id = ? AND is_active = 1');
            $st->execute([$designId]);
            if (!$st->fetch()) {
                $designId = 0;
            }
        }
        $db->prepare('INSERT INTO requests (user_id, name, phone, type, design_id, message, preferred_date) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$u ? (int)$u['id'] : null, $name, $phone, $type, $designId > 0 ? $designId : null, $msg !== '' ? $msg : null, $date !== '' ? $date : null]);
        json_ok(array('id' => (int)$db->lastInsertId(), 'message' => 'درخواست شما ثبت شد. به‌زودی برای هماهنگی تماس می‌گیریم.'), 201);

    case 'mine':
        $u = require_login();
        $stmt = db()->prepare(
            'SELECT r.*, d.title AS design_label FROM requests r LEFT JOIN designs d ON d.id = r.design_id ' .
            'WHERE r.user_id = ? ORDER BY r.id DESC'
        );
        $stmt->execute([$u['id']]);
        json_ok(array_map('request_row', $stmt->fetchAll()));

    case 'list':
        require_admin();
        $status = (string)($_GET['status'] ?? '');
        $sql = 'SELECT r.*, d.title AS design_label FROM requests r LEFT JOIN designs d ON d.id = r.design_id WHERE 1';
        $params = array();
        if (in_array($status, $STATUSES, true)) {
            $sql .= ' AND r.status = ?';
            $params[] = $status;
        }
        $sql .= ' ORDER BY (r.status = \'new\') DESC, r.id DESC LIMIT 500';
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
        json_ok(array_map('request_row', $stmt->fetchAll()));

    case 'update':
        require_admin();
        require_method('POST');
        $d = body();
        $id = (int)($d['id'] ?? 0);
        $status = (string)($d['status'] ?? '');
        $note = trim((string)($d['admin_note'] ?? ''));
        if ($id <= 0 || !in_array($status, $STATUSES, true)) {
            json_error('داده‌ی نامعتبر.');
        }
        db()->prepare('UPDATE requests SET status = ?, admin_note = ? WHERE id = ?')
            ->execute([$status, $note !== '' ? $note : null, $id]);
        json_ok(['message' => 'درخواست به‌روزرسانی شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

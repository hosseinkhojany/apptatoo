<?php
/*
 * API طرح‌های ذخیره‌شده‌ی کاربر (صحنه‌ی ادیتور سه‌بعدی). ورود لازم.
 *
 *   GET  api/saved-designs.php?action=list   → فهرست طرح‌های من
 *   GET  api/saved-designs.php?id=N          → جزئیات یک طرح (فقط مالک)
 *   POST api/saved-designs.php?action=save   → ذخیره (body: title, scene_json, thumb)
 *   POST api/saved-designs.php?action=delete → حذف (body: id)
 */
require_once __DIR__ . '/helpers.php';
require_csrf();

$action = $_GET['action'] ?? 'list';
$u = require_login();

switch ($action) {

    case 'list':
        $stmt = db()->prepare(
            'SELECT id, title, thumb, created_at, updated_at FROM saved_designs WHERE user_id = ? ORDER BY id DESC LIMIT 100'
        );
        $stmt->execute([$u['id']]);
        json_ok(array_map(function ($r) {
            return array(
                'id'         => (int)$r['id'],
                'title'      => $r['title'],
                'thumb'      => $r['thumb'],
                'created_at' => $r['created_at'],
                'updated_at' => $r['updated_at'],
            );
        }, $stmt->fetchAll()));

    case 'get':
        $id = (int)($_GET['id'] ?? 0);
        $stmt = db()->prepare('SELECT id, title, scene_json, thumb, created_at FROM saved_designs WHERE id = ? AND user_id = ?');
        $stmt->execute([$id, $u['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            json_error('طرح ذخیره‌شده پیدا نشد.', 404);
        }
        json_ok(array(
            'id'         => (int)$row['id'],
            'title'      => $row['title'],
            'scene_json' => $row['scene_json'],
            'thumb'      => $row['thumb'],
            'created_at' => $row['created_at'],
        ));

    case 'save':
        require_method('POST');
        $d = body();
        $title = trim((string)($d['title'] ?? ''));
        $scene = (string)($d['scene_json'] ?? '');
        $thumb = (string)($d['thumb'] ?? '');
        $id    = (int)($d['id'] ?? 0);

        if ($title === '') {
            $title = 'طرح ' . date('Y-m-d H:i');
        }
        if (mb_strlen($title) > 160) {
            json_error('عنوان خیلی طولانی است.');
        }
        if (strlen($scene) > 2000000) {
            json_error('حجم صحنه بیشتر از حد مجاز است.');
        }
        $sceneObj = json_decode($scene);
        if ($scene === '' || json_last_error() !== JSON_ERROR_NONE) {
            json_error('داده‌ی صحنه JSON معتبر نیست.');
        }
        if ($thumb !== '' && strlen($thumb) > 600000) {
            json_error('حجم تصویر بندانگشتی بیشتر از حد مجاز است.');
        }
        if ($thumb !== '' && strpos($thumb, 'data:image/') !== 0) {
            json_error('تصویر بندانگشتی باید data URL باشد.');
        }

        $db = db();
        if ($id > 0) {
            // ویرایش طرح موجودِ مالک
            $db->prepare('UPDATE saved_designs SET title = ?, scene_json = ?, thumb = ? WHERE id = ? AND user_id = ?')
                ->execute([$title, $scene, $thumb !== '' ? $thumb : null, $id, $u['id']]);
            json_ok(['id' => $id, 'message' => 'طرح به‌روزرسانی شد.']);
        }
        $db->prepare('INSERT INTO saved_designs (user_id, title, scene_json, thumb) VALUES (?, ?, ?, ?)')
            ->execute([$u['id'], $title, $scene, $thumb !== '' ? $thumb : null]);
        json_ok(['id' => (int)$db->lastInsertId(), 'message' => 'طرح ذخیره شد.'], 201);

    case 'delete':
        require_method('POST');
        $d = body();
        $id = (int)($d['id'] ?? 0);
        db()->prepare('DELETE FROM saved_designs WHERE id = ? AND user_id = ?')->execute([$id, $u['id']]);
        json_ok(['message' => 'طرح حذف شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

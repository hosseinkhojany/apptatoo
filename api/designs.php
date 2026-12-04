<?php
/*
 * API مدیریت طرح‌های تتو (پنل ادمین) + آپلود تصویر.
 *
 *   GET  api/designs.php?action=list         → فهرست (ادمین) با فیلتر/جست‌وجو
 *   POST api/designs.php?action=create       → ساخت + آپلود تصویر (multipart یا JSON/filename)
 *   POST api/designs.php?action=update       → ویرایش فراداده (اختیاری تعویض تصویر)
 *   POST api/designs.php?action=delete       → حذف (و حذف فایل از /uploads)
 */
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/files.php';
require_csrf();

$action = $_GET['action'] ?? 'list';

switch ($action) {

    case 'list':
        require_admin();
        $q      = trim((string)($_GET['q'] ?? ''));
        $catId  = (int)($_GET['category_id'] ?? 0);
        $color  = (string)($_GET['color_type'] ?? '');
        $sql = 'SELECT d.*, c.title AS category_title FROM designs d LEFT JOIN categories c ON c.id = d.category_id WHERE 1';
        $params = array();
        if ($catId > 0) {
            $sql .= ' AND d.category_id = ?';
            $params[] = $catId;
        }
        if ($color === 'bw' || $color === 'color') {
            $sql .= ' AND d.color_type = ?';
            $params[] = $color;
        }
        if ($q !== '') {
            $sql .= ' AND (d.title LIKE ? OR d.code LIKE ? OR d.filename LIKE ?)';
            $like = '%' . $q . '%';
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }
        $sql .= ' ORDER BY d.sort_order, d.id DESC LIMIT 500';
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
        json_ok(array_map(function ($r) {
            return array(
                'id'            => (int)$r['id'],
                'filename'      => $r['filename'],
                'src'           => design_src($r['filename']),
                'category_id'   => $r['category_id'] !== null ? (int)$r['category_id'] : null,
                'category'      => $r['category_title'],
                'code'          => $r['code'],
                'title'         => $r['title'],
                'tags'          => $r['tags'],
                'color_type'    => $r['color_type'],
                'is_active'     => (int)$r['is_active'] === 1,
                'is_featured'   => (int)$r['is_featured'] === 1,
                'sort_order'    => (int)$r['sort_order'],
                'created_at'    => $r['created_at'],
            );
        }, $stmt->fetchAll()));

    case 'create':
    case 'update':
        require_admin();
        require_method('POST');
        $id = (int)($_POST['id'] ?? body()['id'] ?? 0);
        $title    = trim((string)($_POST['title'] ?? ''));
        $code     = trim((string)($_POST['code'] ?? ''));
        $catId    = (int)($_POST['category_id'] ?? 0);
        $color    = (string)($_POST['color_type'] ?? 'bw');
        $tags     = (string)($_POST['tags'] ?? '');
        $sort     = (int)($_POST['sort_order'] ?? 0);
        $active   = (isset($_POST['is_active']) && ($_POST['is_active'] === '1' || $_POST['is_active'] === 'on' || $_POST['is_active'] === 'true')) ? 1 : 0;
        $featured = (isset($_POST['is_featured']) && ($_POST['is_featured'] === '1' || $_POST['is_featured'] === 'on' || $_POST['is_featured'] === 'true')) ? 1 : 0;
        if ($color !== 'bw' && $color !== 'color') {
            json_error('نوع رنگ معتبر نیست.');
        }

        $db = db();
        $filename = null;
        $fileError = '';

        // ۱) فایل تازه آپلودی (multipart)
        if (!empty($_FILES['image']) && isset($_FILES['image']['name']) && $_FILES['image']['name'] !== '') {
            $fileError = validate_image_upload($_FILES['image']);
            if ($fileError === '') {
                $filename = store_upload($_FILES['image']);
                if ($filename === null) {
                    json_error('ذخیره‌ی فایل ناموفق بود (دسترسی پوشه‌ی uploads را بررسی کنید).', 500);
                }
            } else {
                json_error($fileError);
            }
        }

        // ۲) یا فقط مسیر فایل موجود (فرم JSON)
        if ($filename === null) {
            $d = body();
            $fname = trim((string)($d['filename'] ?? ''));
            if ($fname !== '') {
                if (strpos($fname, '..') !== false || strpos($fname, '/') !== false) {
                    json_error('نام فایل نامعتبر است.');
                }
                $filename = $fname;
            }
        }

        if ($action === 'create') {
            if ($filename === null) {
                json_error('تصویر طرح را آپلود کنید یا filename بدهید.');
            }
            $db->prepare('INSERT INTO designs (filename, category_id, code, title, tags, color_type, is_active, is_featured, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute([$filename, $catId > 0 ? $catId : null, $code !== '' ? $code : null, $title, $tags !== '' ? $tags : null, $color, $active, $featured, $sort]);
            json_ok(['id' => (int)$db->lastInsertId()], 201);
        }

        if ($id <= 0) {
            json_error('شناسه‌ی نامعتبر.');
        }
        // برای update: اگر فایلی نیامده، filename قدیمی حفظ می‌شود
        if ($filename === null) {
            $st = $db->prepare('SELECT filename FROM designs WHERE id = ?');
            $st->execute([$id]);
            $row = $st->fetch();
            if (!$row) {
                json_error('طرح پیدا نشد.', 404);
            }
            $filename = $row['filename'];
        }
        $db->prepare('UPDATE designs SET filename = ?, category_id = ?, code = ?, title = ?, tags = ?, color_type = ?, is_active = ?, is_featured = ?, sort_order = ? WHERE id = ?')
            ->execute([$filename, $catId > 0 ? $catId : null, $code !== '' ? $code : null, $title, $tags !== '' ? $tags : null, $color, $active, $featured, $sort, $id]);
        json_ok(['id' => $id]);

    case 'delete':
        require_admin();
        require_method('POST');
        $d = body();
        $id = (int)($d['id'] ?? 0);
        if ($id <= 0) {
            json_error('شناسه‌ی نامعتبر.');
        }
        $db = db();
        $st = $db->prepare('SELECT filename FROM designs WHERE id = ?');
        $st->execute([$id]);
        $row = $st->fetch();
        if (!$row) {
            json_error('طرح پیدا نشد.', 404);
        }
        $db->prepare('DELETE FROM designs WHERE id = ?')->execute([$id]);
        $db->prepare('DELETE FROM favorites WHERE design_id = ?')->execute([$id]);
        delete_upload_file($row['filename']);
        json_ok(['message' => 'طرح حذف شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

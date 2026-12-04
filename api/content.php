<?php
/*
 * API محتوای سایت (تعرفه/نمونه‌کار/FAQ/تماس/درباره).
 *
 *   GET  api/content.php?action=list            → عمومی: آیتم‌های فعال
 *   GET  api/content.php?action=admin           → ادمین: همه
 *   POST api/content.php?action=create          → ادمین
 *   POST api/content.php?action=update          → ادمین
 *   POST api/content.php?action=delete          → ادمین
 */
require_once __DIR__ . '/helpers.php';
require_csrf();

$action = $_GET['action'] ?? 'list';
$TYPES = array('price', 'portfolio', 'faq', 'contact', 'site');

function content_row(array $r): array
{
    return array(
        'id'         => (int)$r['id'],
        'ctype'      => $r['ctype'],
        'title'      => $r['title'],
        'body'       => $r['body'],
        'meta'       => $r['meta'],
        'sort_order' => (int)$r['sort_order'],
        'is_active'  => (int)$r['is_active'] === 1,
        'created_at' => $r['created_at'],
    );
}

switch ($action) {

    case 'list':
        $stmt = db()->prepare('SELECT * FROM content_items WHERE is_active = 1 ORDER BY ctype, sort_order, id');
        $stmt->execute();
        $rows = array_map('content_row', $stmt->fetchAll());
        json_ok($rows);

    case 'admin':
        require_admin();
        $stmt = db()->query('SELECT * FROM content_items ORDER BY ctype, sort_order, id');
        json_ok(array_map('content_row', $stmt->fetchAll()));

    case 'create':
    case 'update':
        require_admin();
        require_method('POST');
        $d = body();
        $id = (int)($d['id'] ?? 0);
        $ctype = (string)($d['ctype'] ?? 'site');
        $title = trim((string)($d['title'] ?? ''));
        $body  = (string)($d['body'] ?? '');
        $meta  = (string)($d['meta'] ?? '');
        $sort  = (int)($d['sort_order'] ?? 0);
        $active = (isset($d['is_active']) && ($d['is_active'] === 1 || $d['is_active'] === '1' || $d['is_active'] === true)) ? 1 : 0;

        if (!in_array($ctype, $TYPES, true)) {
            json_error('نوع محتوا نامعتبر است.');
        }
        if ($title === '' && $body === '') {
            json_error('عنوان یا متن را وارد کنید.');
        }
        $db = db();
        if ($action === 'create') {
            $db->prepare('INSERT INTO content_items (ctype, title, body, meta, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$ctype, $title, $body !== '' ? $body : null, $meta !== '' ? $meta : null, $sort, $active]);
            json_ok(['id' => (int)$db->lastInsertId()], 201);
        }
        if ($id <= 0) {
            json_error('شناسه‌ی نامعتبر.');
        }
        $db->prepare('UPDATE content_items SET ctype = ?, title = ?, body = ?, meta = ?, sort_order = ?, is_active = ? WHERE id = ?')
            ->execute([$ctype, $title, $body !== '' ? $body : null, $meta !== '' ? $meta : null, $sort, $active, $id]);
        json_ok(['id' => $id]);

    case 'delete':
        require_admin();
        require_method('POST');
        $d = body();
        $id = (int)($d['id'] ?? 0);
        if ($id <= 0) {
            json_error('شناسه‌ی نامعتبر.');
        }
        db()->prepare('DELETE FROM content_items WHERE id = ?')->execute([$id]);
        json_ok(['message' => 'آیتم حذف شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

<?php
/*
 * API دسته‌بندی طرح‌ها.
 *
 *   GET  api/categories.php?action=list    → همه (ادمین) یا فعال (عمومی)
 *   POST api/categories.php?action=create  → ساخت (ادمین)
 *   POST api/categories.php?action=update  → ویرایش (ادمین)
 *   POST api/categories.php?action=delete  → حذف (ادمین — اگر طرح نداشته باشد)
 */
require_once __DIR__ . '/helpers.php';
require_csrf();

$action = $_GET['action'] ?? 'list';

switch ($action) {

    case 'list':
        $onlyActive = !current_user() || current_user()['role'] !== 'admin' ? 1 : (string)($_GET['all'] ?? '0');
        $sql = 'SELECT c.*, (SELECT COUNT(*) FROM designs d WHERE d.category_id = c.id) AS design_count FROM categories c';
        $params = array();
        if ($onlyActive === '1') {
            $sql .= ' WHERE c.is_active = 1';
        }
        $sql .= ' ORDER BY c.grp, c.sort_order, c.id';
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
        json_ok(array_map(function ($r) {
            return array(
                'id'            => (int)$r['id'],
                'parent_id'     => $r['parent_id'] !== null ? (int)$r['parent_id'] : null,
                'title'         => $r['title'],
                'grp'           => $r['grp'],
                'sort_order'    => (int)$r['sort_order'],
                'is_active'     => (int)$r['is_active'] === 1,
                'design_count'  => (int)$r['design_count'],
            );
        }, $stmt->fetchAll()));

    case 'create':
    case 'update':
        require_admin();
        require_method('POST');
        $d = body();
        $title = trim((string)($d['title'] ?? ''));
        $grp   = (string)($d['grp'] ?? 'tattoo');
        if ($title === '' || !in_array($grp, array('tattoo', 'color'), true)) {
            json_error('عنوان و گروه معتبر وارد کنید.');
        }
        $parent  = (int)($d['parent_id'] ?? 0);
        $sort    = (int)($d['sort_order'] ?? 0);
        $active  = (isset($d['is_active']) && ($d['is_active'] === 1 || $d['is_active'] === '1' || $d['is_active'] === true)) ? 1 : 0;
        $db = db();
        if ($action === 'create') {
            $db->prepare('INSERT INTO categories (title, grp, parent_id, sort_order, is_active) VALUES (?, ?, ?, ?, ?)')
                ->execute([$title, $grp, $parent > 0 ? $parent : null, $sort, $active]);
            json_ok(['id' => (int)$db->lastInsertId()], 201);
        }
        $id = (int)($d['id'] ?? 0);
        if ($id <= 0) {
            json_error('شناسه‌ی نامعتبر.');
        }
        $db->prepare('UPDATE categories SET title = ?, grp = ?, parent_id = ?, sort_order = ?, is_active = ? WHERE id = ?')
            ->execute([$title, $grp, $parent > 0 ? $parent : null, $sort, $active, $id]);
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
        $stmt = $db->prepare('SELECT COUNT(*) c FROM designs WHERE category_id = ?');
        $stmt->execute([$id]);
        if ((int)$stmt->fetch()['c'] > 0) {
            json_error('این دسته طرح دارد؛ اول طرح‌ها را به دسته‌ی دیگر منتقل یا حذف کنید.', 409);
        }
        $db->prepare('DELETE FROM categories WHERE id = ?')->execute([$id]);
        json_ok(['message' => 'دسته حذف شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

<?php
/*
 * کاتالوگ عمومی طرح‌ها برای گالری (بدون ورود).
 * گالری صفحه‌ی اول این منبع را اولویت می‌دهد و اگر خالی/در دسترس نبود
 * به مسیر قبلی (cliparts_search + uploads-list.php + پک همراه) برمی‌گردد.
 *
 *   GET api/catalog.php  (query: category_id, color_type, q, page)
 */
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/files.php';

$PAGE_SIZE = 120;

$catId  = (int)($_GET['category_id'] ?? 0);
$color  = (string)($_GET['color_type'] ?? '');
$q      = trim((string)($_GET['q'] ?? ''));
$page   = max(1, (int)($_GET['page'] ?? 1));

try {
    $db = db();
    $s = $db->query('SELECT 1');
} catch (Throwable $e) {
    // دیتابیس در دسترس نیست → بدنه‌ی خالی تا گالری به حالت قبلی برگردد
    json_ok(array('available' => false, 'categories' => array(), 'designs' => array()));
}

// ---- دسته‌ها با تعداد طرح فعال ----
$stmt = $db->query(
    'SELECT c.*, (SELECT COUNT(*) FROM designs d WHERE d.category_id = c.id AND d.is_active = 1) AS design_count ' .
    'FROM categories c WHERE c.is_active = 1 ORDER BY c.grp, c.sort_order, c.id'
);
$cats = $stmt->fetchAll();

// ---- طرح‌های فعال ----
$where = array('d.is_active = 1');
$params = array();
if ($catId > 0) {
    $where[] = 'd.category_id = ?';
    $params[] = $catId;
}
if ($color === 'bw' || $color === 'color') {
    $where[] = 'd.color_type = ?';
    $params[] = $color;
}
if ($q !== '') {
    $where[] = '(d.title LIKE ? OR d.code LIKE ? OR d.tags LIKE ?)';
    $like = '%' . $q . '%';
    $params[] = $like;
    $params[] = $like;
    $params[] = $like;
}

$stmt = $db->prepare(
    'SELECT d.*, c.title AS category_title FROM designs d LEFT JOIN categories c ON c.id = d.category_id ' .
    'WHERE ' . implode(' AND ', $where) . ' ORDER BY d.sort_order, d.id DESC LIMIT ' . $PAGE_SIZE . ' OFFSET ' . ($page - 1) * $PAGE_SIZE
);
$stmt->execute($params);
$rows = $stmt->fetchAll();

$designs = array();
foreach ($rows as $r) {
    $designs[] = array(
        'id'          => (int)$r['id'],
        'filename'    => $r['filename'],
        'src'         => design_src($r['filename']),
        'code'        => $r['code'],
        'title'       => $r['title'] !== '' ? $r['title'] : ($r['code'] !== null ? 'کد ' . $r['code'] : 'طرح'),
        'tags'        => $r['tags'],
        'color_type'  => $r['color_type'],
        'category_id' => $r['category_id'] !== null ? (int)$r['category_id'] : null,
        'category'    => $r['category_title'],
        'featured'    => (int)$r['is_featured'] === 1,
    );
}

json_ok(array(
    'available'      => true,
    'categories'     => $cats,
    'designs'        => $designs,
    'page'           => $page,
    'has_more'       => count($rows) === $PAGE_SIZE,
    'color_locked'   => null, // گالری این را از api/settings.php جدا می‌خواند
));

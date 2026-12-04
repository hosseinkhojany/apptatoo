<?php
/*
 * API آمار و گزارش (ادمین).
 *
 *   GET api/stats.php  → خلاصه‌ی شمارنده‌ها + تازه‌ترین فعالیت‌ها
 */
require_once __DIR__ . '/helpers.php';
require_admin();

$db = db();

function count_of(string $table, string $where = ''): int
{
    $sql = 'SELECT COUNT(*) c FROM ' . $table . ($where !== '' ? ' WHERE ' . $where : '');
    $st = db()->prepare($sql);
    $st->execute();
    return (int)$st->fetch()['c'];
}

// بازدید ۷ روز اخیر
$views = array();
$st = $db->query(
    "SELECT DATE(created_at) d, COUNT(*) c FROM page_views " .
    "WHERE created_at >= (CURDATE() - INTERVAL 7 DAY) GROUP BY DATE(created_at) ORDER BY d"
);
foreach ($st->fetchAll() as $r) {
    $views[] = array('date' => $r['d'], 'count' => (int)$r['c']);
}

$st = $db->query('SELECT status, COUNT(*) c FROM requests GROUP BY status');
$reqByStatus = array();
foreach ($st->fetchAll() as $r) {
    $reqByStatus[$r['status']] = (int)$r['c'];
}

$st = $db->query('SELECT d.title, d.code, COUNT(*) c FROM favorites f JOIN designs d ON d.id = f.design_id GROUP BY d.id ORDER BY c DESC, d.id LIMIT 5');
$topDesigns = $st->fetchAll();

$st = $db->query('SELECT id, name, phone, type, status, created_at FROM requests ORDER BY id DESC LIMIT 8');
$recentRequests = $st->fetchAll();

json_ok(array(
    'users_total'      => count_of('users'),
    'designs_total'    => count_of('designs'),
    'designs_active'   => count_of('designs', 'is_active = 1'),
    'categories_total' => count_of('categories'),
    'requests_total'   => count_of('requests'),
    'requests_by_status' => $reqByStatus,
    'favorites_total'  => count_of('favorites'),
    'saved_designs_total' => count_of('saved_designs'),
    'views_7d'         => $views,
    'views_total'      => count_of('page_views'),
    'top_designs'      => array_map(function ($r) {
        return array('title' => $r['title'], 'code' => $r['code'], 'count' => (int)$r['c']);
    }, $topDesigns),
    'recent_requests'  => array_map(function ($r) {
        return array(
            'id' => (int)$r['id'], 'name' => $r['name'], 'phone' => $r['phone'],
            'type' => $r['type'], 'status' => $r['status'], 'created_at' => $r['created_at'],
        );
    }, $recentRequests),
));

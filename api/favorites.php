<?php
/*
 * API علاقه‌مندی‌ها (ورود لازم).
 *
 *   GET  api/favorites.php?action=list    → طرح‌های موردعلاقه‌ی من
 *   POST api/favorites.php?action=toggle  → افزودن/حذف (body: design_id)
 */
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/files.php';
require_csrf();

$action = $_GET['action'] ?? 'list';
$u = require_login();

switch ($action) {

    case 'list':
        $stmt = db()->prepare(
            'SELECT f.design_id, d.filename, d.code, d.title, d.color_type, c.title AS category ' .
            'FROM favorites f JOIN designs d ON d.id = f.design_id LEFT JOIN categories c ON c.id = d.category_id ' .
            'WHERE f.user_id = ? ORDER BY f.id DESC'
        );
        $stmt->execute([$u['id']]);
        json_ok(array_map(function ($r) {
            return array(
                'design_id' => (int)$r['design_id'],
                'src'       => design_src($r['filename']),
                'code'      => $r['code'],
                'title'     => $r['title'] !== '' ? $r['title'] : ($r['code'] !== null ? 'کد ' . $r['code'] : 'طرح'),
                'category'  => $r['category'],
                'color_type'=> $r['color_type'],
            );
        }, $stmt->fetchAll()));

    case 'toggle':
        require_method('POST');
        $d = body();
        $designId = (int)($d['design_id'] ?? 0);
        if ($designId <= 0) {
            json_error('شناسه‌ی طرح نامعتبر.');
        }
        $db = db();
        $st = $db->prepare('SELECT id FROM designs WHERE id = ?');
        $st->execute([$designId]);
        if (!$st->fetch()) {
            json_error('طرح پیدا نشد.', 404);
        }
        $st = $db->prepare('SELECT id FROM favorites WHERE user_id = ? AND design_id = ?');
        $st->execute([$u['id'], $designId]);
        if ($st->fetch()) {
            $db->prepare('DELETE FROM favorites WHERE user_id = ? AND design_id = ?')->execute([$u['id'], $designId]);
            json_ok(['fav' => false]);
        } else {
            $db->prepare('INSERT INTO favorites (user_id, design_id) VALUES (?, ?)')->execute([$u['id'], $designId]);
            json_ok(['fav' => true]);
        }

    default:
        json_error('اکشن ناشناخته.', 404);
}

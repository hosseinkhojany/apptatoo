<?php
/*
 * پشتیبان‌گیری: خروجی/بازیابی (ادمین).
 *
 *   GET  api/backup.php?action=export   → دانلود JSON همه‌ی جدول‌ها
 *   POST api/backup.php?action=import   → بازیابی (body: {data: "<JSON از export>"})
 */
require_once __DIR__ . '/helpers.php';
require_csrf();
require_admin();

$action = $_GET['action'] ?? 'export';

$TABLES = array('settings', 'users', 'categories', 'designs', 'requests', 'favorites', 'saved_designs', 'content_items', 'page_views');

function dump_tables(): array
{
    $dump = array();
    foreach ($GLOBALS['TABLES'] as $t) {
        $rows = db()->query('SELECT * FROM `' . $t . '`')->fetchAll();
        $dump[$t] = $rows;
    }
    return $dump;
}

switch ($action) {

    case 'export':
        $payload = array(
            'app'        => 'darvina',
            'exported_at'=> date('c'),
            'tables'     => dump_tables(),
        );
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename="darvina-backup-' . date('Y-m-d-Hi') . '.json"');
        header('Content-Length: ' . strlen($json));
        echo $json;
        exit;

    case 'import':
        require_method('POST');
        $d = body();
        $raw = (string)($d['data'] ?? '');
        $payload = json_decode($raw, true);
        if (!is_array($payload) || !isset($payload['tables']) || !is_array($payload['tables'])) {
            json_error('فایل پشتیبان نامعتبر است.');
        }
        $db = db();
        $imported = 0;
        foreach ($TABLES as $t) {
            if (!isset($payload['tables'][$t]) || !is_array($payload['tables'][$t]) || count($payload['tables'][$t]) === 0) {
                continue;
            }
            $rows = $payload['tables'][$t];
            $cols = array_keys((array)$rows[0]);
            // جلوگیری از ستون‌های بدون مجوز در SQL
            $safeCols = array();
            foreach ($cols as $c) {
                if (preg_match('/^[A-Za-z_][A-Za-z0-9_]*$/', (string)$c)) {
                    $safeCols[] = $c;
                }
            }
            if (count($safeCols) === 0) {
                continue;
            }
            $colSql = '`' . implode('`, `', $safeCols) . '`';
            $ph     = implode(', ', array_fill(0, count($safeCols), '?'));
            $upd    = implode(', ', array_map(function ($c) {
                return '`' . $c . '` = VALUES(`' . $c . '`)';
            }, $safeCols));
            $stmt = $db->prepare('INSERT INTO `' . $t . '` (' . $colSql . ') VALUES (' . $ph . ') ON DUPLICATE KEY UPDATE ' . $upd);
            foreach ($rows as $row) {
                $vals = array();
                foreach ($safeCols as $c) {
                    $vals[] = isset($row[$c]) && $row[$c] !== null ? $row[$c] : null;
                }
                $stmt->execute($vals);
                $imported++;
            }
        }
        json_ok(['message' => 'بازیابی انجام شد؛ ' . $imported . ' رکورد جای‌گذاری/به‌روزرسانی شد.']);

    default:
        json_error('اکشن ناشناخته.', 404);
}

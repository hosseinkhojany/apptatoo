<?php
/*
 * ابزارهای پاسخ JSON + خواندن بدنه‌ی درخواست.
 * قالب پاسخ: {"ok": true, "data": ...}  یا  {"ok": false, "error": "..."}
 */

function json_out(array $body, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_ok($data = null, int $code = 200): void
{
    json_out(['ok' => true, 'data' => $data], $code);
}

function json_error(string $message, int $code = 400): void
{
    json_out(['ok' => false, 'error' => $message], $code);
}

/** بدنه‌ی درخواست را هم به‌صورت JSON و هم فرم می‌پذیرد. */
function body(): array
{
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($ct, 'application/json') !== false) {
        $raw = file_get_contents('php://input');
        $d = json_decode($raw, true);
        if (is_array($d)) {
            return $d;
        }
    }
    return $_POST ?: [];
}

function require_method(string ...$methods): void
{
    if (!in_array($_SERVER['REQUEST_METHOD'], $methods, true)) {
        json_error('متد غیرمجاز.', 405);
    }
}

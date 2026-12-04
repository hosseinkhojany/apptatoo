<?php
/*
 * اتصال PDO به MySQL. همه‌ی کوئری‌ها باید با prepared statement از PDO استفاده کنند.
 */
require_once __DIR__ . '/config.php';

function db_with(string $host, string $port, string $name, string $user, string $pass): PDO
{
    $dsn = 'mysql:host=' . $host . ';port=' . $port . ';dbname=' . $name . ';charset=utf8mb4';
    return new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $pdo = db_with(DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS);
    return $pdo;
}

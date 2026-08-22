<?php
require_once __DIR__ . '/lib/security.php';

$musicDir = realpath(__DIR__ . '/music');
$allowedExtensions = ['mp3', 'wav', 'ogg', 'm4a', 'flac'];

if ($musicDir === false) {
    http_response_code(404);
    exit;
}

if (!rateLimitCheck('download', 60, 60)) {
    http_response_code(429);
    exit;
}

$requested = (string)($_GET['path'] ?? '');
$file = safeResolvePath($musicDir, $requested);

if ($file === null || !hasAllowedExtension($file, $allowedExtensions)) {
    http_response_code(404);
    exit;
}

sendNoSniffHeaders();

header('Content-Type: application/octet-stream');
header('Content-Disposition: attachment; filename="' . safeDownloadFilename($file) . '"');
header('Content-Length: ' . filesize($file));
readfile($file);

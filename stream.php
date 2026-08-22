<?php
require_once __DIR__ . '/lib/security.php';

$musicDir = realpath(__DIR__ . '/music');
$allowedExtensions = ['mp3', 'wav', 'ogg', 'm4a', 'flac'];

if ($musicDir === false) {
    http_response_code(404);
    exit;
}

if (!rateLimitCheck('stream', 600, 60)) {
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

$mime = [
    'mp3' => 'audio/mpeg',
    'wav' => 'audio/wav',
    'ogg' => 'audio/ogg',
    'm4a' => 'audio/mp4',
    'flac' => 'audio/flac',
];
$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
$contentType = $mime[$ext] ?? 'application/octet-stream';

$size = filesize($file);
$start = 0;
$end = $size - 1;

header('Content-Type: ' . $contentType);
header('Accept-Ranges: bytes');

// Proper HTTP range support — required for seeking/scrubbing in <audio>,
// especially on Safari/iOS which refuse to play without it, and for not
// re-downloading the whole file from the start on every seek.
$isRangeRequest = false;
if (isset($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $matches)) {
    $isRangeRequest = true;
    $reqStart = $matches[1] === '' ? null : (int)$matches[1];
    $reqEnd = $matches[2] === '' ? null : (int)$matches[2];

    if ($reqStart === null && $reqEnd !== null) {
        // Suffix range: last N bytes.
        $start = max(0, $size - $reqEnd);
        $end = $size - 1;
    } else {
        $start = $reqStart ?? 0;
        $end = $reqEnd ?? ($size - 1);
    }

    $start = max(0, min($start, $size - 1));
    $end = max($start, min($end, $size - 1));
}

$length = $end - $start + 1;

if ($isRangeRequest) {
    http_response_code(206);
    header("Content-Range: bytes $start-$end/$size");
} else {
    http_response_code(200);
}
header('Content-Length: ' . $length);

$handle = fopen($file, 'rb');
if ($handle === false) {
    http_response_code(500);
    exit;
}

fseek($handle, $start);
$remaining = $length;
$chunkSize = 1024 * 1024; // 1MB chunks — smooth streaming without loading whole file into memory.

while ($remaining > 0 && !feof($handle)) {
    $read = (int)min($chunkSize, $remaining);
    echo fread($handle, $read);
    $remaining -= $read;
    flush();
}

fclose($handle);

<?php
require_once __DIR__ . '/lib/security.php';

$musicDir = realpath(__DIR__ . '/music');
$cacheDir = __DIR__ . '/cache/thumbs';
$allowedExtensions = ['mp3', 'wav', 'ogg', 'm4a', 'flac'];

if ($musicDir === false) {
    http_response_code(404);
    exit;
}

if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0775, true);
}

function sendPlaceholder(): void
{
    header('Content-Type: image/svg+xml');
    header('Cache-Control: public, max-age=86400');
    echo '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect fill="#161618" width="300" height="300"/><text x="50%" y="50%" fill="#3a3835" font-size="90" text-anchor="middle" dy=".32em" font-family="sans-serif">&#9834;</text></svg>';
    exit;
}

$requested = (string)($_GET['path'] ?? '');
$file = safeResolvePath($musicDir, $requested);

if ($file === null || !hasAllowedExtension($file, $allowedExtensions)) {
    sendPlaceholder();
}

// Cache key incorporates mtime so a re-tagged file invalidates automatically.
$hashAlgo = in_array('xxh3', hash_algos(), true) ? 'xxh3' : 'crc32b';
$cacheKey = hash($hashAlgo, $file . '|' . filemtime($file));
$cacheFile = $cacheDir . '/' . $cacheKey;
$cacheMetaFile = $cacheFile . '.type';

if (is_file($cacheFile) && is_file($cacheMetaFile)) {
    $mime = trim((string)file_get_contents($cacheMetaFile));
    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=604800, immutable');
    readfile($cacheFile);
    exit;
}

$getID3 = null;
if (is_file(__DIR__ . '/vendor/autoload.php')) {
    require_once(__DIR__ . '/vendor/autoload.php');
    if (class_exists('getID3')) {
        $getID3 = new getID3();
    }
} elseif (is_file(__DIR__ . '/getid3/getid3.php')) {
    require_once(__DIR__ . '/getid3/getid3.php');
    if (class_exists('getID3')) {
        $getID3 = new getID3();
    }
}

if ($getID3 === null) {
    sendPlaceholder();
}

try {
    $info = $getID3->analyze($file);
    $picture = $info['comments']['picture'][0] ?? $info['id3v2']['APIC'][0] ?? null;

    if ($picture === null || empty($picture['data'])) {
        sendPlaceholder();
    }

    $mime = $picture['image_mime'] ?? 'image/jpeg';
    if (!preg_match('#^image/(jpeg|png|webp|gif)$#', $mime)) {
        $mime = 'image/jpeg';
    }

    // Write to cache for next time.
    @file_put_contents($cacheFile, $picture['data']);
    @file_put_contents($cacheMetaFile, $mime);

    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=604800, immutable');
    echo $picture['data'];
} catch (\Throwable $e) {
    sendPlaceholder();
}

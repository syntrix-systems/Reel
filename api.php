<?php
require_once __DIR__ . '/lib/security.php';
require_once __DIR__ . '/lib/library.php';

$musicDir = realpath(__DIR__ . '/music');
$cacheDir = __DIR__ . '/cache';
$allowedExtensions = ['mp3', 'wav', 'ogg', 'm4a', 'flac'];

header('Content-Type: application/json');

if ($musicDir === false) {
    echo json_encode(['error' => 'Music directory not found', 'files' => [], 'total' => 0]);
    exit;
}

if (!rateLimitCheck('api', 120, 60)) {
    http_response_code(429);
    echo json_encode(['error' => 'Too many requests']);
    exit;
}

$getID3 = initGetID3(__DIR__);
$files = scanLibrary($musicDir, $cacheDir, $allowedExtensions, $getID3);

// --- Filter ---
$query = trim((string)($_GET['q'] ?? ''));
if ($query !== '') {
    $needle = mb_strtolower($query);
    $files = array_values(array_filter($files, function ($f) use ($needle) {
        return mb_stripos($f['name'], $needle) !== false ||
               mb_stripos($f['artist'], $needle) !== false ||
               mb_stripos($f['album'], $needle) !== false;
    }));
}

// Single-track lookup (used by shared links: index.php?t=<id>).
$idFilter = trim((string)($_GET['id'] ?? ''));
if ($idFilter !== '') {
    $files = array_values(array_filter($files, fn($f) => $f['id'] === $idFilter));
}

$artistFilter = trim((string)($_GET['artist'] ?? ''));
if ($artistFilter !== '') {
    $files = array_values(array_filter($files, fn($f) => $f['artist'] === $artistFilter));
}

$albumFilter = trim((string)($_GET['album'] ?? ''));
if ($albumFilter !== '') {
    $files = array_values(array_filter($files, fn($f) => $f['album'] === $albumFilter));
}

// --- Sort ---
$sort = $_GET['sort'] ?? 'name';
$dir = ($_GET['dir'] ?? 'asc') === 'desc' ? -1 : 1;

$sortKeyMap = [
    'name' => 'name',
    'artist' => 'artist',
    'album' => 'album',
    'duration' => 'duration',
    'recent' => 'mtime',
];
$sortKey = $sortKeyMap[$sort] ?? 'name';

usort($files, function ($a, $b) use ($sortKey, $dir) {
    $av = $a[$sortKey];
    $bv = $b[$sortKey];
    if (is_string($av)) {
        return strnatcasecmp($av, $bv) * $dir;
    }
    return ($av <=> $bv) * $dir;
});

// --- Paginate ---
$total = count($files);
$limit = max(1, min(200, (int)($_GET['limit'] ?? 60)));
$offset = max(0, (int)($_GET['offset'] ?? 0));
$page = array_slice($files, $offset, $limit);

echo json_encode([
    'files' => $page,
    'total' => $total,
    'offset' => $offset,
    'limit' => $limit,
]);

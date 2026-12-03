<?php
/**
 * Library scanning with a persistent JSON cache so we don't re-run getID3
 * (slow — opens and parses every file's tags) on every page load. This is
 * the difference between a snappy app and a multi-second load once a
 * library reaches the thousands of files.
 *
 * Cache invalidation strategy: store mtime + size per file. On scan, only
 * re-read tags for files that are new or changed. Directory structure
 * changes (renames/deletes) are reconciled by diffing against the
 * cached file list.
 */

const CACHE_VERSION = 2;

/**
 * xxh3 needs PHP 8.1+; fall back to crc32b on older installs so this
 * doesn't hard-fail on a slightly older hosting environment.
 */
function fastHashAlgo(): string
{
    static $algo = null;
    if ($algo === null) {
        $available = hash_algos();
        $algo = in_array('xxh3', $available, true) ? 'xxh3' : 'crc32b';
    }
    return $algo;
}

function getCachePath(string $cacheDir): string
{
    return rtrim($cacheDir, '/') . '/library.json';
}

function loadLibraryCache(string $cacheDir): array
{
    $path = getCachePath($cacheDir);
    if (!is_file($path)) {
        return ['version' => CACHE_VERSION, 'files' => []];
    }

    $raw = @file_get_contents($path);
    if ($raw === false) {
        return ['version' => CACHE_VERSION, 'files' => []];
    }

    $data = json_decode($raw, true);
    if (!is_array($data) || ($data['version'] ?? null) !== CACHE_VERSION) {
        return ['version' => CACHE_VERSION, 'files' => []];
    }

    return $data;
}

function saveLibraryCache(string $cacheDir, array $cache): void
{
    if (!is_dir($cacheDir)) {
        @mkdir($cacheDir, 0775, true);
    }
    $path = getCachePath($cacheDir);
    $tmp = $path . '.tmp.' . getmypid();
    @file_put_contents($tmp, json_encode($cache));
    @rename($tmp, $path);
}

/**
 * Recursively list candidate music files (path + mtime + size only —
 * cheap, no tag parsing). Uses a plain directory stack instead of
 * recursion to avoid call-stack growth on very deep trees, and skips
 * dotfiles / dot-directories.
 */
function listCandidateFiles(string $rootDir, array $allowedExtensions): array
{
    $results = [];
    $stack = [$rootDir];

    while ($stack) {
        $dir = array_pop($stack);
        $items = @scandir($dir);
        if ($items === false) {
            continue;
        }

        foreach ($items as $item) {
            if ($item === '.' || $item === '..' || $item[0] === '.') {
                continue;
            }

            $path = $dir . '/' . $item;

            if (is_dir($path)) {
                $stack[] = $path;
                continue;
            }

            $ext = strtolower(pathinfo($item, PATHINFO_EXTENSION));
            if (!in_array($ext, $allowedExtensions, true)) {
                continue;
            }

            $mtime = @filemtime($path);
            $size = @filesize($path);
            if ($mtime === false || $size === false) {
                continue;
            }

            $relativePath = substr($path, strlen($rootDir) + 1);

            $results[$relativePath] = [
                'mtime' => $mtime,
                'size' => $size,
            ];
        }
    }

    return $results;
}

/**
 * Read ID3 tags for one file. Isolated so failures on a single corrupt
 * file never take down the whole scan.
 */
function readTags($getID3, string $fullPath): array
{
    $metadata = [
        'title' => pathinfo($fullPath, PATHINFO_FILENAME),
        'artist' => 'Unknown Artist',
        'album' => 'Unknown Album',
        'duration' => 0,
        'hasThumbnail' => false,
        'year' => null,
        'track' => null,
        'genre' => null,
    ];

    if ($getID3 === null) {
        return $metadata;
    }

    try {
        $info = $getID3->analyze($fullPath);

        if (isset($info['tags'])) {
            foreach (['id3v2', 'id3v1', 'ape', 'vorbiscomment', 'quicktime'] as $tagType) {
                if (!isset($info['tags'][$tagType])) {
                    continue;
                }
                $tags = $info['tags'][$tagType];

                if (isset($tags['title'][0])) {
                    $metadata['title'] = $tags['title'][0];
                }
                if (isset($tags['artist'][0])) {
                    $metadata['artist'] = $tags['artist'][0];
                }
                if (isset($tags['album'][0])) {
                    $metadata['album'] = $tags['album'][0];
                }
                if (isset($tags['year'][0])) {
                    $metadata['year'] = $tags['year'][0];
                } elseif (isset($tags['date'][0])) {
                    $metadata['year'] = substr($tags['date'][0], 0, 4);
                }
                if (isset($tags['track_number'][0])) {
                    $metadata['track'] = $tags['track_number'][0];
                }
                if (isset($tags['genre'][0])) {
                    $metadata['genre'] = $tags['genre'][0];
                }

                break;
            }
        }

        if (isset($info['playtime_seconds'])) {
            $metadata['duration'] = (float)$info['playtime_seconds'];
        }

        if (isset($info['comments']['picture'][0]) || isset($info['id3v2']['APIC'][0])) {
            $metadata['hasThumbnail'] = true;
        }
    } catch (\Throwable $e) {
        // Corrupt or unreadable tags: fall back to filename-derived defaults.
    }

    return $metadata;
}

/**
 * Scan the library, reusing cached tag data for unchanged files.
 * Returns the full file list (associative records) and writes the
 * updated cache back to disk.
 */
function scanLibrary(string $musicDir, string $cacheDir, array $allowedExtensions, $getID3): array
{
    $cache = loadLibraryCache($cacheDir);
    $cachedFiles = $cache['files'];

    $onDisk = listCandidateFiles($musicDir, $allowedExtensions);

    $updatedFiles = [];
    $changed = false;

    foreach ($onDisk as $relativePath => $stat) {
        $cached = $cachedFiles[$relativePath] ?? null;

        if ($cached !== null && $cached['mtime'] === $stat['mtime'] && $cached['size'] === $stat['size']) {
            // Unchanged: reuse cached tag data, just refresh the stat in case.
            $updatedFiles[$relativePath] = $cached;
            continue;
        }

        $changed = true;
        $fullPath = $musicDir . '/' . $relativePath;
        $tags = readTags($getID3, $fullPath);
        $ext = strtolower(pathinfo($relativePath, PATHINFO_EXTENSION));

        $updatedFiles[$relativePath] = [
            'mtime' => $stat['mtime'],
            'size' => $stat['size'],
            'ext' => $ext,
            'title' => $tags['title'],
            'artist' => $tags['artist'],
            'album' => $tags['album'],
            'duration' => $tags['duration'],
            'hasThumbnail' => $tags['hasThumbnail'],
            'year' => $tags['year'],
            'track' => $tags['track'],
            'genre' => $tags['genre'],
        ];
    }

    // Detect removals (files in cache but no longer on disk).
    if (count($updatedFiles) !== count($cachedFiles)) {
        $changed = true;
    }

    if ($changed) {
        saveLibraryCache($cacheDir, ['version' => CACHE_VERSION, 'files' => $updatedFiles]);
    }

    // Project into the flat list shape the front end expects.
    $list = [];
    foreach ($updatedFiles as $relativePath => $record) {
        $list[] = [
            'id' => substr(hash(fastHashAlgo(), $relativePath), 0, 16),
            'path' => $relativePath,
            'ext' => $record['ext'],
            'name' => $record['title'],
            'artist' => $record['artist'],
            'album' => $record['album'],
            'duration' => $record['duration'],
            'hasThumbnail' => $record['hasThumbnail'],
            'year' => $record['year'],
            'track' => $record['track'],
            'genre' => $record['genre'],
            'mtime' => $record['mtime'],
        ];
    }

    return $list;
}

/** Find one track record by its public id, or null. */
function findTrackById(array $files, string $id): ?array
{
    if (!preg_match('/^[a-f0-9]{16}$/', $id)) {
        return null;
    }
    foreach ($files as $f) {
        if ($f['id'] === $id) {
            return $f;
        }
    }
    return null;
}

function initGetID3(string $baseDir)
{
    if (is_file($baseDir . '/vendor/autoload.php')) {
        require_once($baseDir . '/vendor/autoload.php');
        if (class_exists('getID3')) {
            return new getID3();
        }
    } elseif (is_file($baseDir . '/getid3/getid3.php')) {
        require_once($baseDir . '/getid3/getid3.php');
        if (class_exists('getID3')) {
            return new getID3();
        }
    }
    return null;
}

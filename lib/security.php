<?php
/**
 * Security helpers: every user-supplied path goes through here before
 * touching the filesystem. Never trust $_GET directly.
 */

/**
 * Resolve a user-supplied relative path against $baseDir and verify it
 * cannot escape that directory. Returns the real absolute path on success,
 * or null if the input is invalid, missing, or escapes the base dir.
 */
function safeResolvePath(string $baseDir, string $userPath): ?string
{
    if ($userPath === '') {
        return null;
    }

    // Reject null bytes, control chars, and absolute/scheme paths outright.
    if (strpos($userPath, "\0") !== false) {
        return null;
    }
    if (preg_match('/[\x00-\x1f]/', $userPath)) {
        return null;
    }
    // Block obvious absolute-path or protocol attempts before we even resolve.
    if (preg_match('#^[a-zA-Z][a-zA-Z0-9+.\-]*://#', $userPath)) {
        return null;
    }
    if ($userPath[0] === '/' || $userPath[0] === '\\') {
        return null;
    }
    // Windows drive letter prefix (defense in depth even on Linux hosts).
    if (preg_match('#^[a-zA-Z]:[\\\\/]#', $userPath)) {
        return null;
    }

    $realBase = realpath($baseDir);
    if ($realBase === false) {
        return null;
    }

    $candidate = $baseDir . '/' . $userPath;
    $realCandidate = realpath($candidate);
    if ($realCandidate === false) {
        return null;
    }

    // The definitive check: the resolved real path must sit inside the
    // resolved real base, with a path-separator boundary (not just a
    // string prefix match, which 'realBaseEvil' vs 'realBase' would pass).
    $realBaseWithSep = rtrim($realBase, '/\\') . DIRECTORY_SEPARATOR;
    if (strpos($realCandidate . DIRECTORY_SEPARATOR, $realBaseWithSep) !== 0) {
        return null;
    }

    if (!is_file($realCandidate)) {
        return null;
    }

    return $realCandidate;
}

/**
 * Validate a file extension against an allow-list (case-insensitive).
 */
function hasAllowedExtension(string $path, array $allowedExtensions): bool
{
    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    return in_array($ext, $allowedExtensions, true);
}

/**
 * Build a safe Content-Disposition filename: strip directory components
 * and anything that isn't a reasonably safe filename character.
 */
function safeDownloadFilename(string $path): string
{
    $name = basename($path);
    $name = preg_replace('/[\x00-\x1f"\\\\]/', '_', $name);
    return $name === '' ? 'download' : $name;
}

/**
 * Simple per-IP rate limiter using APCu if available, otherwise a no-op.
 * Keeps things resilient under load without requiring a database.
 */
function rateLimitCheck(string $bucket, int $maxPerWindow, int $windowSeconds): bool
{
    if (!function_exists('apcu_fetch')) {
        return true; // No APCu installed; skip limiting rather than break the app.
    }

    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $key = 'ratelimit:' . $bucket . ':' . $ip;

    $count = apcu_fetch($key);
    if ($count === false) {
        apcu_store($key, 1, $windowSeconds);
        return true;
    }

    if ($count >= $maxPerWindow) {
        return false;
    }

    apcu_inc($key);
    return true;
}

/**
 * Send standard hardened security headers for file-serving endpoints.
 */
function sendNoSniffHeaders(): void
{
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: no-referrer');
}

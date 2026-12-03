/**
 * Reel service worker.
 *
 * Strategy:
 * - App shell (HTML/CSS/JS/manifest/icons): precached on install,
 *   served cache-first so the UI opens instantly offline.
 * - api.php (library listing): network-first with a cache fallback,
 *   so search/sort/browsing still shows the last-known library when
 *   offline, but never goes stale while online.
 * - thumb.php (album art): cache-first. Art is keyed by file mtime
 *   server-side already (see thumb.php), so a cached entry is valid
 *   until the user re-tags the file — safe to cache aggressively.
 * - stream.php (audio): NOT precached — a library can be many GB.
 *   Instead, every track that actually gets played is opportunistically
 *   cached as it streams ("cache on play"), so recently-played tracks
 *   work offline without ever downloading the whole library up front.
 *   The audio cache is capped to avoid silently filling the user's disk.
 */

const VERSION = 'reel-v2'; // bumped: shell is cache-first, so changed assets need a new cache name
const SHELL_CACHE = `${VERSION}-shell`;
const DATA_CACHE = `${VERSION}-data`;
const ART_CACHE = `${VERSION}-art`;
const AUDIO_CACHE = `${VERSION}-audio`;

const MAX_AUDIO_TRACKS = 60; // cap so "cache on play" can't silently fill the disk
const MAX_ART_ENTRIES = 500;

const SHELL_FILES = [
  './',
  './index.php',
  './assets/style.css',
  './assets/app.js',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

const SHELL_PATHS = new Set(
  SHELL_FILES.map((f) => new URL(f, self.location.href).pathname)
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('reel-') && !key.startsWith(VERSION))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

/** Trim a cache down to maxEntries, evicting oldest-inserted first. */
async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isSameOrigin(url)) return;

  // --- Audio streaming: cache-on-play with Range awareness ---
  if (url.pathname.endsWith('/stream.php')) {
    event.respondWith(handleStream(request));
    return;
  }

  // --- Album art: cache-first ---
  if (url.pathname.endsWith('/thumb.php')) {
    event.respondWith(handleArt(request));
    return;
  }

  // --- Library API: network-first, cache fallback ---
  if (url.pathname.endsWith('/api.php')) {
    event.respondWith(handleApi(request));
    return;
  }

  // --- App shell: cache-first, network fallback ---
  event.respondWith(handleShell(request));
});

async function handleShell(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    // Only cache real shell files. Navigations with a query string (shared
    // links like ?t=<id>) must not each become their own cache entry.
    const reqUrl = new URL(request.url);
    const isShellFile = SHELL_PATHS.has(reqUrl.pathname) && reqUrl.search === '';
    if (response.ok && isShellFile) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (e) {
    // Offline and not cached — fall back to the shell root if this was a
    // navigation, so the app still opens instead of showing a browser error.
    if (request.mode === 'navigate') {
      const fallback = await caches.match('./index.php') || await caches.match('./');
      if (fallback) return fallback;
    }
    throw e;
  }
}

async function handleApi(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(DATA_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (e) {
    const cached = await caches.match(request, { ignoreSearch: false });
    if (cached) return cached;
    // No exact match (different query params) — fall back to any cached
    // library page so the UI has something to show rather than erroring.
    const cache = await caches.open(DATA_CACHE);
    const keys = await cache.keys();
    if (keys.length) return cache.match(keys[0]);
    throw e;
  }
}

async function handleArt(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(ART_CACHE);
      cache.put(request, response.clone());
      trimCache(ART_CACHE, MAX_ART_ENTRIES);
    }
    return response;
  } catch (e) {
    // No cached art and offline: let it fail through to the page's own
    // <img onerror> placeholder rather than throwing here.
    throw e;
  }
}

async function handleStream(request) {
  // Range requests (seeking) should never be served from the audio cache —
  // the cache stores the full file, and Range semantics are for the live
  // network response. Only the initial full-file fetch gets cached.
  const hasRange = request.headers.has('range');

  if (!hasRange) {
    const cached = await caches.match(request);
    if (cached) return cached;
  }

  try {
    const response = await fetch(request);

    // Cache a copy of the full (non-range) response in the background so
    // the track is available offline next time, without delaying playback.
    if (!hasRange && response.ok) {
      const cache = await caches.open(AUDIO_CACHE);
      cache.put(request, response.clone());
      trimCache(AUDIO_CACHE, MAX_AUDIO_TRACKS);
    }

    return response;
  } catch (e) {
    // Offline and this exact range wasn't cached — if we at least have the
    // full file cached (a non-range fetch of the same URL), serve that
    // instead of failing outright.
    if (hasRange) {
      const fullRequest = new Request(request.url, { method: 'GET' });
      const cachedFull = await caches.match(fullRequest);
      if (cachedFull) return cachedFull;
    }
    throw e;
  }
}

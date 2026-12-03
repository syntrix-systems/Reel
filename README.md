# Reel — a fast, self-hosted music player

A single-server PHP music player for a folder of local audio files.
Stream, browse, search, and queue thousands of tracks with a hardened
backend and an instant-feeling front end.

## What changed from the original

**Installable (PWA)**
- Reel can be installed as an app on desktop and mobile — an "Install"
  button appears in the top bar on browsers that support it (Chrome,
  Edge, and most Chromium-based browsers; Safari users install via
  Share → Add to Home Screen instead, since iOS doesn't expose the
  install-prompt API).
- The app shell (HTML/CSS/JS/icons) is precached on first load, so the
  installed app opens instantly even with no connection.
- Album art is cached the first time it's fetched and stays valid
  until the underlying file's tags change.
- Tracks are cached the first time they're *played* ("cache on play"),
  not the whole library up front — a library can be many GB, so only
  what's actually been listened to becomes available offline. The most
  recent 60 played tracks are kept; older ones are evicted automatically.
- An offline banner appears when the connection drops, and the library
  listing falls back to the last-loaded data so browsing still works.
- **Requires HTTPS** (or `localhost`) — service workers refuse to
  register over plain HTTP on a real domain. If you're testing on a
  LAN IP without TLS, the rest of the app still works; only the
  install/offline features are unavailable until you're on HTTPS.

**Full screen player & sharing**
- Tap the now-playing area (or the expand icon, or press `E`) for a
  full screen player: large cover art on a blurred backdrop, draggable
  seek bar, transport, shuffle/repeat, favorite, download, volume and
  the queue. The phone Back gesture / browser Back closes it.
- Share any track by URL — the share icon on a card, in the player bar,
  or in the full screen player. The link looks like
  `https://your-server/?t=<track id>` and can optionally start at the
  current position (`&at=83`). Opening a link loads the track paused in
  the full screen player (browsers block autoplay) with the rest of the
  library queued behind it. Chat apps show the title and cover via Open
  Graph tags. Links use a hash of the file path, so they never expose
  folder names. Note: Reel has no login, so anyone who can reach the
  server can open a link (and browse the library).
- The playback-speed control was removed.

**Security**
- All file paths (`stream.php`, `download.php`, `thumb.php`) go through
  `lib/security.php::safeResolvePath()`, which resolves the real path and
  checks it sits inside the music directory using a separator-bounded
  prefix match — not the old `strpos($realpath, $realmusicdir) === 0`,
  which a sibling directory like `music-private` could pass.
- Null bytes, control characters, absolute paths, and `scheme://` prefixes
  are rejected before the filesystem is ever touched.
- File extensions are checked against an allow-list on every read, not
  just at scan time.
- Download filenames are sanitized for the `Content-Disposition` header.
- A lightweight per-IP rate limiter (via APCu, if installed) protects
  `stream.php`, `download.php`, and `api.php` from abuse. It's a no-op if
  APCu isn't installed, so it never breaks a basic setup.
- `lib/` and `cache/` are blocked from direct web access via `.htaccess`
  (Apache). **If you're on nginx, add an equivalent `location` block** —
  see below.
- Security response headers (`X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`) are sent on file-serving endpoints.

**Performance (built for thousands of files)**
- Library scans are cached to `cache/library.json`, keyed by each file's
  mtime + size. Unchanged files reuse cached tag data — only new or
  modified files get re-parsed by getID3, which is the slow part.
- Extracted album art is cached to `cache/thumbs/` on first request, so
  getID3 isn't re-invoked to re-extract the same embedded picture on
  every page view.
- The front end loads tracks in pages of 60 via `api.php`, with infinite
  scroll (`IntersectionObserver`) instead of rendering the whole library
  at once.
- Search and sort happen server-side over the cached metadata, so they
  stay fast regardless of library size.
- `stream.php` now properly honors HTTP `Range` requests, so seeking is
  instant and Safari/iOS (which require range support) works correctly.
  The original sent an `Accept-Ranges` header but never actually served
  partial content.

**New features**
- A real queue: play any track and the rest of the current (filtered/
  sorted) list queues up behind it. Click into the queue panel to jump
  anywhere in it.
- Shuffle and repeat toggles, persisted across sessions.
- Sort by title, artist, album, duration, or recently added.
- Grid or list view, persisted across sessions.
- Debounced live search across title/artist/album.
- Scrubbable progress bar with buffered-range indicator.
- Volume persists across sessions.
- Keyboard shortcuts: `Space` play/pause, `←`/`→` prev/next,
  `Shift+←`/`→` seek 10s, `↑`/`↓` volume, `M` mute, `S` shuffle,
  `R` repeat, `Q` queue, `E` full screen, `/` focus search, `?` shortcuts help.
- Graceful skip-ahead if a track fails to load mid-session.

**Design**
- A warm, near-black "tape deck" theme — copper accent, off-white text,
  monospace for durations and counters — distinct from a generic purple
  gradient dark theme.

## Setup

1. Put your audio files in `music/` (subfolders are fine — it scans
   recursively).
2. Install [getID3](https://github.com/JamesHeinrich/getID3) for tags
   and album art:
   ```
   composer require james-heinrich/getid3
   ```
   or drop the `getid3/getid3/getid3.php` library next to this file.
   Without it, the player still works — titles fall back to filenames
   and thumbnails fall back to a placeholder icon.
3. (Optional but recommended for the rate limiter) Enable the `apcu`
   PHP extension.
4. Point your web server's document root at this folder and visit
   `index.php`.

### nginx note

The included `.htaccess` files only protect `lib/` and `cache/` on
Apache. On nginx, add to your server block:
```
location ~ ^/(lib|cache)/ {
    deny all;
}
```

## File map

```
index.php       Page shell (loads data via api.php)
api.php         JSON endpoint: search, sort, paginate the library
stream.php      Hardened audio streaming with Range support
download.php    Hardened file download
thumb.php       Album art extraction + on-disk caching
manifest.webmanifest   PWA install metadata (name, icons, shortcuts)
sw.js           Service worker: app-shell + cache-on-play offline support
lib/security.php   Path validation, rate limiting, security headers
lib/library.php    Recursive scan + tag-cache logic
assets/style.css   Design system + layout
assets/app.js      Player, queue, infinite scroll, shortcuts, PWA install/offline
assets/icons/      App icons (generated by scripts/gen_icons.py)
scripts/gen_icons.py   Regenerates the icon set if you want to restyle it
music/             Your audio files go here
cache/             Generated — library.json + thumbs/ (safe to delete)
```

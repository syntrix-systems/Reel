<?php
require_once __DIR__ . '/lib/security.php';

$musicDir = __DIR__ . '/music';
if (!is_dir($musicDir)) {
    @mkdir($musicDir, 0775, true);
}

// Shared link (?t=<id>): look the track up so link previews (Open Graph) in
// chat apps show its title and cover. The player itself loads it via api.php.
$shared = null;
$sharedId = (string)($_GET['t'] ?? '');
if ($sharedId !== '' && preg_match('/^[a-f0-9]{16}$/', $sharedId) && is_dir($musicDir)) {
    require_once __DIR__ . '/lib/library.php';
    $realMusic = realpath($musicDir);
    if ($realMusic !== false && rateLimitCheck('api', 120, 60)) {
        $shared = findTrackById(
            scanLibrary($realMusic, __DIR__ . '/cache', ['mp3', 'wav', 'ogg', 'm4a', 'flac'], initGetID3(__DIR__)),
            $sharedId
        );
    }
}

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') ? 'https' : 'http';
$baseUrl = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/'), '/\\') . '/';
$h = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');

$getID3Available = is_file(__DIR__ . '/vendor/autoload.php') || is_file(__DIR__ . '/getid3/getid3.php');
?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<?php if ($shared): ?>
<title><?= $h($shared['name']) ?> — <?= $h($shared['artist']) ?> · Reel</title>
<meta property="og:type" content="music.song">
<meta property="og:site_name" content="Reel">
<meta property="og:title" content="<?= $h($shared['name']) ?>">
<meta property="og:description" content="<?= $h($shared['artist']) ?><?= $shared['album'] !== '' ? ' · ' . $h($shared['album']) : '' ?>">
<meta property="og:url" content="<?= $h($baseUrl . '?t=' . $shared['id']) ?>">
<meta property="og:image" content="<?= $h($baseUrl . ($shared['hasThumbnail'] ? 'thumb.php?path=' . rawurlencode($shared['path']) : 'assets/icons/icon-512.png')) ?>">
<meta name="twitter:card" content="summary">
<?php else: ?>
<title>Reel — Music Player</title>
<?php endif; ?>

<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#0c0c0d">
<meta name="background-color" content="#0c0c0d">
<meta name="description" content="A fast, self-hosted music player for your own library.">

<link rel="icon" type="image/png" sizes="32x32" href="assets/icons/favicon-32.png">
<link rel="icon" type="image/png" sizes="16x16" href="assets/icons/favicon-16.png">
<link rel="apple-touch-icon" href="assets/icons/apple-touch-icon.png">

<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Reel">
<meta name="mobile-web-app-capable" content="yes">

<link rel="stylesheet" href="assets/style.css">
</head>
<body>

<div class="app">

  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span class="brand-mark">REEL</span>
      </div>

      <div class="search">
        <svg viewBox="0 0 24 24" class="search-icon" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <input type="text" id="searchInput" placeholder="Search tracks, artists, albums" autocomplete="off">
      </div>

      <div class="topbar-actions">
        <button class="sort-btn" id="sortBtn" aria-haspopup="listbox">
          <span id="sortLabel">Title</span>
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="sort-menu" id="sortMenu" hidden>
          <button data-sort="name">Title</button>
          <button data-sort="artist">Artist</button>
          <button data-sort="album">Album</button>
          <button data-sort="duration">Duration</button>
          <button data-sort="recent">Recently added</button>
        </div>
        <button class="view-toggle" id="favFilterBtn" title="Show favorites only">
          <svg viewBox="0 0 24 24" width="16" height="16" id="favFilterIcon"><path d="M12 21s-7-4.35-9.5-8.5C.5 8.5 2.5 5 6 5c2 0 3.5 1 6 3.5C14.5 6 16 5 18 5c3.5 0 5.5 3.5 3.5 7.5C19 16.65 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
        </button>
        <button class="view-toggle" id="viewToggle" title="Toggle view">
          <svg viewBox="0 0 24 24" width="18" height="18" id="viewIcon"><rect x="3" y="3" width="7" height="7" rx="1" fill="currentColor"/><rect x="14" y="3" width="7" height="7" rx="1" fill="currentColor"/><rect x="3" y="14" width="7" height="7" rx="1" fill="currentColor"/><rect x="14" y="14" width="7" height="7" rx="1" fill="currentColor"/></svg>
        </button>
        <button class="install-btn" id="installBtn" title="Install Reel" hidden>
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Install</span>
        </button>
      </div>
    </div>
  </header>

  <?php if (!$getID3Available): ?>
  <div class="banner">
    getID3 isn't installed, so titles fall back to filenames and album art won't show. Drop the <code>getid3</code> folder next to this file to enable full tagging.
  </div>
  <?php endif; ?>

  <div class="banner banner--offline" id="offlineBanner" hidden>
    You're offline. Showing what's cached — recently played tracks still work, the rest will resume once you're back online.
  </div>

  <main class="container">
    <div class="toolbar">
      <div class="queue-info" id="queueInfo"></div>
      <button class="dir-btn" id="dirBtn" title="Reverse sort direction" aria-label="Reverse sort direction">
        <svg viewBox="0 0 24 24" width="14" height="14" id="dirIcon"><path d="M3 6h18M6 12h12M10 18h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <span id="dirLabel">A–Z</span>
      </button>
    </div>

    <div class="grid" id="grid" data-view="grid"></div>

    <div class="sentinel" id="sentinel"></div>

    <div class="empty-state" id="emptyState" hidden>
      <svg viewBox="0 0 24 24" width="64" height="64"><path d="M9 19V6l12-3v13M9 19c0 1.1-1.34 2-3 2s-3-.9-3-2 1.34-2 3-2 3 .9 3 2zm12-3c0 1.1-1.34 2-3 2s-3-.9-3-2 1.34-2 3-2 3 .9 3 2zM9 10l12-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h2 id="emptyTitle">No tracks yet</h2>
      <p id="emptyText">Add audio files to the <code>music</code> folder to get started.</p>
    </div>

    <div class="loading-state" id="loadingState">
      <div class="spinner"></div>
    </div>
  </main>

  <footer class="player" id="player">
    <div class="player-track-progress" id="scrubBar">
      <div class="player-track-fill" id="scrubFill"></div>
      <div class="player-track-buffer" id="scrubBuffer"></div>
    </div>

    <div class="player-inner">
      <div class="now-playing">
        <div class="now-open" id="nowOpen" role="button" tabindex="0" aria-label="Open full screen player" title="Open full screen (E)">
          <div class="now-thumb" id="nowThumb">
            <img alt="" id="nowThumbImg">
          </div>
          <div class="now-meta">
            <div class="now-title" id="nowTitle">Nothing playing</div>
            <div class="now-artist" id="nowArtist">Pick a track to start</div>
          </div>
        </div>
        <button class="t-btn t-btn--toggle now-fav-btn" id="nowFavBtn" title="Favorite (F)" aria-label="Favorite" aria-pressed="false" hidden>
          <svg viewBox="0 0 24 24" width="16" height="16" id="nowFavIcon"><path d="M12 21s-7-4.35-9.5-8.5C.5 8.5 2.5 5 6 5c2 0 3.5 1 6 3.5C14.5 6 16 5 18 5c3.5 0 5.5 3.5 3.5 7.5C19 16.65 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
        </button>
      </div>

      <div class="transport">
        <button class="t-btn t-btn--toggle" id="shuffleBtn" title="Shuffle (S)" aria-label="Shuffle" aria-pressed="false">
          <svg viewBox="0 0 24 24" width="16" height="16"><path d="M3 6h3.5c1.5 0 2.5.6 3.5 2l5 8c1 1.4 2 2 3.5 2H21M3 18h3.5c1.5 0 2.5-.6 3.5-2l.6-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 3l3 3-3 3M18 15l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M11.4 8.6L11 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
        <button class="t-btn" id="prevBtn" title="Previous (←)" aria-label="Previous">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 4v16M20 5L9 12l11 7V5z" fill="currentColor"/></svg>
        </button>
        <button class="t-btn t-btn--primary" id="playPauseBtn" title="Play/Pause (Space)" aria-label="Play">
          <svg viewBox="0 0 24 24" width="20" height="20" id="playIcon"><path d="M7 4l13 8-13 8V4z" fill="currentColor"/></svg>
        </button>
        <button class="t-btn" id="nextBtn" title="Next (→)" aria-label="Next">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M18 4v16M4 5l11 7-11 7V5z" fill="currentColor"/></svg>
        </button>
        <button class="t-btn t-btn--toggle" id="repeatBtn" title="Repeat (R)" aria-label="Repeat" aria-pressed="false" data-mode="off">
          <svg viewBox="0 0 24 24" width="16" height="16" id="repeatIcon"><path d="M17 2l4 4-4 4M3 11V9a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 01-4 4H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="repeat-one-dot" id="repeatOneDot" hidden></span>
        </button>
      </div>

      <div class="time-readout">
        <span id="currentTime">0:00</span>
        <span class="time-sep">/</span>
        <span id="duration">0:00</span>
      </div>

      <div class="volume">
        <button class="vol-icon" id="volumeIcon" title="Mute (M)" aria-label="Mute">
          <svg viewBox="0 0 24 24" width="18" height="18" id="volIconSvg"><path d="M5 9v6h4l5 5V4L9 9H5z" fill="currentColor"/><path d="M16 8a5 5 0 010 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
        <div class="vol-slider" id="volumeSlider">
          <div class="vol-fill" id="volumeFill"></div>
        </div>
      </div>


      <button class="t-btn" id="shareBtn" title="Share" aria-label="Share" hidden>
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 15V3m0 0L8 7m4-4l4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="t-btn t-btn--expand" id="fsOpenBtn" title="Full screen (E)" aria-label="Open full screen player">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="t-btn" id="queueBtn" title="Queue (Q)" aria-label="Queue">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 6h12M3 12h12M3 18h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="16" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M19 12v4l2 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
    </div>
  </footer>

  <aside class="queue-panel" id="queuePanel" hidden>
    <div class="queue-panel-header">
      <h3>Queue</h3>
      <div class="queue-panel-actions">
        <button id="shuffleQueueBtn" title="Shuffle remaining tracks">Shuffle rest</button>
        <button id="clearQueueBtn" title="Remove all upcoming tracks">Clear</button>
        <button id="closeQueueBtn" aria-label="Close">&times;</button>
      </div>
    </div>
    <div class="queue-list" id="queueList"></div>
  </aside>

  <!-- Full screen "now playing" -->
  <section class="fs" id="fsPlayer" role="dialog" aria-modal="true" aria-label="Now playing" hidden>
    <div class="fs-bg" id="fsBg" aria-hidden="true"></div>

    <div class="fs-top">
      <button class="fs-icon-btn" id="fsCloseBtn" aria-label="Close full screen player" title="Close (Esc)">
        <svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <span class="fs-top-label">Now playing</span>
      <button class="fs-icon-btn" id="fsQueueBtn" aria-label="Queue" title="Queue (Q)">
        <svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 6h12M3 12h12M3 18h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="16" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M19 12v4l2 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
    </div>

    <div class="fs-body">
      <div class="fs-art"><img id="fsArt" alt=""></div>

      <div class="fs-panel">
        <div class="fs-meta">
          <div class="fs-meta-text">
            <h2 class="fs-title" id="fsTitle">Nothing playing</h2>
            <div class="fs-artist" id="fsArtist"></div>
            <div class="fs-album" id="fsAlbum"></div>
          </div>
          <div class="fs-actions">
            <button class="fs-icon-btn" id="fsFavBtn" aria-label="Favorite" aria-pressed="false" title="Favorite (F)">
              <svg viewBox="0 0 24 24" width="22" height="22" id="fsFavIcon"><path d="M12 21s-7-4.35-9.5-8.5C.5 8.5 2.5 5 6 5c2 0 3.5 1 6 3.5C14.5 6 16 5 18 5c3.5 0 5.5 3.5 3.5 7.5C19 16.65 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
            </button>
            <button class="fs-icon-btn" id="fsShareBtn" aria-label="Share" title="Share">
              <svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 15V3m0 0L8 7m4-4l4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <a class="fs-icon-btn" id="fsDownloadBtn" aria-label="Download" title="Download" href="#">
              <svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </a>
          </div>
        </div>

        <div class="fs-scrub-wrap">
          <div class="fs-scrub" id="fsScrub" role="slider" aria-label="Seek" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0">
            <div class="fs-scrub-buffer" id="fsScrubBuffer"></div>
            <div class="fs-scrub-fill" id="fsScrubFill"></div>
          </div>
          <div class="fs-times"><span id="fsCurrent">0:00</span><span id="fsDuration">0:00</span></div>
        </div>

        <div class="fs-transport">
          <button class="fs-icon-btn t-btn--toggle" id="fsShuffleBtn" aria-label="Shuffle" aria-pressed="false" title="Shuffle (S)">
            <svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 6h3.5c1.5 0 2.5.6 3.5 2l5 8c1 1.4 2 2 3.5 2H21M3 18h3.5c1.5 0 2.5-.6 3.5-2l.6-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 3l3 3-3 3M18 15l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button class="fs-icon-btn fs-skip" id="fsPrevBtn" aria-label="Previous" title="Previous (←)">
            <svg viewBox="0 0 24 24" width="28" height="28"><path d="M6 4v16M20 5L9 12l11 7V5z" fill="currentColor"/></svg>
          </button>
          <button class="fs-play" id="fsPlayBtn" aria-label="Play" title="Play/Pause (Space)">
            <svg viewBox="0 0 24 24" width="32" height="32" id="fsPlayIcon"><path d="M7 4l13 8-13 8V4z" fill="currentColor"/></svg>
          </button>
          <button class="fs-icon-btn fs-skip" id="fsNextBtn" aria-label="Next" title="Next (→)">
            <svg viewBox="0 0 24 24" width="28" height="28"><path d="M18 4v16M4 5l11 7-11 7V5z" fill="currentColor"/></svg>
          </button>
          <button class="fs-icon-btn t-btn--toggle fs-repeat" id="fsRepeatBtn" aria-label="Repeat" aria-pressed="false" data-mode="off" title="Repeat (R)">
            <svg viewBox="0 0 24 24" width="22" height="22"><path d="M17 2l4 4-4 4M3 11V9a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 01-4 4H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span class="repeat-one-dot" id="fsRepeatOneDot" hidden></span>
          </button>
        </div>

        <div class="fs-volume">
          <button class="vol-icon" id="fsVolumeIcon" aria-label="Mute" title="Mute (M)">
            <svg viewBox="0 0 24 24" width="18" height="18" id="fsVolIconSvg"><path d="M5 9v6h4l5 5V4L9 9H5z" fill="currentColor"/></svg>
          </button>
          <div class="vol-slider fs-vol-slider" id="fsVolumeSlider"><div class="vol-fill" id="fsVolumeFill"></div></div>
        </div>
      </div>
    </div>
  </section>

  <!-- Share dialog -->
  <div class="modal" id="shareModal" role="dialog" aria-modal="true" aria-labelledby="shareHeading" hidden>
    <div class="modal-card">
      <div class="modal-head">
        <h3 id="shareHeading">Share track</h3>
        <button class="fs-icon-btn" id="shareCloseBtn" aria-label="Close">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="share-track">
        <img id="shareThumb" alt="">
        <div class="share-track-meta">
          <div class="share-track-title" id="shareTrackTitle"></div>
          <div class="share-track-artist" id="shareTrackArtist"></div>
        </div>
      </div>
      <div class="share-row">
        <input type="text" id="shareUrl" readonly aria-label="Link to this track">
        <button class="btn-primary" id="shareCopyBtn">Copy</button>
      </div>
      <label class="share-check" id="shareAtLabel" hidden>
        <input type="checkbox" id="shareAtCheck">
        <span>Start at <b id="shareAtTime">0:00</b></span>
      </label>
      <button class="btn-secondary" id="shareNativeBtn" hidden>Share via&hellip;</button>
      <p class="share-note">Anyone who can reach this Reel server can open the link.</p>
    </div>
  </div>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <div class="shortcuts-hint" id="shortcutsHint">
    <div><kbd>Space</kbd> Play / Pause</div>
    <div><kbd>&larr;</kbd> / <kbd>&rarr;</kbd> Prev / Next</div>
    <div><kbd>Shift</kbd>+<kbd>&larr;</kbd>/<kbd>&rarr;</kbd> Seek 10s</div>
    <div><kbd>&uarr;</kbd> / <kbd>&darr;</kbd> Volume</div>
    <div><kbd>M</kbd> Mute &nbsp; <kbd>S</kbd> Shuffle &nbsp; <kbd>R</kbd> Repeat</div>
    <div><kbd>F</kbd> Favorite &nbsp; <kbd>Q</kbd> Queue &nbsp; <kbd>/</kbd> Search</div>
    <div><kbd>E</kbd> Full screen &nbsp; <kbd>Esc</kbd> Close</div>
    <div><kbd>?</kbd> Toggle this menu</div>
  </div>

  <audio id="audio" preload="metadata"></audio>
</div>

<script>
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    });
  }
</script>
<script src="assets/app.js"></script>
</body>
</html>

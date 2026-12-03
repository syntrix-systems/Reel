(() => {
  'use strict';

  // ---------- State ----------
  const state = {
    tracks: [],          // currently loaded page of track records (from API)
    queue: [],           // ordered list of track records the player walks through
    queueIndex: -1,
    shuffle: false,
    repeat: 'off',        // 'off' | 'all' | 'one'
    sort: 'name',
    dir: 'asc',
    query: '',
    favoritesOnly: false,
    offset: 0,
    limit: 60,
    total: 0,
    loading: false,
    exhausted: false,
  };

  let favorites = new Set();

  // ---------- Persisted prefs ----------
  function loadPrefs() {
    try {
      const raw = localStorage.getItem('reel:prefs');
      if (raw) {
        const prefs = JSON.parse(raw);
        if (typeof prefs.volume === 'number') audio.volume = prefs.volume;
        if (typeof prefs.shuffle === 'boolean') state.shuffle = prefs.shuffle;
        if (typeof prefs.repeat === 'string') state.repeat = prefs.repeat;
        if (typeof prefs.sort === 'string') state.sort = prefs.sort;
        if (typeof prefs.dir === 'string') state.dir = prefs.dir;
      }
    } catch (e) { /* ignore corrupt prefs */ }

    try {
      const rawFav = localStorage.getItem('reel:favorites');
      if (rawFav) favorites = new Set(JSON.parse(rawFav));
    } catch (e) { /* ignore */ }
  }

  function savePrefs() {
    try {
      localStorage.setItem('reel:prefs', JSON.stringify({
        volume: audio.volume,
        shuffle: state.shuffle,
        repeat: state.repeat,
        sort: state.sort,
        dir: state.dir,
      }));
    } catch (e) { /* storage may be unavailable */ }
  }

  function saveFavorites() {
    try {
      localStorage.setItem('reel:favorites', JSON.stringify([...favorites]));
    } catch (e) { /* storage may be unavailable */ }
  }

  // ---------- DOM refs ----------
  const audio = document.getElementById('audio');
  const grid = document.getElementById('grid');
  const sentinel = document.getElementById('sentinel');
  const searchInput = document.getElementById('searchInput');
  const emptyState = document.getElementById('emptyState');
  const emptyTitle = document.getElementById('emptyTitle');
  const emptyText = document.getElementById('emptyText');
  const loadingState = document.getElementById('loadingState');
  const queueInfo = document.getElementById('queueInfo');

  const sortBtn = document.getElementById('sortBtn');
  const sortMenu = document.getElementById('sortMenu');
  const sortLabel = document.getElementById('sortLabel');
  const viewToggle = document.getElementById('viewToggle');
  const favFilterBtn = document.getElementById('favFilterBtn');
  const dirBtn = document.getElementById('dirBtn');
  const dirLabel = document.getElementById('dirLabel');

  const player = document.getElementById('player');
  const playPauseBtn = document.getElementById('playPauseBtn');
  const playIcon = document.getElementById('playIcon');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const nowTitle = document.getElementById('nowTitle');
  const nowArtist = document.getElementById('nowArtist');
  const nowThumbImg = document.getElementById('nowThumbImg');
  const nowFavBtn = document.getElementById('nowFavBtn');
  const nowFavIcon = document.getElementById('nowFavIcon');

  const shuffleBtn = document.getElementById('shuffleBtn');
  const repeatBtn = document.getElementById('repeatBtn');
  const repeatOneDot = document.getElementById('repeatOneDot');

  const scrubBar = document.getElementById('scrubBar');
  const scrubFill = document.getElementById('scrubFill');
  const scrubBuffer = document.getElementById('scrubBuffer');
  const currentTimeEl = document.getElementById('currentTime');
  const durationEl = document.getElementById('duration');

  const volumeSlider = document.getElementById('volumeSlider');
  const volumeFill = document.getElementById('volumeFill');
  const volumeIcon = document.getElementById('volumeIcon');
  const volIconSvg = document.getElementById('volIconSvg');

  const nowOpen = document.getElementById('nowOpen');
  const fsOpenBtn = document.getElementById('fsOpenBtn');
  const shareBtn = document.getElementById('shareBtn');

  const fs = document.getElementById('fsPlayer');
  const fsBg = document.getElementById('fsBg');
  const fsArt = document.getElementById('fsArt');
  const fsTitle = document.getElementById('fsTitle');
  const fsArtist = document.getElementById('fsArtist');
  const fsAlbum = document.getElementById('fsAlbum');
  const fsCloseBtn = document.getElementById('fsCloseBtn');
  const fsQueueBtn = document.getElementById('fsQueueBtn');
  const fsFavBtn = document.getElementById('fsFavBtn');
  const fsFavIcon = document.getElementById('fsFavIcon');
  const fsShareBtn = document.getElementById('fsShareBtn');
  const fsDownloadBtn = document.getElementById('fsDownloadBtn');
  const fsScrub = document.getElementById('fsScrub');
  const fsScrubFill = document.getElementById('fsScrubFill');
  const fsScrubBuffer = document.getElementById('fsScrubBuffer');
  const fsCurrent = document.getElementById('fsCurrent');
  const fsDuration = document.getElementById('fsDuration');
  const fsShuffleBtn = document.getElementById('fsShuffleBtn');
  const fsRepeatBtn = document.getElementById('fsRepeatBtn');
  const fsRepeatOneDot = document.getElementById('fsRepeatOneDot');
  const fsPrevBtn = document.getElementById('fsPrevBtn');
  const fsNextBtn = document.getElementById('fsNextBtn');
  const fsPlayBtn = document.getElementById('fsPlayBtn');
  const fsPlayIcon = document.getElementById('fsPlayIcon');
  const fsVolumeSlider = document.getElementById('fsVolumeSlider');
  const fsVolumeFill = document.getElementById('fsVolumeFill');
  const fsVolumeIcon = document.getElementById('fsVolumeIcon');
  const fsVolIconSvg = document.getElementById('fsVolIconSvg');

  const shareModal = document.getElementById('shareModal');
  const shareCloseBtn = document.getElementById('shareCloseBtn');
  const shareThumb = document.getElementById('shareThumb');
  const shareTrackTitle = document.getElementById('shareTrackTitle');
  const shareTrackArtist = document.getElementById('shareTrackArtist');
  const shareUrl = document.getElementById('shareUrl');
  const shareCopyBtn = document.getElementById('shareCopyBtn');
  const shareAtLabel = document.getElementById('shareAtLabel');
  const shareAtCheck = document.getElementById('shareAtCheck');
  const shareAtTime = document.getElementById('shareAtTime');
  const shareNativeBtn = document.getElementById('shareNativeBtn');
  const toastEl = document.getElementById('toast');

  const queueBtn = document.getElementById('queueBtn');
  const queuePanel = document.getElementById('queuePanel');
  const closeQueueBtn = document.getElementById('closeQueueBtn');
  const queueList = document.getElementById('queueList');
  const clearQueueBtn = document.getElementById('clearQueueBtn');
  const shuffleQueueBtn = document.getElementById('shuffleQueueBtn');

  const shortcutsHint = document.getElementById('shortcutsHint');
  const installBtn = document.getElementById('installBtn');
  const offlineBanner = document.getElementById('offlineBanner');

  const SORT_LABELS = { name: 'Title', artist: 'Artist', album: 'Album', duration: 'Duration', recent: 'Recently added' };

  // ---------- Networking ----------
  async function fetchTracks({ reset = false } = {}) {
    if (state.loading || (state.exhausted && !reset)) return;
    state.loading = true;
    loadingState.style.display = 'flex';

    if (reset) {
      state.offset = 0;
      state.exhausted = false;
      state.tracks = [];
      grid.innerHTML = '';
    }

    const params = new URLSearchParams({
      q: state.query,
      sort: state.sort,
      dir: state.dir,
      offset: String(state.offset),
      limit: String(state.limit),
    });

    try {
      const res = await fetch('api.php?' + params.toString());
      if (!res.ok) throw new Error('Request failed: ' + res.status);
      const data = await res.json();

      state.total = data.total || 0;
      let incoming = data.files || [];

      if (state.favoritesOnly) {
        incoming = incoming.filter((t) => favorites.has(t.id));
      }

      state.tracks = state.tracks.concat(incoming);
      state.offset += (data.files || []).length;
      state.exhausted = (data.files || []).length < state.limit || state.offset >= state.total;

      renderTracks(incoming);
      updateEmptyState();

      // If favorites-only filtering left this page empty but more exist
      // upstream, keep paging until we find some or run out.
      if (state.favoritesOnly && incoming.length === 0 && !state.exhausted) {
        state.loading = false;
        loadingState.style.display = 'none';
        return fetchTracks();
      }
    } catch (e) {
      console.error('Failed to load library', e);
      if (reset) {
        emptyTitle.textContent = 'Could not load your library';
        emptyText.textContent = 'Check that the server is running and try refreshing.';
        emptyState.hidden = false;
      }
    } finally {
      state.loading = false;
      loadingState.style.display = 'none';
    }
  }

  function updateEmptyState() {
    if (state.tracks.length === 0) {
      if (state.favoritesOnly) {
        emptyTitle.textContent = 'No favorites yet';
        emptyText.textContent = 'Tap the heart on a track to add it here.';
      } else if (state.query) {
        emptyTitle.textContent = 'No matches';
        emptyText.textContent = 'Try a different search term.';
      } else {
        emptyTitle.textContent = 'No tracks yet';
        emptyText.innerHTML = 'Add audio files to the <code>music</code> folder to get started.';
      }
      emptyState.hidden = false;
    } else {
      emptyState.hidden = true;
    }
  }

  // ---------- Rendering ----------
  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function trackCardHTML(track) {
    const thumbSrc = track.hasThumbnail
      ? 'thumb.php?path=' + encodeURIComponent(track.path)
      : 'thumb.php?path=';
    const isFav = favorites.has(track.id);
    return `
      <div class="song-card" data-id="${track.id}" tabindex="0" role="button" aria-label="Play ${escapeAttr(track.name)}">
        <div class="song-thumb">
          <img src="${thumbSrc}" alt="" loading="lazy" decoding="async">
          <div class="song-card-top-actions${isFav ? ' fav-active' : ''}">
            <button class="icon-btn fav-btn${isFav ? ' fav-active' : ''}" title="${isFav ? 'Remove from favorites' : 'Add to favorites'}" aria-label="Favorite" data-action="fav">
              <svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 21s-7-4.35-9.5-8.5C.5 8.5 2.5 5 6 5c2 0 3.5 1 6 3.5C14.5 6 16 5 18 5c3.5 0 5.5 3.5 3.5 7.5C19 16.65 12 21 12 21z" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
            </button>
            <button class="icon-btn" title="Play next" aria-label="Play next" data-action="play-next">
              <svg viewBox="0 0 24 24" width="14" height="14"><path d="M5 4l9 6-9 6V4z" fill="currentColor"/><rect x="16" y="5" width="2.5" height="12" fill="currentColor"/></svg>
            </button>
            <button class="icon-btn" title="Share" aria-label="Share" data-action="share">
              <svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 15V3m0 0L8 7m4-4l4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button class="icon-btn" title="Add to queue" aria-label="Add to queue" data-action="add-queue">
              <svg viewBox="0 0 24 24" width="14" height="14"><path d="M3 6h11M3 12h11M3 18h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 9v8M14 13h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            </button>
          </div>
          <div class="play-overlay">
            <button class="play-btn" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 4l13 8-13 8V4z" fill="currentColor"/></svg>
            </button>
          </div>
        </div>
        <div class="song-info">
          <div class="song-name" title="${escapeAttr(track.name)}">${escapeHtml(track.name)}</div>
          <div class="song-artist" title="${escapeAttr(track.artist)}">${escapeHtml(track.artist)}</div>
          <div class="song-meta-row">
            <span class="song-duration">${formatTime(track.duration)}</span>
            <span class="song-actions">
              <a class="icon-btn" href="download.php?path=${encodeURIComponent(track.path)}" title="Download" onclick="event.stopPropagation()">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </a>
            </span>
          </div>
        </div>
      </div>
    `;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(str) { return escapeHtml(str); }

  function renderTracks(newTracks) {
    const frag = document.createDocumentFragment();
    const wrapper = document.createElement('div');

    newTracks.forEach((track) => {
      wrapper.innerHTML = trackCardHTML(track);
      const card = wrapper.firstElementChild;

      card.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
          e.stopPropagation();
          handleCardAction(actionBtn.dataset.action, track);
          return;
        }
        if (e.target.closest('a')) return;
        playTrackById(track.id);
      });

      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          playTrackById(track.id);
        }
      });

      frag.appendChild(card);
    });

    grid.appendChild(frag);
    markPlayingCard();
  }

  function handleCardAction(action, track) {
    if (action === 'fav') {
      toggleFavorite(track.id, track);
    } else if (action === 'play-next') {
      insertIntoQueueNext(track);
    } else if (action === 'add-queue') {
      appendToQueue(track);
    } else if (action === 'share') {
      openShare(track, { allowStartAt: false });
    }
  }

  function markPlayingCard() {
    document.querySelectorAll('.song-card.playing').forEach((el) => el.classList.remove('playing'));
    const current = state.queue[state.queueIndex];
    if (!current) return;
    const el = grid.querySelector(`.song-card[data-id="${current.id}"]`);
    if (el) el.classList.add('playing');
  }

  // ---------- Favorites ----------
  function toggleFavorite(id, track) {
    if (favorites.has(id)) {
      favorites.delete(id);
    } else {
      favorites.add(id);
    }
    saveFavorites();

    const card = grid.querySelector(`.song-card[data-id="${id}"]`);
    if (card) {
      const isFav = favorites.has(id);
      const wrap = card.querySelector('.song-card-top-actions');
      const btn = card.querySelector('[data-action="fav"]');
      const path = btn.querySelector('path');
      wrap.classList.toggle('fav-active', isFav);
      btn.classList.toggle('fav-active', isFav);
      btn.title = isFav ? 'Remove from favorites' : 'Add to favorites';
      path.setAttribute('fill', isFav ? 'currentColor' : 'none');
    }

    if (track && state.queue[state.queueIndex] && state.queue[state.queueIndex].id === id) {
      updateNowFavButton();
    }

    if (state.favoritesOnly && !favorites.has(id)) {
      // Removed while filtering to favorites-only: drop it from the visible list.
      state.tracks = state.tracks.filter((t) => t.id !== id);
      if (card) card.remove();
      updateEmptyState();
    }
  }

  function updateNowFavButton() {
    const current = state.queue[state.queueIndex];
    if (!current) {
      nowFavBtn.hidden = true;
      return;
    }
    nowFavBtn.hidden = false;
    const isFav = favorites.has(current.id);
    nowFavBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    nowFavIcon.querySelector('path').setAttribute('fill', isFav ? 'currentColor' : 'none');
    fsFavBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    fsFavIcon.querySelector('path').setAttribute('fill', isFav ? 'currentColor' : 'none');
  }

  function toggleCurrentFavorite() {
    const current = state.queue[state.queueIndex];
    if (current) toggleFavorite(current.id, current);
  }
  nowFavBtn.addEventListener('click', toggleCurrentFavorite);
  fsFavBtn.addEventListener('click', toggleCurrentFavorite);

  favFilterBtn.addEventListener('click', () => {
    state.favoritesOnly = !state.favoritesOnly;
    favFilterBtn.classList.toggle('active', state.favoritesOnly);
    fetchTracks({ reset: true });
  });

  // ---------- Infinite scroll ----------
  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) fetchTracks();
  }, { rootMargin: '600px' });
  observer.observe(sentinel);

  // ---------- Search (debounced) ----------
  let searchDebounce;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.query = searchInput.value.trim();
      fetchTracks({ reset: true });
    }, 250);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchInput) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  // ---------- Sort menu + direction ----------
  sortBtn.addEventListener('click', () => {
    sortMenu.hidden = !sortMenu.hidden;
  });
  document.addEventListener('click', (e) => {
    if (!sortMenu.hidden && !sortMenu.contains(e.target) && e.target !== sortBtn) {
      sortMenu.hidden = true;
    }
  });
  sortMenu.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sort = btn.dataset.sort;
      sortLabel.textContent = SORT_LABELS[state.sort];
      sortMenu.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      sortMenu.hidden = true;
      savePrefs();
      fetchTracks({ reset: true });
    });
  });

  function updateDirLabel() {
    if (state.sort === 'recent') {
      dirLabel.textContent = state.dir === 'asc' ? 'Oldest' : 'Newest';
    } else if (state.sort === 'duration') {
      dirLabel.textContent = state.dir === 'asc' ? 'Short–Long' : 'Long–Short';
    } else {
      dirLabel.textContent = state.dir === 'asc' ? 'A–Z' : 'Z–A';
    }
  }

  dirBtn.addEventListener('click', () => {
    state.dir = state.dir === 'asc' ? 'desc' : 'asc';
    updateDirLabel();
    savePrefs();
    fetchTracks({ reset: true });
  });

  // ---------- View toggle ----------
  viewToggle.addEventListener('click', () => {
    const next = grid.dataset.view === 'grid' ? 'list' : 'grid';
    grid.dataset.view = next;
    try { localStorage.setItem('reel:view', next); } catch (e) {}
  });

  // ---------- Queue / playback ----------
  // The queue is built from whatever's currently loaded in state.tracks at
  // play time, so playing any visible card queues the rest of the visible
  // (filtered/sorted) library after it. From there, the queue is fully
  // editable: reorder by drag, remove items, insert "play next" / "add to
  // queue" from any card without disturbing what's already lined up.
  function buildQueueFrom(startId) {
    const base = state.tracks;
    const startIdx = base.findIndex((t) => t.id === startId);
    if (startIdx === -1) return;

    if (state.shuffle) {
      const rest = base.filter((_, i) => i !== startIdx);
      shuffleArray(rest);
      state.queue = [base[startIdx], ...rest];
      state.queueIndex = 0;
    } else {
      state.queue = base.slice();
      state.queueIndex = startIdx;
    }
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  function insertIntoQueueNext(track) {
    if (state.queue.length === 0) {
      playTrackById(track.id);
      return;
    }
    state.queue.splice(state.queueIndex + 1, 0, { ...track, _adhoc: true });
    renderQueuePanel();
    updateQueueInfo();
  }

  function appendToQueue(track) {
    if (state.queue.length === 0) {
      playTrackById(track.id);
      return;
    }
    state.queue.push({ ...track, _adhoc: true });
    renderQueuePanel();
    updateQueueInfo();
  }

  function playTrackById(id) {
    buildQueueFrom(id);
    playCurrentQueueIndex();
  }

  function thumbUrl(track) {
    return track.hasThumbnail ? 'thumb.php?path=' + encodeURIComponent(track.path) : 'thumb.php?path=';
  }

  // autoplay:false loads the track paused (used for shared links, where
  // browsers block autoplay anyway and surprise audio would be rude).
  // startAt seeks once the metadata is in.
  let pendingSeek = 0;
  function playCurrentQueueIndex({ autoplay = true, startAt = 0 } = {}) {
    const track = state.queue[state.queueIndex];
    if (!track) return;

    pendingSeek = startAt > 0 ? startAt : 0;
    audio.src = 'stream.php?path=' + encodeURIComponent(track.path);
    if (autoplay) audio.play().catch(() => { /* autoplay restrictions etc. */ });

    player.classList.add('active');
    nowTitle.textContent = track.name;
    nowArtist.textContent = track.artist;
    nowThumbImg.src = thumbUrl(track);
    shareBtn.hidden = false;

    // Reset progress UI immediately (timeupdate won't fire while paused).
    setProgressUI(0, 0);
    durationEl.textContent = fsDuration.textContent = formatTime(track.duration);
    scrubBuffer.style.width = fsScrubBuffer.style.width = '0%';

    // Full screen view
    fsTitle.textContent = track.name;
    fsArtist.textContent = track.artist;
    fsAlbum.textContent = track.album || '';
    fsArt.src = nowThumbImg.src;
    fsBg.style.backgroundImage = track.hasThumbnail ? `url("${nowThumbImg.src}")` : 'none';
    fsDownloadBtn.href = 'download.php?path=' + encodeURIComponent(track.path);

    document.title = `${track.name} — ${track.artist} · Reel`;

    markPlayingCard();
    renderQueuePanel();
    updateQueueInfo();
    updateNowFavButton();

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.name,
        artist: track.artist,
        album: track.album || '',
        artwork: track.hasThumbnail ? [{ src: new URL(nowThumbImg.getAttribute('src'), location.href).href, sizes: '512x512' }] : [],
      });
      navigator.mediaSession.setActionHandler('play', () => audio.play());
      navigator.mediaSession.setActionHandler('pause', () => audio.pause());
      navigator.mediaSession.setActionHandler('previoustrack', playPrev);
      navigator.mediaSession.setActionHandler('nexttrack', playNext);
      try {
        navigator.mediaSession.setActionHandler('seekto', (d) => {
          if (typeof d.seekTime === 'number') audio.currentTime = d.seekTime;
        });
      } catch (e) { /* not supported */ }
    }
  }

  function playNext() {
    if (state.queue.length === 0) return;

    if (state.repeat === 'one') {
      playCurrentQueueIndex();
      return;
    }

    if (state.queueIndex < state.queue.length - 1) {
      state.queueIndex++;
    } else if (state.repeat === 'all') {
      state.queueIndex = 0;
    } else {
      return; // end of queue, not repeating
    }
    playCurrentQueueIndex();
  }

  function playPrev() {
    if (state.queue.length === 0) return;

    // Standard player convention: if we're more than 3s into the track,
    // "previous" restarts it instead of jumping back a track.
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    if (state.queueIndex > 0) {
      state.queueIndex--;
    } else if (state.repeat === 'all') {
      state.queueIndex = state.queue.length - 1;
    } else {
      audio.currentTime = 0;
      return;
    }
    playCurrentQueueIndex();
  }

  function togglePlayPause() {
    if (!audio.src) {
      if (state.tracks.length) playTrackById(state.tracks[0].id);
      return;
    }
    if (audio.paused) audio.play(); else audio.pause();
  }

  const ICON_PLAY = '<path d="M7 4l13 8-13 8V4z" fill="currentColor"/>';
  const ICON_PAUSE = '<path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" fill="currentColor"/>';
  function setPlayingUI(playing) {
    playIcon.innerHTML = fsPlayIcon.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    playPauseBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    fsPlayBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    fs.classList.toggle('paused', !playing);
  }
  audio.addEventListener('play', () => setPlayingUI(true));
  audio.addEventListener('pause', () => setPlayingUI(false));
  audio.addEventListener('ended', playNext);

  audio.addEventListener('loadedmetadata', () => {
    durationEl.textContent = fsDuration.textContent = formatTime(audio.duration);
    if (pendingSeek > 0 && isFinite(audio.duration)) {
      audio.currentTime = Math.min(pendingSeek, Math.max(0, audio.duration - 1));
    }
    pendingSeek = 0;
  });

  // Shared by the bar scrubber and the full screen scrubber. While one is
  // being dragged, playback updates must not fight the thumb.
  let scrubbing = false;
  function setProgressUI(current, duration) {
    const pct = duration > 0 ? Math.min(100, current / duration * 100) : 0;
    scrubFill.style.width = fsScrubFill.style.width = pct + '%';
    currentTimeEl.textContent = fsCurrent.textContent = formatTime(current);
    fsScrub.setAttribute('aria-valuenow', String(Math.round(pct)));
    fsScrub.setAttribute('aria-valuetext', `${formatTime(current)} of ${formatTime(duration)}`);
  }

  audio.addEventListener('timeupdate', () => {
    if (!scrubbing) setProgressUI(audio.currentTime, audio.duration || 0);
  });

  audio.addEventListener('progress', () => {
    if (audio.buffered.length && audio.duration) {
      const end = audio.buffered.end(audio.buffered.length - 1);
      scrubBuffer.style.width = fsScrubBuffer.style.width = (end / audio.duration * 100) + '%';
    }
  });

  audio.addEventListener('error', () => {
    // Stream failed (file moved/deleted mid-session, etc.) — skip ahead
    // rather than leaving the player stuck.
    if (state.queue.length > 1) playNext();
  });

  playPauseBtn.addEventListener('click', togglePlayPause);
  nextBtn.addEventListener('click', playNext);
  prevBtn.addEventListener('click', playPrev);
  fsPlayBtn.addEventListener('click', togglePlayPause);
  fsNextBtn.addEventListener('click', playNext);
  fsPrevBtn.addEventListener('click', playPrev);

  // Press/drag/release seeking (mouse, touch and pen). The seek is applied
  // on release so a drag doesn't fire a stream of range requests.
  function attachSeek(el) {
    const fractionAt = (e) => {
      const rect = el.getBoundingClientRect();
      return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    };
    el.addEventListener('pointerdown', (e) => {
      if (!audio.duration || e.button > 0) return;
      scrubbing = true;
      el.classList.add('dragging');
      el.setPointerCapture(e.pointerId);
      setProgressUI(fractionAt(e) * audio.duration, audio.duration);
    });
    el.addEventListener('pointermove', (e) => {
      if (!scrubbing || !el.hasPointerCapture(e.pointerId)) return;
      setProgressUI(fractionAt(e) * audio.duration, audio.duration);
    });
    const finish = (e, apply) => {
      if (!scrubbing || !el.hasPointerCapture(e.pointerId)) return;
      scrubbing = false;
      el.classList.remove('dragging');
      el.releasePointerCapture(e.pointerId);
      if (apply) audio.currentTime = fractionAt(e) * audio.duration;
      setProgressUI(apply ? fractionAt(e) * audio.duration : audio.currentTime, audio.duration);
    };
    el.addEventListener('pointerup', (e) => finish(e, true));
    el.addEventListener('pointercancel', (e) => finish(e, false));
  }
  attachSeek(scrubBar);
  attachSeek(fsScrub);

  // Slider keys for the full screen scrubber (global arrow keys are
  // prev/next, so only act when the slider itself has focus).
  fsScrub.addEventListener('keydown', (e) => {
    if (!audio.duration) return;
    const step = e.shiftKey ? 30 : 5;
    if (e.key === 'ArrowRight') audio.currentTime = Math.min(audio.duration, audio.currentTime + step);
    else if (e.key === 'ArrowLeft') audio.currentTime = Math.max(0, audio.currentTime - step);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });

  // ---------- Volume ----------
  function setVolume(v) {
    v = Math.max(0, Math.min(1, v));
    audio.volume = v;
    updateVolumeUI();
    savePrefs();
  }

  function updateVolumeUI() {
    volumeFill.style.width = fsVolumeFill.style.width = (audio.volume * 100) + '%';
    let icon;
    if (audio.volume === 0) {
      icon = '<path d="M5 9v6h4l5 5V4L9 9H5z" fill="currentColor"/><line x1="16" y1="9" x2="21" y2="15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><line x1="21" y1="9" x2="16" y2="15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
    } else if (audio.volume < 0.5) {
      icon = '<path d="M5 9v6h4l5 5V4L9 9H5z" fill="currentColor"/>';
    } else {
      icon = '<path d="M5 9v6h4l5 5V4L9 9H5z" fill="currentColor"/><path d="M16 8a5 5 0 010 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
    }
    volIconSvg.innerHTML = fsVolIconSvg.innerHTML = icon;
  }

  let lastVolume = 0.7;
  function attachVolumeDrag(el) {
    const apply = (e) => {
      const rect = el.getBoundingClientRect();
      setVolume((e.clientX - rect.left) / rect.width);
    };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); apply(e); });
    el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) apply(e); });
  }
  attachVolumeDrag(volumeSlider);
  attachVolumeDrag(fsVolumeSlider);
  function toggleMute() {
    if (audio.volume > 0) { lastVolume = audio.volume; setVolume(0); }
    else { setVolume(lastVolume || 0.7); }
  }
  volumeIcon.addEventListener('click', toggleMute);
  fsVolumeIcon.addEventListener('click', toggleMute);

  // ---------- Shuffle / repeat (player bar) ----------
  function setShuffle(on) {
    state.shuffle = on;
    [shuffleBtn, fsShuffleBtn].forEach((b) => {
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    savePrefs();
  }

  function cycleRepeat() {
    const order = ['off', 'all', 'one'];
    const next = order[(order.indexOf(state.repeat) + 1) % order.length];
    setRepeat(next);
  }

  function setRepeat(mode) {
    state.repeat = mode;
    const title = mode === 'off' ? 'Repeat off (R)' : mode === 'all' ? 'Repeat all (R)' : 'Repeat one (R)';
    [[repeatBtn, repeatOneDot], [fsRepeatBtn, fsRepeatOneDot]].forEach(([btn, dot]) => {
      btn.dataset.mode = mode;
      btn.classList.toggle('active', mode !== 'off');
      btn.setAttribute('aria-pressed', mode !== 'off' ? 'true' : 'false');
      btn.title = title;
      dot.hidden = mode !== 'one';
    });
    savePrefs();
  }

  shuffleBtn.addEventListener('click', () => setShuffle(!state.shuffle));
  fsShuffleBtn.addEventListener('click', () => setShuffle(!state.shuffle));
  repeatBtn.addEventListener('click', cycleRepeat);
  fsRepeatBtn.addEventListener('click', cycleRepeat);

  // ---------- Queue panel (editable) ----------
  let dragFromIndex = null;

  function renderQueuePanel() {
    queueList.innerHTML = '';

    if (state.queue.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'queue-empty';
      empty.textContent = 'Queue is empty. Play a track to get started.';
      queueList.appendChild(empty);
      return;
    }

    state.queue.forEach((track, i) => {
      const item = document.createElement('div');
      item.className = 'queue-item' + (i === state.queueIndex ? ' playing' : '');
      item.draggable = true;
      item.dataset.index = String(i);
      item.innerHTML = `
        <span class="q-handle" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="12" height="12"><circle cx="8" cy="6" r="1.4" fill="currentColor"/><circle cx="16" cy="6" r="1.4" fill="currentColor"/><circle cx="8" cy="12" r="1.4" fill="currentColor"/><circle cx="16" cy="12" r="1.4" fill="currentColor"/><circle cx="8" cy="18" r="1.4" fill="currentColor"/><circle cx="16" cy="18" r="1.4" fill="currentColor"/></svg>
        </span>
        <span class="q-idx">${i + 1}</span>
        <span class="q-meta">
          <div class="q-name">${escapeHtml(track.name)}</div>
          <div class="q-artist">${escapeHtml(track.artist)}</div>
        </span>
        <button class="q-remove" title="Remove from queue" aria-label="Remove from queue">
          <svg viewBox="0 0 24 24" width="13" height="13"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      `;

      item.querySelector('.q-meta').addEventListener('click', () => {
        state.queueIndex = i;
        playCurrentQueueIndex();
      });

      item.querySelector('.q-remove').addEventListener('click', (e) => {
        e.stopPropagation();
        removeFromQueue(i);
      });

      item.addEventListener('dragstart', (e) => {
        dragFromIndex = i;
        item.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('dragging');
        queueList.querySelectorAll('.queue-item').forEach((el) => el.classList.remove('drag-over'));
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        item.classList.add('drag-over');
      });
      item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        item.classList.remove('drag-over');
        if (dragFromIndex === null || dragFromIndex === i) return;
        reorderQueue(dragFromIndex, i);
        dragFromIndex = null;
      });

      queueList.appendChild(item);
    });
  }

  function reorderQueue(fromIndex, toIndex) {
    const [moved] = state.queue.splice(fromIndex, 1);
    state.queue.splice(toIndex, 0, moved);

    // Keep queueIndex pointing at the same track that's actually playing.
    if (state.queueIndex === fromIndex) {
      state.queueIndex = toIndex;
    } else if (fromIndex < state.queueIndex && toIndex >= state.queueIndex) {
      state.queueIndex--;
    } else if (fromIndex > state.queueIndex && toIndex <= state.queueIndex) {
      state.queueIndex++;
    }

    renderQueuePanel();
    updateQueueInfo();
  }

  function removeFromQueue(index) {
    if (index === state.queueIndex) {
      // Removing the currently playing track: advance to the next one
      // (or stop cleanly if it was the last).
      state.queue.splice(index, 1);
      if (state.queue.length === 0) {
        state.queueIndex = -1;
        audio.pause();
        audio.removeAttribute('src');
        player.classList.remove('active');
        nowTitle.textContent = 'Nothing playing';
        nowArtist.textContent = 'Pick a track to start';
        nowFavBtn.hidden = true;
        shareBtn.hidden = true;
        closeFullscreen();
        setProgressUI(0, 0);
        document.title = 'Reel — Music Player';
        markPlayingCard();
      } else {
        if (state.queueIndex >= state.queue.length) state.queueIndex = 0;
        playCurrentQueueIndex();
      }
    } else {
      state.queue.splice(index, 1);
      if (index < state.queueIndex) state.queueIndex--;
    }
    renderQueuePanel();
    updateQueueInfo();
  }

  clearQueueBtn.addEventListener('click', () => {
    if (state.queueIndex === -1) {
      state.queue = [];
    } else {
      // Keep the currently playing track, drop everything else.
      state.queue = [state.queue[state.queueIndex]];
      state.queueIndex = 0;
    }
    renderQueuePanel();
    updateQueueInfo();
  });

  shuffleQueueBtn.addEventListener('click', () => {
    if (state.queue.length <= state.queueIndex + 1) return;
    const head = state.queue.slice(0, state.queueIndex + 1);
    const rest = state.queue.slice(state.queueIndex + 1);
    shuffleArray(rest);
    state.queue = head.concat(rest);
    renderQueuePanel();
    updateQueueInfo();
  });

  function updateQueueInfo() {
    if (state.queue.length === 0) {
      queueInfo.textContent = state.total ? `${state.total} tracks` : '';
      return;
    }
    queueInfo.textContent = `Track ${state.queueIndex + 1} of ${state.queue.length}`;
  }

  function toggleQueuePanel() {
    queuePanel.hidden = !queuePanel.hidden;
  }
  queueBtn.addEventListener('click', toggleQueuePanel);
  fsQueueBtn.addEventListener('click', toggleQueuePanel);
  closeQueueBtn.addEventListener('click', () => { queuePanel.hidden = true; });

  // ---------- Toast ----------
  let toastTimer;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  // ---------- Full screen player ----------
  // Opening pushes a history entry so the phone's back gesture/button (and
  // the browser Back button) closes the player instead of leaving the app.
  let fsOpen = false;
  let fsReturnFocus = null;
  const fsInertTargets = [document.querySelector('.topbar'), document.querySelector('.container')];

  function openFullscreen() {
    if (fsOpen || state.queueIndex === -1) return;
    fsOpen = true;
    fsReturnFocus = document.activeElement;
    fs.hidden = false;
    // next frame so the transition runs from the hidden state
    requestAnimationFrame(() => fs.classList.add('open'));
    document.body.classList.add('fs-open');
    fsInertTargets.forEach((el) => el && el.setAttribute('inert', ''));
    player.setAttribute('inert', '');
    try { history.pushState({ reelFs: true }, ''); } catch (e) {}
    if (!window.matchMedia('(pointer: coarse)').matches) setTimeout(() => fsCloseBtn.focus({ preventScroll: true }), 50);
  }

  function closeFullscreen({ fromPop = false } = {}) {
    if (!fsOpen) return;
    fsOpen = false;
    fs.classList.remove('open');
    document.body.classList.remove('fs-open');
    fsInertTargets.forEach((el) => el && el.removeAttribute('inert'));
    player.removeAttribute('inert');
    setTimeout(() => { if (!fsOpen) fs.hidden = true; }, 300);
    if (!fromPop && history.state && history.state.reelFs) history.back();
    if (fsReturnFocus && document.contains(fsReturnFocus)) fsReturnFocus.focus({ preventScroll: true });
    fsReturnFocus = null;
  }

  window.addEventListener('popstate', () => { if (fsOpen) closeFullscreen({ fromPop: true }); });

  nowOpen.addEventListener('click', openFullscreen);
  nowOpen.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); openFullscreen(); }
  });
  fsOpenBtn.addEventListener('click', openFullscreen);
  fsCloseBtn.addEventListener('click', () => closeFullscreen());

  // ---------- Sharing ----------
  // A shared link is just this page with ?t=<track id> (and optionally
  // &at=<seconds>). The id is a hash of the file's relative path, so the
  // link never reveals where the file lives on the server.
  let shareTrack = null;
  let shareOpener = null;

  function buildShareUrl(track, startAt) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('t', track.id);
    if (startAt > 0) url.searchParams.set('at', String(Math.floor(startAt)));
    return url.toString();
  }

  function refreshShareUrl() {
    if (!shareTrack) return;
    const at = shareAtCheck.checked && !shareAtLabel.hidden ? audio.currentTime : 0;
    shareUrl.value = buildShareUrl(shareTrack, at);
  }

  function openShare(track, { allowStartAt = true } = {}) {
    shareTrack = track;
    shareOpener = document.activeElement;
    shareTrackTitle.textContent = track.name;
    shareTrackArtist.textContent = track.artist;
    shareThumb.src = thumbUrl(track);

    // "Start at" only makes sense for the track that's actually playing.
    const current = state.queue[state.queueIndex];
    const isCurrent = allowStartAt && current && current.id === track.id && audio.currentTime >= 5;
    shareAtLabel.hidden = !isCurrent;
    shareAtCheck.checked = false;
    shareAtTime.textContent = formatTime(audio.currentTime);

    shareNativeBtn.hidden = typeof navigator.share !== 'function';
    refreshShareUrl();
    shareModal.hidden = false;
    shareUrl.focus();
    shareUrl.select();
  }

  function closeShare() {
    if (shareModal.hidden) return;
    shareModal.hidden = true;
    shareTrack = null;
    if (shareOpener && document.contains(shareOpener)) shareOpener.focus({ preventScroll: true });
    shareOpener = null;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through to the legacy path */ }
    // Plain-HTTP (LAN) fallback.
    shareUrl.focus();
    shareUrl.select();
    try { return document.execCommand('copy'); } catch (e) { return false; }
  }

  shareCopyBtn.addEventListener('click', async () => {
    const ok = await copyText(shareUrl.value);
    showToast(ok ? 'Link copied' : 'Press Ctrl+C to copy the link');
    if (ok) closeShare();
  });
  shareUrl.addEventListener('focus', () => shareUrl.select());
  shareAtCheck.addEventListener('change', refreshShareUrl);
  shareNativeBtn.addEventListener('click', async () => {
    if (!shareTrack) return;
    try {
      await navigator.share({ title: shareTrack.name, text: `${shareTrack.name} — ${shareTrack.artist}`, url: shareUrl.value });
      closeShare();
    } catch (e) { /* user dismissed the sheet */ }
  });
  shareCloseBtn.addEventListener('click', closeShare);
  shareModal.addEventListener('click', (e) => { if (e.target === shareModal) closeShare(); });

  shareBtn.addEventListener('click', () => {
    const current = state.queue[state.queueIndex];
    if (current) openShare(current);
  });
  fsShareBtn.addEventListener('click', () => {
    const current = state.queue[state.queueIndex];
    if (current) openShare(current);
  });

  async function loadSharedTrack(id, startAt) {
    try {
      const res = await fetch('api.php?id=' + encodeURIComponent(id));
      const data = res.ok ? await res.json() : null;
      const track = data && data.files && data.files[0];
      if (!track) throw new Error('not found');
      state.queue = [track];
      state.queueIndex = 0;
      playCurrentQueueIndex({ autoplay: false, startAt });
      openFullscreen();
      return track;
    } catch (e) {
      showToast("That shared track isn't available");
      return null;
    }
  }

  // ---------- Keyboard shortcuts ----------
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
      if (e.key === 'Escape') e.target.blur();
      return;
    }

    if (!shareModal.hidden) {
      if (e.key === 'Escape') closeShare();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    switch (e.key) {
      case ' ':
        e.preventDefault();
        togglePlayPause();
        break;
      case 'ArrowRight':
        if (e.shiftKey) audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10);
        else playNext();
        break;
      case 'ArrowLeft':
        if (e.shiftKey) audio.currentTime = Math.max(0, audio.currentTime - 10);
        else playPrev();
        break;
      case 'ArrowUp':
        e.preventDefault();
        setVolume(audio.volume + 0.1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        setVolume(audio.volume - 0.1);
        break;
      case 'm': case 'M':
        volumeIcon.click();
        break;
      case 's': case 'S':
        setShuffle(!state.shuffle);
        break;
      case 'r': case 'R':
        cycleRepeat();
        break;
      case 'f': case 'F':
        toggleCurrentFavorite();
        break;
      case 'e': case 'E':
        if (fsOpen) closeFullscreen(); else openFullscreen();
        break;
      case 'q': case 'Q':
        toggleQueuePanel();
        break;
      case '?':
        shortcutsHint.classList.toggle('show');
        break;
      case 'Escape':
        if (!shareModal.hidden) closeShare();
        else if (!queuePanel.hidden) queuePanel.hidden = true;
        else if (fsOpen) closeFullscreen();
        shortcutsHint.classList.remove('show');
        break;
    }
  });

  // ---------- PWA: install prompt ----------
  // Chromium browsers fire this instead of showing their own install UI
  // immediately, so we can offer a button in our own UI and only trigger
  // the native prompt when the person actually asks for it.
  let deferredInstallPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn.hidden = false;
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    installBtn.disabled = true;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } finally {
      deferredInstallPrompt = null;
      installBtn.hidden = true;
      installBtn.disabled = false;
    }
  });

  window.addEventListener('appinstalled', () => {
    installBtn.hidden = true;
    deferredInstallPrompt = null;
  });

  // Already running as an installed app (standalone display mode) — no
  // point offering to install something that's already installed.
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.navigator.standalone === true; // iOS Safari
  }
  if (isStandalone()) {
    installBtn.hidden = true;
  }

  // ---------- PWA: offline status ----------
  function updateOnlineStatus() {
    offlineBanner.hidden = navigator.onLine;
  }
  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);

  // ---------- Init ----------
  function init() {
    loadPrefs();

    setShuffle(state.shuffle);
    setRepeat(state.repeat);

    sortLabel.textContent = SORT_LABELS[state.sort] || 'Title';
    const activeSortBtn = sortMenu.querySelector(`[data-sort="${state.sort}"]`);
    if (activeSortBtn) activeSortBtn.classList.add('active');
    updateDirLabel();
    updateVolumeUI();
    renderQueuePanel();
    updateOnlineStatus();

    try {
      const savedView = localStorage.getItem('reel:view');
      if (savedView) grid.dataset.view = savedView;
    } catch (e) {}

    // Deep-link shortcuts from the manifest ("Search", "Favorites").
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'search') {
      requestAnimationFrame(() => searchInput.focus());
    } else if (params.get('action') === 'favorites') {
      state.favoritesOnly = true;
      favFilterBtn.classList.add('active');
    }

    // Shared link: ?t=<id>[&at=<seconds>]. Strip it right away so a reload
    // doesn't keep reopening the full screen player.
    const sharedId = params.get('t');
    const sharedAt = parseInt(params.get('at') || '0', 10) || 0;
    if (sharedId || params.has('at')) {
      params.delete('t');
      params.delete('at');
      const qs = params.toString();
      try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) {}
    }

    const listLoaded = fetchTracks({ reset: true });

    if (sharedId && /^[a-f0-9]{16}$/.test(sharedId)) {
      loadSharedTrack(sharedId, sharedAt).then(async (track) => {
        if (!track) return;
        // Queue the rest of the library behind the shared track, unless the
        // person has already started something else.
        await listLoaded;
        if (state.queue.length === 1 && state.queue[0].id === track.id) {
          state.queue = [state.queue[0], ...state.tracks.filter((t) => t.id !== track.id)];
          renderQueuePanel();
          updateQueueInfo();
        }
      });
    } else if (sharedId) {
      showToast("That shared link isn't valid");
    }
  }

  init();
})();

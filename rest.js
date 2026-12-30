/* ============================================================================
 *  rest.js —— 休息區的音樂播放器（rest.html）
 * ----------------------------------------------------------------------------
 *  功能同主頁 My Favorite Music 一樣（script.js 第 4 節），但獨立成一個檔：
 *  主頁的 script.js 會去找主頁才有的元素（banner、遊戲卡片…），不能直接用。
 *
 *  音樂資料全部來自 data.js → music：
 *    albums[].name / cover / tags / accent / tracks[]
 *  外觀沿用 style.css 的 .music / .track 樣式，同主頁完全一致。
 *
 *  額外細節（唔影響原本操作）：
 *    - 記住上次揀的專輯、曲目、音量（localStorage → ciallo:rest:v1）
 *    - 空白鍵播放／暫停；← → 換專輯（同主頁一樣）
 *    - 支援系統媒體控制（iPad 鎖屏／耳機線控）→ Media Session API
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.music) || null;
  const REST = (D && D.rest) || {};
  const STORE = 'ciallo:rest:v1';

  /* ── 小工具 ───────────────────────────────────────────────────────────── */
  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k === 'dataset') { for (const d in v) n.dataset[d] = v[d]; }
        else n.setAttribute(k, v);
      }
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  function musicAlbums() {
    return (CFG && CFG.albums) || [];
  }

  /** 秒數 → m:ss */
  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ── 記住上次狀態（專輯／曲目／音量）──────────────────────────────────── */
  function readStore() {
    try {
      const raw = localStorage.getItem(STORE);
      const o = raw ? JSON.parse(raw) : null;
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }

  function writeStore(o) {
    try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) { /* 私密模式忽略 */ }
  }

  /* ── 播放器狀態 ───────────────────────────────────────────────────────── */
  const music = {
    albumIndex: 0,    // 目前「顯示」第幾張專輯
    playingAlbum: -1, // 目前播放那首所屬的專輯
    trackIndex: -1,   // 目前第幾首（-1 = 還沒選歌）
    audio: null,      // 共用的 <audio>
    root: null,       // .music 根元素
    lyrics: null,     // LRC 歌詞面板（lyrics-panel.js）
    scrub: { active: false, ratio: 0 },  // 進度條拖曳狀態（active 時 timeupdate 唔准蓋過拖曳位置）
    busy: false       // 換專輯動畫進行中
  };

  const ICON_PLAY  = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';

  const saved = readStore();
  const initialVolume = (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1)
    ? saved.volume : 0.8;

  function saveState() {
    writeStore({
      album: music.albumIndex,
      track: (music.playingAlbum === music.albumIndex) ? music.trackIndex : -1,
      volume: music.audio ? music.audio.volume : initialVolume
    });
  }

  /* ── 建立播放器骨架（只做一次）────────────────────────────────────────── */
  function renderMusic() {
    const box = document.getElementById('music-content');
    if (!box) return;

    box.innerHTML = '';
    music.root = el('div', { class: 'music' });

    /* 上半：封面 + 左右切換 + 曲目 */
    const prev = el('button', { class: 'music__nav music__nav--prev', type: 'button', 'aria-label': '上一張專輯' });
    prev.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.5 4.5 8 12l7.5 7.5 1.4-1.4L10.8 12l6.1-6.1z"/></svg>';
    const next = el('button', { class: 'music__nav music__nav--next', type: 'button', 'aria-label': '下一張專輯' });
    next.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 4.5 16 12l-7.5 7.5-1.4-1.4L13.2 12 7.1 5.9z"/></svg>';

    const coverWrap = el('div', { class: 'music__cover-wrap' }, [
      /* ⚠ 唔好加 width／height HTML 屬性：會當成 height:512px presentational hint，
         令 aspect-ratio:1/1 失效、封面變成長方形（v25 教訓）。正方形由 CSS 控制。 */
      el('img', {
        class: 'music__cover', id: 'music-cover', alt: '',
        decoding: 'async', loading: 'eager', fetchpriority: 'high'
      }),
      el('div', { class: 'music__tags', id: 'music-tags' })
    ]);

    const stage = el('div', { class: 'music__stage' }, [
      el('div', { class: 'music__left' }, [prev, coverWrap, next]),
      el('div', { class: 'music__right' }, [
        el('h3', { class: 'music__album', id: 'music-album' }),
        el('p', { class: 'music__meta', id: 'music-meta' }),
        el('ol', { class: 'music__tracks', id: 'music-tracks' })
      ])
    ]);

    /* 下半：播放控制列（同主頁一樣的結構與 id）*/
    const playBtn = el('button', { class: 'music__play', id: 'music-play', type: 'button', 'aria-label': '播放／暫停' });
    playBtn.innerHTML = ICON_PLAY;

    const now = el('div', { class: 'music__now' }, [
      el('span', { class: 'music__now-title', id: 'music-now-title', text: '尚未播放' }),
      el('span', { class: 'music__now-album', id: 'music-now-album' })
    ]);

    const bar = el('div', {
      class: 'music__bar', id: 'music-bar', role: 'slider', tabindex: '0',
      'aria-label': '播放進度', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0'
    }, [
      el('div', { class: 'music__bar-fill', id: 'music-bar-fill' }),
      el('div', { class: 'music__bar-knob', id: 'music-bar-knob' })
    ]);

    const time = el('div', { class: 'music__time' }, [
      el('span', { id: 'music-cur', text: '0:00' }),
      el('span', { class: 'music__time-sep', text: '/' }),
      el('span', { id: 'music-dur', text: '0:00' })
    ]);

    const volRange = el('input', {
      class: 'music__vol-range', id: 'music-vol', type: 'range',
      min: '0', max: '1', step: '0.01', value: String(initialVolume), 'aria-label': '音量'
    });
    const vol = el('div', { class: 'music__vol' }, [
      el('span', {
        class: 'music__vol-icon',
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z"/></svg>'
      }),
      volRange
    ]);

    const player = el('div', { class: 'music__player' }, [playBtn, now, bar, time, vol]);

    const audio = el('audio', { id: 'music-audio', preload: 'metadata' });
    music.audio = audio;

    music.root.appendChild(stage);
    music.root.appendChild(player);

    /* LRC 歌詞面板（同主頁一致）*/
    if (window.MusicLyrics) {
      const lyricHost = el('div', { class: 'music__lyrics-host', id: 'music-lyrics' });
      music.root.appendChild(lyricHost);
      music.lyrics = window.MusicLyrics.mount({ container: lyricHost, audio: audio });
      music.lyrics.setTrack(null);
    }

    music.root.appendChild(audio);
    box.appendChild(music.root);

    prev.addEventListener('click', function () { stepAlbum(-1); });
    next.addEventListener('click', function () { stepAlbum(1); });
    playBtn.addEventListener('click', togglePlay);
    bindProgress(bar);
    bindVolume(volRange);
    bindAudio(audio, initialVolume);

    /* 還原上次揀的專輯（超出範圍就由第一張開始）*/
    const total = musicAlbums().length;
    let start = (typeof saved.album === 'number') ? saved.album : 0;
    start = ((start % total) + total) % total;
    showAlbum(start, 0);

    /* 還原上次嗰首歌（只載入、唔自動播；撳播放就由呢首開始）*/
    if (typeof saved.track === 'number' && saved.track >= 0) {
      const album = musicAlbums()[start];
      if (album && saved.track < (album.tracks || []).length) {
        loadTrack(saved.track, false);
      }
    }
  }

  /* ── 曲目列表 ─────────────────────────────────────────────────────────── */
  function trackRow(track, i) {
    const btn = el('button', { class: 'track__btn', type: 'button' }, [
      el('span', { class: 'track__lead' }, [
        el('span', { class: 'track__num', text: (i + 1 < 10 ? '0' : '') + (i + 1) }),
        el('span', { class: 'track__eq', html: '<i></i><i></i><i></i><i></i>' })
      ]),
      el('span', { class: 'track__title', text: track.title || '未命名' }),
      el('span', { class: 'track__hint', text: '播放' })
    ]);
    btn.addEventListener('click', function () { onTrackClick(i); });
    return el('li', { class: 'track' }, [btn]);
  }

  /* ── 換專輯（尾可以繞返去頭）────────────────────────────────────────── */
  function showAlbum(index, direction) {
    const albums = musicAlbums();
    if (!albums.length) return;
    const n = albums.length;
    const target = ((index % n) + n) % n;
    const album = albums[target];
    const first = music.albumIndex === target && music.trackIndex === -1 && !music.root.classList.contains('is-ready');

    music.albumIndex = target;
    const root = music.root;
    const delay = (direction === 0 || first) ? 0 : 160;

    if (root && delay) {
      root.classList.remove('is-out-left', 'is-out-right');
      root.classList.add(direction < 0 ? 'is-out-left' : 'is-out-right');
    }

    const apply = function () {
      /* 主題色跟著專輯換（播放器 + 休息區背景柔光）*/
      setAccent(album.accent || '#66c0f4');

      const cover = document.getElementById('music-cover');
      if (cover) { cover.src = album.cover || ''; cover.alt = (album.name || '') + ' 封面'; }

      const albumEl = document.getElementById('music-album');
      if (albumEl) albumEl.textContent = album.name || '';

      const tags = document.getElementById('music-tags');
      if (tags) {
        tags.innerHTML = '';
        (album.tags || []).forEach(function (t) {
          tags.appendChild(el('span', { class: 'music__tag', text: t }));
        });
      }

      const meta = document.getElementById('music-meta');
      const tracks = album.tracks || [];
      if (meta) {
        meta.textContent = '第 ' + (target + 1) + ' / ' + n + ' 張專輯 ・ ' + tracks.length + ' 首';
      }

      const list = document.getElementById('music-tracks');
      if (list) {
        list.innerHTML = '';
        tracks.forEach(function (t, i) { list.appendChild(trackRow(t, i)); });
      }

      if (root) {
        root.classList.remove('is-out-left', 'is-out-right');
        root.classList.add('is-in');
        setTimeout(function () { root.classList.remove('is-in'); }, 420);
        root.classList.add('is-ready');
      }
      updateTrackHighlight();
      updateMediaMetadata(album, null);
      saveState();
    };

    if (delay) setTimeout(apply, delay); else apply();
  }

  function stepAlbum(delta) {
    if (music.busy) return;
    music.busy = true;
    setTimeout(function () { music.busy = false; }, 260);
    showAlbum(music.albumIndex + delta, delta);
  }

  function setAccent(accent) {
    if (music.root) music.root.style.setProperty('--album-accent', accent);
    document.body.style.setProperty('--rest-accent', accent);
  }

  /* ── 選曲 / 播放 ──────────────────────────────────────────────────────── */
  function currentAlbum() {
    return musicAlbums()[music.albumIndex];
  }

  function loadedTrack() {
    const album = musicAlbums()[music.playingAlbum];
    if (!album || music.trackIndex < 0) return null;
    return (album.tracks || [])[music.trackIndex] || null;
  }

  function onTrackClick(i) {
    if (music.trackIndex === i && music.playingAlbum === music.albumIndex) { togglePlay(); return; }
    loadTrack(i, true);
  }

  /** 系統媒體控制（鎖屏／耳機）的上、下一首：同「播放中專輯」內循環 */
  function stepTrack(delta) {
    /* v25 修正：唔再用 currentAlbum()（顯示中專輯）——播住 A 專輯、
       畫面瀏覽緊 B 專輯時，按下一首／上一首應該留喺 A 專輯內循環。 */
    const base = (music.playingAlbum >= 0) ? music.playingAlbum : music.albumIndex;
    const album = musicAlbums()[base];
    const count = album ? (album.tracks || []).length : 0;
    if (!count) return;
    const cur = (music.playingAlbum >= 0 && music.trackIndex >= 0 && music.trackIndex < count) ? music.trackIndex : -1;
    let next = cur + delta;
    if (next < 0) next = count - 1;
    if (next >= count) next = 0;
    const autoplay = !!music.audio && !music.audio.paused;
    loadTrackFrom(base, next, autoplay);
  }

  /** 由指定專輯載入第 i 首（播放中專輯同顯示中專輯可以唔同） */
  function loadTrackFrom(albumIndex, i, autoplay) {
    const album = musicAlbums()[albumIndex];
    const track = album && (album.tracks || [])[i];
    const audio = music.audio;
    if (!track || !audio) return;

    music.trackIndex = i;
    music.playingAlbum = albumIndex;
    music.scrub.active = false;
    music.scrub.ratio = 0;
    audio.src = track.src;
    if (music.lyrics) music.lyrics.setTrack(track);

    const t = document.getElementById('music-now-title');
    const a = document.getElementById('music-now-album');
    if (t) t.textContent = track.title || '未命名';
    if (a) a.textContent = album.name || '';
    resetProgress();
    setPlayingUI(false);
    updateTrackHighlight();
    updateMediaMetadata(album, track);
    saveState();

    if (autoplay) {
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(function () { setPlayingUI(false); });
    }
  }

  /** 由「顯示中嘅專輯」載入第 i 首（撳曲目／切專輯後播放用） */
  function loadTrack(i, autoplay) {
    loadTrackFrom(music.albumIndex, i, autoplay);
  }

  function togglePlay() {
    const audio = music.audio;
    if (!audio) return;
    if (!audio.getAttribute('src')) {
      const album = currentAlbum();
      if (album && (album.tracks || []).length) loadTrack(0, true);
      return;
    }
    if (audio.paused) {
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } else {
      audio.pause();
    }
  }

  /** 一首播完自動接「播放中專輯」嘅下一首；到底就停
   *  v25 修正：之前用 currentAlbum()（顯示中專輯），播放中切去睇其他專輯，
   *  舊歌播完會跳去新專輯嘅第 N 首；而家固定跟 music.playingAlbum。 */
  function playNext() {
    const album = musicAlbums()[music.playingAlbum];
    if (!album) return;
    const count = (album.tracks || []).length;
    if (music.trackIndex + 1 < count) loadTrackFrom(music.playingAlbum, music.trackIndex + 1, true);
    else {
      music.trackIndex = -1;
      setPlayingUI(false);
      updateTrackHighlight();
      saveState();
    }
  }

  function setPlayingUI(playing) {
    const btn = document.getElementById('music-play');
    if (btn) { btn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY; btn.classList.toggle('is-playing', playing); }
    if (music.root) music.root.classList.toggle('is-playing', playing);
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch (e) { /* 忽略 */ }
    }
    updateDocTitle(playing);
  }

  function updateDocTitle(playing) {
    const base = (REST.title || '休息區') + ' — ciallo';
    const track = loadedTrack();
    document.title = (playing && track) ? ('♪ ' + (track.title || '未命名') + ' — ' + base) : base;
  }

  function updateTrackHighlight() {
    const audio = music.audio;
    const playing = !!audio && !audio.paused;
    const sameAlbum = music.playingAlbum === music.albumIndex;
    const rows = document.querySelectorAll('.music__tracks .track');
    for (let i = 0; i < rows.length; i++) {
      const current = sameAlbum && i === music.trackIndex;
      rows[i].classList.toggle('is-current', current);
      rows[i].classList.toggle('is-playing', current && playing);
    }
  }

  /* ── 進度／音量 ───────────────────────────────────────────────────────── */
  function resetProgress() {
    const fill = document.getElementById('music-bar-fill');
    const knob = document.getElementById('music-bar-knob');
    const bar = document.getElementById('music-bar');
    const cur = document.getElementById('music-cur');
    const dur = document.getElementById('music-dur');
    if (fill) fill.style.width = '0%';
    if (knob) knob.style.left = '0%';
    if (bar) bar.setAttribute('aria-valuenow', '0');
    if (cur) cur.textContent = '0:00';
    if (dur) dur.textContent = '0:00';
  }

  /** 畫進度條外觀（比例 0..1 + 當前秒數） */
  function paintProgress(ratio, curSec) {
    const pct = Math.max(0, Math.min(100, ratio * 100));
    const fill = document.getElementById('music-bar-fill');
    const knob = document.getElementById('music-bar-knob');
    const bar = document.getElementById('music-bar');
    const cur = document.getElementById('music-cur');
    if (fill) fill.style.width = pct + '%';
    if (knob) knob.style.left = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    if (cur) cur.textContent = fmtTime(Math.max(0, curSec || 0));
  }

  function updateProgress() {
    const audio = music.audio;
    if (!audio) return;
    const s = music.scrub;
    // 拖曳中：進度條由拖曳位置話事，唔好俾 timeupdate 回寫蓋返舊位置
    if (s && s.active) {
      const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      paintProgress(s.ratio, s.ratio * dur);
      return;
    }
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    paintProgress(audio.currentTime / audio.duration, audio.currentTime);
  }

  /**
   * 進度條：點擊、拖曳、觸控都能跳秒。
   * 用 Pointer Events + pointer capture，拖到條外都繼續跟住隻手；
   * 拖曳期間 updateProgress 唔會蓋過拖曳位置，放手先對準最後位置。
   * ⚠ 伺服器一定要支援 HTTP Range（206）；否則 audio.seekable 得 [0,0]，
   *   瀏覽器會將 currentTime 夾返 0，拖完就會彈返去開頭。
   */
  function bindProgress(bar) {
    if (!bar) return;
    const s = music.scrub;
    let dragging = false;
    let lastSeekAt = 0;

    function duration() {
      const audio = music.audio;
      if (!audio) return 0;
      return (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
    }

    function ratioAt(clientX) {
      const rect = bar.getBoundingClientRect();
      if (!rect.width) return 0;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    }

    function paint(clientX) {
      s.ratio = ratioAt(clientX);
      paintProgress(s.ratio, s.ratio * duration());
    }

    function seekToCurrent() {
      const audio = music.audio;
      const d = duration();
      if (!audio || d <= 0) return;
      try { audio.currentTime = s.ratio * d; } catch (e) { /* ignore */ }
    }

    bar.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (!music.audio) return;
      ev.preventDefault();
      dragging = true;
      s.active = true;
      bar.classList.add('is-scrubbing');
      try { bar.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      paint(ev.clientX);
      seekToCurrent();
      lastSeekAt = Date.now();
    });

    bar.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      ev.preventDefault();
      paint(ev.clientX);
      const now = Date.now();
      if (now - lastSeekAt >= 90) { lastSeekAt = now; seekToCurrent(); }
    });

    function stop(ev) {
      if (!dragging) return;
      dragging = false;
      s.active = false;
      bar.classList.remove('is-scrubbing');
      try {
        if (ev && ev.pointerId != null && bar.hasPointerCapture && bar.hasPointerCapture(ev.pointerId)) {
          bar.releasePointerCapture(ev.pointerId);
        }
      } catch (e) { /* ignore */ }
      seekToCurrent();
      updateProgress();
    }

    bar.addEventListener('pointerup', stop);
    bar.addEventListener('pointercancel', stop);
    bar.addEventListener('lostpointercapture', stop);
    bar.addEventListener('dragstart', function (ev) { ev.preventDefault(); });

    /* 焦點在進度條上時左右鍵快進／倒轉，不觸發換專輯 */
    bar.addEventListener('keydown', function (ev) {
      const audio = music.audio;
      if (!audio || !audio.duration) return;
      if (ev.key === 'ArrowRight') { audio.currentTime = Math.min(audio.duration, audio.currentTime + 5); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === 'ArrowLeft') { audio.currentTime = Math.max(0, audio.currentTime - 5); ev.preventDefault(); ev.stopPropagation(); }
    });
  }

  function bindVolume(range) {
    if (!range) return;
    range.addEventListener('input', function () {
      if (music.audio) music.audio.volume = parseFloat(range.value);
      saveState();
    });
  }

  function bindAudio(audio, initialVolume) {
    audio.volume = initialVolume;
    audio.addEventListener('play', function () { setPlayingUI(true); updateTrackHighlight(); });
    audio.addEventListener('pause', function () { setPlayingUI(false); updateTrackHighlight(); });
    audio.addEventListener('ended', function () {
      // 播完一首自動接下一首；到底就停（同主頁一樣）
      playNext();
    });
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', function () {
      const d = document.getElementById('music-dur');
      if (d) d.textContent = fmtTime(audio.duration);
      updateProgress();
    });
    audio.addEventListener('error', function () {
      const t = document.getElementById('music-now-title');
      if (t) t.textContent = '載入失敗，檔案可能不存在';
      setPlayingUI(false);
    });
  }

  /* ── Media Session（iPad 鎖屏／耳機線控）────────────────────────────── */
  function updateMediaMetadata(album, track) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    try {
      const artwork = [];
      if (album && album.cover) {
        try {
          artwork.push({ src: new URL(album.cover, location.href).href, sizes: '512x512', type: 'image/png' });
        } catch (e) { /* 忽略 */ }
      }
      navigator.mediaSession.metadata = new MediaMetadata({
        title: (track && track.title) || (album && album.name) || (REST.title || '休息區'),
        artist: (album && album.name) || (CFG && CFG.title) || 'My Favorite Music',
        album: (CFG && CFG.title) || 'My Favorite Music',
        artwork: artwork
      });
    } catch (e) { /* 忽略 */ }
  }

  function setHandler(ms, action, fn) {
    try { ms.setActionHandler(action, fn); } catch (e) { /* 瀏覽器唔支援呢個 action 就跳過 */ }
  }

  function seekBy(sec) {
    const a = music.audio;
    if (!a || !a.duration || !isFinite(a.duration)) return;
    a.currentTime = Math.max(0, Math.min(a.duration, a.currentTime + sec));
    updateProgress();
  }

  function initMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    setHandler(ms, 'play', togglePlay);
    setHandler(ms, 'pause', togglePlay);
    setHandler(ms, 'previoustrack', function () { stepTrack(-1); });
    setHandler(ms, 'nexttrack', function () { stepTrack(1); });
    setHandler(ms, 'seekbackward', function (d) { seekBy(-((d && d.seekOffset) || 10)); });
    setHandler(ms, 'seekforward', function (d) { seekBy(((d && d.seekOffset) || 10)); });
    setHandler(ms, 'seekto', function (d) {
      if (music.audio && d && typeof d.seekTime === 'number') {
        music.audio.currentTime = d.seekTime;
        updateProgress();
      }
    });
  }

  /* ── 鍵盤快捷鍵 ───────────────────────────────────────────────────────── */
  function initKeys() {
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;

      const tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.target && ev.target.isContentEditable) return;
      if (ev.target && (ev.target.id === 'music-bar' || ev.target.id === 'music-vol')) return;

      ev.preventDefault();
      stepAlbum(ev.key === 'ArrowRight' ? 1 : -1);
    });

    /* 空白鍵：播放／暫停（游標在輸入框、按鈕、連結、拉桿上就讓返俾佢哋）*/
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== ' ' && ev.code !== 'Space') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      const tag = (t && t.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') return;
      if (t && (t.isContentEditable || (t.getAttribute && t.getAttribute('role') === 'slider'))) return;
      ev.preventDefault();
      togglePlay();
    });
  }

  /* ── 啟動 ─────────────────────────────────────────────────────────────── */
  function markReady() {
    /* 解除 rest.html 嘅「未畫好先唔顯示」遮罩（避免 CLS） */
    document.documentElement.classList.remove('rest-pending');
  }

  function init() {
    const hint = document.getElementById('rest-hint');
    if (hint) hint.textContent = REST.hint || '';

    if (!D || !CFG || !musicAlbums().length) {
      const box = document.getElementById('music-content');
      if (box) box.appendChild(el('p', { class: 'reader__hint', text: 'data.js 裡沒有 music.albums。' }));
      markReady();
      return;
    }

    renderMusic();
    initMediaSession();
    initKeys();
    document.title = (REST.title || '休息區') + ' — ciallo';
    markReady();
  }

  /* v25：同一道理，rest.js 喺 </body> 前、播放器容器已經存在，直接 init，
     唔等 DOMContentLoaded → 首次繪製已經有播放器，CLS 由 0.56 降到 ~0。 */
  if (document.getElementById('music-content') || document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

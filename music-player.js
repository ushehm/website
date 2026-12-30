/* ============================================================================
 *  music-player.js — 音樂播放器（主頁 #sec-music 同休息區 rest.html 共用）
 * ----------------------------------------------------------------------------
 *  v28：主頁 script.js 第 4 節同 rest.js 以前各自有一份幾乎一樣嘅播放器，
 *  而家抽成呢個共用模組，之後改一次兩頁都生效。
 *
 *  用法：
 *    const player = window.MusicPlayer.create({
 *      cfg: SITE_DATA.music,             // 必要：{ albums:[...], title, subtitle }
 *      host: document.getElementById('music-content'),
 *      persistKey: 'ciallo:rest:v1',     // 有值＝記住專輯／曲目／進度／音量／循環模式
 *      restoreProgress: true,            // 由上次位置繼續（要配合 persistKey）
 *      coverLoading: 'lazy' | 'eager',
 *      coverFetchPriority: 'auto' | 'high',
 *      pageTitle: '休息區' | null,        // 有值＝更新 document.title（播放中加 ♪）
 *      bodyAccentVar: '--rest-accent',   // 有值＝把專輯主題色寫入 body CSS 變數
 *      sleepTimer: true,                 // 睡眠定時（休息區）
 *      spaceKey: true,                   // 空白鍵播放／暫停（休息區）
 *      onReady: function () {},          // 播放器骨架畫好（休息區解除 CLS 遮罩）
 *      onLyricsNeeded: function () {},   // 未 mount 歌詞而家要歌詞（主頁 lazy 載入）
 *      canArrow: function (ev) { return true; }  // 額外守門（主頁：彈窗／漫畫區唔換專輯）
 *    });
 *    player.mountLyrics();               // window.MusicLyrics 已載入時掛歌詞面板
 *
 *  功能：
 *    - 換專輯／曲目、進度條拖曳（Pointer Events）、音量、Media Session
 *    - 循環模式：off（播完停）／all（整張循環）／one（單曲循環）
 *    - 隨機播放（專輯內洗牌；一輪播完再依 loop 決定停或重新洗牌）
 *    - 睡眠定時（15／30／45／60／90 分鐘；到時音量淡出再暫停）
 *    - 記住上次播放進度（localStorage；主頁唔開 persistKey 就唔記）
 *    - 換專輯時預載左右相鄰專輯封面
 *    - 無障礙：播放鍵 aria-label 跟狀態、當前曲目 aria-current、
 *      進度條 aria-valuetext（已播／總長）、換專輯／換曲／定時 aria-live 播報
 *
 *  ⚠ 封面 <img> 唔好加 width／height HTML 屬性：HTML height 會蓋過 CSS
 *    aspect-ratio:1/1，令封面變成長方形（v25 教訓，v27 修好）。
 * ========================================================================== */
(function (global) {
  'use strict';

  const ICON_PLAY  = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  const ICON_SHUFFLE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>';
  const ICON_LOOP = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>';
  const ICON_MOON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.3 4.1a7.7 7.7 0 0 0 7.6 9.6 8 8 0 1 1-7.6-9.6z"/></svg>';
  const ICON_VOL = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z"/></svg>';

  const LOOP_LABEL = { off: '關', all: '整張循環', one: '單曲循環' };
  const SLEEP_MENU = [0, 15, 30, 45, 60, 90];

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

  /** 秒數 → m:ss */
  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function readStore(key) {
    try {
      const raw = localStorage.getItem(key);
      const o = raw ? JSON.parse(raw) : null;
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }

  function writeStore(key, o) {
    try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) { /* 私密模式忽略 */ }
  }

  function create(opts) {
    opts = opts || {};
    const CFG = opts.cfg || {};
    const HOST = (typeof opts.host === 'string') ? document.querySelector(opts.host) : opts.host;
    const PERSIST_KEY = opts.persistKey || null;
    const RESTORE_PROGRESS = !!opts.restoreProgress && !!PERSIST_KEY;
    const SLEEP = !!opts.sleepTimer;
    const PAGE_TITLE = opts.pageTitle || null;
    const BODY_ACCENT = opts.bodyAccentVar || null;

    function musicAlbums() {
      return (CFG && CFG.albums) || [];
    }

    if (!HOST || !musicAlbums().length) return null;

    /* ── 記住上次狀態（專輯／曲目／音量／進度／循環／隨機）────────────────── */
    const saved = PERSIST_KEY ? readStore(PERSIST_KEY) : {};

    function persist(patch) {
      if (!PERSIST_KEY) return;
      for (const k in patch) saved[k] = patch[k];
      writeStore(PERSIST_KEY, saved);
    }

    const initialVolume = (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1)
      ? saved.volume : 0.8;

    /* ── 播放器狀態 ───────────────────────────────────────────────────────── */
    const music = {
      albumIndex: 0,    // 目前「顯示」第幾張專輯
      playingAlbum: -1, // 目前播放那首所屬的專輯
      trackIndex: -1,   // 目前第幾首（-1 = 還沒選歌）
      audio: null,      // 共用的 <audio>
      root: null,       // .music 根元素
      lyrics: null,     // LRC 歌詞面板（lyrics-panel.js）
      scrub: { active: false, ratio: 0 },  // 進度條拖曳狀態
      busy: false,      // 換專輯動畫進行中
      loop: 'off',      // 循環模式：off / all / one
      shuffle: false,   // 隨機播放
      shuffleQueue: null, // { album, list:[...] } 隨機播放未播清單
      pendingSeek: 0,   // 載入 metadata 後要跳去嘅秒數（記住進度）
      sleep: { min: 0, endsAt: 0, timer: null, fadeTimer: null, fadePrev: null, fadeLeft: null }
    };
    if (PERSIST_KEY) {
      if (saved.loop === 'one' || saved.loop === 'all' || saved.loop === 'off') music.loop = saved.loop;
      if (saved.shuffle === true) music.shuffle = true;
    }

    let lastSavedAt = -1;        // 上次寫入進度嗰個秒數（每 5 秒寫一次就夠）
    const preloadedCovers = {};
    let booting = true;
    let liveEl = null;
    let shuffleBtn = null, loopBtn = null, loopBadge = null;
    let sleepBtn = null, sleepBadge = null, sleepMenu = null, sleepWrap = null;

    function announce(msg) {
      if (!liveEl) return;
      liveEl.textContent = '';
      liveEl.textContent = msg;
    }

    function saveState() {
      if (!PERSIST_KEY) return;
      persist({
        album: music.albumIndex,
        track: (music.playingAlbum === music.albumIndex) ? music.trackIndex : -1,
        volume: music.audio ? music.audio.volume : initialVolume,
        loop: music.loop,
        shuffle: music.shuffle
      });
    }

    function saveProgress() {
      if (!RESTORE_PROGRESS || !music.audio) return;
      const a = music.audio;
      if (music.playingAlbum < 0 || music.trackIndex < 0) return;
      if (!a.getAttribute('src')) return;
      const t = isFinite(a.currentTime) ? Math.max(0, a.currentTime) : 0;
      lastSavedAt = t;
      persist({
        timeAlbum: music.playingAlbum,
        timeTrack: music.trackIndex,
        time: Math.round(t * 10) / 10
      });
    }

    /* ── 建立播放器骨架（只做一次）────────────────────────────────────────── */
    function renderMusic() {
      HOST.innerHTML = '';
      music.root = el('div', { class: 'music' });

      /* 上半：封面 + 左右切換 + 曲目 */
      const prev = el('button', { class: 'music__nav music__nav--prev', type: 'button', 'aria-label': '上一張專輯' });
      prev.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.5 4.5 8 12l7.5 7.5 1.4-1.4L10.8 12l6.1-6.1z"/></svg>';
      const next = el('button', { class: 'music__nav music__nav--next', type: 'button', 'aria-label': '下一張專輯' });
      next.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 4.5 16 12l-7.5 7.5-1.4-1.4L13.2 12 7.1 5.9z"/></svg>';

      const coverImg = el('img', {
        class: 'music__cover', id: 'music-cover', alt: '',
        decoding: 'async',
        loading: opts.coverLoading || 'lazy'
      });
      if (opts.coverFetchPriority) coverImg.setAttribute('fetchpriority', opts.coverFetchPriority);
      const coverWrap = el('div', { class: 'music__cover-wrap' }, [
        coverImg,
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
      const playBtn = el('button', { class: 'music__play', id: 'music-play', type: 'button', 'aria-label': '播放', title: '播放' });
      playBtn.innerHTML = ICON_PLAY;

      const now = el('div', { class: 'music__now' }, [
        el('span', { class: 'music__now-title', id: 'music-now-title', text: '尚未播放' }),
        el('span', { class: 'music__now-album', id: 'music-now-album' })
      ]);

      const bar = el('div', {
        class: 'music__bar', id: 'music-bar', role: 'slider', tabindex: '0',
        'aria-label': '播放進度', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0',
        'aria-valuetext': '0:00 / 0:00'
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
        el('span', { class: 'music__vol-icon', html: ICON_VOL }),
        volRange
      ]);

      const modes = el('div', { class: 'music__modes' });
      shuffleBtn = el('button', {
        class: 'music__mode', id: 'music-shuffle', type: 'button',
        'aria-label': '隨機播放', 'aria-pressed': music.shuffle ? 'true' : 'false',
        title: '隨機播放：' + (music.shuffle ? '開' : '關')
      });
      shuffleBtn.innerHTML = ICON_SHUFFLE;
      loopBtn = el('button', {
        class: 'music__mode', id: 'music-loop', type: 'button', 'aria-label': '循環模式：關', title: '循環模式：關'
      });
      loopBtn.innerHTML = ICON_LOOP + '<span class="music__mode-badge" id="music-loop-badge" aria-hidden="true"></span>';
      loopBadge = loopBtn.querySelector('#music-loop-badge');
      modes.appendChild(shuffleBtn);
      modes.appendChild(loopBtn);

      if (SLEEP) {
        sleepBtn = el('button', {
          class: 'music__mode music__sleep', id: 'music-sleep', type: 'button',
          'aria-label': '睡眠定時：關', title: '睡眠定時', 'aria-haspopup': 'menu', 'aria-expanded': 'false'
        });
        sleepBtn.innerHTML = ICON_MOON + '<span class="music__sleep-badge" id="music-sleep-badge" aria-hidden="true"></span>';
        sleepBadge = sleepBtn.querySelector('#music-sleep-badge');
        sleepMenu = el('div', { class: 'music__sleep-menu', id: 'music-sleep-menu', role: 'menu', 'aria-label': '睡眠定時', hidden: 'hidden' });
        SLEEP_MENU.forEach(function (min) {
          const item = el('button', {
            class: 'music__sleep-item', type: 'button', role: 'menuitemradio',
            'aria-checked': 'false', dataset: { min: String(min) },
            text: min === 0 ? '關閉' : (min + ' 分鐘')
          });
          sleepMenu.appendChild(item);
        });
        sleepWrap = el('div', { class: 'music__sleep-wrap' }, [sleepBtn, sleepMenu]);
        modes.appendChild(sleepWrap);
      }

      const player = el('div', { class: 'music__player' }, [playBtn, now, bar, time, vol, modes]);

      /* 螢幕閱讀器播報（換專輯／換曲／定時） */
      liveEl = el('p', { class: 'visually-hidden', id: 'music-live', role: 'status', 'aria-live': 'polite' });

      const audio = el('audio', { id: 'music-audio', preload: 'metadata' });
      music.audio = audio;

      music.root.appendChild(stage);
      music.root.appendChild(player);
      music.root.appendChild(liveEl);
      music.root.appendChild(audio);
      HOST.appendChild(music.root);

      prev.addEventListener('click', function () { stepAlbum(-1); });
      next.addEventListener('click', function () { stepAlbum(1); });
      playBtn.addEventListener('click', togglePlay);
      shuffleBtn.addEventListener('click', toggleShuffle);
      loopBtn.addEventListener('click', cycleLoop);
      if (SLEEP) bindSleep();
      bindProgress(bar);
      bindVolume(volRange);
      bindAudio(audio, initialVolume);
      updateModeUI();

      /* 還原上次揀的專輯（超出範圍就由第一張開始）。
         ⚠ 要先記低 saved.track／進度：showAlbum 入面 saveState() 會將
         saved.track 寫成 -1（因為嗰陣 playingAlbum 仲係 -1），之後就還原唔到。 */
      const total = musicAlbums().length;
      let start = (typeof saved.album === 'number') ? saved.album : 0;
      start = ((start % total) + total) % total;
      const restoreTrack = (typeof saved.track === 'number' && typeof saved.album === 'number' && saved.album >= 0)
        ? saved.track : -1;
      let restoreResume = 0;
      if (RESTORE_PROGRESS && restoreTrack >= 0 && saved.timeAlbum === start &&
          saved.timeTrack === restoreTrack && typeof saved.time === 'number' && saved.time > 0) {
        restoreResume = saved.time;
      }
      showAlbum(start, 0);

      /* 還原上次還原上次嗰首歌（只載入、唔自動播；撳播放就由呢首／上次位置開始）*/
      if (restoreTrack >= 0) {
        const album = musicAlbums()[start];
        if (album && restoreTrack < (album.tracks || []).length) {
          loadTrackFrom(start, restoreTrack, false, restoreResume);
        }
      }

      booting = false;
      if (typeof opts.onReady === 'function') opts.onReady();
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
    function preloadNeighbourCovers(target) {
      const albums = musicAlbums();
      const n = albums.length;
      if (n < 2) return;
      [target - 1, target + 1].forEach(function (idx) {
        const j = ((idx % n) + n) % n;
        if (j === target) return;
        const cover = albums[j] && albums[j].cover;
        if (!cover || preloadedCovers[cover]) return;
        preloadedCovers[cover] = true;
        const im = new Image();
        im.decoding = 'async';
        im.src = cover;
      });
    }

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
        setAccent(album.accent || '#66c0f4');

        const cover = document.getElementById('music-cover');
        if (cover) { cover.src = album.cover || ''; cover.alt = (album.name || '') + ' 封面'; }
        preloadNeighbourCovers(target);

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
        if (music.playingAlbum < 0) updateMediaMetadata(album, null);
        saveState();
        if (!booting) announce('已切換專輯：' + (album.name || '未命名') + '，第 ' + (target + 1) + ' / ' + n + ' 張，共 ' + tracks.length + ' 首');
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
      if (BODY_ACCENT) document.body.style.setProperty(BODY_ACCENT, accent);
    }

    /* ── 循環模式 / 隨機播放 ─────────────────────────────────────────────── */
    function updateModeUI() {
      if (!shuffleBtn) return;
      shuffleBtn.classList.toggle('is-on', music.shuffle);
      shuffleBtn.setAttribute('aria-pressed', music.shuffle ? 'true' : 'false');
      shuffleBtn.title = '隨機播放：' + (music.shuffle ? '開' : '關');

      const mode = music.loop;
      loopBtn.classList.toggle('is-on', mode !== 'off');
      loopBtn.classList.toggle('is-one', mode === 'one');
      loopBtn.dataset.mode = mode;
      loopBtn.setAttribute('aria-label', '循環模式：' + LOOP_LABEL[mode] + '（點擊切換）');
      loopBtn.title = '循環模式：' + LOOP_LABEL[mode];
      if (loopBadge) loopBadge.textContent = (mode === 'one') ? '1' : '';
    }

    function toggleShuffle() {
      music.shuffle = !music.shuffle;
      music.shuffleQueue = null;
      updateModeUI();
      saveState();
      announce('隨機播放：' + (music.shuffle ? '已開啟' : '已關閉'));
    }

    function cycleLoop() {
      const next = music.loop === 'off' ? 'all' : (music.loop === 'all' ? 'one' : 'off');
      music.loop = next;
      music.shuffleQueue = null;
      updateModeUI();
      saveState();
      announce('循環模式：' + LOOP_LABEL[next]);
    }

    function buildShuffleList(exclude, count) {
      const arr = [];
      for (let i = 0; i < count; i++) if (i !== exclude) arr.push(i);
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }

    /** 隨機抽下一首（同專輯內）；-1 = 呢一輪播完而且唔係整張循環 */
    function nextShuffle(albumIndex, count) {
      if (count <= 0) return -1;
      if (count === 1) return music.loop === 'all' ? 0 : -1;
      if (!music.shuffleQueue || music.shuffleQueue.album !== albumIndex) {
        music.shuffleQueue = { album: albumIndex, list: buildShuffleList(music.trackIndex, count) };
      }
      if (!music.shuffleQueue.list.length) {
        if (music.loop !== 'all') return -1;
        music.shuffleQueue = { album: albumIndex, list: buildShuffleList(music.trackIndex, count) };
        if (!music.shuffleQueue.list.length) return -1;
      }
      return music.shuffleQueue.list.shift();
    }

    /* ── 睡眠定時 ─────────────────────────────────────────────────────────── */
    function clearSleepFade() {
      const s = music.sleep;
      if (s.fadeTimer) { clearInterval(s.fadeTimer); s.fadeTimer = null; }
      if (s.fadeLeft && s.fadePrev != null && music.audio) {
        music.audio.volume = s.fadePrev;
      }
      s.fadeLeft = null;
      s.fadePrev = null;
    }

    function clearSleep() {
      const s = music.sleep;
      if (s.timer) { clearInterval(s.timer); s.timer = null; }
      clearSleepFade();
      s.min = 0;
      s.endsAt = 0;
    }

    function updateSleepUI() {
      if (!sleepBtn) return;
      const s = music.sleep;
      let label = '睡眠定時：關';
      if (s.fadeTimer) {
        sleepBadge.textContent = '…';
        sleepBtn.classList.add('is-on');
        label = '睡眠定時：正在淡出';
      } else if (s.endsAt) {
        const left = Math.max(0, s.endsAt - Date.now());
        const txt = fmtTime(left / 1000);
        sleepBadge.textContent = txt;
        sleepBtn.classList.add('is-on');
        label = '睡眠定時：剩餘 ' + txt + '（點擊更改或取消）';
      } else {
        sleepBadge.textContent = '';
        sleepBtn.classList.remove('is-on');
      }
      sleepBtn.setAttribute('aria-label', label);
      sleepBtn.title = label;
      if (sleepMenu) {
        const items = sleepMenu.querySelectorAll('.music__sleep-item');
        for (let i = 0; i < items.length; i++) {
          const m = Number(items[i].dataset.min);
          items[i].setAttribute('aria-checked', (m === s.min && !s.fadeTimer) ? 'true' : 'false');
        }
      }
    }

    function startSleepFade() {
      const s = music.sleep;
      if (s.timer) { clearInterval(s.timer); s.timer = null; }
      const audio = music.audio;
      if (!audio || audio.paused) {
        clearSleep();
        updateSleepUI();
        announce('睡眠定時結束');
        return;
      }
      const prev = audio.volume;
      const steps = 15;      // 15 × 200ms = 3 秒淡出
      let n = 0;
      s.fadePrev = prev;
      s.fadeLeft = 0;
      s.fadeTimer = setInterval(function () {
        n++;
        audio.volume = Math.max(0, prev * (1 - n / steps));
        if (n >= steps) {
          clearInterval(s.fadeTimer);
          s.fadeTimer = null;
          try { audio.pause(); } catch (e) { /* ignore */ }
          audio.volume = prev;
          s.fadePrev = null;
          s.fadeLeft = null;
          s.min = 0;
          s.endsAt = 0;
          updateSleepUI();
          announce('睡眠定時結束，已暫停播放');
        }
      }, 200);
      updateSleepUI();
    }

    function tickSleep() {
      const s = music.sleep;
      if (!s.endsAt) return;
      if (s.endsAt - Date.now() <= 0) { startSleepFade(); return; }
      updateSleepUI();
    }

    function setSleep(min) {
      clearSleep();
      if (min > 0) {
        music.sleep.min = min;
        music.sleep.endsAt = Date.now() + min * 60000;
        music.sleep.timer = setInterval(tickSleep, 500);
        announce('睡眠定時已設 ' + min + ' 分鐘');
      } else {
        announce('睡眠定時已取消');
      }
      updateSleepUI();
      closeSleepMenu();
    }

    function openSleepMenu() {
      if (!sleepMenu) return;
      sleepMenu.hidden = false;
      sleepBtn.setAttribute('aria-expanded', 'true');
    }
    function closeSleepMenu() {
      if (!sleepMenu) return;
      sleepMenu.hidden = true;
      sleepBtn.setAttribute('aria-expanded', 'false');
    }

    function bindSleep() {
      sleepBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (sleepMenu.hidden) openSleepMenu(); else closeSleepMenu();
      });
      sleepMenu.addEventListener('click', function (ev) {
        const b = ev.target && ev.target.closest ? ev.target.closest('.music__sleep-item') : null;
        if (!b) return;
        setSleep(Number(b.dataset.min) || 0);
      });
      document.addEventListener('click', function (ev) {
        if (sleepMenu.hidden) return;
        if (ev.target === sleepBtn || (sleepWrap && sleepWrap.contains(ev.target))) return;
        closeSleepMenu();
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && !sleepMenu.hidden) { closeSleepMenu(); sleepBtn.focus(); }
      });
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
      music.shuffleQueue = null;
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
      music.shuffleQueue = null;
      loadTrackFrom(base, next, autoplay);
    }

    /** 由指定專輯載入第 i 首（播放中專輯同顯示中專輯可以唔同）
     *  resumeSec：要跳去嘅秒數（記住上次播放進度用） */
    function loadTrackFrom(albumIndex, i, autoplay, resumeSec) {
      const album = musicAlbums()[albumIndex];
      const track = album && (album.tracks || [])[i];
      const audio = music.audio;
      if (!track || !audio) return;

      music.trackIndex = i;
      music.playingAlbum = albumIndex;
      music.scrub.active = false;
      music.scrub.ratio = 0;
      music.pendingSeek = (typeof resumeSec === 'number' && resumeSec > 0) ? resumeSec : 0;
      audio.src = track.src;
      if (music.lyrics) music.lyrics.setTrack(track);
      else if (typeof opts.onLyricsNeeded === 'function') opts.onLyricsNeeded();

      const t = document.getElementById('music-now-title');
      const a = document.getElementById('music-now-album');
      if (t) t.textContent = track.title || '未命名';
      if (a) a.textContent = album.name || '';
      resetProgress();
      if (music.pendingSeek > 0) {
        /* 未 load 到 metadata 之前都顯示返上次位置，唔會閃一閃 0:00 */
        const cur = document.getElementById('music-cur');
        if (cur) cur.textContent = fmtTime(music.pendingSeek);
      }
      setPlayingUI(false);
      updateTrackHighlight();
      updateMediaMetadata(album, track);
      saveState();
      lastSavedAt = music.pendingSeek;
      persist({
        timeAlbum: albumIndex, timeTrack: i,
        time: Math.round(music.pendingSeek * 10) / 10
      });
      if (!booting) announce((autoplay ? '播放：' : '已選：') + (track.title || '未命名') + ' — ' + (album.name || ''));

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

    function stopAtEnd() {
      music.trackIndex = -1;
      music.pendingSeek = 0;
      setPlayingUI(false);
      updateTrackHighlight();
      saveState();
      persist({ timeAlbum: -1, timeTrack: -1, time: 0 });
    }

    /** 一首播完自動接「播放中專輯」嘅下一首；跟循環模式／隨機播放
     *  v25 修正：固定跟 music.playingAlbum（唔再用顯示中專輯）。 */
    function playNext() {
      const album = musicAlbums()[music.playingAlbum];
      if (!album) return;
      const count = (album.tracks || []).length;
      if (!count) return;

      /* 單曲循環：由頭再播同一首 */
      if (music.loop === 'one' && music.trackIndex >= 0) {
        const audio = music.audio;
        if (!audio) return;
        try { audio.currentTime = 0; } catch (e) { /* ignore */ }
        music.pendingSeek = 0;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(function () { setPlayingUI(false); });
        updateProgress();
        return;
      }

      let next = -1;
      if (music.shuffle) {
        next = nextShuffle(music.playingAlbum, count);
        if (next < 0) { stopAtEnd(); return; }
      } else if (music.trackIndex + 1 < count) {
        next = music.trackIndex + 1;
      } else if (music.loop === 'all') {
        next = 0;
      } else {
        stopAtEnd();
        return;
      }
      loadTrackFrom(music.playingAlbum, next, true);
    }

    function setPlayingUI(playing) {
      const btn = document.getElementById('music-play');
      if (btn) {
        btn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
        btn.classList.toggle('is-playing', playing);
        btn.setAttribute('aria-label', playing ? '暫停' : '播放');
        btn.title = playing ? '暫停' : '播放';
      }
      if (music.root) music.root.classList.toggle('is-playing', playing);
      if ('mediaSession' in navigator) {
        try { navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch (e) { /* 忽略 */ }
      }
      updateDocTitle(playing);
    }

    function updateDocTitle(playing) {
      if (!PAGE_TITLE) return;
      const base = PAGE_TITLE + ' — ciallo';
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
        if (current) rows[i].setAttribute('aria-current', 'true');
        else rows[i].removeAttribute('aria-current');
        const hint = rows[i].querySelector('.track__hint');
        if (hint) hint.textContent = (current && playing) ? '播放中' : '播放';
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
      if (bar) {
        bar.setAttribute('aria-valuenow', '0');
        bar.setAttribute('aria-valuetext', '0:00 / ' + (dur ? dur.textContent : '0:00'));
      }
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
      if (bar) {
        bar.setAttribute('aria-valuenow', String(Math.round(pct)));
        const audio = music.audio;
        const dur = (audio && isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
        bar.setAttribute('aria-valuetext', fmtTime(Math.max(0, curSec || 0)) + ' / ' + fmtTime(dur));
      }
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
        saveProgress();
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

    function bindAudio(audio, volume) {
      audio.volume = volume;
      audio.addEventListener('play', function () { setPlayingUI(true); updateTrackHighlight(); });
      audio.addEventListener('pause', function () { setPlayingUI(false); updateTrackHighlight(); saveProgress(); });
      audio.addEventListener('ended', function () {
        // 播完一首自動接下一首（跟循環／隨機）；到底就停
        playNext();
      });
      audio.addEventListener('timeupdate', function () {
        updateProgress();
        if (RESTORE_PROGRESS && !audio.paused && music.playingAlbum >= 0 && music.trackIndex >= 0) {
          const t = audio.currentTime || 0;
          if (Math.abs(t - lastSavedAt) >= 5) saveProgress();
        }
      });
      audio.addEventListener('loadedmetadata', function () {
        const d = document.getElementById('music-dur');
        if (d) d.textContent = fmtTime(audio.duration);
        /* 記住上次進度：由上次位置繼續（太接近結尾就由頭開始） */
        if (music.pendingSeek > 0) {
          const target = music.pendingSeek;
          music.pendingSeek = 0;
          if (isFinite(audio.duration) && target < audio.duration - 1) {
            try { audio.currentTime = target; } catch (e) { /* ignore */ }
          }
        }
        updateProgress();
      });
      audio.addEventListener('error', function () {
        const t = document.getElementById('music-now-title');
        if (t) t.textContent = '載入失敗，檔案可能不存在';
        setPlayingUI(false);
      });

      /* 關分頁／轉背景／離開頁面之前寫低進度 */
      global.addEventListener('pagehide', saveProgress);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') saveProgress();
      });
    }

    /* ── 歌詞面板（lrc.js＋lyrics-panel.js）──────────────────────────────── */
    function mountLyrics() {
      if (!music.root || music.lyrics || !global.MusicLyrics) return false;
      const audio = music.audio || document.getElementById('music-audio');
      if (!audio) return false;
      const host = el('div', { class: 'music__lyrics-host', id: 'music-lyrics' });
      /* 放喺播放器控制列下面、audio 前面（同原本順序一樣） */
      const anchor = music.root.querySelector('audio');
      if (anchor && anchor.parentNode === music.root) music.root.insertBefore(host, anchor);
      else music.root.appendChild(host);
      music.lyrics = global.MusicLyrics.mount({ container: host, audio: audio });
      music.lyrics.setTrack(loadedTrack());
      return true;
    }

    /* ── Media Session（iPad 鎖屏／耳機線控）────────────────────────────── */
    function updateMediaMetadata(album, track) {
      if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
      try {
        const artwork = [];
        if (album && album.cover) {
          try {
            let type = '';
            if (/\.webp(\?|$)/i.test(album.cover)) type = 'image/webp';
            else if (/\.png(\?|$)/i.test(album.cover)) type = 'image/png';
            else if (/\.jpe?g(\?|$)/i.test(album.cover)) type = 'image/jpeg';
            const art = { src: new URL(album.cover, location.href).href, sizes: '512x512' };
            if (type) art.type = type;
            artwork.push(art);
          } catch (e) { /* 忽略 */ }
        }
        navigator.mediaSession.metadata = new MediaMetadata({
          title: (track && track.title) || (album && album.name) || PAGE_TITLE || 'Music',
          artist: (album && album.name) || CFG.title || 'My Favorite Music',
          album: CFG.title || 'My Favorite Music',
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
        if (typeof opts.canArrow === 'function' && !opts.canArrow(ev)) return;

        ev.preventDefault();
        stepAlbum(ev.key === 'ArrowRight' ? 1 : -1);
      });

      if (!opts.spaceKey) return;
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
    renderMusic();
    initMediaSession();
    initKeys();

    const api = {
      state: music,
      mountLyrics: mountLyrics,
      hasLyrics: function () { return !!music.lyrics; },
      showAlbum: showAlbum,
      stepAlbum: stepAlbum,
      loadTrack: loadTrack,
      loadTrackFrom: loadTrackFrom,
      togglePlay: togglePlay,
      saveProgress: saveProgress,
      setSleep: setSleep
    };
    return api;
  }

  /* last：最新建立嘅播放器 API（方便 debug／自動化測試摸睡眠定時等內部狀態） */
  global.MusicPlayer = {
    create: function (opts) {
      const api = create(opts);
      if (api) global.MusicPlayer.last = api;
      return api;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* ══════════════════════════════════════════════════════════════════════════
 *  lyrics-panel.js — 網站播放器共用的 LRC 歌詞面板（日文原文／中文翻譯切換）
 * --------------------------------------------------------------------------
 *  用法（script.js / rest.js 都會用）：
 *    const panel = MusicLyrics.mount({ container: hostEl, audio: audioEl });
 *    panel.setTrack(track);   // track = data.js 的 { title, src }
 *
 *  行為：
 *    - 讀取與音檔同名的 .lrc（日文原文），同時嘗試讀 .zh.lrc（中文翻譯；
 *      同時間軸、同一行數，由工具對齊產生）
 *    - 右上角「日文 / 中文」按鈕自由切換語言，選擇記在 localStorage，
 *      主頁與休息區共用同一個偏好；中文翻譯缺失時退回日文原文並提示
 *    - 依 LRC 時間軸精確同步：主句到 LRC 時間先切換、放大並滾到中央
 *      （v29：唔再提早 0.6 秒預亮）；下一句只提前 0.8 秒以副行亮起作預告
 *      （原本 2 秒太早，字幕會快過人聲）。
 *    - 點歌詞任何一行可以直接跳去該句（兩種語言時間軸相同）
 *    - 沒有歌詞檔就顯示「此曲暫無同步歌詞」，不會阻住播放
 * ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var LEAD_SEC = 0.8;     // 下一句提前幾秒亮起（v29：原本 2.0 太早 → 0.8）
  var PRE_LEAD = 0;       // 主句提早幾秒預亮（v29：0＝到 LRC 時間先切換）
  var LANG_KEY = 'music.lyricLang';

  function readLang() {
    try { return global.localStorage.getItem(LANG_KEY) === 'zh' ? 'zh' : 'ja'; }
    catch (e) { return 'ja'; }
  }
  function saveLang(lang) {
    try { global.localStorage.setItem(LANG_KEY, lang); } catch (e) { /* ignore */ }
  }
  function fetchText(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    });
  }
  function lrcUrlFor(src, lang) {
    var base = String(src || '').replace(/\.(mp3|flac|ogg|m4a|wav|aac)(\?.*)?$/i, '');
    return base + (lang === 'zh' ? '.zh.lrc' : '.lrc');
  }

  function mount(opts) {
    var host = opts.container;
    var audio = opts.audio;
    if (!host || !audio || !global.LRC) return { setTrack: function () {}, setLang: function () {} };

    host.classList.add('music__lyrics');
    host.setAttribute('data-state', 'idle');
    host.innerHTML =
      '<div class="lyrics__head">' +
        '<span class="lyrics__label">歌詞 <em>LYRICS</em></span>' +
        '<span class="lyrics__status" data-role="status"></span>' +
        '<div class="lyrics__lang" role="group" aria-label="歌詞語言">' +
          '<button type="button" class="lyrics__lang-btn" data-lang="ja" aria-pressed="true">日文</button>' +
          '<button type="button" class="lyrics__lang-btn" data-lang="zh" aria-pressed="false">中文</button>' +
        '</div>' +
      '</div>' +
      '<div class="lyrics__viewport" data-role="viewport">' +
        '<div class="lyrics__track" data-role="track"></div>' +
      '</div>';

    var statusEl = host.querySelector('[data-role="status"]');
    var viewport = host.querySelector('[data-role="viewport"]');
    var trackEl = host.querySelector('[data-role="track"]');
    var langBtns = host.querySelectorAll('.lyrics__lang-btn');

    var lines = [];
    var linesJa = [];
    var linesZh = [];
    var hasZh = false;
    var lang = readLang();
    var lineEls = [];
    var token = 0;
    var state = 'idle';       // idle | loading | ready | none
    var lastKey = '';
    var lastFocus = -2;
    var currentTitle = '';
    var lastTime = 0;

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    }

    function usingZh() {
      return lang === 'zh' && hasZh && linesZh.length > 0;
    }

    function currentLines() {
      return usingZh() ? linesZh : linesJa;
    }

    function syncLangButtons() {
      host.setAttribute('data-lang', lang);
      var zhBtn = null;
      for (var i = 0; i < langBtns.length; i++) {
        var b = langBtns[i];
        var on = b.getAttribute('data-lang') === lang;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (b.getAttribute('data-lang') === 'zh') zhBtn = b;
      }
      if (zhBtn) {
        var missing = state === 'ready' && !hasZh;
        zhBtn.classList.toggle('is-empty', missing);
        zhBtn.title = missing ? '此曲暫無中文歌詞' : '顯示中文翻譯';
      }
    }

    /* 短版音檔（例如 2 分鐘剪輯）配完整版歌詞時，明確提示可能後段唔同步 */
    function updateDurationNote() {
      if (state !== 'ready') return;
      var dur = audio.duration;
      var text = currentTitle;
      if (isFinite(dur) && dur > 0 && dur < lastTime - 8) {
        text = currentTitle + ' · 歌詞為完整版時間軸（此檔較短）';
      } else if (lang === 'zh' && !hasZh) {
        text = (currentTitle ? currentTitle + ' · ' : '') + '暫無中文歌詞，顯示日文原文';
      }
      setStatus(text);
    }

    function showEmpty(text) {
      trackEl.innerHTML = '';
      lineEls = [];
      var d = document.createElement('div');
      d.className = 'lyrics__empty';
      d.textContent = text;
      trackEl.appendChild(d);
      trackEl.style.transform = 'translateY(0)';
    }

    function clearClasses() {
      for (var i = 0; i < lineEls.length; i++) {
        lineEls[i].className = 'lyrics__line';
      }
    }

    function scrollToLine(el) {
      if (!el) return;
      var y = Math.round(viewport.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2));
      trackEl.style.transform = 'translateY(' + y + 'px)';
    }

    function update(force) {
      if (state !== 'ready' || !lines.length) return;
      var t = audio.currentTime || 0;
      var r = global.LRC.lookup(lines, t, { leadSec: LEAD_SEC, preLeadSec: PRE_LEAD, showNext: true });
      var curIdx = r.current ? r.current.index : -1;
      var nextIdx = r.next ? r.next.index : -1;
      var focus = curIdx >= 0 ? curIdx : nextIdx;
      var pre = !!(r.current && r.current.pre);
      var key = curIdx + '|' + nextIdx + '|' + (pre ? 1 : 0);
      if (!force && key === lastKey) return;
      lastKey = key;

      clearClasses();
      for (var i = 0; i < lineEls.length; i++) {
        var cls = 'lyrics__line';
        if (i === curIdx) {
          cls += ' is-current' + (pre ? ' is-pre' : '');
        } else if (i === nextIdx) {
          cls += ' is-next';
        } else if (curIdx >= 0 && i < curIdx) {
          cls += ' is-past';
        } else if (curIdx < 0 && nextIdx >= 0 && i < nextIdx) {
          cls += ' is-past';
        }
        lineEls[i].className = cls;
      }

      if (focus !== lastFocus) {
        lastFocus = focus;
        if (focus >= 0 && lineEls[focus]) scrollToLine(lineEls[focus]);
      }
    }

    function bindLine(el, line) {
      el.addEventListener('click', function () {
        if (!isFinite(line.time)) return;
        try { audio.currentTime = line.time + 0.01; } catch (e) { /* ignore */ }
        update(true);
      });
    }

    function renderLines() {
      trackEl.innerHTML = '';
      lineEls = [];
      lines.forEach(function (line) {
        var d = document.createElement('div');
        d.className = 'lyrics__line';
        d.textContent = line.text;
        bindLine(d, line);
        trackEl.appendChild(d);
        lineEls.push(d);
      });
      lastKey = '';
      lastFocus = -2;
      trackEl.style.transform = 'translateY(0)';
      // 等版面完成後先量度行高並滾到目前句
      setTimeout(function () { update(true); }, 30);
    }

    function setLang(next) {
      next = next === 'zh' ? 'zh' : 'ja';
      if (next === lang) return;
      lang = next;
      saveLang(lang);
      syncLangButtons();
      updateDurationNote();
      if (state === 'ready') {
        lines = currentLines();
        renderLines();
      }
    }

    for (var bi = 0; bi < langBtns.length; bi++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          setLang(btn.getAttribute('data-lang'));
        });
      })(langBtns[bi]);
    }

    function setTrack(track) {
      token++;
      var myToken = token;
      lines = [];
      linesJa = [];
      linesZh = [];
      hasZh = false;
      lineEls = [];
      lastKey = '';
      lastFocus = -2;
      lastTime = 0;
      currentTitle = (track && track.title) || '';

      if (!track || !track.src) {
        state = 'idle';
        host.setAttribute('data-state', 'idle');
        setStatus('');
        showEmpty('選擇一首歌開始播放');
        syncLangButtons();
        return;
      }

      state = 'loading';
      host.setAttribute('data-state', 'loading');
      setStatus(track.title || '');
      showEmpty('載入歌詞中…');
      syncLangButtons();

      var jaUrl = lrcUrlFor(track.src, 'ja');
      var zhUrl = lrcUrlFor(track.src, 'zh');
      Promise.all([
        fetchText(jaUrl),
        fetchText(zhUrl).catch(function () { return ''; })
      ])
        .then(function (res) {
          if (myToken !== token) return;
          var parsed = global.LRC.parse(res[0]);
          if (!parsed.length) throw new Error('empty');

          // 中文翻譯要同原文「行數一樣、時間一一對應」先採用，避免錯位
          var zhParsed = res[1] ? global.LRC.parse(res[1]) : [];
          var zhOk = zhParsed.length === parsed.length && zhParsed.every(function (l, i) {
            return l.text && Math.abs(l.time - parsed[i].time) < 0.05;
          });

          linesJa = parsed;
          linesZh = zhOk ? zhParsed : [];
          hasZh = zhOk;
          lines = currentLines();
          lastTime = parsed[parsed.length - 1].time || 0;
          state = 'ready';
          host.setAttribute('data-state', 'ready');
          syncLangButtons();
          renderLines();
          updateDurationNote();
        })
        .catch(function () {
          if (myToken !== token) return;
          state = 'none';
          host.setAttribute('data-state', 'none');
          setStatus(currentTitle);
          showEmpty('此曲暫無同步歌詞');
          syncLangButtons();
        });
    }

    // 每 100ms 檢查一次（時間軸切句用，唔靠 timeupdate 嘅 250ms 粗糙粒度）
    setInterval(function () { update(false); }, 100);
    // 暫停時改完進度條都要即時反映
    audio.addEventListener('seeked', function () { update(true); });
    audio.addEventListener('loadedmetadata', updateDurationNote);
    global.addEventListener('resize', function () {
      if (state === 'ready' && lastFocus >= 0 && lineEls[lastFocus]) scrollToLine(lineEls[lastFocus]);
    });

    syncLangButtons();

    return {
      setTrack: setTrack,
      setLang: setLang,
      getLang: function () { return lang; },
      refresh: function () { update(true); }
    };
  }

  global.MusicLyrics = { mount: mount };
})(typeof window !== 'undefined' ? window : this);

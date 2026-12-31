/* ============================================================================
 *  rest.js —— 休息區（rest.html）播放器啟動
 * ----------------------------------------------------------------------------
 *  v28：播放器核心已搬到共用模組 music-player.js（主頁 #sec-music 都用同一份）；
 *  呢個檔只負責：
 *    - 揀桌面（鍵盤）或手機（觸控）提示字
 *    - 用休息區設定建立播放器（記住專輯／曲目／進度／音量／循環模式、
 *      睡眠定時、空白鍵、頁面標題 ♪、背景柔光 --rest-accent）
 *    - 掛 LRC 歌詞面板（lrc.js＋lyrics-panel.js 喺 HTML 已經同步載入）
 *    - 畫好之後解除 rest-pending 遮罩（避免 CLS）
 *
 *  音樂資料全部來自 data.js → music；播放器外觀沿用 style.css 的 .music / .track。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.music) || null;
  const REST = (D && D.rest) || {};

  function markReady() {
    /* 解除 rest.html 嘅「未畫好先唔顯示」遮罩（避免 CLS） */
    document.documentElement.classList.remove('rest-pending');
  }

  function isTouchLike() {
    try {
      return !!(window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches);
    } catch (e) { return false; }
  }

  function init() {
    const hint = document.getElementById('rest-hint');
    if (hint) {
      hint.textContent = (isTouchLike() && REST.hintTouch) ? REST.hintTouch : (REST.hint || '');
    }

    /* 暖紙 hero 嘅 issue 細線／右註腳：由 data.js 數專輯同曲目 */
    if (CFG && Array.isArray(CFG.albums)) {
      let n = 0;
      CFG.albums.forEach(function (a) { n += (a.tracks || []).length; });
      const label = CFG.albums.length + ' 張專輯 · ' + n + ' 首';
      ['rest-count', 'rest-note'].forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.textContent = label;
      });
    }

    if (!D || !CFG || !window.MusicPlayer || !((CFG.albums || []).length)) {
      const box = document.getElementById('music-content');
      if (box) {
        const p = document.createElement('p');
        p.className = 'reader__hint';
        p.textContent = 'data.js 裡沒有 music.albums。';
        box.appendChild(p);
      }
      markReady();
      return;
    }

    const player = window.MusicPlayer.create({
      cfg: CFG,
      host: document.getElementById('music-content'),
      persistKey: 'ciallo:rest:v1',
      restoreProgress: true,
      coverLoading: 'eager',
      coverFetchPriority: 'high',
      pageTitle: REST.title || '休息區',
      bodyAccentVar: '--rest-accent',
      sleepTimer: true,
      spaceKey: true,
      onReady: markReady
    });

    /* LRC 歌詞面板（lrc.js＋lyrics-panel.js 已經載入） */
    if (player) player.mountLyrics();

    document.title = (REST.title || '休息區') + ' — ciallo';
    markReady();
  }

  /* v25：rest.js 喺 </body> 前、播放器容器已經存在，直接 init，
     唔等 DOMContentLoaded → 首次繪製已經有播放器，CLS 由 0.56 降到 ~0。 */
  if (document.getElementById('music-content') || document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

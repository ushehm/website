/* ============================================================================
 *  erosion-boot.js — 等頁面 load 完、瀏覽器得閒先載入 erosion.js
 * ----------------------------------------------------------------------------
 *  貪饕侵蝕只係氛圍特效（pointer-events: none），冇佢頁面一樣用。
 *  以前 <script src="erosion.js"> 會同主內容爭 bandwidth／主線程；
 *  而家首屏只下載呢個 ~0.6KB 嘅 loader，load 完再喺空閒時間非同步載入
 *  erosion.js（本身仍然係由 data.js 嘅 erosion 設定控制）。
 * ========================================================================== */
(function () {
  'use strict';

  function loadErosion() {
    if (document.querySelector('script[data-erosion-loaded]')) return;
    var s = document.createElement('script');
    s.src = 'erosion.js';
    s.async = true;
    s.setAttribute('data-erosion-loaded', '1');
    (document.body || document.documentElement).appendChild(s);
  }

  function schedule() {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(loadErosion, { timeout: 2500 });
    } else {
      setTimeout(loadErosion, 800);
    }
  }

  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
})();

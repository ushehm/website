/* ============================================================================
 *  workspace.js —— 工作區分頁（workspace.html）
 * ----------------------------------------------------------------------------
 *  「到站預報」同「CS2 XP 計算器」兩個工具用 tab 切換：
 *    - 記住上次睇緊邊個 tab（localStorage `ciallo:study:workspace-tab`）
 *    - URL #bus / #cs2 可直接開嗰個（即使上次記住的是另一個）
 *    - 到站預報只喺第一次真正打開嗰個 tab 時 mount；路線資料要等用戶
 *      第一次搜尋／點收藏才下載（見 hkbus-eta.js），唔會拖慢頁面載入
 *  頁首／頁尾由 study.js（data-study-page="workspace" 分支）產生。
 * ========================================================================== */
(function () {
  'use strict';

  var WK_TAB_KEY = 'ciallo:study:workspace-tab';
  var WK_TABS = ['bus', 'cs2'];

  function initWorkspace() {
    var box = document.getElementById('workspace');
    if (!box) return;
    var tabs = Array.prototype.slice.call(box.querySelectorAll('.wk__tab'));
    if (!tabs.length) return;

    function show(name, focusTab) {
      if (WK_TABS.indexOf(name) < 0) name = WK_TABS[0];
      tabs.forEach(function (t) {
        var on = t.getAttribute('data-tool') === name;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById('wk-panel-' + t.getAttribute('data-tool'));
        if (panel) panel.hidden = !on;
      });
      try { localStorage.setItem(WK_TAB_KEY, name); } catch (e) { /* 私密模式 */ }
      if (name === 'bus' && window.HKBusEta && typeof window.HKBusEta.mount === 'function') {
        window.HKBusEta.mount();
      }
      if (focusTab) {
        var active = tabs.filter(function (t) { return t.getAttribute('data-tool') === name; })[0];
        if (active) active.focus();
      }
    }

    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(t.getAttribute('data-tool')); });
      t.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        ev.preventDefault();
        var next = tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        show(next.getAttribute('data-tool'), true);
      });
    });

    function hashTab() {
      var h = (location.hash || '').replace(/^#/, '').toLowerCase();
      return WK_TABS.indexOf(h) >= 0 ? h : '';
    }

    var initial = hashTab();
    if (!initial) {
      try { initial = localStorage.getItem(WK_TAB_KEY) || ''; } catch (e) { initial = ''; }
    }
    if (WK_TABS.indexOf(initial) < 0) initial = 'cs2';   // 預設唔會自動下載 8 MB
    show(initial);

    /* 由其他頁面／書籤直接開 workspace.html#bus：明確想用到站預報，自動開始載入 */
    if (hashTab() === 'bus' && window.HKBusEta && typeof window.HKBusEta.load === 'function') {
      window.HKBusEta.load();
    }

    window.addEventListener('hashchange', function () {
      var h = hashTab();
      if (!h) return;
      show(h);
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (h === 'bus' && window.HKBusEta && typeof window.HKBusEta.load === 'function') {
        window.HKBusEta.load();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initWorkspace);
  else initWorkspace();
})();

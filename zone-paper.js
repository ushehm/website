/* ============================================================================
 *  zone-paper.js — 專區子頁暖紙版面：hero 細線／目錄註腳（只喺暖紙專區頁載入）
 * ----------------------------------------------------------------------------
 *  同 zone-paper.css 一對。study-core.js 嘅 renderList／renderHeader 畫好基本內容
 *  之後，呢度按 data-study.js 嘅資料補返：
 *    - issue 細線：「Zone 03 — History Notes」＋「12 份筆記」
 *    - 01 筆記目錄嘅說明文字（sec-desc）＋右邊註腳（級別數／合共 MB）
 *
 *  刻意唔加入 study-core.js —— 中轉頁（study.html）唔使為咗呢幾行下載多餘程式。
 *  喺 </body> 前、study-core.js 之後載入；DOM 已經 parse 好可以直接 init。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const PAGE = (document.body && document.body.getAttribute('data-study-page')) || '';
  const KEY = (document.body && document.body.getAttribute('data-subject')) || '';
  const SUBJECT = (D && KEY && D[KEY]) || null;

  function setText(id, v) {
    const n = document.getElementById(id);
    if (n) n.textContent = v || '';
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function parseMB(size) {
    const m = /([\d.]+)\s*MB/i.exec(size || '');
    return m ? parseFloat(m[1]) : 0;
  }

  function renderZoneMeta(cfg) {
    const books = (cfg && cfg.books) || [];
    const isDse = KEY === 'dse';
    const unit = (cfg && cfg.unit) || '份筆記';

    /* issue 細線：Zone 03 — History Notes／份數由資料計 */
    const subjects = (D && D.study && D.study.subjects) || [];
    let idx = -1;
    subjects.forEach(function (s, i) { if (s.key === KEY) idx = i; });
    setText('zone-issue',
      (idx >= 0 ? 'Zone ' + pad2(idx + 1) + ' — ' : '') + ((cfg && cfg.subtitle) || ''));
    setText('zone-count', books.length + ' ' + unit);

    if (!books.length) {
      setText('notes-desc', '這個專區的清單還沒加入。');
      setText('notes-note', '');
      return;
    }

    /* 計總大小（同各級別數） */
    let totalMB = 0;
    books.forEach(function (b) { totalMB += parseMB(b.size); });

    if (isDse) {
      /* DSE 試卷庫：按科目分組（級別＝卷別，唔係年級），註腳顯示科目數同年份範圍 */
      const subs = cfg.subjects || [];
      const years = [];
      books.forEach(function (b) {
        const m = /^(20\d\d)/.exec(b.title || '');
        if (m && years.indexOf(m[1]) < 0) years.push(m[1]);
      });
      years.sort();
      const yText = years.length ? '・' + years[0] + (years.length > 1 ? '–' + years[years.length - 1] : '') : '';
      setText('notes-desc', '共 ' + books.length + ' 份試卷，按科目分組；可以用搜尋框跨科搵年份、科目或卷別。');
      setText('notes-note', subs.length + ' 科' + yText + (totalMB > 0 ? '・合共 ' + totalMB.toFixed(1) + ' MB' : ''));
      return;
    }

    const levels = [];
    books.forEach(function (b) {
      const name = b.level || '筆記';
      if (levels.indexOf(name) < 0) levels.push(name);
    });
    setText('notes-desc', '共 ' + books.length + ' 本，按級別分組；點書名可以直接在這裡看。');
    setText('notes-note', levels.length + ' 個級別' + (totalMB > 0 ? '・合共 ' + totalMB.toFixed(1) + ' MB' : ''));
  }

  function init() {
    if (PAGE !== 'subject') return;
    renderZoneMeta(SUBJECT || {});
  }

  if (document.getElementById('sub-title') || document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

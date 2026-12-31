/* ============================================================================
 *  study-header.js — 只畫頁首／頁尾嘅細版共用程式
 * ----------------------------------------------------------------------------
 *  v28 由 study-core.js（29 KB）拆出：休息區（rest.html）、工作區（workspace.html）、
 *  自訂任務（custom-task.html）只需要頁首（標題／副標／描述／返回連結）同頁尾，
 *  唔使為咗嗰幾行而下載成個 study-core.js（書單、閱讀器、DSE 倒計時、篩選）。
 *
 *  用 <body> 上的 data 屬性區分頁面：
 *    data-study-page="rest"       → 休息區（讀 data-rest.js → rest）
 *    data-study-page="workspace"  → 工作區（讀 data-study.js → workspace）
 *    data-study-page="custom"     → 自訂任務（讀 data-study.js → customTask）
 *
 *  study.html／study-room.html／專區頁（history／chinese／dse）仍然用 study-core.js。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const PAGE = (document.body && document.body.getAttribute('data-study-page')) || '';

  const PAGES = {
    rest: {
      cfg: (D && D.rest) || { title: '休息區' },
      backHref: 'study.html',
      backLabel: '← 回到溫習',
      credits: '聽下歌，休息夠再返去溫習。'
    },
    workspace: {
      cfg: (D && D.workspace) || { title: '工作區' },
      backHref: 'study.html',
      backLabel: '← 回到溫習',
      credits: '小工具：到站預報、CS2 XP 計算器。'
    },
    custom: {
      cfg: (D && D.customTask) || { title: '自訂任務' },
      backHref: 'study-room.html',
      backLabel: '← 回到 Study Room',
      credits: '相片只作 AI 辨識用，辨識後即刪；文字紀錄永久保留。'
    }
  };

  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v;
        else n.setAttribute(k, v);
      }
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  function setText(id, v) {
    const n = document.getElementById(id);
    if (n) n.textContent = v || '';
  }

  function init() {
    const page = PAGES[PAGE];
    if (!page) return;
    const cfg = page.cfg || {};

    setText('sub-title', cfg.title);
    setText('sub-sub', cfg.subtitle);
    setText('sub-desc', cfg.description);

    const back = document.getElementById('sub-back');
    if (back) {
      back.href = page.backHref;
      back.textContent = page.backLabel;
    }
    document.title = (cfg.title || '') + ' — ciallo';

    const f = document.getElementById('sub-footer');
    if (f) {
      if (document.getElementById('masthead')) {
        /* 暖紙版面（有 masthead 嘅新骨架）：同 study.html 同一套 footer__inner */
        const year = new Date().getFullYear();
        const updated = D && D.meta && D.meta.lastUpdated;
        f.appendChild(el('div', { class: 'footer__inner' }, [
          el('div', { class: 'footer__brand' }, [
            el('b', { text: 'ciallo' }),
            el('span', { html: 'Playlog<br>遊戲手帖' })
          ]),
          el('div', { class: 'footer__note' }, [
            el('p', { text: page.credits })
          ]),
          el('div', { class: 'footer__meta' }, [
            el('span', { text: '© ' + year + ' ciallo' }),
            el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁 ↗' }),
            el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' }),
            updated ? el('span', { text: '最後更新 ' + updated }) : null
          ])
        ]));
      } else {
        /* 未改版（深色）頁面：保留舊版頁尾 */
        f.appendChild(el('p', { class: 'footer__credits', text: page.credits }));
        f.appendChild(el('p', { class: 'footer__row' }, [
          el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁' }),
          el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' })
        ]));
      }
    }
  }

  /* 同 study-core.js 一樣：喺 </body> 前載入、DOM 已 parse 好就直接 init（避免 CLS） */
  if (document.getElementById('sub-title') || document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

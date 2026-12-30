/* ============================================================================
 *  wishlist/admin-ui.js — 管理後台（SSR 頁面）用嘅 CSS 同瀏覽器端 JS
 * ----------------------------------------------------------------------------
 *  worker.js 會將 ADMIN_CSS／ADMIN_JS 直接嵌入 SSR HTML（唔使外部靜態檔）。
 *  - ADMIN_CSS：暗色系、高對比、卡片網格＋精簡列表兩種排版（只改顯示方式）。
 *  - ADMIN_JS：只負責開關彈窗、收集表單、打後端 API、切換顯示排版；
 *    所有金額加總、冷靜期、狀態計算、驗證都係後端做，前端唔計任何核心數字。
 *  注意：下面用 String.raw 包住，避免反斜線被吃掉；內容唔可以有反引號或 ${。
 * ========================================================================== */

export const ADMIN_CSS = String.raw`
:root{
  --bg:#080e16; --bg2:#0d1724; --panel:#132234; --panel2:#1a2e46; --line:#294560;
  --text:#dde9f4; --dim:#93aabf; --bright:#ffffff; --accent:#66c0f4; --accent2:#1b6ca8;
  --gold:#f5c542; --green:#a4d007; --red:#ff6b6b; --violet:#b48cff;
  --radius:12px; --font:'Motiva Sans','Segoe UI','Noto Sans TC','Microsoft JhengHei',system-ui,-apple-system,sans-serif;
}
*{box-sizing:border-box}
html{color-scheme:dark;background:var(--bg)}
body{margin:0;min-height:100vh;background:radial-gradient(1100px 560px at 15% -10%,#16283d 0%,var(--bg) 62%) fixed;color:var(--text);font:15px/1.6 var(--font);-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
h1,h2,h3{margin:0;color:var(--bright);line-height:1.25}
button,input,select,textarea{font:inherit;color:inherit}
[hidden]{display:none!important}
code{font-family:ui-monospace,Consolas,monospace;font-size:.88em;background:rgba(102,192,244,.12);padding:1px 5px;border-radius:5px}
.wa-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* ── 按鈕 ─────────────────────────────────────────────────────────────── */
.wa-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:34px;padding:6px 13px;border:1px solid var(--line);border-radius:9px;background:var(--panel2);color:var(--text);font-size:.86rem;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}
.wa-btn:hover{background:#23405e;border-color:var(--accent);color:var(--bright);text-decoration:none}
.wa-btn:focus-visible,.wa-view-btn:focus-visible,.wa-chip:focus-visible,.wa-status:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.wa-btn:disabled{opacity:.55;cursor:not-allowed}
.wa-btn--primary{background:linear-gradient(135deg,#1b6ca8,#2e9ad8);border-color:#3aa7e0;color:#fff}
.wa-btn--primary:hover{background:linear-gradient(135deg,#2079bb,#3caae6)}
.wa-btn--danger{color:#ffb3b3;border-color:rgba(255,107,107,.45);background:rgba(255,107,107,.1)}
.wa-btn--danger:hover{background:rgba(255,107,107,.22);border-color:var(--red);color:#fff}
.wa-btn--sm{min-height:30px;padding:4px 10px;font-size:.8rem}
.wa-btn--block{width:100%;min-height:42px;font-size:.95rem}

/* ── 登入頁 ───────────────────────────────────────────────────────────── */
.wa-login-body{display:flex;align-items:center;justify-content:center;padding:24px 16px}
.wa-login{width:100%;max-width:420px}
.wa-login__card{background:linear-gradient(180deg,var(--panel),var(--bg2));border:1px solid var(--line);border-radius:18px;padding:34px 28px 26px;box-shadow:0 24px 60px rgba(0,0,0,.55)}
.wa-login__logo{width:54px;height:54px;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;border-radius:16px;background:rgba(102,192,244,.12);border:1px solid rgba(102,192,244,.35);color:var(--accent);font-size:26px}
.wa-login h1{text-align:center;font-size:1.35rem;letter-spacing:.02em}
.wa-login__sub{margin:6px 0 22px;text-align:center;color:var(--dim);font-size:.86rem}
.wa-login label{display:block;margin-bottom:6px;font-size:.82rem;color:var(--dim);font-weight:600}
.wa-login input{width:100%;min-height:44px;padding:9px 12px;margin-bottom:16px;border:1px solid var(--line);border-radius:10px;background:#0a141f;color:var(--bright)}
.wa-login__err{margin:0 0 14px;padding:9px 12px;border-radius:9px;background:rgba(255,107,107,.13);border:1px solid rgba(255,107,107,.45);color:#ffc2c2;font-size:.85rem}
.wa-login__notice{margin:0 0 14px;padding:9px 12px;border-radius:9px;background:rgba(102,192,244,.12);border:1px solid rgba(102,192,244,.4);color:#cfeaff;font-size:.85rem}
.wa-login__foot{margin:16px 0 0;text-align:center;color:var(--dim);font-size:.78rem;line-height:1.65}

/* ── 頁首 ─────────────────────────────────────────────────────────────── */
.wa-top{position:sticky;top:0;z-index:30;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 22px;background:rgba(8,14,22,.88);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.wa-top__title{display:flex;align-items:center;gap:10px;min-width:0}
.wa-top__logo{width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgba(102,192,244,.14);border:1px solid rgba(102,192,244,.35);color:var(--accent);font-size:17px;flex:none}
.wa-top h1{font-size:1.08rem;letter-spacing:.02em}
.wa-top__sub{color:var(--dim);font-size:.78rem;border-left:1px solid var(--line);padding-left:10px}
.wa-top__actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wa-top__actions form{margin:0}
.wa-wrap{max-width:1240px;margin:0 auto;padding:20px 20px 70px}

/* ── 統計卡 ───────────────────────────────────────────────────────────── */
.wa-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.wa-stat{position:relative;overflow:hidden;padding:14px 16px;border:1px solid var(--line);border-radius:var(--radius);background:linear-gradient(160deg,var(--panel),var(--bg2))}
.wa-stat::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--line)}
.wa-stat--accent::before{background:var(--accent)}
.wa-stat--gold::before{background:var(--gold)}
.wa-stat--violet::before{background:var(--violet)}
.wa-stat__label{display:block;color:var(--dim);font-size:.76rem;font-weight:600;letter-spacing:.03em}
.wa-stat__value{display:block;margin:4px 0 2px;color:var(--bright);font-size:1.42rem;font-weight:800;letter-spacing:.01em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.wa-stat--gold .wa-stat__value{color:var(--gold)}
.wa-stat--violet .wa-stat__value{color:#d9c7ff}
.wa-stat--accent .wa-stat__value{color:#a8dcff}
.wa-stat__sub{display:block;color:var(--dim);font-size:.74rem}

/* ── 工具列／篩選／排版切換 ───────────────────────────────────────────── */
.wa-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 12px;margin-bottom:12px;border:1px solid var(--line);border-radius:var(--radius);background:rgba(19,34,52,.75)}
.wa-chips{display:flex;gap:6px;flex-wrap:wrap}
.wa-chip{display:inline-flex;align-items:center;min-height:30px;padding:3px 11px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--dim);font-size:.8rem;font-weight:600;text-decoration:none;cursor:pointer}
.wa-chip:hover{color:var(--bright);border-color:var(--accent);text-decoration:none}
.wa-chip.is-active{background:linear-gradient(135deg,var(--accent2),#2e9ad8);border-color:#3aa7e0;color:#fff}
.wa-bar__right{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.wa-sort{display:flex;align-items:center;gap:6px;margin:0;font-size:.8rem;color:var(--dim)}
.wa-sort select{min-height:32px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:#0a141f;color:var(--text)}
.wa-views{display:inline-flex;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.wa-view-btn{min-height:32px;padding:3px 11px;border:0;background:transparent;color:var(--dim);font-size:.8rem;font-weight:600;cursor:pointer}
.wa-view-btn+.wa-view-btn{border-left:1px solid var(--line)}
.wa-view-btn[aria-pressed="true"]{background:var(--panel2);color:var(--bright)}

/* ── 操作列與快速新增 ─────────────────────────────────────────────────── */
.wa-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.wa-count{margin-left:auto;color:var(--dim);font-size:.78rem}
.wa-panel{padding:14px 16px;margin-bottom:14px;border:1px solid var(--line);border-radius:var(--radius);background:var(--panel)}
.wa-panel label{display:block;margin-bottom:6px;color:var(--text);font-size:.84rem;font-weight:700}
.wa-panel textarea{width:100%;min-height:86px;resize:vertical;padding:9px 11px;border:1px solid var(--line);border-radius:9px;background:#0a141f;color:var(--bright);font-size:.88rem;line-height:1.6}
.wa-hint{margin:8px 0 0;color:var(--dim);font-size:.77rem;line-height:1.6}
.wa-err{margin:10px 0 0;padding:9px 11px;border-radius:9px;background:rgba(255,107,107,.12);border:1px solid rgba(255,107,107,.42);color:#ffc6c6;font-size:.82rem;white-space:pre-wrap;overflow-wrap:anywhere}
.wa-panel__foot{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}

/* ── 項目列表（卡片網格／精簡列表） ───────────────────────────────────── */
.wa-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px}
.wa-card{display:flex;flex-direction:column;min-width:0;border:1px solid var(--line);border-radius:var(--radius);background:linear-gradient(170deg,var(--panel),var(--bg2));overflow:hidden;transition:border-color .16s,transform .16s,box-shadow .16s}
.wa-card:hover{border-color:var(--accent2);box-shadow:0 12px 30px rgba(0,0,0,.35)}
.wa-card__cover{position:relative;width:100%;aspect-ratio:1/1;height:auto;background:linear-gradient(135deg,#1a3350,#0e1d2e);display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none}
.wa-card__img{width:100%;height:100%;object-fit:contain;display:block}
.wa-card__ph{font-size:2.2rem;font-weight:800;color:rgba(102,192,244,.5)}
.wa-card__body{display:flex;flex-direction:column;gap:7px;padding:12px 14px 13px;min-width:0;flex:1}
.wa-card__top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.wa-card__name{font-size:.98rem;line-height:1.4;overflow-wrap:anywhere;min-width:0}
.wa-card__price{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.wa-card__price strong{color:var(--gold);font-size:1.16rem;font-weight:800;font-variant-numeric:tabular-nums}
.wa-card__cool{margin:0;font-size:.8rem;font-weight:700;color:var(--dim)}
.wa-card__cool.is-cooling{color:#ffd76a}
.wa-card__meta{margin:0;color:var(--dim);font-size:.74rem}
.wa-card__note{margin:0;padding:7px 9px;border-left:2px solid var(--accent2);border-radius:0 6px 6px 0;background:rgba(102,192,244,.06);color:var(--text);font-size:.8rem;line-height:1.55;overflow-wrap:anywhere;white-space:pre-wrap}
.wa-card__bought{padding:8px 9px;border:1px solid rgba(164,208,7,.3);border-radius:8px;background:rgba(164,208,7,.07)}
.wa-actual{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 4px}
.wa-actual label{color:var(--dim);font-size:.76rem;font-weight:600}
.wa-actual input{width:96px;min-height:30px;padding:3px 7px;border:1px solid var(--line);border-radius:7px;background:#0a141f;color:var(--bright);font-size:.82rem}
.wa-card__actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px}
.wa-status{min-height:30px;max-width:100%;padding:3px 7px;border:1px solid var(--line);border-radius:8px;background:#0a141f;color:var(--text);font-size:.8rem;font-weight:600}
.wa-badge{display:inline-flex;align-items:center;flex:none;padding:2px 9px;border-radius:999px;font-size:.72rem;font-weight:800;letter-spacing:.02em;border:1px solid transparent;white-space:nowrap}
.wa-badge--want{color:#a8dcff;background:rgba(102,192,244,.14);border-color:rgba(102,192,244,.45)}
.wa-badge--watch{color:#e6c8ff;background:rgba(180,140,255,.14);border-color:rgba(180,140,255,.45)}
.wa-badge--deal{color:#ffe08a;background:rgba(245,197,66,.14);border-color:rgba(245,197,66,.45)}
.wa-badge--bought{color:#d6f27a;background:rgba(164,208,7,.14);border-color:rgba(164,208,7,.45)}
.wa-badge--drop{color:#a9b8c6;background:rgba(147,170,191,.12);border-color:rgba(147,170,191,.35)}
.wa-prio,.wa-cat{display:inline-flex;align-items:center;padding:1px 7px;border-radius:6px;font-size:.7rem;font-weight:700;border:1px solid var(--line);color:var(--dim)}
.wa-prio--need{color:#ffd76a;border-color:rgba(245,197,66,.5);background:rgba(245,197,66,.1)}
.wa-prio--want{color:#a8dcff;border-color:rgba(102,192,244,.45);background:rgba(102,192,244,.08)}
.wa-prio--collect{color:#d9c7ff;border-color:rgba(180,140,255,.42);background:rgba(180,140,255,.08)}

/* 精簡列表排版：只改顯示方式 */
.wa-list[data-view="list"]{display:flex;flex-direction:column;gap:8px}
.wa-list[data-view="list"] .wa-card{flex-direction:row;align-items:center;padding:9px 12px;gap:12px}
.wa-list[data-view="list"] .wa-card__cover{display:none}
.wa-list[data-view="list"] .wa-card__body{flex-direction:row;align-items:center;flex-wrap:wrap;gap:7px 12px;padding:0}
.wa-list[data-view="list"] .wa-card__top{flex:1 1 220px;align-items:center;justify-content:flex-start}
.wa-list[data-view="list"] .wa-card__name{font-size:.92rem}
.wa-list[data-view="list"] .wa-card__price strong{font-size:.98rem}
.wa-list[data-view="list"] .wa-card__note{display:none}
.wa-list[data-view="list"] .wa-card__bought{margin-left:auto}
.wa-list[data-view="list"] .wa-card__actions{margin-top:0;padding-top:0;margin-left:auto}

/* ── 空狀態 ───────────────────────────────────────────────────────────── */
.wa-empty{grid-column:1/-1;padding:42px 18px;text-align:center;border:1px dashed var(--line);border-radius:var(--radius);color:var(--dim);background:rgba(19,34,52,.45)}
.wa-empty__icon{font-size:2rem;color:var(--accent);opacity:.7;margin-bottom:6px}
.wa-empty p{margin:0 0 14px;font-size:.9rem}

/* ── 彈窗與表單 ───────────────────────────────────────────────────────── */
.wa-modal{width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--text);box-shadow:0 30px 80px rgba(0,0,0,.65)}
.wa-modal::backdrop{background:rgba(3,8,14,.72);backdrop-filter:blur(3px)}
.wa-form{padding:18px 20px 20px}
.wa-form__head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
.wa-form__head h2{font-size:1.05rem}
.wa-x{width:32px;height:32px;border:1px solid var(--line);border-radius:8px;background:transparent;color:var(--dim);font-size:1.1rem;line-height:1;cursor:pointer}
.wa-x:hover{color:var(--bright);border-color:var(--accent)}
.wa-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.wa-field{display:flex;flex-direction:column;gap:5px;margin-bottom:12px;min-width:0}
.wa-field label{color:var(--dim);font-size:.78rem;font-weight:700}
.wa-field input,.wa-field select,.wa-field textarea{width:100%;min-height:38px;padding:7px 10px;border:1px solid var(--line);border-radius:9px;background:#0a141f;color:var(--bright);font-size:.9rem}
.wa-field textarea{min-height:74px;resize:vertical;line-height:1.55}
.wa-field small{color:var(--dim);font-size:.72rem}
.wa-form__foot{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.wa-import__warn{margin:0 0 12px;padding:9px 11px;border-radius:9px;border:1px solid rgba(245,197,66,.4);background:rgba(245,197,66,.08);color:#ffe29a;font-size:.8rem;line-height:1.6}
.wa-import input[type="file"]{padding:7px 8px}
.wa-import textarea{min-height:110px;font-family:ui-monospace,Consolas,monospace;font-size:.78rem}

/* ── Toast ────────────────────────────────────────────────────────────── */
.wa-toast{position:fixed;left:50%;bottom:26px;z-index:60;transform:translateX(-50%);max-width:min(92vw,520px);padding:10px 18px;border-radius:999px;font-size:.88rem;font-weight:700;box-shadow:0 12px 30px rgba(0,0,0,.5);border:1px solid transparent}
.wa-toast.is-ok{background:#123a26;border-color:rgba(164,208,7,.55);color:#d9f59a}
.wa-toast.is-err{background:#3a1818;border-color:rgba(255,107,107,.55);color:#ffc6c6}

/* ── 響應式（手機 390px 無橫向溢出） ─────────────────────────────────── */
@media (max-width:900px){
  .wa-summary{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:640px){
  body{font-size:14px}
  .wa-top{padding:10px 14px}
  .wa-top__sub{display:none}
  .wa-wrap{padding:14px 12px 60px}
  .wa-summary{gap:8px}
  .wa-stat{padding:11px 12px}
  .wa-stat__value{font-size:1.12rem}
  .wa-bar{padding:9px 10px}
  .wa-count{width:100%;margin-left:0}
  .wa-list{grid-template-columns:1fr}
  .wa-list[data-view="list"] .wa-card{flex-direction:column;align-items:stretch}
  .wa-list[data-view="list"] .wa-card__body{flex-direction:column;align-items:stretch}
  .wa-list[data-view="list"] .wa-card__top{flex:1 1 auto}
  .wa-list[data-view="list"] .wa-card__bought,
  .wa-list[data-view="list"] .wa-card__actions{margin-left:0}
  .wa-grid2{grid-template-columns:1fr}
  .wa-card__actions .wa-btn,.wa-status{flex:1 1 auto}
  .wa-form{padding:16px 14px 18px}
}
@media (prefers-reduced-motion:reduce){
  *{transition:none!important;animation:none!important;scroll-behavior:auto!important}
}
`;

/* 管理頁前端 JS：只做 UI 互動同呼叫後端 API（唔計任何核心金額／狀態） */
export const ADMIN_JS = String.raw`
(function () {
  'use strict';
  var bootEl = document.getElementById('wa-bootstrap');
  if (!bootEl) return;
  var boot = {};
  try { boot = JSON.parse(bootEl.textContent || '{}'); } catch (e) { boot = {}; }
  var items = Array.isArray(boot.items) ? boot.items : [];
  var csrf = boot.csrf || '';
  var byId = {};
  items.forEach(function (it) { if (it && it.id) byId[it.id] = it; });
  function $(id) { return document.getElementById(id); }

  /* ── Toast／跨 reload 嘅 flash 訊息 ── */
  var toastTimer = 0;
  function toast(msg, ok) {
    var el = $('wa-toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'wa-toast' + (ok ? ' is-ok' : ' is-err');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3400);
  }
  function flash(msg) { try { sessionStorage.setItem('wa_flash', msg); } catch (e) {} }
  function showFlash() {
    try {
      var m = sessionStorage.getItem('wa_flash');
      if (m) { sessionStorage.removeItem('wa_flash'); toast(m, true); }
    } catch (e) {}
  }

  function errText(data, status) {
    var msg = (data && data.error) || ('請求失敗（HTTP ' + status + '）');
    if (data && data.details) {
      if (Array.isArray(data.details.errors) && data.details.errors.length) msg += '\n' + data.details.errors.join('\n');
      else if (typeof data.details === 'string') msg += '\n' + data.details;
    }
    return msg;
  }

  function api(method, url, body) {
    var opts = { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json' } };
    if (csrf) opts.headers['X-CSRF-Token'] = csrf;
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(url, opts).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (res.status === 401) { location.href = '/wishlist/admin/login'; return Promise.reject({ handled: true }); }
        if (!res.ok || !data || data.ok === false) return Promise.reject({ message: errText(data, res.status) });
        return data;
      });
    }, function () { return Promise.reject({ message: '網絡錯誤，請檢查連線後再試。' }); });
  }

  /* ── 排版切換（只改顯示方式，記住喺 localStorage） ── */
  var VIEW_KEY = 'ciallo:wishlist:adminView';
  var listEl = $('wa-list');
  function applyView(v) {
    if (!listEl) return;
    if (v !== 'list' && v !== 'cards') v = 'cards';
    listEl.setAttribute('data-view', v);
    var btns = document.querySelectorAll('[data-view-btn]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-view-btn') === v ? 'true' : 'false');
  }
  try { applyView(localStorage.getItem(VIEW_KEY) || 'cards'); } catch (e) {}
  (function () {
    var btns = document.querySelectorAll('[data-view-btn]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function (e) {
        var v = e.currentTarget.getAttribute('data-view-btn');
        applyView(v);
        try { localStorage.setItem(VIEW_KEY, v); } catch (err) {}
      });
    }
  })();

  /* ── 排序自動提交（GET，由後端排序） ── */
  var sortSel = $('wa-sort-select');
  if (sortSel) sortSel.addEventListener('change', function () { if (sortSel.form) sortSel.form.submit(); });

  /* ── 快速新增面板開關 ── */
  var quickForm = $('wa-quick-form');
  function toggleQuick(force) {
    if (!quickForm) return;
    var show = typeof force === 'boolean' ? force : quickForm.hidden;
    quickForm.hidden = !show;
    if (show) { var ta = $('wa-quick-text'); if (ta) ta.focus(); }
  }
  (function () {
    var btns = document.querySelectorAll('[data-toggle-quick]');
    for (var i = 0; i < btns.length; i++) btns[i].addEventListener('click', function () { toggleQuick(); });
  })();

  /* ── 新增／編輯彈窗 ── */
  var modal = $('wa-modal');
  var form = $('wa-form');
  var formTitle = $('wa-modal-title');
  var formErr = $('wa-form-err');
  var editingId = null;

  function setVal(name, v) { if (!form || !form.elements[name]) return; form.elements[name].value = v == null ? '' : String(v); }
  function showPurchasedFields() {
    if (!form || !form.elements['status']) return;
    var box = $('wa-purchased-fields');
    if (box) box.hidden = form.elements['status'].value !== '已購入';
  }
  function isoToLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function formErrShow(msg) { if (!formErr) return; formErr.textContent = msg || ''; formErr.hidden = !msg; }
  function openModal(item) {
    if (!modal || !form) return;
    editingId = item ? item.id : null;
    if (formTitle) formTitle.textContent = item ? '編輯項目' : '新增項目';
    form.reset();
    formErrShow('');
    if (item) {
      setVal('name', item.name); setVal('price', item.price); setVal('category', item.category);
      setVal('priority', item.priority); setVal('status', item.status); setVal('url', item.url);
      setVal('imageUrl', item.imageUrl); setVal('note', item.note);
      setVal('actualPrice', item.actualPrice == null ? '' : item.actualPrice);
      setVal('purchasedAt', isoToLocalInput(item.purchasedAt));
    } else {
      setVal('category', '其他'); setVal('priority', '想要'); setVal('status', '想買');
    }
    showPurchasedFields();
    if (typeof modal.showModal === 'function') modal.showModal(); else modal.setAttribute('open', '');
    if (form.elements['name']) setTimeout(function () { form.elements['name'].focus(); }, 40);
  }
  function closeModal() { if (!modal) return; if (typeof modal.close === 'function') modal.close(); else modal.removeAttribute('open'); }

  (function () {
    var adds = document.querySelectorAll('[data-open-add]');
    for (var i = 0; i < adds.length; i++) adds[i].addEventListener('click', function () { openModal(null); });
    var edits = document.querySelectorAll('[data-edit]');
    for (var j = 0; j < edits.length; j++) edits[j].addEventListener('click', function (e) {
      var id = e.currentTarget.getAttribute('data-edit');
      if (byId[id]) openModal(byId[id]);
    });
    var closes = document.querySelectorAll('[data-close-modal]');
    for (var k = 0; k < closes.length; k++) closes[k].addEventListener('click', closeModal);
    if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    if (form && form.elements['status']) form.elements['status'].addEventListener('change', showPurchasedFields);
  })();

  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    formErrShow('');
    var f = form.elements;
    var name = (f['name'].value || '').trim();
    if (!name) { formErrShow('請填寫名稱。'); f['name'].focus(); return; }
    var priceRaw = (f['price'].value || '').trim();
    var price = Number(priceRaw);
    if (priceRaw === '' || !isFinite(price) || price < 0) { formErrShow('價錢要係 0 或以上嘅數字（HKD）。'); f['price'].focus(); return; }
    var status = f['status'].value;
    var payload = {
      name: name, price: price, category: f['category'].value, priority: f['priority'].value,
      status: status, url: (f['url'].value || '').trim(), imageUrl: (f['imageUrl'].value || '').trim(),
      note: (f['note'].value || '').trim()
    };
    if (status === '已購入') {
      var ap = (f['actualPrice'].value || '').trim();
      if (ap !== '') {
        var apn = Number(ap);
        if (!isFinite(apn) || apn < 0) { formErrShow('實際成交價要係 0 或以上嘅數字。'); f['actualPrice'].focus(); return; }
        payload.actualPrice = apn;
      }
      var pt = (f['purchasedAt'].value || '').trim();
      if (pt !== '') {
        var d = new Date(pt);
        if (isNaN(d.getTime())) { formErrShow('購買時間格式無效。'); f['purchasedAt'].focus(); return; }
        payload.purchasedAt = d.toISOString();
      }
    }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    var req = editingId
      ? api('PATCH', '/wishlist/items/' + encodeURIComponent(editingId), payload)
      : api('POST', '/wishlist/items', payload);
    req.then(function () { flash(editingId ? '已更新項目。' : '已新增項目。'); closeModal(); location.reload(); })
      .catch(function (err) { if (btn) btn.disabled = false; if (!err.handled) formErrShow(err.message || '儲存失敗。'); });
  });

  /* ── 一鍵切換狀態 ── */
  (function () {
    var sels = document.querySelectorAll('.wa-status');
    for (var i = 0; i < sels.length; i++) sels[i].addEventListener('change', function (e) {
      var sel = e.currentTarget; var id = sel.getAttribute('data-id');
      sel.disabled = true;
      api('PATCH', '/wishlist/items/' + encodeURIComponent(id), { status: sel.value })
        .then(function () { flash('已切換狀態為「' + sel.value + '」。'); location.reload(); })
        .catch(function (err) { sel.disabled = false; if (!err.handled) toast(err.message || '更新失敗。', false); });
    });
  })();

  /* ── 已購入：行內填寫實際成交價 ── */
  (function () {
    var forms = document.querySelectorAll('.wa-actual');
    for (var i = 0; i < forms.length; i++) forms[i].addEventListener('submit', function (e) {
      e.preventDefault();
      var fm = e.currentTarget; var id = fm.getAttribute('data-id');
      var input = fm.querySelector('input[name="actualPrice"]');
      var raw = input ? input.value.trim() : '';
      var n = Number(raw);
      if (raw === '' || !isFinite(n) || n < 0) { toast('請輸入有效嘅實際成交價（0 或以上）。', false); if (input) input.focus(); return; }
      api('PATCH', '/wishlist/items/' + encodeURIComponent(id), { actualPrice: n })
        .then(function () { flash('已更新實際成交價。'); location.reload(); })
        .catch(function (err) { if (!err.handled) toast(err.message || '更新失敗。', false); });
    });
  })();

  /* ── 刪除 ── */
  (function () {
    var dels = document.querySelectorAll('[data-del]');
    for (var i = 0; i < dels.length; i++) dels[i].addEventListener('click', function (e) {
      var id = e.currentTarget.getAttribute('data-del');
      var item = byId[id];
      var label = item ? item.name : id;
      if (!window.confirm('確定刪除「' + label + '」？呢個動作無法復原。')) return;
      api('DELETE', '/wishlist/items/' + encodeURIComponent(id))
        .then(function () { flash('已刪除「' + label + '」。'); location.reload(); })
        .catch(function (err) { if (!err.handled) toast(err.message || '刪除失敗。', false); });
    });
  })();

  /* ── 快速貼入／一行新增（每行一項，解析同驗證全部喺後端） ── */
  if (quickForm) quickForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var ta = $('wa-quick-text'); var errEl = $('wa-quick-err');
    var txt = ta ? ta.value : '';
    if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    if (!txt.trim()) { if (ta) ta.focus(); return; }
    var btn = quickForm.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    api('POST', '/wishlist/quick-add', { text: txt })
      .then(function (data) { flash('已新增 ' + (data.count || 0) + ' 項。'); location.reload(); })
      .catch(function (err) {
        if (btn) btn.disabled = false;
        if (err.handled) return;
        if (errEl) { errEl.textContent = err.message || '新增失敗。'; errEl.hidden = false; }
        else toast(err.message || '新增失敗。', false);
      });
  });

  /* ── 匯入 JSON ── */
  var importModal = $('wa-import-modal');
  var importForm = $('wa-import-form');
  var importErr = $('wa-import-err');
  function openImport() {
    if (!importModal) return;
    if (importErr) { importErr.hidden = true; importErr.textContent = ''; }
    if (typeof importModal.showModal === 'function') importModal.showModal(); else importModal.setAttribute('open', '');
  }
  function closeImport() { if (!importModal) return; if (typeof importModal.close === 'function') importModal.close(); else importModal.removeAttribute('open'); }
  (function () {
    var opens = document.querySelectorAll('[data-open-import]');
    for (var i = 0; i < opens.length; i++) opens[i].addEventListener('click', openImport);
    var closes = document.querySelectorAll('[data-close-import]');
    for (var j = 0; j < closes.length; j++) closes[j].addEventListener('click', closeImport);
    if (importModal) importModal.addEventListener('click', function (e) { if (e.target === importModal) closeImport(); });
  })();
  if (importForm) importForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var fileEl = $('wa-import-file'); var pasteEl = $('wa-import-text'); var errEl = $('wa-import-err');
    function showErr(m) { if (errEl) { errEl.textContent = m; errEl.hidden = false; } else { alert(m); } }
    var file = fileEl && fileEl.files && fileEl.files[0];
    var paste = pasteEl ? pasteEl.value : '';
    var read = file ? file.text() : Promise.resolve(paste);
    read.then(function (text) {
      if (!text || !text.trim()) { showErr('請揀選 JSON 檔案，或者貼上 JSON 內容。'); return; }
      var parsed;
      try { parsed = JSON.parse(text); } catch (err) { showErr('檔案唔係有效嘅 JSON。'); return; }
      var incoming = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : null);
      if (!incoming) { showErr('JSON 要係項目陣列，或者有 items 陣列嘅物件。'); return; }
      var ok = window.confirm('確定用呢份 JSON（' + incoming.length + ' 項）取代現有 ' + items.length + ' 項？\n\n• 匯入前後端會做完整 Schema 同白名單驗證，任何一項唔合格就唔會寫入。\n• 寫入前會自動備份舊檔到 wishlist.backup.json。');
      if (!ok) return;
      var btn = importForm.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
      api('POST', '/wishlist/import', parsed)
        .then(function (data) { flash('已匯入 ' + (data.count || 0) + ' 項。'); closeImport(); location.reload(); })
        .catch(function (err) { if (btn) btn.disabled = false; if (!err.handled) showErr(err.message || '匯入失敗。'); });
    }, function () { showErr('讀取檔案失敗。'); });
  });

  showFlash();
})();
`;

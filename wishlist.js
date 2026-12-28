/* ============================================================================
 *  wishlist.js — 首頁「購買願望清單」公開顯示（放喺留言板正下方）
 * ----------------------------------------------------------------------------
 *  資料來源：wishlist Worker 嘅公開唯讀端點 GET /wishlist/public
 *    - 所有核心計算（加入天數、冷靜期剩餘天數、必要／全部未購總金額、項目總數、
 *      篩選、排序）全部喺後端完成；呢個檔只負責顯示同送出查詢參數，
 *      唔會自己計任何金額或狀態。
 *    - 唔會改 data.js：區塊骨架寫喺 index.html；導覽列錨點由呢個檔動態加入
 *      （script.js 嘅 renderNav 會清空重建導覽列，所以要等佢跑完先插入）。
 *    - 排版切換（卡片／精簡列表）只係改 CSS class，記喺 localStorage。
 *  用法：GET https://wishlist.ciall0.workers.dev/wishlist/public?status=&sort=&order=
 * ========================================================================== */
(function () {
  'use strict';

  var API = 'https://wishlist.ciall0.workers.dev';
  var VIEW_KEY = 'ciallo:wishlist:publicView';

  var section = document.getElementById('sec-buywish');
  var root = document.getElementById('wishlist-content');
  if (!section || !root) return;

  var state = { status: '', sort: 'createdAt', order: 'desc', view: 'cards' };
  try {
    var savedView = localStorage.getItem(VIEW_KEY);
    if (savedView === 'list' || savedView === 'cards') state.view = savedView;
  } catch (e) {}

  var STATUS_CHIPS = [
    ['', '全部'], ['unpurchased', '未購'], ['想買', '想買'], ['觀望中', '觀望中'],
    ['等特價', '等特價'], ['已購入', '已購入'], ['已放棄', '已放棄']
  ];
  var SORTS = [
    ['createdAt|desc', '最新加入'], ['createdAt|asc', '最早加入'],
    ['price|desc', '價格：高 → 低'], ['price|asc', '價格：低 → 高'],
    ['cooling|asc', '冷靜期剩餘'], ['name|asc', '名稱']
  ];

  /* ── 小工具 ─────────────────────────────────────────────────────────── */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'text') n.textContent = v;
        else if (k === 'class') n.className = v;
        else if (k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      });
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  function firstChar(s) {
    var arr = Array.from(String(s || '').trim());
    return arr.length ? arr[0] : '♡';
  }

  /* ── 建立骨架（只建一次） ───────────────────────────────────────────── */
  var summaryEl, chipsEl, sortSel, listEl, stateEl;
  var chipBtns = [];
  var viewBtns = [];

  function buildShell() {
    root.innerHTML = '';

    summaryEl = el('div', { class: 'wl__summary', 'aria-label': '清單統計（由後端計算）' });
    chipsEl = el('div', { class: 'wl__chips', role: 'group', 'aria-label': '狀態篩選' });
    STATUS_CHIPS.forEach(function (d) {
      var b = el('button', {
        type: 'button', class: 'wl-chip', 'data-status': d[0],
        'aria-pressed': d[0] === state.status ? 'true' : 'false', text: d[1]
      });
      b.addEventListener('click', function () {
        if (state.status === d[0]) return;
        state.status = d[0];
        chipBtns.forEach(function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-status') === state.status ? 'true' : 'false'); });
        load();
      });
      chipBtns.push(b);
      chipsEl.appendChild(b);
    });

    sortSel = el('select', { class: 'wl__select', id: 'wl-sort', 'aria-label': '排序' });
    SORTS.forEach(function (s) { sortSel.appendChild(el('option', { value: s[0], text: s[1] })); });
    sortSel.value = state.sort + '|' + state.order;
    sortSel.addEventListener('change', function () {
      var p = String(sortSel.value).split('|');
      state.sort = p[0] || 'createdAt';
      state.order = p[1] || 'desc';
      load();
    });

    var views = el('div', { class: 'wl__views', role: 'group', 'aria-label': '排版切換' });
    [['cards', '▦ 卡片'], ['list', '☰ 精簡列表']].forEach(function (d) {
      var b = el('button', {
        type: 'button', class: 'wl-view-btn', 'data-view-btn': d[0],
        'aria-pressed': state.view === d[0] ? 'true' : 'false', text: d[1]
      });
      b.addEventListener('click', function () { applyView(d[0], true); });
      viewBtns.push(b);
      views.appendChild(b);
    });

    stateEl = el('p', { class: 'wl-state', id: 'wl-state', role: 'status' });
    listEl = el('div', { class: 'wl__list', id: 'wl-list', 'data-view': state.view });

    root.appendChild(summaryEl);
    root.appendChild(el('div', { class: 'wl__bar' }, [
      chipsEl,
      el('div', { class: 'wl__tools' }, [
        el('label', { class: 'wl__sortlabel', for: 'wl-sort', text: '排序' }),
        sortSel,
        views
      ])
    ]));
    root.appendChild(stateEl);
    root.appendChild(listEl);
  }

  function applyView(v, persist) {
    state.view = v === 'list' ? 'list' : 'cards';
    if (listEl) listEl.setAttribute('data-view', state.view);
    viewBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-view-btn') === state.view ? 'true' : 'false');
    });
    if (persist) { try { localStorage.setItem(VIEW_KEY, state.view); } catch (e) {} }
  }

  function setState(text, isErr) {
    if (!stateEl) return;
    stateEl.textContent = text || '';
    stateEl.hidden = !text;
    stateEl.className = 'wl-state' + (isErr ? ' is-err' : '');
  }

  /* ── 渲染（所有數字同文字都由後端回傳，呢度只負責擺位） ─────────────── */
  function statTile(label, value, sub, tone, valueId) {
    return el('div', { class: 'wl-stat' + (tone ? ' wl-stat--' + tone : '') }, [
      el('span', { class: 'wl-stat__label', text: label }),
      el('strong', { class: 'wl-stat__value', id: valueId || null, text: value }),
      el('span', { class: 'wl-stat__sub', text: sub })
    ]);
  }

  function renderSummary(s) {
    summaryEl.innerHTML = '';
    summaryEl.appendChild(statTile('全部未購總金額', s.unpurchasedTotalText, '未購 ' + s.unpurchasedCountText + '（想買／觀望中／等特價）', 'accent', 'wl-total-unpurchased'));
    summaryEl.appendChild(statTile('必要項目總金額', s.necessaryTotalText, '未購且優先級＝必要', 'gold', 'wl-total-necessary'));
    summaryEl.appendChild(statTile('冷靜中', s.coolingCountText, '未購且加入未滿 7 日', 'violet', 'wl-cooling-count'));
    summaryEl.appendChild(statTile('項目總數', s.totalItemsText, '已購入 ' + s.purchasedCountText + ' · 已放棄 ' + s.abandonedCountText, '', 'wl-total-count'));
  }

  function renderCard(it) {
    var cover;
    if (it.imageUrl) {
      var img = el('img', {
        class: 'wl-card__img', src: it.imageUrl, alt: '', loading: 'lazy',
        decoding: 'async', referrerpolicy: 'no-referrer'
      });
      img.addEventListener('error', function () {
        var ph = el('span', { class: 'wl-card__ph', 'aria-hidden': 'true', text: firstChar(it.name) });
        if (img.parentNode) img.parentNode.replaceChild(ph, img);
      });
      cover = el('div', { class: 'wl-card__cover' }, [img]);
    } else {
      cover = el('div', { class: 'wl-card__cover wl-card__cover--ph' }, [
        el('span', { class: 'wl-card__ph', 'aria-hidden': 'true', text: firstChar(it.name) })
      ]);
    }

    var nameNode = it.url
      ? el('a', { class: 'wl-card__name', href: it.url, target: '_blank', rel: 'noopener noreferrer', text: it.name })
      : el('span', { class: 'wl-card__name', text: it.name });

    var prioCls = it.priority === '必要' ? 'wl-prio--need' : (it.priority === '想要' ? 'wl-prio--want' : 'wl-prio--collect');
    var coolCls = it.isCooling ? ' is-cooling' : (it.status === '已購入' ? ' is-bought' : '');

    return el('article', { class: 'wl-card wl-card--' + it.statusTone, 'data-id': it.id }, [
      cover,
      el('div', { class: 'wl-card__body' }, [
        el('div', { class: 'wl-card__top' }, [
          nameNode,
          el('span', { class: 'wl-badge wl-badge--' + it.statusTone, text: it.status })
        ]),
        el('div', { class: 'wl-card__price' }, [
          el('strong', { class: 'wl-price', text: it.priceText }),
          el('span', { class: 'wl-prio ' + prioCls, text: it.priority }),
          el('span', { class: 'wl-cat', text: it.category })
        ]),
        el('div', { class: 'wl-card__meta' }, [
          el('span', { class: 'wl-cool' + coolCls, text: it.coolingText }),
          el('span', { class: 'wl-days', text: it.addedText })
        ])
      ])
    ]);
  }

  function render(data) {
    renderSummary(data.summary);
    listEl.innerHTML = '';
    if (!data.items.length) {
      var emptyText = data.summary && data.summary.totalItems > 0
        ? '冇符合篩選條件嘅項目。'
        : '清單暫時未有項目，遲啲再嚟睇。';
      listEl.appendChild(el('p', { class: 'wl-empty', text: emptyText }));
      setState('');
      return;
    }
    data.items.forEach(function (it) { listEl.appendChild(renderCard(it)); });
    setState('');
  }

  /* ── 向後端拎資料（篩選／排序全部交畀後端） ─────────────────────────── */
  var reqSeq = 0;
  function load() {
    var seq = ++reqSeq;
    setState('載入緊…', false);
    if (listEl) listEl.innerHTML = '';
    var qs = [];
    if (state.status) qs.push('status=' + encodeURIComponent(state.status));
    qs.push('sort=' + encodeURIComponent(state.sort));
    qs.push('order=' + encodeURIComponent(state.order));
    fetch(API + '/wishlist/public?' + qs.join('&'), { headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (seq !== reqSeq) return;
        if (!data || data.ok !== true || !data.summary || !Array.isArray(data.items)) throw new Error('bad payload');
        render(data);
      })
      .catch(function () {
        if (seq !== reqSeq) return;
        if (summaryEl) summaryEl.innerHTML = '';
        if (listEl) listEl.innerHTML = '';
        setState('清單暫時未能載入，請檢查網絡後再試。', true);
      });
  }

  /* ── 導覽列錨點（動態插入，唔改 data.js／script.js 嘅項目清單） ──────── */
  function injectNav() {
    var nav = document.getElementById('section-nav');
    if (!nav || nav.querySelector('a[href="#sec-buywish"]')) return;
    var a = el('a', { class: 'section-nav__link', href: '#sec-buywish', text: '購買清單' });
    var guest = nav.querySelector('a[href="#sec-guestbook"]');
    if (guest && guest.parentNode === nav) nav.insertBefore(a, guest.nextSibling);
    else {
      var comic = nav.querySelector('a[href="#sec-comic"]');
      if (comic && comic.parentNode === nav) nav.insertBefore(a, comic);
      else nav.appendChild(a);
    }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var links = nav.querySelectorAll('.section-nav__link');
          for (var i = 0; i < links.length; i++) {
            links[i].classList.toggle('is-active', links[i].getAttribute('href') === '#sec-buywish');
          }
        });
      }, { rootMargin: '-25% 0px -65% 0px' });
      io.observe(section);
    }
  }

  function start() {
    injectNav();
    buildShell();
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

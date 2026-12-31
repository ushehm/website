/* ============================================================================
 *  study-core.js — 溫習相關頁面的共用程式
 * ----------------------------------------------------------------------------
 *  由原本 study.js 拆出：頁首、閱讀器、中轉頁、專區書單、DSE 倒計時／試卷庫、頁尾。
 *  每日任務欄（Study Room 任務庫／懸賞槽位／任務同步）已搬到 study-tasks.js，
 *  只有 study-room.html 會載入，其餘溫習頁唔使下載 160KB 任務程式碼。
 *
 *  用 <body> 上的 data 屬性區分頁面：
 *    data-study-page="hub"                 → 溫習中轉頁（study.html；方向 B 暖紙版面，
 *                                            8 格專區＋倒數剪報卡＋考試日程，由下面
 *                                            renderHubHero／renderCountdown／renderHub 產生）
 *    data-study-page="subject" data-subject="history" → 專區頁 / DSE 試卷庫
 *    data-study-page="room"                → Study Room（只畫頁首；任務欄交畀 study-tasks.js）
 *
 *  v28：rest／workspace／custom 只係要頁首同頁尾，已改用細檔 study-header.js
 *  （唔使為咗幾個字串下載成個 study-core.js）。
 *
 *  資料來源：data-study.js（study.html 會連 data.js 一齊載入）。
 *  刻意不共用 script.js —— 那個是主頁用的，會去找主頁才有的元素。
 * ========================================================================== */
/* ============================================================================
 *  study.js —— 溫習相關頁面的共用程式
 * ----------------------------------------------------------------------------
 *  一個檔案同時處理幾種頁面，用 <body> 上的 data 屬性區分：
 *
 *    <body data-study-page="hub">                  → 溫習中轉頁（study.html）
 *    <body data-study-page="subject" data-subject="history">
 *                                                  → 專區頁（history.html / chinese.html）
 *    <body data-study-page="room">                 → Study Room（study-room.html，頁首＋任務欄）
 *
 *  所有文字與書單都來自 data.js：
 *    study.subjects  中轉頁要列哪些專區
 *    study.ui        各專區頁面共用的按鈕文字
 *    <key>           各專區的書單（key 對應 data-subject）
 *
 *  刻意不共用 script.js —— 那個是主頁用的，會去找主頁才有的元素。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const UI = (D && D.study && D.study.ui) || {};
  const PAGE = document.body.getAttribute('data-study-page') || 'hub';
  const KEY = document.body.getAttribute('data-subject') || '';
  const SUBJECT = (D && KEY && D[KEY]) || null;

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

  function setText(id, v) {
    const n = document.getElementById(id);
    if (n) n.textContent = v || '';
  }

  function fmtMB(bytes) {
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 內聯 SVG sprite 圖示（study.html 的 <symbol id="i-...">） */
  function icon(name) {
    return '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  /* ── 頁首（兩種頁面共用）──────────────────────────────────────────────── */
  function renderHeader(cfg, backHref, backLabel) {
    setText('sub-title', cfg && cfg.title);
    setText('sub-sub', cfg && cfg.subtitle);
    setText('sub-desc', cfg && cfg.description);

    const back = document.getElementById('sub-back');
    if (back) {
      back.href = backHref;
      back.textContent = backLabel;
    }
    document.title = ((cfg && cfg.title) || '溫習') + ' — ciallo';
  }

  /* ── 閱讀器（只有專區頁會用到）────────────────────────────────────────── */
  function markCurrent(file) {
    document.querySelectorAll('.book').forEach(function (n) {
      n.classList.toggle('is-current', file !== null && n.dataset.file === file);
    });
  }

  function openReader(book) {
    const reader = document.getElementById('reader');
    const frame = document.getElementById('reader-frame');
    if (!reader || !frame) return;

    setText('reader-title', book.title);

    const open = document.getElementById('reader-open');
    if (open) open.href = book.file;

    // 跨網域的檔案（例如 Cloudflare R2 的 PDF）瀏覽器會忽略 download 屬性，
    // 按下去只會開啟，不會下載。所以那種情況改成「開啟 PDF」並開新分頁，
    // 不要讓按鈕寫著「下載」卻做不到。
    const dl = document.getElementById('reader-download');
    if (dl) {
      dl.href = book.file;
      const remote = /^https?:/i.test(book.file);
      if (remote) {
        dl.removeAttribute('download');
        dl.setAttribute('target', '_blank');
        dl.setAttribute('rel', 'noopener noreferrer');
        dl.textContent = UI.remoteOpenLabel || '開啟 PDF ↗';
        dl.title = '這個檔案放在外部空間，瀏覽器不允許強制下載，會開新分頁顯示';
      } else {
        dl.setAttribute('download', '');
        dl.removeAttribute('target');
        dl.textContent = UI.downloadLabel || '下載 PDF';
        dl.removeAttribute('title');
      }
    }

    // #view=FitH 請瀏覽器盡量把頁面寬度撐滿；支援的瀏覽器會照做
    frame.src = book.file + '#view=FitH&toolbar=1';
    reader.hidden = false;
    markCurrent(book.file);

    try { reader.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { reader.scrollIntoView(); }
  }

  function closeReader() {
    const reader = document.getElementById('reader');
    const frame = document.getElementById('reader-frame');
    // 指向空白頁，停止 PDF 繼續載入（不然會一直吃流量）
    if (frame && frame.getAttribute('src') !== 'about:blank') frame.src = 'about:blank';
    if (reader) reader.hidden = true;
    markCurrent(null);
  }

  /* ── 中轉頁：hero 標語（issue 細線、引言、meta、按鈕）────────────────── */
  function renderHubHero(cfg) {
    const box = document.getElementById('banner-content');
    if (!box) return;

    const dc = (D && D.dseCountdown) || {};
    const target = dc.targetISO ? new Date(dc.targetISO) : null;
    const hasTarget = !!(target && !isNaN(target.getTime()));
    const subjects = (cfg && cfg.subjects) || [];
    const exams = (dc.exams || []).filter(function (e) {
      return e && e.date && !isNaN(new Date(e.date).getTime());
    });

    /* Issue 細線：期數／月份年份／距開考天數（天數由 renderCountdown 的 tick 更新） */
    const issue = el('div', { class: 'issue-line' }, [
      el('span', { text: 'Issue 01 — Study Log' }),
      el('span', { text: new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' }) })
    ]);
    if (hasTarget) {
      const ms = target.getTime() - Date.now();
      issue.appendChild(el('span', {
        id: 'hero-days',
        text: ms <= 0 ? '已開考' : '距開考 ' + Math.max(0, Math.floor(ms / DAY)) + ' 天'
      }));
    }

    /* 引言：cfg.description，將「筆記」兩個字用珊瑚色螢光筆間低 */
    const desc = (cfg && cfg.description) || '選一科進去，筆記都在裡面。';
    const quote = el('p', { class: 'hero__quote' });
    if (desc.indexOf('筆記') >= 0) quote.innerHTML = esc(desc).replace('筆記', '<em>筆記</em>');
    else quote.textContent = desc;

    /* meta：年份 HKDSE 考生／應考科目數／專區數（全部由 data-study.js 計出嚟） */
    const meta = el('div', { class: 'hero__meta' });
    const items = [];
    const yearMatch = /(20\d{2})/.exec(dc.title || '') || (hasTarget ? /(20\d{2})/.exec(dc.targetISO) : null);
    if (yearMatch) items.push({ on: true, text: yearMatch[1] + ' HKDSE 考生' });
    if (exams.length) {
      const names = [];
      exams.forEach(function (e) { if (names.indexOf(e.subject) < 0) names.push(e.subject); });
      items.push({ text: names.length + ' 個應考科目' });
    }
    if (subjects.length) items.push({ text: subjects.length + ' 個溫習專區' });
    items.forEach(function (it, i) {
      if (i) meta.appendChild(el('i', { class: 'dot' }));
      meta.appendChild(el('span', null, [it.on ? el('i', { class: 'on' }) : null, it.text]));
    });

    /* 按鈕 */
    const actions = el('div', { class: 'hero__actions' }, [
      el('a', { class: 'btn-ink', href: '#sec-zones', html: '從學科開始 ' + icon('down') }),
      exams.length ? el('a', { class: 'link-underline', href: '#sec-schedule', text: '考試日程 →' }) : null
    ]);

    box.innerHTML = '';
    box.appendChild(issue);
    box.appendChild(quote);
    if (items.length) box.appendChild(meta);
    box.appendChild(actions);
  }

  /* ── 中轉頁：專區目錄（8 格等比例；前 4 格學科、後 4 格工具與休息）────────── */
  const HUB_SUBJECT_KEYS = { chinese: 1, english: 1, history: 1, dse: 1 };

  function renderHub() {
    const box = document.getElementById('study-list');
    if (!box) return;

    const cfg = D && D.study;
    const subjects = (cfg && cfg.subjects) || [];
    box.innerHTML = '';
    if (!subjects.length) {
      box.appendChild(el('p', { class: 'noscript-note', text: 'data.js 裡沒有 study.subjects。' }));
      return;
    }

    let nSubject = 0, nTool = 0;

    subjects.forEach(function (s, i) {
      const conf = D[s.key];
      let count = (conf && conf.books) ? conf.books.length : 0;
      /* 英文專區冇 books：直接數字庫入面嘅單字數 */
      if (s.key === 'english' && D.english && D.english.words) {
        count = D.english.words.length;
      }
      /* 休息區冇 books，數量直接數 music 的曲目 */
      if (s.key === 'rest' && D.music && D.music.albums) {
        count = D.music.albums.reduce(function (sum, a) {
          return sum + ((a.tracks || []).length);
        }, 0);
      }
      const unit = s.unit || '份筆記';
      const isSoon = count === 0 && !s.meta;
      const metaText = s.meta || (count > 0 ? (count + ' ' + unit) : (s.emptyMeta || '尚未加入'));
      const group = HUB_SUBJECT_KEYS[s.key] ? 'subject' : 'tool';
      if (group === 'subject') nSubject++; else nTool++;

      /* 底部狀態：珊瑚大數字（12 份筆記）／虛線「尚未加入」／實線文字標籤（可選打字） */
      let metaEl;
      const num = /^(\d+)\s*(.*)$/.exec(metaText);
      if (isSoon) metaEl = el('span', { class: 'zone__soon', text: metaText });
      else if (num) metaEl = el('span', { class: 'zone__count' }, [el('b', { text: num[1] }), num[2]]);
      else metaEl = el('span', { class: 'zone__tag', text: metaText });

      const glyph = s.seal || s.icon || '書';
      const latin = /^[A-Za-z]$/.test(glyph);

      box.appendChild(el('a', {
        class: 'zone' + (isSoon ? ' zone--soon' : ''),
        href: s.page || '#',
        dataset: { group: group }
      }, [
        el('span', { class: 'zone__top' }, [
          el('span', { class: 'zone__seal' + (latin ? ' zone__seal--latin' : ''), 'aria-hidden': 'true', text: glyph }),
          el('span', { class: 'zone__no', text: pad2(i + 1) })
        ]),
        el('span', { class: 'zone__name', text: s.name || s.key }),
        el('span', { class: 'zone__desc', text: s.description || '' }),
        el('span', { class: 'zone__foot' }, [
          metaEl,
          el('span', { class: 'zone__go', 'aria-hidden': 'true', html: icon('arrow') })
        ])
      ]));
    });

    /* tabs 數目與說明文字跟資料更新 */
    const tabs = document.getElementById('zone-filter');
    if (tabs) {
      [['all', subjects.length], ['subject', nSubject], ['tool', nTool]].forEach(function (pair) {
        const em = tabs.querySelector('button[data-filter="' + pair[0] + '"] em');
        if (em) em.textContent = String(pair[1]);
      });
    }
    const zd = document.getElementById('zones-desc');
    if (zd) {
      zd.textContent = '共 ' + subjects.length + ' 個專區，一格一個：前 ' + nSubject +
        ' 格是學科筆記與試卷庫，後 ' + nTool + ' 格是工具與休息。';
    }

    initZoneFilter();
  }

  /* 篩選 tabs：全部／學科／工具與休息 —— 只係隱藏唔符合的格仔 */
  function initZoneFilter() {
    const tabs = document.getElementById('zone-filter');
    if (!tabs) return;
    const cards = document.querySelectorAll('#study-list .zone');
    const btns = tabs.querySelectorAll('button[data-filter]');
    Array.prototype.forEach.call(btns, function (btn) {
      btn.addEventListener('click', function () {
        const f = btn.getAttribute('data-filter');
        Array.prototype.forEach.call(btns, function (b) {
          const on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(cards, function (c) {
          c.hidden = !(f === 'all' || c.getAttribute('data-group') === f);
        });
      });
    });
  }

  /* ── 專區頁：書單 ─────────────────────────────────────────────────────── */
  /* books 可以外部傳進來（DSE 頁用來套用科目／搜尋篩選），不傳就用全部 */
  function renderList(only) {
    const list = document.getElementById('history-list');
    if (!list) return;
    list.innerHTML = '';

    if (!SUBJECT) {
      list.appendChild(el('p', {
        class: 'reader__hint',
        text: UI.missingText || '找不到這個專區的資料。'
      }));
      return;
    }

    const books = only || SUBJECT.books || [];

    if (!books.length) {
      list.appendChild(el('p', {
        class: 'reader__hint',
        text: (SUBJECT.ui && SUBJECT.ui.emptyText) || UI.emptyText || '這個專區的清單還沒加入。'
      }));
      return;
    }

    // 依 level 分組，保持陣列原本的順序
    const groups = [];
    books.forEach(function (b, i) {
      let g = groups.filter(function (x) { return x.level === b.level; })[0];
      if (!g) { g = { level: b.level, items: [] }; groups.push(g); }
      g.items.push({ book: b, index: i });
    });

    groups.forEach(function (g) {
      // 份數很多時改成多欄排列，不然一張一張往下排，頁面會很長。
      const dense = books.length > 24;
      const grid = el('div', { class: 'books' + (dense ? ' books--dense' : '') });

      g.items.forEach(function (it) {
        const b = it.book;
        const btn = el('button', {
          class: 'book',
          type: 'button',
          dataset: { file: b.file },
          'aria-label': '閱讀《' + b.title + '》'
        }, [
          el('span', { class: 'book__no', 'aria-hidden': 'true', text: String(it.index + 1).padStart(2, '0') }),
          el('span', { class: 'book__body' }, [
            el('span', { class: 'book__title', text: b.title }),
            el('span', { class: 'book__meta' }, [
              b.note ? el('span', { class: 'book__note', text: b.note }) : null,
              b.size ? el('span', { class: 'book__size', text: b.size }) : null
            ])
          ]),
          el('span', { class: 'book__go', 'aria-hidden': 'true', text: '▸' })
        ]);
        btn.addEventListener('click', function () { openReader(b); });
        grid.appendChild(btn);
      });

      list.appendChild(el('section', { class: 'section' }, [
        el('div', { class: 'section__head' }, [
          el('h2', { class: 'section__title' }, [
            el('span', { class: 'section__icon', 'aria-hidden': 'true', text: '❐' }),
            el('span', { text: g.level || '筆記' })
          ]),
          el('p', { class: 'section__desc', text: g.items.length + ' ' + (SUBJECT.unit || '本') })
        ]),
        grid
      ]));
    });
  }

  /* ── 頁尾 ─────────────────────────────────────────────────────────────── */
  function renderFooter() {
    const f = document.getElementById('sub-footer');
    if (!f) return;

    if (PAGE === 'hub') {
      const year = new Date().getFullYear();
      const updated = D && D.meta && D.meta.lastUpdated;
      f.appendChild(el('div', { class: 'footer__inner' }, [
        el('div', { class: 'footer__brand' }, [
          el('b', { text: 'ciallo' }),
          el('span', { html: 'Playlog<br>遊戲手帖' })
        ]),
        el('div', { class: 'footer__note' }, [
          el('p', { text: '溫習專區只供個人溫習使用，筆記與試卷版權歸原作者所有。' }),
          el('p', { text: 'Study Room 的計時與打卡紀錄只存在這部裝置的瀏覽器。' })
        ]),
        el('div', { class: 'footer__meta' }, [
          el('span', { text: '© ' + year + ' ciallo' }),
          el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁 ↗' }),
          updated ? el('span', { text: '最後更新 ' + updated }) : null
        ])
      ]));
    } else if (PAGE === 'room') {
      /* 暖紙版面：同 study.html 同一套 footer__inner */
      const year = new Date().getFullYear();
      const updated = D && D.meta && D.meta.lastUpdated;
      f.appendChild(el('div', { class: 'footer__inner' }, [
        el('div', { class: 'footer__brand' }, [
          el('b', { text: 'ciallo' }),
          el('span', { html: 'Playlog<br>遊戲手帖' })
        ]),
        el('div', { class: 'footer__note' }, [
          el('p', { text: 'Study Room 的計時與打卡紀錄只存在這部裝置的瀏覽器；登入後同步到你的雲端。' }),
          el('p', { text: '任務進度、每日懸賞與金幣同樣只供個人溫習使用。' })
        ]),
        el('div', { class: 'footer__meta' }, [
          el('span', { text: '© ' + year + ' ciallo' }),
          el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁 ↗' }),
          el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' }),
          updated ? el('span', { text: '最後更新 ' + updated }) : null
        ])
      ]));
    } else if (SUBJECT && document.getElementById('masthead')) {
      /* 暖紙版面專區（有 masthead 嘅新骨架）：同 study.html 同一套 footer__inner */
      const year = new Date().getFullYear();
      const updated = D && D.meta && D.meta.lastUpdated;
      f.appendChild(el('div', { class: 'footer__inner' }, [
        el('div', { class: 'footer__brand' }, [
          el('b', { text: 'ciallo' }),
          el('span', { html: 'Playlog<br>遊戲手帖' })
        ]),
        el('div', { class: 'footer__note' }, [
          el('p', { text: (SUBJECT.title || '') + '共 ' + (SUBJECT.books || []).length + ' 份資料，僅供個人溫習使用。' }),
          el('p', { text: '筆記與試卷版權歸原作者所有。' })
        ]),
        el('div', { class: 'footer__meta' }, [
          el('span', { text: '© ' + year + ' ciallo' }),
          el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁 ↗' }),
          el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' }),
          updated ? el('span', { text: '最後更新 ' + updated }) : null
        ])
      ]));
    } else if (SUBJECT) {
      /* 未改版嘅深色專區（中文／DSE 試卷庫）：保留舊版頁尾 */
      f.appendChild(el('p', {
        class: 'footer__credits',
        text: (SUBJECT.title || '') + '共 ' + SUBJECT.books.length + ' 份資料，僅供個人溫習使用。'
      }));
    }
    /* 頁尾：中轉頁／暖紙專區／Study Room 用 .footer__inner；其他頁補返舊版連結列 */
    if (PAGE !== 'hub' && PAGE !== 'room' && !(SUBJECT && document.getElementById('masthead'))) {
      f.appendChild(el('p', { class: 'footer__row' }, [
        el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁' }),
        el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' })
      ]));
    }
  }

  /* ── DSE 倒數（hero 右邊剪報卡）＋ 考試日程（02）───────────────────────── */
  const DAY = 86400000;
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function renderCountdown() {
    const box = document.getElementById('dse-countdown');
    if (!box) return;

    const cfg = (D && D.dseCountdown) || null;
    const target = cfg && cfg.targetISO ? new Date(cfg.targetISO) : null;
    const schedSec = document.getElementById('sec-schedule');
    const list = document.getElementById('exam-schedule');

    if (!cfg || !target || isNaN(target.getTime())) {
      if (schedSec) schedSec.hidden = true;   /* 沒設定就不顯示 */
      return;
    }

    const units = cfg.units || ['天', '時', '分', '秒'];
    const exams = (cfg.exams || []).map(function (e) {
      return { date: new Date(e.date), subject: e.subject, paper: e.paper };
    }).filter(function (e) { return !isNaN(e.date.getTime()); });

    const startDate = cfg.startISO ? new Date(cfg.startISO) : null;
    const hasBar = !!(startDate && !isNaN(startDate.getTime()) && startDate.getTime() < target.getTime());

    function fmtDot(d) { return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }
    function fmtMD(d) { return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; }

    /* ── 剪報卡 ── */
    box.innerHTML = '';

    const sloganEl = el('p', { class: 'qc__slogan', id: 'quest-slogan' });
    const daysEl = el('b', { text: '--' });
    const clock = el('div', { class: 'qc__clock' }, [
      el('div', { class: 'qc__big' }, [daysEl, el('span', { text: units[0] || '天' })]),
      el('div', { class: 'qc__units' }, units.slice(1, 4).map(function (u) {
        return el('div', { class: 'qc__unit' }, [el('b', { text: '--' }), el('span', { text: u })]);
      }))
    ]);
    const unitEls = clock.querySelectorAll('.qc__unit b');

    box.appendChild(el('span', { class: 'qc__tape', 'aria-hidden': 'true' }));
    box.appendChild(el('div', { class: 'qc__top' }, [
      el('span', { class: 'qc__kicker', text: 'DSE Countdown / 倒數' }),
      el('span', { class: 'qc__span', text: hasBar ? fmtDot(startDate) + ' — ' + fmtDot(target) : fmtDot(target) })
    ]));
    box.appendChild(el('h2', { class: 'qc__title', text: cfg.title || 'DSE 倒數' }));
    box.appendChild(sloganEl);
    box.appendChild(clock);

    /* 進度條：已過時間 = (現在 - 開學) / (開考 - 開學) */
    let barFill = null, barTrack = null, footEls = null;
    if (hasBar) {
      barFill = el('div', { class: 'qc__fill' });
      barTrack = el('div', {
        class: 'qc__track', id: 'quest-bar', role: 'progressbar',
        'aria-label': '由中六開學到 DSE 開考的時間進度',
        'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0'
      }, [barFill]);
      footEls = [el('span'), el('span', { class: 'is-key' }), el('span')];
      box.appendChild(el('div', { class: 'qc__prog' }, [
        el('div', { class: 'qc__prog-head' }, [
          el('span', { class: 'qc__prog-label', text: '已過時間・Time elapsed' }),
          el('span', { class: 'qc__pct' }, [el('span', { id: 'quest-pct', text: '--' }), el('small', { text: '%' })])
        ]),
        barTrack,
        el('div', { class: 'qc__prog-foot' }, footEls)
      ]));
    }

    /* 下一科 */
    const nextName = el('b', { text: '—' });
    const nextWhen = el('span', { class: 'qc__next-when' });
    box.appendChild(el('div', { class: 'qc__next' }, [
      el('span', { class: 'qc__next-label', text: '下一科' }),
      nextName,
      nextWhen
    ]));

    /* 螢幕閱讀器一句（每分鐘更新一次，唔好每秒嘈住） */
    const sr = el('p', { class: 'visually-hidden', id: 'quest-sr', 'aria-live': 'polite' });
    box.appendChild(sr);

    /* ── 考試日程 ── */
    if (list) {
      list.innerHTML = '';
      exams.forEach(function (e) {
        e.leftEl = el('span', { class: 'sched__left' });
        e.tagEl = el('span', { class: 'sched__tag', text: WD[e.date.getDay()] });
        e.el = el('li', { class: 'sched__item' }, [
          e.tagEl,
          el('span', { class: 'sched__date' }, [
            el('b', { text: (e.date.getMonth() + 1) + '/' + e.date.getDate() }),
            el('em', { text: MON[e.date.getMonth()] + ' ' + pad2(e.date.getDate()) })
          ]),
          el('span', { class: 'sched__name', text: e.subject }),
          el('span', { class: 'sched__paper', text: e.paper || '—' }),
          e.leftEl
        ]);
        list.appendChild(e.el);
      });
      if (!exams.length && schedSec) schedSec.hidden = true;

      /* 日程標題與右邊註腳都由資料計出嚟 */
      const descEl = document.getElementById('exam-schedule-desc');
      const noteEl = document.getElementById('exam-schedule-note');
      if (exams.length && descEl) {
        const a = exams[0], z = exams[exams.length - 1];
        descEl.textContent = exams.length + ' 場考試，由 ' + fmtMD(a.date) + a.subject +
          '開始，到 ' + fmtMD(z.date) + z.subject + '結束。';
      }
      if (exams.length && noteEl) {
        const sameMonth = exams.every(function (e) {
          return e.date.getFullYear() === exams[0].date.getFullYear() &&
            e.date.getMonth() === exams[0].date.getMonth();
        });
        noteEl.textContent = sameMonth
          ? '全部在 ' + exams[0].date.getFullYear() + ' 年 ' + (exams[0].date.getMonth() + 1) + ' 月・共 ' + exams.length + ' 場'
          : '共 ' + exams.length + ' 場';
      }
    }

    /* ── 每秒更新 ── */
    const heroDays = document.getElementById('hero-days');
    let lastMinute = -1;

    function pickSlogan(daysLeft) {
      const sl = (cfg.slogans || []).slice().sort(function (a, b) { return a.untilDays - b.untilDays; });
      for (let i = 0; i < sl.length; i++) {
        if (daysLeft <= sl[i].untilDays) return sl[i].text;
      }
      return sl.length ? sl[sl.length - 1].text : '';
    }

    function tick() {
      const now = Date.now();
      const ms = target.getTime() - now;

      if (ms <= 0) {
        daysEl.textContent = '00';
        unitEls.forEach(function (c) { c.textContent = '00'; });
        sloganEl.textContent = cfg.doneText || '';
        if (heroDays) heroDays.textContent = '已開考';
      } else {
        const daysLeft = Math.floor(ms / DAY);
        const h = Math.floor(ms % DAY / 3600000);
        const m = Math.floor(ms % 3600000 / 60000);
        const s = Math.floor(ms % 60000 / 1000);
        daysEl.textContent = String(daysLeft);
        const small = [h, m, s];
        unitEls.forEach(function (c, i) { if (small[i] !== undefined) c.textContent = pad2(small[i]); });
        sloganEl.textContent = pickSlogan(daysLeft);
        if (heroDays) heroDays.textContent = '距開考 ' + daysLeft + ' 天';

        /* 螢幕閱讀器：每分鐘更新一次就好 */
        const minute = Math.floor(ms / 60000);
        if (minute !== lastMinute) {
          lastMinute = minute;
          sr.textContent = '距離 ' + (cfg.targetLabel || '') + ' 開考還有 ' +
            daysLeft + ' 天 ' + h + ' 小時 ' + m + ' 分鐘。';
        }
      }

      /* 進度條 */
      if (barFill && startDate) {
        const t0 = startDate.getTime(), t1 = target.getTime();
        const total = t1 - t0;
        const elapsed = Math.max(0, Math.min(total, now - t0));
        const ratio = total > 0 ? elapsed / total : 0;
        barFill.style.width = (ratio * 100).toFixed(2) + '%';
        const pctNum = box.querySelector('#quest-pct');
        if (pctNum) pctNum.textContent = String(Math.round(ratio * 1000) / 10);
        if (barTrack) barTrack.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
        if (footEls) {
          const totalDays = Math.round(total / DAY);
          const elapsedDays = Math.floor(elapsed / DAY);
          const leftDays = Math.max(0, Math.floor((t1 - now) / DAY));
          footEls[0].textContent = '已過 ' + elapsedDays + ' 天';
          footEls[1].textContent = '剩 ' + leftDays + ' 天';
          footEls[2].textContent = '全程 ' + totalDays + ' 天';
        }
      }

      /* 日程每一場：已考／今天／還有 N 天；第一個未考嘅做「下一科」 */
      let next = null;
      exams.forEach(function (e, i) {
        const start = e.date.getTime();
        const left = Math.floor((start - now) / DAY);
        const done = now >= start + DAY;
        if (done) {
          e.el.classList.add('is-done');
          e.el.classList.remove('is-today', 'is-next');
          e.leftEl.textContent = '已考';
          e.tagEl.textContent = WD[e.date.getDay()];
        } else if (left <= 0) {
          e.el.classList.remove('is-done');
          e.el.classList.add('is-today');
          e.leftEl.textContent = '今天';
          if (!next) next = { e: e, left: 0, idx: i };
        } else {
          e.el.classList.remove('is-done', 'is-today');
          e.leftEl.innerHTML = '還有 <b>' + left + '</b> 天';
          if (!next) next = { e: e, left: left, idx: i };
        }
      });
      if (next) {
        exams.forEach(function (e, i) { e.el.classList.toggle('is-next', i === next.idx); });
        exams[next.idx].tagEl.textContent = '下一科・' + WD[exams[next.idx].date.getDay()];
        nextName.textContent = next.e.subject + (next.e.paper ? '・' + next.e.paper : '');
        nextWhen.innerHTML = fmtMD(next.e.date) + '・' + (next.left === 0 ? '就是今天' : '還有 <b>' + next.left + '</b> 天');
      } else if (exams.length) {
        exams.forEach(function (e) { e.el.classList.remove('is-next'); });
        nextName.textContent = '全部考完 ✓';
        nextWhen.textContent = '';
      }
    }

    tick();
    /* 每秒更新；分頁在背景時瀏覽器會自動減慢，不影響正確性 */
    setInterval(tick, 1000);
  }

  /* ── 中轉頁：masthead 互動（「更多」下拉、手機選單）─────────────────────── */
  function initHubUi() {
    const head = document.getElementById('masthead');
    const moreBtn = document.getElementById('nav-more-btn');
    const morePanel = document.getElementById('nav-more');
    const menuBtn = document.getElementById('menu-btn');
    const menu = document.getElementById('mobile-menu');

    function setMore(open) {
      if (!morePanel || !moreBtn) return;
      morePanel.hidden = !open;
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    function setMenu(open) {
      if (!menu || !menuBtn) return;
      menu.hidden = !open;
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (moreBtn && morePanel) {
      moreBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const open = morePanel.hidden;
        setMenu(false);
        setMore(open);
      });
    }
    if (menuBtn && menu) {
      menuBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const open = menu.hidden;
        setMore(false);
        setMenu(open);
      });
      menu.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('a')) setMenu(false);
      });
    }
    document.addEventListener('click', function (ev) {
      if (morePanel && !morePanel.hidden) {
        const inside = morePanel.contains(ev.target) || (moreBtn && moreBtn.contains(ev.target));
        if (!inside) setMore(false);
      }
      if (menu && !menu.hidden && head && !head.contains(ev.target)) setMenu(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { setMore(false); setMenu(false); }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 960) { setMore(false); setMenu(false); }
    });
  }

  /* ── DSE 試卷庫：左側科目欄 + 搜尋／年份篩選 ───────────────────────────── */
  function renderDse() {
    const side = document.getElementById('dse-side');
    const tools = document.getElementById('dse-tools');
    const cfg = SUBJECT || {};
    const subjects = cfg.subjects || [];
    const books = cfg.books || [];
    const dui = cfg.ui || {};

    /* 沒有科目設定就退回單純一份清單（其他專區也是這樣） */
    if (!side || !tools || !subjects.length) {
      renderList();
      return;
    }

    const state = { subject: subjects[0].key, q: '', year: 'all' };
    const searching = function () { return !!(state.q.trim() || state.year !== 'all'); };
    const booksOf = function (s) {
      return books.filter(function (b) { return s.groups.indexOf(b.level) >= 0; });
    };

    /* ── 搜尋框 + 年份 ── */
    const input = el('input', {
      class: 'dse-search__input',
      id: 'dse-search',
      type: 'search',
      placeholder: dui.searchPlaceholder || '搜尋…',
      'aria-label': '搜尋試卷'
    });

    const years = [];
    books.forEach(function (b) {
      const m = /^(20\d\d)/.exec(b.title || '');
      if (m && years.indexOf(m[1]) < 0) years.push(m[1]);
    });
    years.sort();

    const yearSel = el('select', {
      class: 'dse-search__year', id: 'dse-year', 'aria-label': '依年份篩選'
    }, [el('option', { value: 'all', text: dui.yearAll || '全部年份' })].concat(
      years.map(function (y) { return el('option', { value: y, text: y }); })
    ));

    const clearBtn = el('button', {
      class: 'dse-search__clear', type: 'button', text: dui.clearLabel || '清除'
    });

    tools.appendChild(el('div', { class: 'dse-search' }, [input, yearSel, clearBtn]));
    const note = el('p', { class: 'dse-search__note' });
    note.hidden = true;
    tools.appendChild(note);

    /* ── 左側科目欄（手機時是橫向分頁）── */
    function paintSide() {
      side.innerHTML = '';
      const inSearch = searching();
      side.setAttribute('aria-label', inSearch ? '科目（搜尋中）' : '科目');
      subjects.forEach(function (s) {
        const active = !inSearch && s.key === state.subject;
        const btn = el('button', {
          class: 'dse-tab' + (active ? ' is-active' : ''),
          type: 'button',
          'aria-pressed': active ? 'true' : 'false'
        }, [
          el('span', { class: 'dse-tab__icon', 'aria-hidden': 'true', text: s.icon || '卷' }),
          el('span', { class: 'dse-tab__body' }, [
            el('span', { class: 'dse-tab__name', text: s.name }),
            el('span', { class: 'dse-tab__count', text: booksOf(s).length + ' 份' })
          ])
        ]);
        btn.addEventListener('click', function () {
          state.subject = s.key;
          state.q = '';
          state.year = 'all';
          input.value = '';
          yearSel.value = 'all';
          paintSide();
          paintList();
        });
        side.appendChild(btn);
      });
    }

    /* ── 清單 ── */
    function paintList() {
      const q = state.q.trim().toLowerCase();
      const inSearch = searching();
      let list;

      if (!inSearch) {
        const s = subjects.filter(function (x) { return x.key === state.subject; })[0] || subjects[0];
        list = booksOf(s);
      } else {
        /* 搜尋時跨科目找，不受目前分頁限制 */
        list = books.filter(function (b) {
          if (state.year !== 'all' && (b.title || '').indexOf(state.year) < 0) return false;
          if (!q) return true;
          const hay = (b.level + ' ' + b.title + ' ' + (b.note || '')).toLowerCase();
          return hay.indexOf(q) >= 0;
        });
      }

      if (inSearch) {
        note.hidden = false;
        note.textContent = (dui.searchNote || '') + '（' + list.length + ' 份）';
      } else {
        note.hidden = true;
        note.textContent = '';
      }

      renderList(list);
    }

    input.addEventListener('input', function () { state.q = input.value; paintSide(); paintList(); });
    yearSel.addEventListener('change', function () { state.year = yearSel.value; paintSide(); paintList(); });
    clearBtn.addEventListener('click', function () {
      state.q = '';
      state.year = 'all';
      input.value = '';
      yearSel.value = 'all';
      paintSide();
      paintList();
      input.focus();
    });

    paintSide();
    paintList();
  }

  /* ── 啟動 ─────────────────────────────────────────────────────────────── */
  function init() {
    if (PAGE === 'hub') {
      const cfg = (D && D.study) || { title: '溫習' };
      renderHeader(cfg, 'index.html', '← 回到主頁');
      renderHubHero(cfg);
      renderCountdown();
      renderHub();
      initHubUi();
    } else if (PAGE === 'room') {
      const cfg = (D && D.studyRoom) || { title: 'Study Room' };
      renderHeader(cfg, 'study.html', '← 回到溫習');
      if (document.getElementById('masthead')) initHubUi();
      /* 任務欄同雲端同步由 study-tasks.js 接手 */
    } else {
      renderHeader(
        SUBJECT || { title: '找不到專區' },
        'study.html',
        UI.backLabel || '← 回到溫習'
      );
      if (KEY === 'dse') renderDse();
      else renderList();
      if (document.getElementById('masthead')) initHubUi();

      // 共用文字
      const open = document.getElementById('reader-open');
      if (open && UI.openLabel) open.textContent = UI.openLabel;
      const dl = document.getElementById('reader-download');
      if (dl && UI.downloadLabel) dl.textContent = UI.downloadLabel;
      const closeBtn = document.getElementById('reader-close');
      if (closeBtn && UI.closeLabel) closeBtn.textContent = UI.closeLabel;
      const hint = document.getElementById('reader-hint');
      if (hint && UI.readerHint) hint.textContent = UI.readerHint;

      if (closeBtn) closeBtn.addEventListener('click', closeReader);
      document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape') return;
        const reader = document.getElementById('reader');
        if (reader && !reader.hidden) closeReader();
      });
    }

    renderFooter();
  }

  /* v25：呢個檔喺 </body> 前載入，頁首／頁尾 DOM 已經 parse 好，直接 init
     可以喺瀏覽器首次繪製之前畫好內容（唔使等 DOMContentLoaded），
     消除「空殼先 paint、JS 後補內容」造成嘅 layout shift（CLS）。
     如果將來將 script 搬去 <head>／defer，搵唔到 host 就會照舊等 DOMContentLoaded。 */
  if (document.getElementById('sub-title') || document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

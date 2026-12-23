/* ============================================================================
 *  study.js —— 溫習相關頁面的共用程式
 * ----------------------------------------------------------------------------
 *  一個檔案同時處理幾種頁面，用 <body> 上的 data 屬性區分：
 *
 *    <body data-study-page="hub">                  → 溫習中轉頁（study.html）
 *    <body data-study-page="subject" data-subject="history">
 *                                                  → 專區頁（history.html / chinese.html）
 *    <body data-study-page="room">                 → Study Room（study-room.html，頁首＋任務欄）
 *    <body data-study-page="rest">                 → 休息區（rest.html，頁首）
 *    <body data-study-page="workspace">            → 工作區（workspace.html，頁首；分頁由 workspace.js 處理）
 *    <body data-study-page="custom">               → 自訂任務（custom-task.html，頁首；內容由 custom-task.js 處理）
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

  /* ── 中轉頁：列出所有專區 ─────────────────────────────────────────────── */
  function renderHub() {
    const box = document.getElementById('study-list');
    if (!box) return;

    const cfg = D && D.study;
    const subjects = (cfg && cfg.subjects) || [];
    if (!subjects.length) {
      box.appendChild(el('p', { class: 'reader__hint', text: 'data.js 裡沒有 study.subjects。' }));
      return;
    }

    const grid = el('div', { class: 'subjects' });
    subjects.forEach(function (s) {
      const conf = D[s.key];
      let count = (conf && conf.books) ? conf.books.length : 0;
      /* 休息區冇 books，數量直接數 music 的曲目 */
      if (s.key === 'rest' && D.music && D.music.albums) {
        count = D.music.albums.reduce(function (sum, a) {
          return sum + ((a.tracks || []).length);
        }, 0);
      }
      // 單位詞可以各自設定（筆記 / 試卷…），沒設定就用「份筆記」
      const unit = s.unit || '份筆記';
      const meta = s.meta || (count > 0 ? (count + ' ' + unit) : (s.emptyMeta || '尚未加入'));

      const card = el('a', { class: 'subject', href: s.page || '#' }, [
        el('span', { class: 'subject__icon', 'aria-hidden': 'true', text: s.icon || '書' }),
        el('span', { class: 'subject__body' }, [
          el('span', { class: 'subject__name', text: s.name || s.key }),
          el('span', { class: 'subject__desc', text: s.description || '' }),
          el('span', { class: 'subject__meta', text: meta })
        ]),
        el('span', { class: 'subject__go', 'aria-hidden': 'true', text: '▸' })
      ]);
      grid.appendChild(card);
    });

    box.appendChild(grid);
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
      const n = (D && D.study && D.study.subjects) ? D.study.subjects.length : 0;
      f.appendChild(el('p', { class: 'footer__credits', text: '目前有 ' + n + ' 個專區。' }));
    } else if (PAGE === 'room') {
      f.appendChild(el('p', { class: 'footer__credits', text: '讀書紀錄只存放在這部裝置的瀏覽器。' }));
    } else if (PAGE === 'rest') {
      f.appendChild(el('p', { class: 'footer__credits', text: '聽下歌，休息夠再返去溫習。' }));
    } else if (PAGE === 'workspace') {
      f.appendChild(el('p', { class: 'footer__credits', text: '小工具：到站預報、CS2 XP 計算器。' }));
    } else if (PAGE === 'custom') {
      f.appendChild(el('p', { class: 'footer__credits', text: '相片只作 AI 辨識用，辨識後即刪；文字紀錄永久保留。' }));
    } else if (SUBJECT) {
      f.appendChild(el('p', {
        class: 'footer__credits',
        text: (SUBJECT.title || '') + '共 ' + SUBJECT.books.length + ' 份資料，僅供個人溫習使用。'
      }));
    }
    f.appendChild(el('p', { class: 'footer__row' }, [
      el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁' }),
      el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' })
    ]));
  }

  /* ── DSE 倒計時 ───────────────────────────────────────────────────────── */
  const DAY = 86400000;

  function renderCountdown() {
    const box = document.getElementById('dse-countdown');
    if (!box) return;

    const cfg = (D && D.dseCountdown) || null;
    const target = cfg && cfg.targetISO ? new Date(cfg.targetISO) : null;
    if (!cfg || !target || isNaN(target.getTime())) return;   /* 沒設定就不顯示 */

    const units = cfg.units || ['天', '時', '分', '秒'];

    /* ── 外框 ── */
    const wrap = el('div', { class: 'quest' });

    /* 左：標題 */
    const head = el('div', { class: 'quest__head' });
    head.appendChild(el('p', { class: 'quest__kicker', text: cfg.kicker || 'MAIN QUEST' }));
    head.appendChild(el('h2', { class: 'quest__title' }, [
      el('span', { class: 'quest__icon', 'aria-hidden': 'true', text: cfg.icon || '⚔️' }),
      el('span', { text: cfg.title || 'DSE 倒數' })
    ]));
    head.appendChild(el('p', { class: 'quest__slogan', id: 'quest-slogan' }));

    /* 中：倒數 */
    const clock = el('div', { class: 'quest__clock' });
    const cells = [];
    units.forEach(function (u, i) {
      const num = el('span', { class: 'quest__num', text: '--' });
      cells.push(num);
      clock.appendChild(el('div', { class: 'quest__cell' }, [
        num,
        el('span', { class: 'quest__unit', text: u })
      ]));
    });
    /* 螢幕閱讀器用的一句話（每秒更新會很吵，所以用 aria-live 只在分鐘變動時更新） */
    const sr = el('p', { class: 'visually-hidden', id: 'quest-sr', 'aria-live': 'polite' });

    /* 右：下一科 */
    const side = el('div', { class: 'quest__side' });
    const nextBox = el('div', { class: 'quest__next' });
    nextBox.appendChild(el('p', { class: 'quest__next-label', text: '下一科' }));
    const nextName = el('p', { class: 'quest__next-name', id: 'quest-next' });
    const nextWhen = el('p', { class: 'quest__next-when', id: 'quest-next-when' });
    nextBox.appendChild(nextName);
    nextBox.appendChild(nextWhen);
    side.appendChild(nextBox);

    wrap.appendChild(head);
    wrap.appendChild(clock);
    wrap.appendChild(side);

    /* ── Boss 血條 / 任務進度條 ──
     * 進度 = (現在 - 起點) / (終點 - 起點)
     * 起點是中六開學（2026-09-01），終點是第一科開考（2027-04-08）。
     */
    const startDate = cfg.startISO ? new Date(cfg.startISO) : null;
    const hasBar = !!(startDate && !isNaN(startDate.getTime()) && startDate.getTime() < target.getTime());
    let barFill = null, barPct = null, barFoot = null, barTrack = null;
    if (hasBar) {
      const bar = el('div', { class: 'quest__bar' }, [
        el('div', { class: 'quest__bar-head' }, [
          el('span', { class: 'quest__bar-label', text: cfg.progressLabel || 'QUEST PROGRESS' }),
          el('span', { class: 'quest__bar-right' }, [
            el('span', { class: 'quest__bar-pct', id: 'quest-pct', text: '--%' }),
            el('span', { class: 'quest__bar-suffix', text: cfg.progressSuffix || '' })
          ])
        ]),
        el('div', {
          class: 'quest__bar-track',
          id: 'quest-bar',
          role: 'progressbar',
          'aria-label': '由中六開學到 DSE 開考的時間進度',
          'aria-valuemin': '0',
          'aria-valuemax': '100',
          'aria-valuenow': '0'
        }, [
          el('div', { class: 'quest__bar-fill', id: 'quest-fill' })
        ]),
        el('p', { class: 'quest__bar-foot', id: 'quest-bar-foot' })
      ]);
      wrap.appendChild(bar);
      /* ⚠ 這裡不能用 document.getElementById —— wrap 還沒插進文件，
         要從 wrap 自己找。 */
      barFill = wrap.querySelector('#quest-fill');
      barPct = wrap.querySelector('#quest-pct');
      barFoot = wrap.querySelector('#quest-bar-foot');
      barTrack = wrap.querySelector('#quest-bar');
    }

    box.appendChild(wrap);
    box.appendChild(sr);

    /* ── 任務清單 ── */
    const exams = (cfg.exams || []).map(function (e) {
      return { date: new Date(e.date), subject: e.subject, paper: e.paper };
    }).filter(function (e) { return !isNaN(e.date.getTime()); });

    let list = null;
    if (exams.length) {
      list = el('ol', { class: 'quests' });
      exams.forEach(function (e) {
        const li = el('li', { class: 'quest-item', dataset: {} }, [
          el('span', { class: 'quest-item__date', text: fmtDate(e.date) }),
          el('span', { class: 'quest-item__subject', text: e.subject + (e.paper ? '・' + e.paper : '') }),
          el('span', { class: 'quest-item__left' })
        ]);
        list.appendChild(li);
        e.el = li;
      });
      wrap.appendChild(list);   /* 放進 banner 裡面，跟其他內容同一張卡 */
    }

    /* ── 更新 ── */
    const sloganEl = document.getElementById('quest-slogan');
    let lastMinute = -1;

    function pickSlogan(daysLeft) {
      const s = (cfg.slogans || []).slice().sort(function (a, b) { return a.untilDays - b.untilDays; });
      for (let i = 0; i < s.length; i++) {
        if (daysLeft <= s[i].untilDays) return s[i].text;
      }
      return s.length ? s[s.length - 1].text : '';
    }

    function tick() {
      const now = Date.now();
      const ms = target.getTime() - now;

      if (ms <= 0) {
        cells.forEach(function (c) { c.textContent = '00'; });
        if (sloganEl) sloganEl.textContent = cfg.doneText || '';
        if (nextName) nextName.textContent = '—';
        if (nextWhen) nextWhen.textContent = '';
      } else {
        const d = Math.floor(ms / DAY);
        const h = Math.floor(ms % DAY / 3600000);
        const m = Math.floor(ms % 3600000 / 60000);
        const s = Math.floor(ms % 60000 / 1000);
        const vals = [d, h, m, s];
        cells.forEach(function (c, i) {
          const v = vals[i];
          c.textContent = i === 0 ? String(v) : String(v).padStart(2, '0');
        });
        if (sloganEl) sloganEl.textContent = pickSlogan(d);

        /* 螢幕閱讀器：每分鐘更新一次就好 */
        const minute = Math.floor(ms / 60000);
        if (minute !== lastMinute) {
          lastMinute = minute;
          sr.textContent = '距離 ' + (cfg.targetLabel || '') + ' 開考還有 ' +
            d + ' 天 ' + h + ' 小時 ' + m + ' 分鐘。';
        }
      }

      /* ── Boss 血條：由中六開學到今天，佔全程的幾成 ── */
      if (barFill && barPct && startDate) {
        const t0 = startDate.getTime();
        const t1 = target.getTime();
        const total = t1 - t0;
        const elapsed = Math.max(0, Math.min(total, now - t0));
        const ratio = total > 0 ? elapsed / total : 0;

        barFill.style.width = (ratio * 100).toFixed(2) + '%';
        barPct.textContent = (Math.round(ratio * 1000) / 10) + '%';
        if (barTrack) barTrack.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
        if (barFoot) {
          /* 天數用 floor，跟大倒數一致 */
          const totalDays = Math.round(total / DAY);
          const elapsedDays = Math.floor(elapsed / DAY);
          const leftDays = Math.max(0, Math.floor((t1 - now) / DAY));
          barFoot.textContent = '已過 ' + elapsedDays + ' 天　・　剩 ' + leftDays +
            ' 天　・　全程 ' + totalDays + ' 天';
        }
      }

      /* 任務清單：跟大倒數用同一種算法（floor），天數才會一致 */
      if (list) {
        let next = null;
        exams.forEach(function (e) {
          const start = e.date.getTime();
          const left = Math.floor((start - now) / DAY);
          const done = now >= start + DAY;      /* 整日考完之後才算「已考」 */
          const span = e.el.querySelector('.quest-item__left');
          if (done) {
            e.el.classList.add('is-done');
            e.el.classList.remove('is-today');
            span.textContent = '已考';
          } else if (left <= 0) {
            e.el.classList.remove('is-done');
            e.el.classList.add('is-today');
            span.textContent = '今天';
            if (!next) next = { e: e, left: 0 };
          } else {
            e.el.classList.remove('is-done');
            e.el.classList.remove('is-today');
            span.textContent = left + ' 天';
            if (!next) next = { e: e, left: left };
          }
        });
        if (next) {
          if (nextName) nextName.textContent = next.e.subject + (next.e.paper ? '・' + next.e.paper : '');
          if (nextWhen) nextWhen.textContent = fmtDate(next.e.date) + '　' +
            (next.left === 0 ? '就是今天' : '還有 ' + next.left + ' 天');
        } else {
          if (nextName) nextName.textContent = '全部考完 ✓';
          if (nextWhen) nextWhen.textContent = '';
        }
      }
    }

    function fmtDate(d) {
      return (d.getMonth() + 1) + '/' + d.getDate();
    }

    tick();
    /* 每秒更新；分頁在背景時瀏覽器會自動減慢，不影響正確性 */
    setInterval(tick, 1000);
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

  /* ── 任務庫（每日 / 每週 / 可擴充週期）──────────────────────────────────
   * 資料在 data.js 的 dailyTasks.groups。每組有獨立 cycle：
   *   daily   → key `daily:2026-12-19`，每日香港凌晨 05:00 重置
   *   weekly  → key `weekly:2026-12-14`（該週週一），每週一香港凌晨 05:00 重置
   *   monthly → key `monthly:2026-12`，每月 1 號凌晨 05:00 重置（預留，加 group 即可用）
   * 全部存在 localStorage 的 ciallo:tasks:v2（登入後再同步去雲端 study/tasks.json）。
   * ──────────────────────────────────────────────────────────────────── */
  const TASK_STORE = 'ciallo:tasks:v2';
  const TASK_RESET_HOUR = 5;   /* 香港時間凌晨 5 點換日（04:59 仍屬前一日） */

  const pad2 = function (n) { return String(n).padStart(2, '0'); };

  /* 任務當日日期（香港時間，凌晨 05:00 換日；不受使用者所在地影響）。
   * offsetDays 負數=往過去。先減 5 小時再取香港日期：
   *   05:00 → 新一日；04:59 → 仍係前一日。 */
  function hkParts(offsetDays) {
    const d = new Date(Date.now() + (offsetDays || 0) * 86400000 - TASK_RESET_HOUR * 3600000);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(d);
    const g = function (t) { return parts.find(function (p) { return p.type === t; }).value; };
    return { y: +g('year'), m: +g('month'), d: +g('day') };
  }

  function ymd(p) { return p.y + '-' + pad2(p.m) + '-' + pad2(p.d); }

  /* 取该日期所属週的週一（UTC 只拿來算星期，不涉及时区）*/
  function mondayOf(p) {
    const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); // 0=日
    const back = (dow + 6) % 7; // 距週一幾多日
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d - back));
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }

  /* 某週期的 key。offset = 往前幾個週期（0=本期）。 */
  function periodKey(cycle, offset) {
    offset = offset || 0;
    if (cycle === 'monthly') {
      const p = hkParts(0);
      const total = p.y * 12 + (p.m - 1) - offset;
      return 'monthly:' + Math.floor(total / 12) + '-' + pad2(total % 12 + 1);
    }
    const step = (cycle === 'weekly') ? 7 : 1;
    const p = hkParts(-offset * step);
    return (cycle === 'weekly' ? 'weekly:' + ymd(mondayOf(p)) : 'daily:' + ymd(p));
  }

  function writeTaskStoreRaw(obj) {
    try { localStorage.setItem(TASK_STORE, JSON.stringify(obj)); return true; }
    catch (e) { return false; /* 私密模式／儲存空間不足 */ }
  }

  function writeTaskStore(obj) {
    const ok = writeTaskStoreRaw(obj);
    if (ok) {
      scheduleTaskSyncPush();
      /* 通知其他模組（例如 Study Room 每日詳情嘅「當日完成任務」）任務資料已改 */
      try { document.dispatchEvent(new CustomEvent('ciallo:tasks-updated')); } catch (e) { /* ignore */ }
    }
    return ok;
  }

  function readTaskStore() {
    let obj = {};
    try {
      const raw = localStorage.getItem(TASK_STORE);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') obj = parsed;
    } catch (e) { return {}; }

    /* 舊版 v1 係裸日期 key → 搬到 daily: */
    let migrated = false;
    Object.keys(obj).forEach(function (k) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
        if (obj['daily:' + k] === undefined) obj['daily:' + k] = obj[k];
        delete obj[k];
        migrated = true;
      }
    });
    if (migrated) writeTaskStoreRaw(obj);
    return obj;
  }

  /* ── 任務雲端同步（跨裝置；iPad／電腦共用同一 Study Room 帳戶）───────────
   *  - 雲端位置：Worker `/store?key=study/tasks.json`（R2），存
   *    { v:1, updatedAt, store: <成個 task store> }。
   *  - 本機 localStorage 係即時快取：每次本機寫入（交付／接取／切模式／重抽）
   *    會喺 350ms 後 push：先 GET 雲端 → merge（唔會蓋走其他裝置嘅交付）→
   *    寫返本機 → PUT 合併結果。
   *  - 頁面載入、focus、visibilitychange、登入／登出事件、online、每 30 秒
   *    （頁面可見時）會 pull + merge；有遠端改動就重畫任務欄。
   *  - 合併規則：id 陣列 union；repeats 取最大；proofs 按 proofKey union
   *    （同一 key 揀較新 at／較高 xp）；bounty 當日 accepted/done/manual union；
   *    xp 取本機／雲端／全部 proofs XP 總和嘅最大值。
   *  - 未登入：只寫本機，狀態「本機儲存（登入可同步）」。
   * ──────────────────────────────────────────────────────────────────────── */
  const TASKS_SYNC_KEY = 'study/tasks.json';
  const TASKS_SYNC_POLL_MS = 30000;
  let taskSyncStatus = { kind: 'local', text: '☁ 本機儲存（登入可同步）' };
  let taskSyncRunning = null;
  let taskSyncAgain = false;
  let taskSyncPushTimer = null;
  let taskSyncPollTimer = null;
  let taskSyncWired = false;

  function taskSyncClient() {
    const S = (typeof window !== 'undefined') ? window.StudySync : null;
    if (!S || typeof S.isLoggedIn !== 'function' || !S.isLoggedIn()) return null;
    if (typeof S.fetchSpecific !== 'function' || typeof S.saveSpecific !== 'function') return null;
    return S;
  }

  function paintTaskSyncStatus() {
    if (typeof document === 'undefined') return;
    const nodes = document.querySelectorAll('.qb-sync');
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].textContent = taskSyncStatus.text;
      nodes[i].className = 'qb-sync is-' + taskSyncStatus.kind;
      nodes[i].setAttribute('title',
        taskSyncStatus.kind === 'ok' ? '任務進度已同步到雲端（跨裝置）'
          : (taskSyncStatus.kind === 'error' ? '同步失敗，改動已存喺呢部裝置；下次連線再試'
            : '任務進度會同步到 Study Room 雲端（跨裝置）'));
    }
  }

  function setTaskSyncStatus(kind, text) {
    taskSyncStatus = { kind: kind, text: text };
    paintTaskSyncStatus();
  }

  function fmtHmNow() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const g = function (t) { return (parts.find(function (p) { return p.type === t; }) || {}).value || ''; };
    return g('hour') + ':' + g('minute');
  }

  function mergeIdUnion(a, b) {
    const out = [], seen = {};
    const add = function (arr) {
      if (!Array.isArray(arr)) return;
      arr.forEach(function (id) {
        if (typeof id !== 'string' || seen[id]) return;
        seen[id] = true;
        out.push(id);
      });
    };
    add(a); add(b);
    return out;
  }

  /* ── 每日懸賞槽位模型（v10）─────────────────────────────────────────────
   * 每個槽位：{ id, state: 'locked' | 'editable', origin: 'random' | 'manual', at }
   *  - 狀態規則：任務未完成（0 次交付）＝ locked（🔒 鎖定、不可修改）；完成過至少 1 次
   *    ＝ editable（🔓 可修改，可以繼續原先任務或者換其他任務）。
   *    state 每次讀取都由當日交付次數即時校正（完成即自動解鎖、未完成強制鎖定），
   *    所以重複完成、重複解鎖（idempotent）、離線同步都唔會出現矛盾狀態。
   *  - at：槽位最後一次操作時間（本地用嚴格遞增 nextBountyAt）；雲端合併逐格
   *    last-write-wins（at 大者勝；同 at 時 editable 優先，再以 id／origin 決定，
   *    冇隨機性、commutative、idempotent）。冇 at 嘅舊紀錄 fallback 用紀錄 at。
   *  - origin：manual＝自選接取（切返隨機／重抽都會保留）；random＝隨機抽出。
   *  - 紀錄保留 accepted / manual 鏡像（畀連續紀錄同舊程式讀），done 永久 union：
   *    更換槽位都唔會抹走今日已完成嘅歷史、XP 同 proof。
   * ──────────────────────────────────────────────────────────────────────── */
  function bountyRequired() {
    return (+(D && D.dailyTasks && D.dailyTasks.bounty && D.dailyTasks.bounty.acceptCount)) || 3;
  }
  function bountyMaxTimes(g) {
    const v = g && g.maxCompletions;
    return (v !== undefined && v !== null && isFinite(+v) && +v >= 1) ? Math.floor(+v) : 3;
  }
  function bountyLimitFor(g, id) {
    const pool = (g && g.pool) || [];
    const it = pool.filter(function (x) { return x.id === id; })[0];
    const v = it && it.maxCompletions;
    return (v !== undefined && v !== null && isFinite(+v) && +v >= 1) ? Math.floor(+v) : bountyMaxTimes(g);
  }
  function blankBountySlot(at) {
    return { id: null, state: 'locked', origin: '', at: Number(at) || 0 };
  }
  function nextBountyAt(prev) {
    /* 單機嚴格遞增：即使同一毫秒連續操作（連環更換／重複交付）都排到先後次序 */
    return Math.max(Date.now(), (Number(prev) || 0) + 1);
  }
  function uniqueStrings(v) {
    const out = [], seen = {};
    if (!Array.isArray(v)) return out;
    v.forEach(function (x) {
      if (typeof x !== 'string' || !x || seen[x]) return;
      seen[x] = true; out.push(x);
    });
    return out;
  }
  function syncBountyDerived(rec) {
    rec.accepted = [];
    rec.manual = [];
    (rec.slots || []).forEach(function (s) {
      if (!s || !s.id) return;
      rec.accepted.push(s.id);
      if (s.origin === 'manual') rec.manual.push(s.id);
    });
    return rec;
  }

  /* 結構解析（唔睇交付次數）：兼容 v9 前只有 accepted / manual 嘅舊紀錄 */
  function parseBountyRec(r, required) {
    const req = Math.max(1, Math.floor(+required) || 3);
    const slots = [];
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      for (let i = 0; i < req; i++) slots.push(blankBountySlot(0));
      const empty = { slots: slots, done: [], mode: '', at: 0, _dirty: false };
      return syncBountyDerived(empty);
    }
    const at = Number(r.at) || 0;
    const mode = (r.mode === 'random' || r.mode === 'manual') ? r.mode : '';
    const done = uniqueStrings(r.done);
    const acceptedRaw = uniqueStrings(r.accepted);
    const manualRaw = Array.isArray(r.manual)
      ? uniqueStrings(r.manual)
      : ((r.mode === 'manual' || !r.mode) ? acceptedRaw.slice() : []);
    let dirty = false;
    if (!Array.isArray(r.slots)) {
      dirty = true;
      for (let i = 0; i < req; i++) {
        const id = acceptedRaw[i] || null;
        let origin = '';
        if (id) origin = manualRaw.indexOf(id) >= 0 ? 'manual' : (mode === 'random' ? 'random' : 'manual');
        slots.push({ id: id, state: 'locked', origin: origin, at: id ? at : 0 });
      }
    } else {
      if (r.slots.length !== req) dirty = true;
      for (let i = 0; i < req; i++) {
        const raw = r.slots[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          if (raw !== undefined && raw !== null) dirty = true;
          slots.push(blankBountySlot(0));
          continue;
        }
        if (raw.id !== null && raw.id !== undefined && typeof raw.id !== 'string') dirty = true;
        const id = (typeof raw.id === 'string' && raw.id) ? raw.id : null;
        let state = raw.state === 'editable' ? 'editable' : 'locked';
        if (raw.state !== 'editable' && raw.state !== 'locked') dirty = true;
        let origin = raw.origin === 'manual' ? 'manual' : (raw.origin === 'random' ? 'random' : '');
        if (raw.origin !== '' && raw.origin !== 'manual' && raw.origin !== 'random') dirty = true;
        let sat = Number(raw.at) || 0;
        if (!id) {
          state = 'locked';
          if (origin) dirty = true;
          origin = '';
        } else if (!origin) {
          origin = manualRaw.indexOf(id) >= 0 ? 'manual' : (mode === 'manual' || !mode ? 'manual' : 'random');
          dirty = true;
        }
        slots.push({ id: id, state: state, origin: origin, at: sat });
      }
    }
    if (Array.isArray(r.done) && done.length !== r.done.length) dirty = true;
    const seen = {};
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!sl.id) continue;
      if (seen[sl.id]) { dirty = true; slots[i] = blankBountySlot(sl.at); }
      else seen[sl.id] = true;
    }
    const out = { slots: slots, done: done, mode: mode, at: at, _dirty: dirty };
    return syncBountyDerived(out);
  }

  function bountySlotRank(sl) {
    const x = sl || blankBountySlot(0);
    return [
      Number(x.at) || 0,
      x.state === 'editable' ? 1 : 0,
      x.id || '',
      x.origin === 'manual' ? 2 : (x.origin === 'random' ? 1 : 0)
    ];
  }
  /* 逐格 LWW：at 大者勝；同 at 揀 editable，再以 id／origin 決定（完全順序，無隨機） */
  function pickBountySlot(a, b) {
    const x = a || blankBountySlot(0), y = b || blankBountySlot(0);
    const rx = bountySlotRank(x), ry = bountySlotRank(y);
    for (let i = 0; i < rx.length; i++) {
      if (rx[i] > ry[i]) return x;
      if (rx[i] < ry[i]) return y;
    }
    return x;
  }

  function mergeBountyRecords(a, b, required) {
    if (!a && !b) return null;
    const req = Math.max(1, Math.floor(+required) || bountyRequired());
    const x = parseBountyRec(a, req), y = parseBountyRec(b, req);
    const slots = [];
    for (let i = 0; i < req; i++) slots.push(pickBountySlot(x.slots[i], y.slots[i]));
    /* 兩部裝置並發將同一 id 換入唔同槽位：保留較新嗰格，另一格清空（唔影響 done 歷史） */
    const winners = {};
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!sl.id) continue;
      if (winners[sl.id] === undefined) { winners[sl.id] = i; continue; }
      const j = winners[sl.id];
      const keep = pickBountySlot(sl, slots[j]);
      const dropIdx = (keep === sl) ? j : i;
      const keepIdx = (keep === sl) ? i : j;
      slots[dropIdx] = blankBountySlot(slots[dropIdx].at);
      slots[keepIdx] = { id: keep.id, state: keep.state, origin: keep.origin, at: keep.at };
      winners[sl.id] = keepIdx;
    }
    const done = mergeIdUnion(x.done, y.done);
    let mode;
    if (x.at > y.at) mode = x.mode || y.mode;
    else if (y.at > x.at) mode = y.mode || x.mode;
    else if (x.mode === y.mode) mode = x.mode;
    else mode = (x.mode && y.mode) ? 'manual' : (x.mode || y.mode);   /* 同時刻衝突取必做，順序無關 */
    const at = Math.max(x.at, y.at);
    const out = { slots: slots, done: done, mode: mode };
    if (at) out.at = at;
    return syncBountyDerived(out);
  }

  function bountyCountToday(store, dayKey, id) {
    const n = repeatCountFromStore(store, dayKey, id);
    if (n > 0) return n;
    const r = store && store[dayKey];
    if (r && Array.isArray(r.done) && r.done.indexOf(id) >= 0) return 1;
    return 0;
  }
  function latestBountyProofAt(store, dayKey, id) {
    const proofs = store && store.proofs;
    if (!proofs || typeof proofs !== 'object') return 0;
    const base = dayKey + ':' + id;
    let max = 0;
    for (let n = 1; n < 1000; n++) {
      const pr = proofs[proofKeyFor(base, n)];
      if (!pr) break;
      const t = Number(pr.at) || 0;
      if (t > max) max = t;
    }
    return max;
  }

  /* 由 store 校正槽位狀態：完成過（count>0）→ editable；未完成 → locked（冪等） */
  function normalizeBountyRecord(r, required, store, dayKey) {
    const req = Math.max(1, Math.floor(+required) || 3);
    const rec = parseBountyRec(r, req);
    let dirty = !!rec._dirty;
    const ref = store || {};
    rec.slots = rec.slots.map(function (sl) {
      if (!sl.id) return { id: null, state: 'locked', origin: '', at: Number(sl.at) || 0 };
      let cnt = bountyCountToday(ref, dayKey, sl.id);
      if (!cnt && rec.done.indexOf(sl.id) >= 0) cnt = 1;
      const state = cnt > 0 ? 'editable' : 'locked';
      let at = Number(sl.at) || 0;
      if (state !== sl.state) {
        dirty = true;
        if (state === 'editable') {
          const pa = latestBountyProofAt(ref, dayKey, sl.id);
          if (pa > at) at = pa;
        }
        if (!at && rec.at) at = rec.at;
      }
      return { id: sl.id, state: state, origin: sl.origin || 'random', at: at };
    });
    rec._dirty = dirty;
    return syncBountyDerived(rec);
  }

  /* 寫入格式（固定欄位；accepted / manual 鏡像由 slots 即時生成） */
  function packBountyRecord(rec, prevAt, bumpAt) {
    const req = bountyRequired();
    const src = (rec && Array.isArray(rec.slots)) ? rec.slots : [];
    const slots = [];
    for (let i = 0; i < req; i++) {
      const sl = src[i];
      if (!sl || !sl.id) {
        slots.push(blankBountySlot(sl ? sl.at : 0));
      } else {
        slots.push({
          id: sl.id,
          state: sl.state === 'editable' ? 'editable' : 'locked',
          origin: sl.origin === 'manual' ? 'manual' : 'random',
          at: Number(sl.at) || 0
        });
      }
    }
    const out = { slots: slots, accepted: [], manual: [] };
    const seen = {};
    slots.forEach(function (sl) {
      if (!sl.id || seen[sl.id]) return;
      seen[sl.id] = true;
      out.accepted.push(sl.id);
      if (sl.origin === 'manual') out.manual.push(sl.id);
    });
    out.done = uniqueStrings(rec && rec.done);
    if (rec && (rec.mode === 'random' || rec.mode === 'manual')) out.mode = rec.mode;
    out.at = bumpAt ? nextBountyAt(prevAt) : (Number(prevAt) || 0);
    return out;
  }

  /* 交付成功時呼叫：done／repeats 已寫入 store 後，自動解鎖對應槽位（重複完成保持 editable） */
  function markBountyDone(store, dayKey, id, base, ord) {
    const req = bountyRequired();
    let raw = store[dayKey];
    raw = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? Object.assign({}, raw) : {};
    raw.done = uniqueStrings(Array.isArray(raw.done) ? raw.done.concat([id]) : [id]);
    if (!store.repeats || typeof store.repeats !== 'object') store.repeats = {};
    store.repeats[base] = Math.max(Number(store.repeats[base]) || 0, ord);
    const rec = normalizeBountyRecord(raw, req, store, dayKey);
    const slot = rec.slots.filter(function (sl) { return sl.id === id; })[0];
    const prevTop = Number(raw.at) || 0;
    if (slot) {
      slot.state = 'editable';   /* 完成 → 自動解鎖；重複完成／重複解鎖保持 editable */
      const pr = store.proofs ? store.proofs[proofKeyFor(base, ord)] : null;
      slot.at = Math.max(nextBountyAt(slot.at), Number(pr && pr.at) || 0);
    }
    const packed = packBountyRecord(rec, prevTop, true);
    store[dayKey] = packed;
    return packed;
  }

  /* 合併兩份 task store（唔會 mutate 兩邊；純資料合併） */
  function mergeTaskStores(a, b) {
    const A = (a && typeof a === 'object' && !Array.isArray(a)) ? a : {};
    const B = (b && typeof b === 'object' && !Array.isArray(b)) ? b : {};
    const out = {};
    const required = (+(D && D.dailyTasks && D.dailyTasks.bounty && D.dailyTasks.bounty.acceptCount)) || 3;
    const keys = {};
    Object.keys(A).forEach(function (k) { keys[k] = true; });
    Object.keys(B).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      if (k === 'xp' || k === 'repeats' || k === 'proofs') return;
      if (k.indexOf('bounty:') === 0) {
        const m = mergeBountyRecords(A[k], B[k], required);
        if (m) out[k] = m;
        return;
      }
      const av = A[k], bv = B[k];
      if (Array.isArray(av) || Array.isArray(bv)) {
        out[k] = mergeIdUnion(av, bv);
      } else if (av && typeof av === 'object' && bv && typeof bv === 'object') {
        out[k] = Object.assign({}, bv, av);
      } else if (av !== undefined) {
        out[k] = av;
      } else {
        out[k] = bv;
      }
    });
    const reps = {};
    [A.repeats, B.repeats].forEach(function (map) {
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(function (k) {
        const n = Math.max(0, Math.floor(Number(map[k]) || 0));
        if (n > (reps[k] || 0)) reps[k] = n;
      });
    });
    if (Object.keys(reps).length) out.repeats = reps;
    const proofs = {};
    [A.proofs, B.proofs].forEach(function (map) {
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(function (k) {
        const p = map[k];
        if (!p || typeof p !== 'object') return;
        if (!(k in proofs)) { proofs[k] = p; return; }
        const prev = proofs[k];
        const ta = Number(prev.at) || 0, tb = Number(p.at) || 0;
        if (tb > ta || (tb === ta && (Number(p.xp) || 0) > (Number(prev.xp) || 0))) proofs[k] = p;
      });
    });
    if (Object.keys(proofs).length) out.proofs = proofs;
    let sumXp = 0;
    Object.keys(proofs).forEach(function (k) {
      const n = Number(proofs[k] && proofs[k].xp);
      if (isFinite(n) && n > 0) sumXp += n;
    });
    const xp = Math.max(Number(A.xp) || 0, Number(B.xp) || 0, sumXp);
    if (xp > 0 || A.xp !== undefined || B.xp !== undefined) out.xp = xp;
    return out;
  }

  function normalizeCloudTaskData(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    if (data.store && typeof data.store === 'object' && !Array.isArray(data.store)) return data.store;
    const out = {};
    Object.keys(data).forEach(function (k) { if (k !== 'v' && k !== 'updatedAt') out[k] = data[k]; });
    return out;
  }

  function jsonSame(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }

  function applyRemoteTaskMerges() {
    try { document.dispatchEvent(new CustomEvent('ciallo:tasks-updated')); } catch (e) { /* ignore */ }
    if (PAGE === 'room') {
      try { renderDailyTasks(); } catch (e) { /* ignore */ }
    }
  }

  async function taskSyncNow() {
    if (typeof window === 'undefined') return { ok: false };
    const S = taskSyncClient();
    if (!S) {
      setTaskSyncStatus('local', '☁ 本機儲存（登入可同步）');
      return { ok: true, local: true };
    }
    if (taskSyncRunning) {
      taskSyncAgain = true;
      return taskSyncRunning;
    }
    taskSyncRunning = (async function () {
      setTaskSyncStatus('syncing', '☁ 同步中…');
      try {
        const r = await S.fetchSpecific(TASKS_SYNC_KEY);
        if (!r || !r.ok) {
          setTaskSyncStatus('error', '☁ 同步失敗（本機已存）');
          return { ok: false, error: (r && r.error) || 'fetch failed' };
        }
        const remote = normalizeCloudTaskData(r.data);
        const local = readTaskStore();
        const merged = mergeTaskStores(local, remote);
        const changedLocal = !jsonSame(local, merged);
        if (changedLocal) writeTaskStoreRaw(merged);
        const needSave = (!r.data || !jsonSame(remote, merged)) && Object.keys(merged).length > 0;
        let saveOk = true;
        if (needSave) {
          const sr = await S.saveSpecific(TASKS_SYNC_KEY, { v: 1, updatedAt: Date.now(), store: merged });
          saveOk = !!(sr && sr.ok);
        }
        if (saveOk) setTaskSyncStatus('ok', '☁ 已同步 ' + fmtHmNow());
        else setTaskSyncStatus('error', '☁ 上傳失敗（本機已存）');
        if (changedLocal) applyRemoteTaskMerges();
        return { ok: saveOk, changedLocal: changedLocal };
      } catch (e) {
        setTaskSyncStatus('error', '☁ 同步失敗（本機已存）');
        return { ok: false, error: String((e && e.message) || e) };
      }
    })();
    try {
      return await taskSyncRunning;
    } finally {
      taskSyncRunning = null;
      if (taskSyncAgain) {
        taskSyncAgain = false;
        setTimeout(function () { taskSyncNow(); }, 40);
      }
    }
  }

  function scheduleTaskSyncPush() {
    if (typeof window === 'undefined') return;
    if (!taskSyncClient()) {
      setTaskSyncStatus('local', '☁ 本機儲存（登入可同步）');
      return;
    }
    if (taskSyncPushTimer) clearTimeout(taskSyncPushTimer);
    taskSyncPushTimer = setTimeout(function () {
      taskSyncPushTimer = null;
      taskSyncNow();
    }, 350);
  }

  function wakeTaskSync() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    taskSyncNow();
  }

  function setupTaskSync() {
    if (taskSyncWired || typeof window === 'undefined') return;
    taskSyncWired = true;
    window.addEventListener('focus', wakeTaskSync);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) wakeTaskSync(); });
    document.addEventListener('ciallo:studysync-changed', function () {
      if (!taskSyncClient()) setTaskSyncStatus('local', '☁ 本機儲存（登入可同步）');
      else wakeTaskSync();
    });
    window.addEventListener('online', wakeTaskSync);
    if (taskSyncPollTimer) clearInterval(taskSyncPollTimer);
    taskSyncPollTimer = setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      if (!taskSyncClient() || taskSyncPushTimer || taskSyncRunning) return;
      taskSyncNow();
    }, TASKS_SYNC_POLL_MS);
    setTimeout(wakeTaskSync, 120);
  }

  /* 連續週期：由本期（未全勾就由上一期）往前數，每期都要全部完成。 */
  function calcStreak(store, cycle, items, currentDone) {
    const total = items.length;
    if (!total) return 0;
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const done = (i === 0) ? currentDone : store[periodKey(cycle, i)];
      if (!done || done.length < total) break;
      n++;
    }
    return n;
  }

  /* ── 任務欄：每日懸賞 / 主線 / 支線 / 每週 ────────────────────────────
   *  遊戲式規則：
   *    - 每日懸賞（bounty）：每日 3 個槽位，香港凌晨 05:00 換日；預設「加權隨機」模式
   *      （越近完成過權重越低，昨日完成 ×yesterdayFactor；依日數逐步回升）自動抽滿；
   *      可切去「自選」長按 1.5 秒接取。自選接取（manual）係必做：切返隨機／重抽都保留；
   *      隨機抽中而未交付嘅先可以重抽換走。狀態存
   *      `bounty:YYYY-MM-DD` → { slots: [{ id, state:'locked'|'editable', origin, at }],
   *      accepted, manual, done, mode, at }；每項每日最多 maxCompletions 次（預設 3），
   *      次數存 repeats['bounty:YYYY-MM-DD:id']。槽位未完成 locked（不可修改）；
   *      完成過至少 1 次即自動解鎖 editable（可繼續原任務或換其他任務）。
   *    - 主線／終極任務（main）：唔可以手動交付；每項 auto 設定由已完成嘅每日懸賞／
   *      每週任務自動計進度，撳入去有詳情視窗。DSE 用 kind: 'dseMilestones'，按五科
   *      累計交付比例分 25%／50%／75%／100% 四階段，進度由每週試卷首次交付即時累計。
   *    - 支線（side）：永久保存；repeatable: true 每項可無限重複完成，次數存 repeats['side:id']。
   *    - 懸賞 / 支線：完成要經「交付證明」：填數字（XP = base + 數字 × per）
   *      ＋ 一句話復盤或截圖，再右滑交付；懸賞槽位未完成 🔒 鎖定、完成後 🔓 可修改
   *      （最多完成每日 maxCompletions 次）；支線可無限再交付。
   *    - 每週目錄（groups，repeatable: true + layout: 'catalog'）：每項交付後可再交付；
   *      第 2 次起 proofKey = `period:item#2`、`#3`…，次數存 `repeats[period:item]`；
   *      已交付過一次嘅項目會沉到列表最底 + 綠色邊框；總學習時數 = 全部項目 estMin 總和；
   *      本期交付次數用於每週計數，累計首次交付用於終極任務里程碑。
   *      每次交付都計 XP 同時數，主線「英文 10 篇」逐次計。
   *    - 交付成功會按 studyMin 自動寫一筆 Study Room 溫習時數紀錄（subject 科目）。
   *    - 支線金幣 = 每項已交付次數 × items[].reward（舊下架項目用 legacyRewards 保留）；XP 總數存 `xp`，
   *      每 100 XP 升一級；交付紀錄存 `proofs[proofKey]`（含截圖縮圖）。
   *    - 每週（cfg.groups）沿用原本 groups / periodKey / calcStreak。
   * ──────────────────────────────────────────────────────────────────── */
  const QUEST_HOLD_MS = 1500;
  const XP_PER_LEVEL = 100;

  /* 音效：全部用 Web Audio 即時合成（無外部檔案） */
  const QuestFX = (function () {
    let ctx = null;
    let enabled = true;
    let charge = null;
    try { enabled = localStorage.getItem('ciallo:tasks:sound') !== 'off'; } catch (e) { /* ignore */ }

    function ensure() {
      if (!enabled) return null;
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          ctx = new AC();
        }
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      } catch (e) { return null; }
    }

    function blip(freq, start, dur, type, vol) {
      const c = ensure();
      if (!c) return;
      try {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(vol || 0.08, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        o.connect(g);
        g.connect(c.destination);
        o.start(start);
        o.stop(start + dur + 0.03);
      } catch (e) { /* ignore */ }
    }

    function stopCharge(fade) {
      if (!charge) return;
      const c = ctx;
      const f = fade || 0.04;
      try {
        const now = c.currentTime;
        charge.gain.gain.cancelScheduledValues(now);
        charge.gain.gain.setTargetAtTime(0.0001, now, f);
        charge.osc.stop(now + f * 5 + 0.02);
        charge.sub.stop(now + f * 5 + 0.02);
        charge.lfo.stop(now + f * 5 + 0.02);
      } catch (e) { /* ignore */ }
      charge = null;
    }

    return {
      isEnabled: function () { return enabled; },
      setEnabled: function (on) {
        enabled = !!on;
        try { localStorage.setItem('ciallo:tasks:sound', enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
        if (!enabled) stopCharge(0.02);
      },
      preview: function () {
        const c = ensure();
        if (c) blip(880, c.currentTime, 0.16, 'triangle', 0.055);
      },
      /* 低沉機械充能：鋸齒波低頻上升 + 低通濾波 + 低音 sub + 脈動 LFO */
      chargeStart: function (ms) {
        const c = ensure();
        if (!c) return;
        stopCharge(0.01);
        try {
          const now = c.currentTime;
          const dur = ms / 1000;
          const osc = c.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(46, now);
          osc.frequency.exponentialRampToValueAtTime(96, now + dur);

          const sub = c.createOscillator();
          sub.type = 'square';
          sub.frequency.setValueAtTime(23, now);
          sub.frequency.linearRampToValueAtTime(48, now + dur);

          const filter = c.createBiquadFilter();
          filter.type = 'lowpass';
          filter.Q.value = 6;
          filter.frequency.setValueAtTime(170, now);
          filter.frequency.exponentialRampToValueAtTime(620, now + dur);

          const gain = c.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.10, now + 0.12);
          gain.gain.linearRampToValueAtTime(0.15, now + dur);

          const lfo = c.createOscillator();
          lfo.type = 'sine';
          lfo.frequency.setValueAtTime(7, now);
          lfo.frequency.linearRampToValueAtTime(16, now + dur);
          const lfoGain = c.createGain();
          lfoGain.gain.value = 0.03;
          lfo.connect(lfoGain);
          lfoGain.connect(gain.gain);

          osc.connect(filter);
          sub.connect(filter);
          filter.connect(gain);
          gain.connect(c.destination);

          osc.start(now); sub.start(now); lfo.start(now);
          osc.stop(now + dur + 0.08); sub.stop(now + dur + 0.08); lfo.stop(now + dur + 0.08);
          charge = { gain: gain, osc: osc, sub: sub, lfo: lfo };
        } catch (e) { /* ignore */ }
      },
      chargeStop: function () { stopCharge(0.05); },
      /* 鎖定：短促機械聲 */
      lock: function () {
        const c = ensure();
        if (!c) return;
        const t = c.currentTime;
        blip(120, t, 0.16, 'triangle', 0.10);
        blip(60, t, 0.2, 'sine', 0.11);
        blip(880, t + 0.02, 0.08, 'square', 0.022);
      },
      /* 結算：清脆三連音 + 低音落地 */
      settle: function () {
        const c = ensure();
        if (!c) return;
        const t = c.currentTime;
        [784, 1046.5, 1568].forEach(function (f, i) {
          blip(f, t + i * 0.065, 0.32, 'triangle', 0.08);
          blip(f * 2, t + i * 0.065, 0.18, 'sine', 0.028);
        });
        blip(130.8, t, 0.26, 'sine', 0.09);
      },
      /* XP 上升掃頻 */
      xpGain: function () {
        const c = ensure();
        if (!c) return;
        const t = c.currentTime;
        try {
          const o = c.createOscillator();
          const g = c.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(420, t);
          o.frequency.exponentialRampToValueAtTime(980, t + 0.28);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.05, t + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
          o.connect(g);
          g.connect(c.destination);
          o.start(t);
          o.stop(t + 0.36);
        } catch (e) { /* ignore */ }
      }
    };
  })();

  /* 每日懸賞：記錄形狀 { accepted: [id], done: [id], mode: 'random' | 'manual' }
   *  - mode 決定今日用加權隨機抽出 3 個，定係手動長按自選；
   *  - 切去自選時，未交付嘅隨機懸賞會放返出嚟；已交付嘅會保留（進度唔會倒退）。
   *  - 全域偏好記喺 localStorage `ciallo:tasks:bounty-mode`（預設 random）。 */
  const BOUNTY_MODE_KEY = 'ciallo:tasks:bounty-mode';

  function readBountyModePref() {
    try {
      return localStorage.getItem(BOUNTY_MODE_KEY) === 'manual' ? 'manual' : 'random';
    } catch (e) { return 'random'; }
  }

  function writeBountyModePref(mode) {
    try { localStorage.setItem(BOUNTY_MODE_KEY, mode === 'manual' ? 'manual' : 'random'); } catch (e) { /* ignore */ }
  }

  function readBountyRecord(dayKey) {
    const s = readTaskStore();
    return normalizeBountyRecord(s[dayKey], bountyRequired(), s, dayKey);
  }

  function writeBountyRecord(dayKey, rec) {
    const s = readTaskStore();
    const prev = (s[dayKey] && typeof s[dayKey] === 'object') ? Number(s[dayKey].at) || 0 : 0;
    const out = packBountyRecord(rec, prev, true);
    s[dayKey] = out;
    writeTaskStore(s);
    return out;
  }

  /* ── 加權隨機：按完成歷史計權重 ─────────────────────────────────────────
   *  每一天 key = `bounty:YYYY-MM-DD`；只計今日之前嘅 done。
   *  權重 = item.weight(1) × cat.weight(1) × recency × repeat × never
   *    recency：最近一次完成隔咗 daysAgo 日
   *             = 1 - (1 - yesterdayFactor) × decay^(daysAgo - 1)
   *             昨日完成 = yesterdayFactor（最低），越遠越回升到 1。
   *    repeat ：近 recentDays 日減 1 次後，每多一次 ×recentPenalty。
   *    never  ：歷史完全冇完成過 ×neverBonus。
   *  抽出時同分類已抽過就再 ×sameBatchPenalty^次數，鼓勵一日唔好全中同一類。 */
  const BOUNTY_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  function daySerial(day) {
    const m = BOUNTY_DAY_RE.exec(String(day || ''));
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000;
  }

  function collectBountyHistory(store, todayYmd) {
    const map = {};
    Object.keys(store || {}).forEach(function (k) {
      if (k.indexOf('bounty:') !== 0) return;
      const day = k.slice('bounty:'.length);
      if (day >= todayYmd) return;
      if (!BOUNTY_DAY_RE.test(day)) return;
      const r = store[k];
      if (!r || !Array.isArray(r.done)) return;
      r.done.forEach(function (id) {
        if (!map[id]) map[id] = [];
        map[id].push(day);
      });
    });
    return map;
  }

  function bountyWeightFor(item, cat, history, todaySerial, weighting) {
    const w = weighting || {};
    const num = function (v, def) { return (v !== undefined && v !== null && isFinite(+v)) ? +v : def; };
    const yesterdayFactor = num(w.yesterdayFactor, 0.15);
    const decay = num(w.decay, 0.72);
    const recentDays = num(w.recentDays, 7);
    const recentPenalty = num(w.recentPenalty, 0.8);
    const neverBonus = num(w.neverBonus, 1.25);
    const minWeight = Math.max(0.0001, num(w.minWeight, 0.01));

    const base = (item && isFinite(+item.weight) && +item.weight > 0) ? +item.weight : 1;
    const catW = (cat && isFinite(+cat.weight) && +cat.weight > 0) ? +cat.weight : 1;
    let weight = base * catW;

    const dates = (history && history[item.id]) || [];
    if (dates.length) {
      let minAgo = Infinity;
      let recent = 0;
      dates.forEach(function (d) {
        const ago = todaySerial - daySerial(d);
        if (!isFinite(ago) || ago <= 0) return;
        if (ago < minAgo) minAgo = ago;
        if (ago <= recentDays) recent++;
      });
      if (minAgo < Infinity) {
        const recency = 1 - (1 - yesterdayFactor) * Math.pow(decay, minAgo - 1);
        weight *= Math.max(minWeight, recency);
        if (recent > 1) weight *= Math.pow(recentPenalty, recent - 1);
      }
    } else {
      weight *= neverBonus;
    }
    return Math.max(minWeight, weight);
  }

  /* 由 pool 加權抽出 count 個（不重複；excludeIds 內唔抽） */
  function drawBountyWeighted(g, dayKey, count, excludeIds) {
    const store = readTaskStore();
    const today = dayKey.slice('bounty:'.length);
    const todaySerial = daySerial(today);
    const history = collectBountyHistory(store, today);
    const weighting = g.weighting || {};
    const catOf = {};
    (g.cats || []).forEach(function (c) { catOf[c.id] = c; });
    const sameBatch = (weighting.sameBatchPenalty !== undefined && isFinite(+weighting.sameBatchPenalty))
      ? Math.max(0, +weighting.sameBatchPenalty) : 0.55;

    const exclude = {};
    (excludeIds || []).forEach(function (id) { exclude[id] = true; });
    const remaining = (g.pool || []).filter(function (it) { return !exclude[it.id]; }).map(function (it) {
      return {
        item: it,
        weight: bountyWeightFor(it, catOf[it.cat], history, todaySerial, weighting)
      };
    });

    const picked = [];
    const drawnCats = {};
    for (let n = 0; n < count && remaining.length; n++) {
      let total = 0;
      const factors = remaining.map(function (c) {
        const used = drawnCats[c.item.cat] || 0;
        return c.weight * (used ? Math.pow(sameBatch, used) : 1);
      });
      for (let i = 0; i < factors.length; i++) total += factors[i];
      let r = Math.random() * total;
      let idx = remaining.length - 1;
      for (let i = 0; i < remaining.length; i++) {
        r -= factors[i];
        if (r <= 0) { idx = i; break; }
      }
      const chosen = remaining.splice(idx, 1)[0].item;
      drawnCats[chosen.cat] = (drawnCats[chosen.cat] || 0) + 1;
      picked.push(chosen.id);
    }
    return picked;
  }

  /* 隨機模式補滿槽位；releaseUndone = true 只放走「隨機抽中而未交付」嘅，
   * 已交付同自選接取（manual，必做）一律保留，重抽唔會換走。 */
  function fillRandomBounty(rec, g, dayKey, required, releaseUndone) {
    const req = Math.max(1, Math.floor(+required) || 3);
    const slots = (Array.isArray(rec.slots) ? rec.slots : []).slice(0, req).map(function (sl) {
      if (!sl || typeof sl !== 'object') return blankBountySlot(0);
      return { id: sl.id || null, state: sl.state === 'editable' ? 'editable' : 'locked',
        origin: sl.origin === 'manual' ? 'manual' : (sl.origin === 'random' ? 'random' : ''), at: Number(sl.at) || 0 };
    });
    while (slots.length < req) slots.push(blankBountySlot(0));
    const done = uniqueStrings(rec.done);
    const store = readTaskStore();
    const cnt = function (id) {
      let n = bountyCountToday(store, dayKey, id);
      if (!n && done.indexOf(id) >= 0) n = 1;
      return n;
    };
    let changed = false;

    for (let i = 0; i < req; i++) {
      const sl = slots[i];
      if (!sl.id) continue;
      const n = cnt(sl.id);
      const isManual = sl.origin === 'manual';
      if (releaseUndone && n <= 0 && !isManual) {
        /* 重抽／切模式只放走「隨機抽中而未交付」；已完成／自選必做一律保留 */
        slots[i] = blankBountySlot(nextBountyAt(sl.at));
        changed = true;
      } else if (n > 0 && sl.state !== 'editable') {
        slots[i] = Object.assign({}, sl, { state: 'editable' });
        changed = true;
      } else if (n <= 0 && sl.state !== 'locked') {
        slots[i] = Object.assign({}, sl, { state: 'locked' });
        changed = true;
      }
    }

    const used = {};
    slots.forEach(function (sl) { if (sl.id) used[sl.id] = true; });
    const exclude = Object.keys(used);
    (g.pool || []).forEach(function (it) {
      if (cnt(it.id) >= bountyLimitFor(g, it.id)) exclude.push(it.id);   /* 今日做滿嘅唔再抽入 */
    });
    const empties = [];
    for (let i = 0; i < req; i++) { if (!slots[i].id) empties.push(i); }
    if (empties.length) {
      const drawn = drawBountyWeighted(g, dayKey, empties.length, exclude);
      for (let k = 0; k < drawn.length; k++) {
        const idx = empties[k], id = drawn[k];
        if (!id || used[id] || !(g.pool || []).some(function (x) { return x.id === id; })) continue;
        used[id] = true;
        const base = slots[idx];
        const n = cnt(id);
        slots[idx] = {
          id: id,
          state: n > 0 ? 'editable' : 'locked',
          origin: 'random',
          at: nextBountyAt(base.at)
        };
        changed = true;
      }
    }
    const out = {
      slots: slots, done: done, mode: rec.mode || 'random',
      _dirty: !!rec._dirty || changed
    };
    return syncBountyDerived(out);
  }

  function readIdList(key) {
    const s = readTaskStore();
    return Array.isArray(s[key]) ? s[key].slice() : [];
  }

  function writeIdList(key, ids) {
    const s = readTaskStore();
    s[key] = ids;
    writeTaskStore(s);
  }

  /* ── 可重複交付（每週任務）─────────────────────────────────────────────
   *  - `s[periodKey]` 仍然只存已完成 item id（每個 id 一次，畀連續紀錄／進度用）。
   *  - `s.repeats['weekly:YYYY-MM-DD:item-id']` 記該週期該項總交付次數。
   *  - 交付證明 proofKey：第 1 次 = base（舊格式相容），第 2 次起 = base + '#2'、
   *    '#3'…；每次交付都獨立加 XP、proof、Study Room 時數。
   *  - 舊資料冇 repeats 會由 proofs / done 推算返次數。 */
  function proofKeyFor(base, n) {
    return n <= 1 ? base : base + '#' + n;
  }

  function repeatCountFromStore(store, periodKey, itemId) {
    const base = periodKey + ':' + itemId;
    const proofs = (store && store.proofs && typeof store.proofs === 'object') ? store.proofs : null;
    let n = 0;
    const reps = (store && store.repeats && typeof store.repeats === 'object') ? Number(store.repeats[base]) : 0;
    if (isFinite(reps) && reps > 0) n = Math.floor(reps);
    if (proofs) {
      let byProof = proofs[base] ? 1 : 0;
      while (proofs[proofKeyFor(base, byProof + 1)]) byProof++;
      if (byProof > n) n = byProof;
    }
    if (!n && store && Array.isArray(store[periodKey]) && store[periodKey].indexOf(itemId) >= 0) n = 1;
    return n;
  }

  /* 某一每週／每日／每月 item 嘅所有交付紀錄（包括同一週期重複交付），按時序 */
  function collectItemCompletions(cycle, itemId) {
    const s = readTaskStore();
    const prefix = cycle === 'weekly' ? 'weekly:' : (cycle === 'monthly' ? 'monthly:' : 'daily:');
    const keys = Object.keys(s).filter(function (k) { return k.indexOf(prefix) === 0; }).sort();
    const out = [];
    keys.forEach(function (k) {
      const n = repeatCountFromStore(s, k, itemId);
      if (n <= 0) return;
      const base = k + ':' + itemId;
      for (let i = 1; i <= n; i++) {
        out.push({
          period: k.slice(prefix.length),
          index: i,
          total: n,
          proof: (s.proofs && s.proofs[proofKeyFor(base, i)]) || null
        });
      }
    });
    return out;
  }

  /* ── 任務時間／每週目錄累計統計 ─────────────────────────────────────── */
  /* 預計完成時間：item.estMin 優先，唔寫就 fallback studyMin（crediting 時數） */
  function estMinutesOf(item, group) {
    if (item && item.estMin !== undefined && item.estMin !== null && item.estMin !== '' && isFinite(+item.estMin)) {
      return Math.max(0, +item.estMin);
    }
    return resolveStudy(item, null, group).minutes;
  }

  function fmtDuration(min) {
    const m = Math.max(0, Math.round(Number(min) || 0));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h > 0) return h + ' 小時' + (r > 0 ? ' ' + r + ' 分鐘' : '');
    return r + ' 分鐘';
  }

  /* 每週連續活躍週數：每週至少交付過一項就算（唔使 181 項全清） */
  function calcActiveWeekStreak(store) {
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const done = store[periodKey('weekly', i)];
      const has = Array.isArray(done) && done.length > 0;
      if (has) { n++; continue; }
      if (i === 0) continue;
      break;
    }
    return n;
  }

  /* 每週目錄項目累計統計（跨所有 weekly:* 期）：
   *   ever      曾經交付過（至少 1 次）→ 排去最底 + 綠色邊框
   *   total     累計交付次數（同一期重複交付逐次計）
   *   week      本期（本週）交付次數
   *   xp        累計 XP
   *   firstPeriod / lastPeriod / lastProof
   * legacy：舊版「綜合卷」item id 交付過，會同時算覆蓋該科同年兩卷。 */
  function collectWeeklyItemStats(items) {
    const store = readTaskStore();
    const curKey = periodKey('weekly', 0);
    const periodKeys = Object.keys(store).filter(function (k) { return k.indexOf('weekly:') === 0; }).sort();
    const itemById = {};
    const legacyTargets = {};
    items.forEach(function (it) {
      itemById[it.id] = it;
      (it.legacy || []).forEach(function (lid) {
        if (!legacyTargets[lid]) legacyTargets[lid] = [];
        legacyTargets[lid].push(it.id);
      });
    });
    const stats = {};
    items.forEach(function (it) {
      stats[it.id] = {
        id: it.id, ever: false, total: 0, week: 0, xp: 0,
        firstPeriod: '', lastPeriod: '', periods: [], lastProof: null
      };
    });
    periodKeys.forEach(function (k) {
      const done = Array.isArray(store[k]) ? store[k] : [];
      const period = k.slice('weekly:'.length);
      done.forEach(function (id) {
        const targets = itemById[id] ? [id] : (legacyTargets[id] || []);
        if (!targets.length) return;
        const n = Math.max(1, repeatCountFromStore(store, k, id));
        const base = k + ':' + id;
        let xpSum = 0;
        let lastP = null;
        for (let i = 1; i <= n; i++) {
          const p = store.proofs && store.proofs[proofKeyFor(base, i)];
          if (p) { xpSum += Math.max(0, Number(p.xp) || 0); lastP = p; }
        }
        targets.forEach(function (tid) {
          const st = stats[tid];
          st.ever = true;
          st.total += n;
          st.xp += xpSum;
          if (k === curKey) st.week += n;
          if (!st.firstPeriod) st.firstPeriod = period;
          st.lastPeriod = period;
          st.periods.push({ period: period, count: n, legacyId: id !== tid ? id : '', xp: xpSum });
          if (lastP) st.lastProof = lastP;
        });
      });
    });
    return stats;
  }

  /* 主線 milestones：將每週 DSE 試卷按科分組、計四個階段 */
  function calcDseMilestones(items, auto, stageCfg) {
    const stats = collectWeeklyItemStats(items);
    const stageList = (Array.isArray(stageCfg) && stageCfg.length) ? stageCfg : [25, 50, 75, 100];
    const stageDefs = stageList.map(function (s, i) {
      if (typeof s === 'number' || typeof s === 'string') {
        return { pct: Math.max(1, Math.min(100, Number(s) || 0)), label: '階段' + (i + 1), badge: '' };
      }
      return {
        pct: Math.max(1, Math.min(100, Number(s.pct) || 0)),
        label: s.label || ('階段' + (i + 1)),
        badge: s.badge || ''
      };
    });
    const order = [];
    const byId = {};
    items.forEach(function (it) {
      const sid = it.subjectId || it.subject || 'other';
      if (!byId[sid]) {
        byId[sid] = {
          id: sid,
          name: it.subjectName || it.subject || '其他',
          short: it.subjectShort || it.subject || '其他',
          items: []
        };
        order.push(sid);
      }
      byId[sid].items.push(it);
    });
    const subjects = order.map(function (sid) {
      const sub = byId[sid];
      let totalMin = 0;
      let doneMin = 0;
      let count = 0;
      const papers = sub.items.map(function (it) {
        const min = estMinutesOf(it, null);
        const st = stats[it.id] || { ever: false, total: 0, week: 0, xp: 0, firstPeriod: '', lastPeriod: '', lastProof: null };
        totalMin += min;
        if (st.ever) { count++; doneMin += min; }
        return {
          id: it.id, text: it.text, year: it.year, paperLabel: it.paperLabel, paperName: it.paperName,
          estMin: min, done: st.ever, week: st.week, totalDeliveries: st.total,
          firstPeriod: st.firstPeriod, lastPeriod: st.lastPeriod, xp: st.xp, proof: st.lastProof
        };
      });
      const total = papers.length;
      const stages = stageDefs.map(function (def, i) {
        const need = total > 0 ? Math.ceil(total * def.pct / 100) : 0;
        const done = total > 0 && count >= need;
        return {
          no: i + 1, pct: def.pct, label: def.label, badge: def.badge,
          need: need, done: done, remain: Math.max(0, need - count)
        };
      });
      const nextStage = stages.filter(function (s) { return !s.done; })[0] || null;
      return {
        id: sid, name: sub.name, short: sub.short,
        total: total, count: count, pct: total ? count / total * 100 : 0,
        totalMin: totalMin, doneMin: doneMin,
        stages: stages, nextStage: nextStage, papers: papers
      };
    });
    const count = subjects.reduce(function (n, s) { return n + s.count; }, 0);
    const total = subjects.reduce(function (n, s) { return n + s.total; }, 0);
    const totalMin = subjects.reduce(function (n, s) { return n + s.totalMin; }, 0);
    const doneMin = subjects.reduce(function (n, s) { return n + s.doneMin; }, 0);
    return { subjects: subjects, count: count, total: total, totalMin: totalMin, doneMin: doneMin };
  }

  function calcBountyStreak(required) {
    const s = readTaskStore();
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const key = 'bounty:' + ymd(hkParts(-i));
      const r = s[key];
      /* 當日完成過至少 required 個唔同任務（更換槽位後 done 仍然保留，唔會打斷連續紀錄） */
      const done = uniqueStrings(r && r.done);
      const complete = done.length >= required;
      if (complete) { n++; continue; }
      if (i === 0) continue;   /* 今日未完成唔打斷之前嘅連續紀錄 */
      break;
    }
    return n;
  }

  function calcCoins(sideCfg) {
    const s = readTaskStore();
    const done = Array.isArray(s.side) ? s.side : [];
    const items = (sideCfg && sideCfg.items) || [];
    const current = {};
    let total = 0;
    items.forEach(function (it) {
      current[it.id] = true;
      const n = repeatCountFromStore(s, 'side', it.id);
      total += n * (+it.reward || 0);
    });
    /* 舊版已下架支線（例如整理筆記）賺落嘅金幣照計，唔會因為下架而少咗 */
    const legacy = (sideCfg && sideCfg.legacyRewards) || {};
    Object.keys(legacy).forEach(function (id) {
      if (!current[id] && done.indexOf(id) >= 0) total += +legacy[id] || 0;
    });
    return total;
  }

  /* 交付證明指標：item.metric > group.metric > 預設 */
  function resolveMetric(item, group) {
    const m = (item && item.metric) || (group && group.metric) || {};
    return {
      q: m.q || '今日實際做咗幾多？',
      unit: m.unit || '次',
      base: isFinite(+m.base) ? +m.base : 10,
      per: isFinite(+m.per) ? +m.per : 1
    };
  }

  function calcXp(metric, n) {
    return Math.max(1, Math.round(metric.base + n * metric.per));
  }

  /* ── 溫習時數：完成任務自動加一筆 Study Room 打卡紀錄 ─────────────────
   *  紀錄格式同 study-room.js 一樣：{ ts, subject, ms }，另加 label（任務名）
   *  同 source: 'task'；存 localStorage `ciallo:studyRoom:v1`。
   *  如果有登入雲端同步（window.StudySync），會先拉最新雲端紀錄再追加，
   *  避免蓋走其他裝置嘅打卡；離線時本機照記，並通知 Study Room 即時重畫。
   * ──────────────────────────────────────────────────────────────────── */
  const STUDY_LOG_KEY = 'ciallo:studyRoom:v1';

  /* 交付證明／時數：item.studyMin > cat.studyMin > group.studyMin（0 = 唔計） */
  function resolveStudy(item, cat, group) {
    function minuteOf(src) {
      if (src && src.studyMin !== undefined && src.studyMin !== null && src.studyMin !== '') {
        return Math.max(0, Number(src.studyMin) || 0);
      }
      return null;
    }
    let minutes = minuteOf(item);
    if (minutes === null) minutes = minuteOf(cat);
    if (minutes === null) minutes = minuteOf(group);
    if (minutes === null) minutes = 0;
    const subject = (item && item.subject) || (cat && cat.subject) ||
      (group && group.subject) || '其他';
    const est = (item && item.estMin !== undefined && item.estMin !== null && item.estMin !== '' && isFinite(+item.estMin))
      ? Math.max(0, +item.estMin) : minutes;
    return { minutes: minutes, subject: subject, estimate: est };
  }

  function readStudyLogLocal() {
    try {
      const raw = localStorage.getItem(STUDY_LOG_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function writeStudyLogLocal(logs) {
    try { localStorage.setItem(STUDY_LOG_KEY, JSON.stringify(logs)); return true; }
    catch (e) { return false; }
  }

  function emitStudyLog(logs) {
    try {
      document.dispatchEvent(new CustomEvent('ciallo:studylog-updated', { detail: { logs: logs } }));
    } catch (e) { /* ignore */ }
  }

  function creditStudy(study, title) {
    if (!study || !(study.minutes > 0)) return;
    const rec = {
      ts: Date.now(),
      subject: study.subject || '其他',
      ms: Math.round(study.minutes * 60000),
      label: title || '',
      source: 'task'
    };
    const local = readStudyLogLocal();
    local.push(rec);
    writeStudyLogLocal(local);
    emitStudyLog(local);

    /* 有登入雲端同步：fetch → 追加 → save（避免蓋走其他裝置嘅紀錄） */
    const SYNC = (typeof window !== 'undefined') ? window.StudySync : null;
    if (!SYNC || typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) return;
    Promise.resolve().then(function () {
      return SYNC.fetchLog();
    }).then(function (r) {
      let logs = local.slice();
      if (r && r.ok && Array.isArray(r.logs)) {
        const dup = r.logs.some(function (x) {
          return x && x.ts === rec.ts && x.subject === rec.subject && x.ms === rec.ms && x.label === rec.label;
        });
        logs = r.logs.slice();
        if (!dup) logs.push(rec);
      }
      writeStudyLogLocal(logs);
      emitStudyLog(logs);
      return SYNC.saveLog(logs);
    }).catch(function () { /* 本機已記錄，下次開 Study Room 再同步 */ });
  }

  /* 長按 1.5 秒按鈕：進度環跑完 + 充能音效先觸發 onComplete */
  function makeHoldButton(opts) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const btn = el('button', {
      type: 'button',
      class: 'qb-hold' + (opts.className ? ' ' + opts.className : ''),
      'aria-label': opts.ariaLabel || ('按住 1.5 秒' + (opts.label || '接取'))
    });
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 36 36');
    svg.setAttribute('class', 'qb-ring');
    svg.setAttribute('aria-hidden', 'true');
    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('cx', '18'); track.setAttribute('cy', '18'); track.setAttribute('r', '15');
    track.setAttribute('class', 'qb-ring__track');
    const bar = document.createElementNS(SVG_NS, 'circle');
    bar.setAttribute('cx', '18'); bar.setAttribute('cy', '18'); bar.setAttribute('r', '15');
    bar.setAttribute('class', 'qb-ring__bar');
    const C = 2 * Math.PI * 15;
    bar.style.strokeDasharray = C + ' ' + C;
    bar.style.strokeDashoffset = String(C);
    svg.appendChild(track);
    svg.appendChild(bar);
    const lbl = el('span', { class: 'qb-hold__label', text: opts.label || '按住接取' });
    btn.appendChild(svg);
    btn.appendChild(lbl);

    let raf = 0, start = 0, holding = false, done = false;

    function frame(t) {
      if (!holding) return;
      const p = Math.min(1, (t - start) / QUEST_HOLD_MS);
      bar.style.strokeDashoffset = String(C * (1 - p));
      if (p >= 1) {
        holding = false;
        done = true;
        btn.classList.remove('is-holding');
        btn.classList.add('is-done');
        QuestFX.lock();
        lbl.textContent = opts.doneLabel || '已鎖定';
        setTimeout(function () { if (opts.onComplete) opts.onComplete(); }, 160);
        return;
      }
      raf = requestAnimationFrame(frame);
    }

    function begin(ev) {
      if (done || holding) return;
      if (ev && ev.type === 'pointerdown' && ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (ev && ev.preventDefault) ev.preventDefault();
      holding = true;
      start = performance.now();
      btn.classList.add('is-holding');
      lbl.textContent = opts.holdingLabel || '充能中…';
      QuestFX.chargeStart(QUEST_HOLD_MS);
      if (ev && ev.pointerId !== undefined && btn.setPointerCapture) {
        try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      }
      raf = requestAnimationFrame(frame);
    }

    function cancel() {
      if (!holding) return;
      holding = false;
      cancelAnimationFrame(raf);
      btn.classList.remove('is-holding');
      bar.style.strokeDashoffset = String(C);
      lbl.textContent = opts.label || '按住接取';
      QuestFX.chargeStop();
    }

    btn.addEventListener('pointerdown', begin);
    btn.addEventListener('pointerup', cancel);
    btn.addEventListener('pointercancel', cancel);
    btn.addEventListener('lostpointercapture', cancel);
    btn.addEventListener('keydown', function (ev) {
      if (ev.key !== ' ' && ev.key !== 'Enter') return;
      if (ev.repeat) return;
      begin(ev);
    });
    btn.addEventListener('keyup', function (ev) {
      if (ev.key !== ' ' && ev.key !== 'Enter') return;
      cancel();
    });
    btn.addEventListener('blur', cancel);
    btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    return btn;
  }

  /* 壓縮截圖成細 JPEG dataURL（避免 localStorage 爆滿） */
  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        try {
          const max = 420;
          const ow = img.naturalWidth || img.width;
          const oh = img.naturalHeight || img.height;
          const scale = Math.min(1, max / Math.max(ow, oh));
          const w = Math.max(1, Math.round(ow * scale));
          const h = Math.max(1, Math.round(oh * scale));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.fillStyle = '#0e1621';
          cx.fillRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve(cv.toDataURL('image/jpeg', 0.58));
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('image load failed'));
      };
      img.src = url;
    });
  }

  /* 交付證明結算視窗：數字 + 一句話／截圖 + 右滑交付 */
  function openProofModal(opts) {
    const metric = opts.metric;
    const prevFocus = document.activeElement;
    let noteVal = '';
    let shot = '';
    let busy = false;
    let completed = false;
    let drag = false;
    let p = 0;

    const overlay = el('div', { class: 'qb-overlay' });
    const dialog = el('div', {
      class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'qb-modal-title'
    });

    const closeBtn = el('button', { type: 'button', class: 'qb-modal__close', 'aria-label': '取消交付', text: '✕' });
    closeBtn.addEventListener('click', close);

    const head = el('div', { class: 'qb-modal__head' }, [
      el('div', {}, [
        el('p', { class: 'daily__kicker', text: 'PROOF OF WORK' }),
        el('h3', { class: 'qb-modal__title', id: 'qb-modal-title', text: '交付證明' })
      ]),
      closeBtn
    ]);
    dialog.appendChild(head);

    dialog.appendChild(el('div', { class: 'qb-modal__task' }, [
      opts.tag ? el('span', { class: 'qb-tag', text: opts.tag }) : null,
      el('p', { class: 'qb-modal__quest', text: opts.title })
    ]));

    /* 1) 硬指標數字 */
    const numInput = el('input', {
      class: 'qb-field__input', id: 'qb-num', type: 'number',
      min: '0', step: 'any', inputmode: 'decimal', placeholder: '0',
      'aria-describedby': 'qb-xp-preview'
    });
    const unitEl = el('span', { class: 'qb-field__unit', text: metric.unit });
    const xpPreview = el('span', { class: 'qb-xp-preview', id: 'qb-xp-preview', text: '+0 XP' });
    function currentN() {
      const v = parseFloat(numInput.value);
      return (isFinite(v) && v > 0) ? v : 0;
    }
    function updatePreview() {
      const n = currentN();
      xpPreview.textContent = n > 0 ? '+' + calcXp(metric, n) + ' XP' : '+0 XP';
    }
    numInput.addEventListener('input', function () { updatePreview(); clearError(); });
    updatePreview();

    dialog.appendChild(el('div', { class: 'qb-field' }, [
      el('label', { class: 'qb-field__label', 'for': 'qb-num', text: metric.q }),
      el('div', { class: 'qb-field__row' }, [
        el('div', { class: 'qb-field__numwrap' }, [numInput, unitEl]),
        xpPreview
      ]),
      el('p', {
        class: 'qb-field__hint',
        text: '基礎 ' + metric.base + ' XP ＋ 每 1 ' + metric.unit + ' × ' + metric.per + ' XP（跟數字浮動計算）'
      })
    ]));

    /* 1b) 會計入嘅溫習時數 */
    const study = opts.study || null;
    if (study) {
      if (study.minutes > 0) {
        dialog.appendChild(el('p', { class: 'qb-study-credit' }, [
          el('span', { 'aria-hidden': 'true', text: '⏱ ' }),
          el('span', { text: '交付後自動計入溫習時數：' }),
          el('strong', { text: (study.subject || '其他') + ' · ' + study.minutes + ' 分鐘' })
        ]));
      } else {
        dialog.appendChild(el('p', { class: 'qb-study-credit is-off' }, [
          el('span', { 'aria-hidden': 'true', text: '⏱ ' }),
          el('span', { text: '呢項唔計入溫習時數' + (study.estimate > 0 ? '（預計需時 ' + study.estimate + ' 分鐘）' : '') })
        ]));
      }
    }

    /* 2) 一句話復盤 / 截圖 */
    const noteInput = el('textarea', {
      class: 'qb-field__area', id: 'qb-note', rows: '2', maxlength: '160',
      placeholder: '一句話復盤：剛才完成了什麼？（或上傳截圖）'
    });
    const noteCount = el('span', { class: 'qb-field__count', text: '0 / 160' });
    noteInput.addEventListener('input', function () {
      noteVal = noteInput.value;
      noteCount.textContent = noteInput.value.length + ' / 160';
      clearError();
    });

    const fileInput = el('input', { type: 'file', accept: 'image/*', class: 'qb-drop__file' });
    fileInput.hidden = true;
    const drop = el('div', {
      class: 'qb-drop', tabindex: '0', role: 'button', 'aria-label': '上傳截圖或相片'
    }, [
      el('span', { class: 'qb-drop__icon', 'aria-hidden': 'true', text: '🖼' }),
      el('span', { class: 'qb-drop__text', text: '拖一張截圖／相片入嚟，或撳呢度揀圖（同上面句子至少一樣）' })
    ]);
    const previewWrap = el('div', { class: 'qb-drop__preview' });
    previewWrap.hidden = true;
    const previewImg = el('img', { class: 'qb-drop__img', alt: '已上傳截圖預覽' });
    const removeShot = el('button', { type: 'button', class: 'qb-drop__remove', text: '移除截圖' });
    previewWrap.appendChild(previewImg);
    previewWrap.appendChild(removeShot);

    function handleFile(file) {
      if (!file) return;
      if (!/^image\//.test(file.type)) { showError('只接受圖片檔（PNG／JPG／截圖）'); return; }
      if (file.size > 15 * 1024 * 1024) { showError('圖片太大（上限 15MB）'); return; }
      compressImage(file).then(function (dataUrl) {
        shot = dataUrl;
        previewImg.src = dataUrl;
        previewWrap.hidden = false;
        drop.hidden = true;
        clearError();
      }).catch(function () { showError('讀取圖片失敗，請再試一次'); });
    }
    drop.addEventListener('click', function () { fileInput.click(); });
    drop.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      fileInput.click();
    });
    drop.addEventListener('dragover', function (ev) { ev.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('is-over'); });
    drop.addEventListener('drop', function (ev) {
      ev.preventDefault();
      drop.classList.remove('is-over');
      const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      handleFile(f);
    });
    fileInput.addEventListener('change', function () {
      handleFile(fileInput.files && fileInput.files[0]);
      fileInput.value = '';
    });
    removeShot.addEventListener('click', function () {
      shot = '';
      previewImg.removeAttribute('src');
      previewWrap.hidden = true;
      drop.hidden = false;
    });

    dialog.appendChild(el('div', { class: 'qb-field' }, [
      el('div', { class: 'qb-field__labelrow' }, [
        el('label', { class: 'qb-field__label', 'for': 'qb-note', text: '一句話復盤 ／ 截圖上傳' }),
        noteCount
      ]),
      noteInput,
      drop,
      fileInput,
      previewWrap
    ]));

    /* 3) 錯誤提示 */
    const errEl = el('p', { class: 'qb-modal__err', role: 'alert' });
    errEl.hidden = true;
    function showError(msg) { errEl.textContent = msg; errEl.hidden = false; }
    function clearError() { if (!errEl.hidden) { errEl.hidden = true; errEl.textContent = ''; } }
    dialog.appendChild(errEl);

    /* 4) 右滑交付滑桿 */
    const knob = el('div', { class: 'qb-slide__knob', 'aria-hidden': 'true', text: '→' });
    const slideFill = el('div', { class: 'qb-slide__fill' });
    const slideTrack = el('div', {
      class: 'qb-slide', role: 'slider', tabindex: '0',
      'aria-label': '向右滑動交付（或按右箭頭／End）',
      'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0'
    }, [
      slideFill,
      el('span', { class: 'qb-slide__hint', text: '向右滑動交付' }),
      knob
    ]);
    dialog.appendChild(slideTrack);
    dialog.appendChild(el('p', {
      class: 'qb-modal__foot',
      text: opts.repeatHint || (opts.repeatable
        ? '⚠ 每次交付都會計 XP 同溫習時數；呢項任務之後可以再交付。'
        : '⚠ 交付後會鎖定，唔可以取消或重複領取。')
    }));

    function setP(v, animate) {
      p = Math.max(0, Math.min(1, v));
      slideTrack.style.setProperty('--p', String(p));
      /* 唔用 calc(var(--p) * …)（舊版 CSS 唔支援乘法），直接寫百分比／px */
      slideFill.style.width = (p * 100) + '%';
      knob.style.left = 'calc(' + (p * 100) + '% - ' + (p * 46) + 'px)';
      slideTrack.setAttribute('aria-valuenow', String(Math.round(p * 100)));
      slideTrack.classList.toggle('is-ready', p >= 0.9);
      slideTrack.classList.toggle('is-animating', !!animate);
    }
    setP(0);

    function posFromEvent(ev) {
      const r = slideTrack.getBoundingClientRect();
      const knobW = 46;
      const usable = Math.max(1, r.width - knobW);
      return (ev.clientX - r.left - knobW / 2) / usable;
    }

    slideTrack.addEventListener('pointerdown', function (ev) {
      if (busy || completed) return;
      /* 一定要由左邊嘅拉霸開始拉，唔可以點最右邊當完成 */
      const tr = slideTrack.getBoundingClientRect();
      const kr = knob.getBoundingClientRect();
      if (ev.clientX < tr.left - 8 || ev.clientX > kr.right + 14) return;
      drag = true;
      try { slideTrack.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      slideTrack.classList.remove('is-animating');
      slideTrack.classList.add('is-dragging');
      ev.preventDefault();
    });
    slideTrack.addEventListener('pointermove', function (ev) {
      if (drag) setP(posFromEvent(ev));
    });
    function releaseSlide(ev) {
      if (!drag) return;
      drag = false;
      slideTrack.classList.remove('is-dragging');
      try { slideTrack.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      if (p >= 0.9) { setP(1); attemptSubmit(); }
      else { setP(0, true); }
    }
    slideTrack.addEventListener('pointerup', releaseSlide);
    slideTrack.addEventListener('pointercancel', function () {
      drag = false;
      slideTrack.classList.remove('is-dragging');
      setP(0, true);
    });
    slideTrack.addEventListener('keydown', function (ev) {
      if (busy || completed) return;
      if (ev.key === 'ArrowRight') { ev.preventDefault(); setP(p + 0.25); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); setP(p - 0.25); }
      else if (ev.key === 'End') { ev.preventDefault(); setP(1); attemptSubmit(); }
      else if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        if (p >= 0.9) { setP(1); attemptSubmit(); }
      }
    });

    function attemptSubmit() {
      if (busy || completed) return;
      clearError();
      const n = currentN();
      if (!(n > 0)) {
        showError('請先輸入今日實際完成嘅數字（要大於 0）。');
        setP(0, true);
        return;
      }
      const note = (noteInput.value || '').trim();
      if (!note && !shot) {
        showError('請寫一句話復盤，或者上傳一張截圖（至少一樣）。');
        setP(0, true);
        return;
      }
      busy = true;
      slideTrack.classList.add('is-busy');
      const proof = {
        n: n, unit: metric.unit, xp: calcXp(metric, n),
        note: note, shot: shot, at: Date.now()
      };
      const res = opts.onComplete(proof);
      if (res && res.ok) {
        completed = true;
        QuestFX.settle();
        if (res.xp) QuestFX.xpGain();
        slideTrack.classList.remove('is-busy');
        slideTrack.classList.add('is-complete');
        setTimeout(close, 280);
      } else {
        busy = false;
        slideTrack.classList.remove('is-busy');
        showError((res && res.message) || '儲存失敗，請再試一次。');
        setP(0, true);
      }
    }

    function onKey(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        close();
      }
    }
    function close() {
      if (!overlay.parentNode) return;
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('is-qb-modal');
      overlay.parentNode.removeChild(overlay);
      if (prevFocus && prevFocus.focus) {
        try { prevFocus.focus(); } catch (e) { /* ignore */ }
      }
    }
    document.addEventListener('keydown', onKey);

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    document.body.classList.add('is-qb-modal');
    setTimeout(function () {
      try { numInput.focus(); } catch (e) { /* ignore */ }
    }, 30);
  }

  /* [!] 每日懸賞卡 v10：3 個槽位；未完成保持 🔒 鎖定（不可修改），
   * 交付完成（≥1 次）即自動解鎖為 🔓 可修改：可以繼續原先任務（再交付，最多 maxCompletions 次），
   * 或者撳「🔄 更換」自由揀其他任務（舊任務今日嘅 done／repeats／proof 永久保留）。 */
  function buildBountyCard(g, api) {
    const required = (+g.acceptCount) || 3;
    const maxTimes = bountyMaxTimes(g);
    const cats = g.cats || [];
    const pool = g.pool || [];
    const poolById = {};
    pool.forEach(function (it) { poolById[it.id] = it; });
    const catOf = function (cid) {
      return cats.filter(function (c) { return c.id === cid; })[0] || null;
    };
    const catLabel = function (cid) {
      const c = catOf(cid);
      return c ? c.label : (cid || '');
    };
    const dayKey = 'bounty:' + ymd(hkParts(0));
    const card = el('section', { class: 'daily__group qb-group qb-bounty', 'data-cycle': 'daily' });
    let filter = 'all';

    function limitOf(item) {
      const v = item && +item.maxCompletions;
      return (isFinite(v) && v >= 1) ? Math.floor(v) : maxTimes;
    }

    /* 某項懸賞今日已交付次數：repeats['bounty:日:item'] 同 proofs（#2、#3…）；舊資料 done 保底 1 次 */
    function countOf(rec, id) {
      let n = bountyCountToday(readTaskStore(), dayKey, id);
      if (!n && rec && Array.isArray(rec.done) && rec.done.indexOf(id) >= 0) n = 1;
      return Math.min(limitOf(poolById[id]), Math.max(0, n));
    }

    /* 槽位清理：夾走唔存在／重複 id（清空該格，保留 at 令合併睇到次序）；狀態由次數校正 */
    function clean(rec) {
      const src = (rec && Array.isArray(rec.slots)) ? rec.slots : [];
      let dirty = !!(rec && rec._dirty);
      const slots = [];
      const seen = {};
      for (let i = 0; i < required; i++) {
        const raw = src[i];
        let sl;
        if (!raw || typeof raw !== 'object') sl = blankBountySlot(0);
        else {
          sl = {
            id: raw.id || null,
            state: raw.state === 'editable' ? 'editable' : 'locked',
            origin: raw.origin === 'manual' ? 'manual' : (raw.origin === 'random' ? 'random' : ''),
            at: Number(raw.at) || 0
          };
        }
        if (!sl.id) { slots.push({ id: null, state: 'locked', origin: '', at: sl.at }); continue; }
        if (!poolById[sl.id] || seen[sl.id]) {
          dirty = true;
          slots.push({ id: null, state: 'locked', origin: '', at: sl.at });
          continue;
        }
        seen[sl.id] = true;
        if (!sl.origin) { sl.origin = (rec.mode === 'manual') ? 'manual' : 'random'; dirty = true; }
        const st = countOf(rec, sl.id) > 0 ? 'editable' : 'locked';
        if (st !== sl.state) { sl.state = st; dirty = true; }
        slots.push({ id: sl.id, state: st, origin: sl.origin, at: sl.at });
      }
      const done = uniqueStrings(rec && rec.done);
      if (rec && Array.isArray(rec.done) && done.length !== rec.done.length) dirty = true;
      const out = { slots: slots, done: done, mode: rec ? rec.mode : '', _dirty: dirty };
      return syncBountyDerived(out);
    }

    /* 讀今日紀錄（自動校正解鎖狀態）；需要時遷移舊格式／補抽隨機空槽 */
    function loadRecord() {
      let rec = clean(readBountyRecord(dayKey));
      if (rec.mode !== 'random' && rec.mode !== 'manual') {
        rec.mode = rec.accepted.length ? 'manual' : readBountyModePref();
      }
      if (rec.mode === 'random') {
        const before = JSON.stringify(rec.slots);
        rec = clean(fillRandomBounty(rec, g, dayKey, required, false));
        rec.mode = 'random';
        if (before !== JSON.stringify(rec.slots)) rec._dirty = true;
      }
      if (rec._dirty) {
        writeBountyRecord(dayKey, rec);
        rec._dirty = false;
      }
      return rec;
    }

    /* 切換模式：
     *  - 切去自選：保留已完成（可修改）＋自選必做；放走隨機抽中而未交付／未解鎖嘅。
     *  - 切去隨機：保留已完成＋自選必做（唔會唔見！）；再用加權隨機補滿空槽。 */
    function setMode(next) {
      let rec = loadRecord();
      rec.mode = next;
      if (next === 'manual') {
        rec.slots = rec.slots.map(function (sl) {
          if (!sl.id) return sl;
          const cnt = countOf(rec, sl.id);
          if (cnt > 0 || sl.origin === 'manual') return sl;
          return blankBountySlot(nextBountyAt(sl.at));
        });
        syncBountyDerived(rec);
      } else {
        rec = clean(fillRandomBounty(rec, g, dayKey, required, true));
        rec.mode = 'random';
      }
      writeBountyRecord(dayKey, rec);
      writeBountyModePref(next);
      paint();
    }

    function reroll() {
      let rec = loadRecord();
      rec = clean(fillRandomBounty(rec, g, dayKey, required, true));
      rec.mode = 'random';
      writeBountyRecord(dayKey, rec);
      paint();
    }

    /* 更換已完成（已解鎖）槽位：只准換入存在、未喺其他槽位、今日未做滿嘅任務。
     * 每次都由最新 store 重新驗證（防止同步／並發修改後用舊狀態換入）。 */
    function replaceSlot(index, newId, newOrigin) {
      const rec = loadRecord();
      if (index < 0 || index >= required) return { ok: false, error: '槽位唔存在。' };
      const slot = rec.slots[index];
      if (!slot || !slot.id) return { ok: false, error: '呢個槽位係空嘅。' };
      if (countOf(rec, slot.id) <= 0) {
        return { ok: false, error: '任務未完成，槽位保持鎖定，暫時唔可以修改。' };
      }
      const item = poolById[newId];
      if (!item) return { ok: false, error: '搵唔到呢項懸賞。' };
      if (newId === slot.id) return { ok: false, error: '呢個槽位已經係同一項任務。' };
      for (let i = 0; i < required; i++) {
        if (i !== index && rec.slots[i] && rec.slots[i].id === newId) {
          return { ok: false, error: '呢項任務已經喺另一個槽位。' };
        }
      }
      const lim = limitOf(item);
      const newCnt = countOf(rec, newId);
      if (newCnt >= lim) {
        return { ok: false, error: '呢項任務今日已經完成 ' + lim + ' 次（已做滿），唔可以再換入。' };
      }
      const changed = {
        id: newId,
        state: newCnt > 0 ? 'editable' : 'locked',
        origin: newOrigin === 'random' ? 'random' : 'manual',
        at: nextBountyAt(slot.at)
      };
      rec.slots[index] = changed;
      syncBountyDerived(rec);
      writeBountyRecord(dayKey, rec);
      paint();
      return { ok: true, rec: rec, slot: changed };
    }

    /* 隨機模式「🎲 隨機抽一個」更換：加權抽一個唔喺槽位、未做滿嘅任務 */
    function randomReplace(index) {
      const rec = loadRecord();
      if (index < 0 || index >= required) return { ok: false, error: '槽位唔存在。' };
      const slot = rec.slots[index];
      if (!slot || !slot.id) return { ok: false, error: '呢個槽位係空嘅。' };
      if (countOf(rec, slot.id) <= 0) {
        return { ok: false, error: '任務未完成，槽位保持鎖定，暫時唔可以修改。' };
      }
      const exclude = [];
      rec.slots.forEach(function (sl) { if (sl.id) exclude.push(sl.id); });
      pool.forEach(function (it) {
        if (countOf(rec, it.id) >= limitOf(it)) exclude.push(it.id);
      });
      const drawn = drawBountyWeighted(g, dayKey, 1, exclude);
      if (!drawn.length) return { ok: false, error: '冇其他可選任務（全部已做滿或已喺槽位）。' };
      return replaceSlot(index, drawn[0], 'random');
    }

    /* 更換任務視窗（🔓 可修改槽位）：自由揀選任務，或者（隨機模式）加權抽一個 */
    function openReplacementPicker(index) {
      const first = loadRecord();
      const firstSlot = first.slots[index];
      if (!firstSlot || !firstSlot.id) { paint(); return; }
      if (countOf(first, firstSlot.id) <= 0) { paint(); return; }
      const prevFocus = document.activeElement;
      const overlay = el('div', { class: 'qb-overlay' });
      const dialog = el('div', {
        class: 'qb-modal qb-detail qb-pickmodal', role: 'dialog', 'aria-modal': 'true',
        'aria-labelledby': 'qb-pick-title'
      });
      let pickFilter = 'all';
      function onKey(ev) { if (ev.key === 'Escape') { ev.preventDefault(); close(); } }
      function close() {
        if (!overlay.parentNode) return;
        document.removeEventListener('keydown', onKey);
        if (document.body.classList.contains('is-qb-modal')) document.body.classList.remove('is-qb-modal');
        overlay.parentNode.removeChild(overlay);
        if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) { /* ignore */ } }
      }
      const closeBtn = el('button', { type: 'button', class: 'qb-modal__close', 'aria-label': '關閉更換任務視窗', text: '✕' });
      closeBtn.addEventListener('click', close);
      overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });
      dialog.appendChild(el('div', { class: 'qb-modal__head' }, [
        el('div', {}, [
          el('p', { class: 'daily__kicker', text: 'UNLOCKED SLOT · 已解鎖' }),
          el('h3', { class: 'qb-modal__title', id: 'qb-pick-title', text: '更換槽位 ' + pad2(index + 1) + ' 嘅懸賞' })
        ]),
        closeBtn
      ]));

      const curBox = el('div', { class: 'qb-modal__task' });
      const curTag = el('span', { class: 'qb-tag' });
      const curQuest = el('p', { class: 'qb-modal__quest' });
      const curInfo = el('p', { class: 'qb-pick__cur' });
      curBox.appendChild(curTag);
      curBox.appendChild(curQuest);
      curBox.appendChild(curInfo);
      dialog.appendChild(curBox);

      const errEl = el('p', { class: 'qb-pick__err', role: 'alert', hidden: true });
      function showErr(msg) { errEl.textContent = msg || ''; errEl.hidden = !msg; }

      const randWrap = el('div');
      const filters = el('div', { class: 'qb-filters', role: 'group', 'aria-label': '可選任務分類' });
      const list = el('ul', { class: 'qb-pick__list' });

      function act(fn) {
        showErr('');
        const res = fn();
        if (res && res.ok) { close(); return; }
        showErr((res && res.error) || '更換失敗，請再試一次。');
        renderList();
      }

      function renderList() {
        const live = loadRecord();
        const cur = live.slots[index];
        const usable = !!(cur && cur.id && countOf(live, cur.id) > 0);
        const curItem = usable ? poolById[cur.id] : (cur && cur.id ? poolById[cur.id] : null);
        curTag.textContent = curItem ? catLabel(curItem.cat) : '';
        curTag.hidden = !curItem;
        curQuest.textContent = curItem ? curItem.text : (cur && cur.id ? cur.id : '（空槽位）');
        curInfo.textContent = usable
          ? '🔓 已解鎖（可修改）：今日已交付 ' + countOf(live, cur.id) + ' / ' + limitOf(curItem) +
            ' 次。可以保留原先任務繼續再交付（關閉視窗），或者換入下面任何一項；原任務今日嘅交付紀錄、XP 同溫習時數會保留。'
          : '🔒 槽位而家係鎖定狀態（未完成或已被其他裝置修改），暫時唔可以更換。';

        randWrap.innerHTML = '';
        if (usable && live.mode === 'random') {
          const rb = el('button', {
            type: 'button', class: 'qb-pick__rand', dataset: { action: 'random-replace' },
            text: '🎲 隨機抽一個（加權，排除已喺槽位同今日做滿嘅）'
          });
          rb.addEventListener('click', function () { act(function () { return randomReplace(index); }); });
          randWrap.appendChild(rb);
        }

        const used = {};
        (live.slots || []).forEach(function (sl, i) {
          if (sl.id && i !== index) used[sl.id] = true;
        });
        const curId = usable ? cur.id : null;
        function eligible(it) {
          if (!usable || used[it.id] || it.id === curId) return false;
          return countOf(live, it.id) < limitOf(it);
        }

        filters.innerHTML = '';
        function addFilter(id, label, n) {
          const b = el('button', {
            type: 'button', class: 'qb-filter' + (pickFilter === id ? ' is-active' : ''),
            'aria-pressed': pickFilter === id ? 'true' : 'false', dataset: { pickFilter: id }
          }, [
            el('span', { text: label }),
            el('span', { class: 'qb-filter__n', text: String(n) })
          ]);
          b.addEventListener('click', function () { pickFilter = id; renderList(); });
          filters.appendChild(b);
        }
        addFilter('all', '全部', pool.filter(eligible).length);
        cats.forEach(function (c) {
          const n = pool.filter(function (it) { return it.cat === c.id && eligible(it); }).length;
          addFilter(c.id, c.label, n);
        });

        list.innerHTML = '';
        if (!usable) {
          list.appendChild(el('li', { class: 'qb-pick__empty', text: '槽位已變更（未完成或已被其他裝置修改），請關閉視窗後再試。' }));
          return;
        }
        const catOrder = cats.map(function (c) { return c.id; });
        pool.forEach(function (it) { if (catOrder.indexOf(it.cat) < 0) catOrder.push(it.cat); });
        let shown = 0;
        function renderCat(cid) {
          const items = pool.filter(function (it) { return it.cat === cid && eligible(it); });
          if (!items.length) return;
          if (pickFilter === 'all') {
            const c = catOf(cid);
            list.appendChild(el('li', { class: 'qb-pick__cat' }, [
              el('span', { text: (c && c.label) || cid }),
              el('span', { text: items.length + ' 項' })
            ]));
          }
          items.forEach(function (it) {
            const cnt = countOf(live, it.id);
            const lim = limitOf(it);
            const meta = cnt > 0
              ? '今日已做 ' + cnt + ' / ' + lim + '（換入後即 🔓 可修改）'
              : '今日未做（換入後 🔒 鎖定）';
            const btn = el('button', {
              type: 'button', class: 'qb-pick__btn', dataset: { pickId: it.id },
              text: '換入', title: '換入：' + it.text
            });
            btn.addEventListener('click', function () {
              act(function () { return replaceSlot(index, it.id, 'manual'); });
            });
            list.appendChild(el('li', { class: 'qb-pick__item', dataset: { pickId: it.id } }, [
              el('span', { class: 'qb-tag', text: catLabel(it.cat) }),
              el('span', { class: 'qb-pick__text', text: it.text }),
              el('span', { class: 'qb-pick__meta', text: meta }),
              btn
            ]));
            shown++;
          });
        }
        if (pickFilter === 'all') catOrder.forEach(renderCat);
        else renderCat(pickFilter);
        if (!shown) {
          list.appendChild(el('li', { class: 'qb-pick__empty', text: '冇其他可選任務（全部已做滿或已喺槽位）。' }));
        }
      }

      dialog.appendChild(randWrap);
      dialog.appendChild(filters);
      dialog.appendChild(list);
      dialog.appendChild(errEl);
      dialog.appendChild(el('p', {
        class: 'qb-modal__foot',
        text: '🔒 未完成嘅槽位保持鎖定、不可修改；完成後先會自動解鎖為 🔓 可修改。'
      }));
      overlay.appendChild(dialog);
      document.body.appendChild(overlay);
      document.body.classList.add('is-qb-modal');
      document.addEventListener('keydown', onKey);
      renderList();
      setTimeout(function () {
        if (closeBtn && closeBtn.focus) { try { closeBtn.focus(); } catch (e) { /* ignore */ } }
      }, 30);
    }

    function buildModeBar(mode) {
      const bar = el('div', { class: 'qb-mode' }, [
        el('span', { class: 'qb-mode__label', text: '模式' })
      ]);
      const sw = el('div', { class: 'qb-mode__switch', role: 'group', 'aria-label': '每日懸賞模式' });
      [['random', '🎲 隨機'], ['manual', '✋ 自選']].forEach(function (pair) {
        const on = mode === pair[0];
        const b = el('button', {
          type: 'button',
          class: 'qb-mode__btn' + (on ? ' is-active' : ''),
          'aria-pressed': on ? 'true' : 'false',
          dataset: { mode: pair[0] },
          text: pair[1]
        });
        b.addEventListener('click', function () { if (mode !== pair[0]) setMode(pair[0]); });
        sw.appendChild(b);
      });
      bar.appendChild(sw);
      if (mode === 'random') {
        const rr = el('button', {
          type: 'button', class: 'qb-mode__reroll', text: '🎲 重抽未交付',
          title: '只重抽隨機抽中而未完成（🔒 鎖定）嘅任務；已完成（🔓 可修改）同自選接取嘅唔會被換走'
        });
        rr.addEventListener('click', reroll);
        bar.appendChild(rr);
      }
      return bar;
    }

    function buildWeightPanel() {
      const w = g.weighting || {};
      const yf = (w.yesterdayFactor !== undefined && isFinite(+w.yesterdayFactor)) ? +w.yesterdayFactor : 0.15;
      const decay = (w.decay !== undefined && isFinite(+w.decay)) ? +w.decay : 0.72;
      const rd = (w.recentDays !== undefined && isFinite(+w.recentDays)) ? +w.recentDays : 7;
      const rp = (w.recentPenalty !== undefined && isFinite(+w.recentPenalty)) ? +w.recentPenalty : 0.8;
      const nb = (w.neverBonus !== undefined && isFinite(+w.neverBonus)) ? +w.neverBonus : 1.25;
      const sb = (w.sameBatchPenalty !== undefined && isFinite(+w.sameBatchPenalty)) ? +w.sameBatchPenalty : 0.55;
      return el('div', { class: 'qb-weight' }, [
        el('p', { class: 'qb-weight__title', text: '🎲 加權隨機（' + pool.length + ' 個懸賞抽 ' + required + ' 個）' }),
        el('p', {
          class: 'qb-weight__desc',
          text: '昨日完成過權重 ×' + yf + '（最低）；每遠一日未回復部分 ×' + decay + '，逐日回升到 1。' +
            '近 ' + rd + ' 日每多完成一次再 ×' + rp + '；從未完成 ×' + nb + '；同一日同分類下一個 ×' + sb + '。'
        }),
        el('p', {
          class: 'qb-weight__hint',
          text: '唔啱可以撳「🎲 重抽未交付」（只換走隨機抽中而未完成 🔒 鎖定嘅）；或者切去「✋ 自選」長按揀任務——' +
            '自選接取係必做，切返隨機或者重抽都會保留。每項懸賞每日最多完成 ' + maxTimes +
            ' 次；完成過（至少 1 次）槽位會自動解鎖為 🔓 可修改，可以繼續再交付或者「🔄 更換」其他任務；未完成就保持 🔒 鎖定、不可修改。'
        })
      ]);
    }

    function paint() {
      card.innerHTML = '';
      const rec = loadRecord();
      const mode = rec.mode;
      const accepted = rec.accepted;
      const limitFor = function (id) { return limitOf(poolById[id]); };
      const countFor = function (id) { return countOf(rec, id); };
      const editableCount = accepted.filter(function (id) { return countFor(id) > 0; }).length;
      const lockedCount = accepted.length - editableCount;
      const full = accepted.length >= required;
      const totalTarget = accepted.reduce(function (sum, id) { return sum + limitFor(id); }, 0) +
        Math.max(0, required - accepted.length) * maxTimes;
      const totalDone = accepted.reduce(function (sum, id) { return sum + countFor(id); }, 0);
      const allDone = full && accepted.every(function (id) { return countFor(id) >= limitFor(id); });

      card.classList.toggle('is-complete', allDone);

      card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || 'DAILY QUESTS' }));
      card.appendChild(el('h3', { class: 'daily__group-title' }, [
        el('span', { class: 'qb-badge qb-badge--bounty', 'aria-hidden': 'true', text: g.icon || '!' }),
        el('span', { text: g.title || '每日懸賞' }),
        el('span', { class: 'qb-count', text: (mode === 'random' ? '已抽 ' : '已接 ') + accepted.length + ' / ' + required })
      ]));
      if (g.description) card.appendChild(el('p', { class: 'qb-desc', text: g.description }));
      card.appendChild(buildModeBar(mode));

      card.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: 'BOUNTY PROGRESS · 每項 ' + maxTimes + ' 次' }),
          el('span', { class: 'daily__pct', text: totalDone + ' / ' + totalTarget })
        ]),
        el('div', {
          class: 'daily__track', role: 'progressbar', 'aria-label': '每日懸賞進度',
          'aria-valuemin': '0', 'aria-valuemax': String(totalTarget), 'aria-valuenow': String(totalDone)
        }, [
          el('div', {
            class: 'daily__fill',
            style: 'width:' + Math.min(100, totalTarget ? totalDone / totalTarget * 100 : 0) + '%'
          })
        ])
      ]));

      /* ── 懸賞槽位（3 格；未完成 🔒 鎖定，完成後 🔓 可修改；每項最多 maxTimes 次）── */
      const slots = el('div', { class: 'qb-slots' });
      for (let i = 0; i < required; i++) {
        const slot = rec.slots[i] || blankBountySlot(0);
        const id = slot.id;
        if (!id || !poolById[id]) {
          slots.appendChild(el('div', {
            class: 'qb-slot is-empty', dataset: { slot: String(i), slotState: 'empty' }
          }, [
            el('span', { class: 'qb-slot__no', 'aria-hidden': 'true', text: pad2(i + 1) }),
            el('span', { class: 'qb-slot__empty', text: '空槽位' })
          ]));
          continue;
        }
        const it = poolById[id];
        const count = countFor(id);
        const limit = limitFor(id);
        const maxed = count >= limit;
        const editable = count > 0;   /* 完成過即自動解鎖；未完成強制鎖定 */
        const base = dayKey + ':' + id;
        const isManual = slot.origin === 'manual';
        const lockLabel = isManual ? '自選・必做' : (mode === 'random' ? '隨機抽中' : '進行中・必做');
        const stateText = editable
          ? (maxed
              ? '🔓 可修改 · 已完成 ' + count + ' / ' + limit
              : '🔓 可修改 · 已交付 ' + count + ' / ' + limit + ' · 可繼續')
          : '🔒 鎖定 · ' + lockLabel + ' · 0 / ' + limit;

        const acts = el('div', { class: 'qb-slot__acts' });
        if (!maxed) {
          const ordinal = count + 1;
          const deliver = el('button', {
            type: 'button',
            class: 'qb-deliver' + (count > 0 ? ' qb-deliver--repeat' : ''),
            dataset: { action: 'deliver', slot: String(i) },
            text: count > 0 ? '再交付' : '交付',
            title: '第 ' + ordinal + ' / ' + limit + ' 次交付'
          });
          deliver.addEventListener('click', function () {
            const curRec = loadRecord();
            const curSlot = curRec.slots[i];
            if (!curSlot || curSlot.id !== id) { paint(); return; }
            const cur = countOf(curRec, id);
            const curLimit = limitOf(it);
            if (cur >= curLimit) { paint(); return; }
            const ord = cur + 1;
            const cat = catOf(it.cat) || g;
            const study = resolveStudy(it, catOf(it.cat), g);
            api.askProof({
              proofKey: proofKeyFor(base, ord),
              title: it.text + (ord > 1 ? '（第 ' + ord + ' 次）' : ''),
              tag: catLabel(it.cat),
              metric: resolveMetric(it, cat, g),
              study: study,
              repeatable: true,
              repeatHint: '⚠ 每次交付都會計 XP' + (study.minutes > 0 ? '同溫習時數' : '') +
                '；呢項懸賞每日最多完成 ' + curLimit + ' 次（今次係第 ' + ord + ' 次，仲有 ' + (curLimit - ord) + ' 次）。' +
                '交付後槽位會自動解鎖為 🔓 可修改。',
              markDone: function (s) {
                markBountyDone(s, dayKey, id, base, ord);
              },
              after: paint
            });
          });
          acts.appendChild(deliver);
        } else {
          acts.appendChild(el('span', {
            class: 'qb-locked', text: '✅ 已完成 ' + count + ' / ' + limit
          }));
        }
        if (editable) {
          const replaceBtn = el('button', {
            type: 'button', class: 'qb-replace',
            dataset: { action: 'replace', slot: String(i) },
            text: '🔄 更換',
            title: '槽位已解鎖（可修改）：自由揀其他任務，或者繼續原先任務'
          });
          replaceBtn.addEventListener('click', function () { openReplacementPicker(i); });
          acts.appendChild(replaceBtn);
        }

        slots.appendChild(el('div', {
          class: 'qb-slot is-filled ' + (editable ? 'is-unlocked' : 'is-locked') +
            (maxed ? ' is-done' : (editable ? ' is-repeat' : '')),
          dataset: { slot: String(i), slotId: id, slotState: editable ? 'editable' : 'locked' }
        }, [
          el('span', { class: 'qb-slot__no', 'aria-hidden': 'true', text: pad2(i + 1) }),
          el('div', { class: 'qb-slot__main' }, [
            el('div', { class: 'qb-slot__top' }, [
              el('span', { class: 'qb-tag', text: catLabel(it.cat) }),
              el('span', { class: 'qb-slot__state', text: stateText })
            ]),
            el('span', { class: 'daily__text', text: it.text })
          ]),
          acts
        ]));
      }
      card.appendChild(slots);

      let statusText;
      if (allDone) {
        statusText = '今日 ' + required + ' 個懸賞全部完成 ' + maxTimes + ' 次（共 ' + totalDone + ' 次交付）！' +
          '全部槽位已解鎖（🔓 可修改），可以繼續更換其他任務。';
      } else if (editableCount > 0) {
        const left = Math.max(0, totalTarget - totalDone);
        statusText = '🔓 已完成 ' + editableCount + ' / ' + accepted.length + ' 個槽位並自動解鎖為「可修改」：' +
          '可以撳「再交付」繼續原先任務' + (left > 0 ? '（仲可以再交付 ' + left + ' 次）' : '') +
          '，或者撳「🔄 更換」自由揀其他任務；未完成嘅 ' + lockedCount + ' 格保持 🔒 鎖定、不可修改。';
      } else if (full) {
        statusText = '已接滿 ' + required + ' 個槽位，全部未完成保持 🔒 鎖定、不可修改；交付完成後會自動解鎖為 🔓 可修改。';
      } else if (mode === 'random') {
        statusText = '仲差 ' + (required - accepted.length) + ' 個槽位未抽（隨機模式會自動補滿，亦可撳「🎲 重抽未交付」）。';
      } else {
        statusText = '仲差 ' + (required - accepted.length) + ' 個槽位未接 —— 每日只有 ' + required + ' 個槽位，按住懸賞掣 1.5 秒接取。';
      }
      card.appendChild(el('p', {
        class: 'qb-status' + (full ? ' is-full' : ''),
        'aria-live': 'polite',
        text: statusText
      }));

      if (allDone) {
        card.appendChild(el('div', { class: 'daily__done' }, [
          el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
          el('h4', { class: 'daily__done-title', text: g.doneTitle || '今日懸賞全清！' }),
          el('p', { class: 'daily__done-text', text: g.doneText || '' }),
          el('p', {
            class: 'daily__streak',
            text: (g.streakLabel || '連續達成') + ' ' + calcBountyStreak(required) + ' ' + (g.streakUnit || '天')
          })
        ]));
      }

      /* ── 自選模式：懸賞池（分類篩選；按住 1.5 秒接取入空槽）── */
      if (mode === 'manual') {
      card.appendChild(el('div', { class: 'qb-pool__head' }, [
        el('h4', { class: 'qb-pool__title', text: (g.poolTitle || '懸賞池') + '（' + pool.length + '）' })
      ]));
      const filters = el('div', { class: 'qb-filters', role: 'group', 'aria-label': '懸賞分類' });
      function addFilter(id, label, count) {
        const b = el('button', {
          type: 'button', class: 'qb-filter' + (filter === id ? ' is-active' : ''),
          'aria-pressed': filter === id ? 'true' : 'false'
        }, [
          el('span', { text: label }),
          el('span', { class: 'qb-filter__n', text: String(count) })
        ]);
        b.addEventListener('click', function () { filter = id; paint(); });
        filters.appendChild(b);
      }
      addFilter('all', '全部', pool.length);
      cats.forEach(function (c) {
        const n = pool.filter(function (it) { return it.cat === c.id; }).length;
        addFilter(c.id, c.label, n);
      });
      card.appendChild(filters);

      const list = el('ul', { class: 'qb-pool__list' });
      const catOrder = cats.map(function (c) { return c.id; });
      pool.forEach(function (it) {
        if (catOrder.indexOf(it.cat) < 0) catOrder.push(it.cat);
      });

      function renderCat(cid) {
        const items = pool.filter(function (it) { return it.cat === cid; });
        if (!items.length) return;
        if (filter === 'all') {
          const c = catOf(cid);
          list.appendChild(el('li', { class: 'qb-pool__cat' }, [
            el('span', { class: 'qb-pool__cat-name', text: (c && c.label) || cid }),
            el('span', { class: 'qb-pool__cat-n', text: items.length + ' 個' })
          ]));
        }
        items.forEach(function (it) {
          const isAcc = accepted.indexOf(it.id) >= 0;
          const cnt = countFor(it.id);
          const lim = limitFor(it.id);
          const isDone = cnt > 0;
          const maxed = cnt >= lim;
          let action;
          if (isAcc) {
            action = el('span', {
              class: 'qb-locked qb-locked--sm',
              text: isDone
                ? (maxed ? '🔓 可修改 · 已完成 ' + cnt + ' / ' + lim : '🔓 可修改 · 已交付 ' + cnt + ' / ' + lim)
                : '🔒 鎖定 · 0 / ' + lim
            });
          } else if (maxed) {
            action = el('span', { class: 'qb-locked qb-locked--sm', text: '🔒 今日已做滿 ' + lim + ' 次' });
          } else if (full) {
            action = el('span', { class: 'qb-locked qb-locked--sm', text: '槽位已滿（可喺上面 🔓 槽位更換）' });
          } else {
            action = makeHoldButton({
              className: 'qb-hold--take',
              label: '按住接取',
              holdingLabel: '充能中…',
              doneLabel: '鎖定中…',
              ariaLabel: '按住 1.5 秒接取：' + it.text,
              onComplete: function () {
                const r = loadRecord();
                r.mode = 'manual';
                if (r.slots.some(function (sl) { return sl.id === it.id; })) return;
                if (countOf(r, it.id) >= limitOf(it)) return;
                const idx = r.slots.findIndex(function (sl) { return !sl.id; });
                if (idx < 0) return;
                const n = countOf(r, it.id);
                const baseAt = r.slots[idx].at;
                r.slots[idx] = {
                  id: it.id,
                  state: n > 0 ? 'editable' : 'locked',
                  origin: 'manual',
                  at: nextBountyAt(baseAt)
                };
                syncBountyDerived(r);
                writeBountyRecord(dayKey, r);
                paint();
              }
            });
          }
          list.appendChild(el('li', {
            class: 'qb-pool__item' + (isAcc ? ' is-accepted' : ''), dataset: { id: it.id }
          }, [
            el('span', { class: 'qb-tag', text: catLabel(it.cat) }),
            el('span', { class: 'qb-pool__text', text: it.text }),
            action
          ]));
        });
      }
      if (filter === 'all') catOrder.forEach(renderCat);
      else renderCat(filter);
      card.appendChild(list);
      } else {
        card.appendChild(buildWeightPanel());
      }

      if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));
    }

    paint();
    return card;
  }

  /* [★] 主線 / [?] 支線：永久清單，交付證明後鎖定 */
  /* [★] 主線 / [?] 支線：永久清單；g.repeatable = true 時每項可無限重複交付
   * （次數存 repeats['side:item']，第 2 次起 proofKey = side:item#2…，每次獨立計 XP／金幣）。 */
  function buildPersistentGroup(g, opts, api) {
    opts = opts || {};
    const storeKey = opts.storeKey;
    const items = g.items || [];
    const card = el('section', {
      class: 'daily__group qb-group ' + (opts.className || ''),
      'data-cycle': 'persistent'
    });
    if (g.repeatable) card.dataset.repeatable = 'true';

    function paint() {
      card.innerHTML = '';
      const store = readTaskStore();
      const counts = {};
      let doneCount = 0;
      items.forEach(function (it) {
        const n = repeatCountFromStore(store, storeKey, it.id);
        counts[it.id] = n;
        if (n > 0) doneCount++;
      });
      const all = items.length > 0 && doneCount === items.length;
      card.classList.toggle('is-complete', all);

      card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || '' }));
      card.appendChild(el('h3', { class: 'daily__group-title' }, [
        el('span', { class: 'qb-badge ' + (opts.badgeClass || ''), 'aria-hidden': 'true', text: g.icon || '★' }),
        el('span', { text: g.title || '' }),
        el('span', { class: 'qb-count', text: doneCount + ' / ' + items.length })
      ]));
      if (g.description) card.appendChild(el('p', { class: 'qb-desc', text: g.description }));

      card.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: opts.barLabel || 'QUEST PROGRESS' }),
          el('span', { class: 'daily__pct', text: doneCount + ' / ' + items.length })
        ]),
        el('div', {
          class: 'daily__track', role: 'progressbar', 'aria-label': (g.title || '任務') + '進度',
          'aria-valuemin': '0', 'aria-valuemax': String(items.length), 'aria-valuenow': String(doneCount)
        }, [
          el('div', {
            class: 'daily__fill',
            style: 'width:' + (items.length ? doneCount / items.length * 100 : 0) + '%'
          })
        ])
      ]));

      const list = el('ul', { class: 'daily__list' });
      items.forEach(function (item) {
        const repeatable = item.repeatable !== undefined ? !!item.repeatable : !!g.repeatable;
        const count = counts[item.id] || 0;
        const isDone = count > 0;
        const base = storeKey + ':' + item.id;
        const lastProof = count > 0 ? api.getProof(proofKeyFor(base, count)) : null;

        const body = el('span', { class: 'qb-item__body' }, [
          el('span', { class: 'daily__text', text: item.text })
        ]);
        if (item.reward) body.appendChild(el('span', { class: 'qb-reward', text: '+' + item.reward + ' 🪙' }));
        if (item.note) body.appendChild(el('span', { class: 'qb-note', text: item.note }));
        if (repeatable) {
          body.appendChild(el('span', {
            class: 'qb-repeat' + (count > 0 ? ' is-on' : ''),
            text: count > 0 ? '🔁 已交付 ×' + count + ' · 可再交付' : '🔁 可重複完成'
          }));
        }

        let action;
        if (isDone && !repeatable) {
          action = el('span', {
            class: 'qb-locked',
            text: '🔒 已交付' + (lastProof ? ' · +' + lastProof.xp + ' XP' : '')
          });
        } else {
          action = el('button', {
            type: 'button',
            class: 'qb-deliver' + (repeatable && count > 0 ? ' qb-deliver--repeat' : ''),
            text: repeatable && count > 0 ? '再交付' : '交付'
          });
          action.addEventListener('click', function () {
            const curStore = readTaskStore();
            const cur = repeatCountFromStore(curStore, storeKey, item.id);
            const ordinal = cur + 1;
            const study = resolveStudy(item, null, g);
            api.askProof({
              proofKey: proofKeyFor(base, ordinal),
              title: item.text + (repeatable && ordinal > 1 ? '（第 ' + ordinal + ' 次）' : ''),
              tag: g.title || '',
              metric: resolveMetric(item, g),
              study: study,
              repeatable: repeatable,
              repeatHint: repeatable
                ? '⚠ 每次交付都會計 XP' + (study.minutes > 0 ? '同溫習時數' : '') +
                  (item.reward ? '，並再賺 ' + item.reward + ' 金幣' : '') + '；呢項委託可以無限次再交付。'
                : '',
              markDone: function (s) {
                const arr = Array.isArray(s[storeKey]) ? s[storeKey] : [];
                if (arr.indexOf(item.id) < 0) arr.push(item.id);
                s[storeKey] = arr;
                if (repeatable) {
                  if (!s.repeats || typeof s.repeats !== 'object') s.repeats = {};
                  s.repeats[base] = Math.max(Number(s.repeats[base]) || 0, ordinal);
                }
              },
              after: paint
            });
          });
        }

        list.appendChild(el('li', {
          class: 'daily__item qb-row' + (isDone ? (repeatable ? ' is-repeat' : ' is-done') : ''),
          dataset: { id: item.id }
        }, [
          el('div', { class: 'qb-row__main' }, [body]),
          action
        ]));
      });
      card.appendChild(list);

      const doneBox = el('div', { class: 'daily__done', hidden: true }, [
        el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
        el('h4', { class: 'daily__done-title', text: g.doneTitle || '全部完成' }),
        el('p', { class: 'daily__done-text', text: g.doneText || '' })
      ]);
      card.appendChild(doneBox);
      doneBox.hidden = !all;
      if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));
    }

    paint();
    return card;
  }

  /* 其他週期（每週等）：沿用 periodKey / calcStreak；
   * g.repeatable = true 時每項交付後可再交付（重複次數存 store.repeats，
   * 第 2 次起 proofKey = base#2、base#3…，每次都獨立計 XP／時數）。 */
  function buildCycleGroup(g, cfg, api) {
    const cycle = g.cycle || 'daily';
    const gid = g.id || cycle;
    const items = g.items || [];
    if (!items.length) return null;
    const key = periodKey(cycle, 0);
    const card = el('section', { class: 'daily__group qb-group', 'data-cycle': cycle });
    if (g.repeatable) card.dataset.repeatable = 'true';

    function paint() {
      card.innerHTML = '';
      const store = readTaskStore();
      const counts = {};
      items.forEach(function (it) { counts[it.id] = repeatCountFromStore(store, key, it.id); });
      const done = items.filter(function (it) { return counts[it.id] > 0; }).map(function (it) { return it.id; });
      const doneCount = done.length;
      const all = items.length > 0 && doneCount === items.length;
      card.classList.toggle('is-complete', all);

      card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || cycle.toUpperCase() }));
      card.appendChild(el('h3', { class: 'daily__group-title' }, [
        el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: g.icon || '📜' }),
        el('span', { text: g.title || gid || '任務' }),
        el('span', { class: 'qb-count', text: doneCount + ' / ' + items.length })
      ]));
      if (g.description) card.appendChild(el('p', { class: 'qb-desc', text: g.description }));

      card.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: 'TASK PROGRESS' }),
          el('span', { class: 'daily__pct', text: doneCount + ' / ' + items.length })
        ]),
        el('div', {
          class: 'daily__track', role: 'progressbar',
          'aria-label': (g.title || '任務') + '進度', 'aria-valuemin': '0',
          'aria-valuemax': String(items.length), 'aria-valuenow': String(doneCount)
        }, [
          el('div', {
            class: 'daily__fill',
            style: 'width:' + (items.length ? doneCount / items.length * 100 : 0) + '%'
          })
        ])
      ]));

      const list = el('ul', { class: 'daily__list' });
      items.forEach(function (item) {
        const repeatable = item.repeatable !== undefined ? !!item.repeatable : !!g.repeatable;
        const count = counts[item.id] || 0;
        const isDone = count > 0;
        const base = key + ':' + item.id;
        const lastProof = count > 0 ? api.getProof(proofKeyFor(base, count)) : null;

        const body = el('span', { class: 'qb-item__body' }, [
          el('span', { class: 'daily__text', text: item.text })
        ]);
        if (item.note) body.appendChild(el('span', { class: 'qb-note', text: item.note }));
        if (repeatable) {
          body.appendChild(el('span', {
            class: 'qb-repeat' + (count > 0 ? ' is-on' : ''),
            text: count > 0 ? '🔁 已交付 ×' + count + ' · 可再交付' : '🔁 可重複交付'
          }));
        }

        let action;
        if (isDone && !repeatable) {
          action = el('span', {
            class: 'qb-locked',
            text: '🔒 已交付' + (lastProof ? ' · +' + lastProof.xp + ' XP' : '')
          });
        } else {
          action = el('button', {
            type: 'button',
            class: 'qb-deliver' + (repeatable && count > 0 ? ' qb-deliver--repeat' : ''),
            text: repeatable && count > 0 ? '再交付' : '交付'
          });
          action.addEventListener('click', function () {
            const cur = repeatCountFromStore(readTaskStore(), key, item.id);
            const ordinal = cur + 1;
            const pk = proofKeyFor(base, ordinal);
            api.askProof({
              proofKey: pk,
              title: item.text + (repeatable && ordinal > 1 ? '（第 ' + ordinal + ' 次）' : ''),
              tag: g.title || '',
              metric: resolveMetric(item, g),
              study: resolveStudy(item, null, g),
              repeatable: repeatable,
              markDone: function (s) {
                const arr = Array.isArray(s[key]) ? s[key] : [];
                if (arr.indexOf(item.id) < 0) arr.push(item.id);
                s[key] = arr;
                if (repeatable) {
                  if (!s.repeats || typeof s.repeats !== 'object') s.repeats = {};
                  s.repeats[base] = Math.max(Number(s.repeats[base]) || 0, ordinal);
                }
              },
              after: paint
            });
          });
        }

        list.appendChild(el('li', {
          class: 'daily__item qb-row' + (isDone ? (repeatable ? ' is-repeat' : ' is-done') : ''),
          dataset: { id: item.id }
        }, [
          el('div', { class: 'qb-row__main' }, [body]),
          action
        ]));
      });
      card.appendChild(list);

      const streak = calcStreak(store, cycle, items, done);
      const doneBox = el('div', { class: 'daily__done', hidden: true }, [
        el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
        el('h4', { class: 'daily__done-title', text: g.doneTitle || '本週期任務完成' }),
        el('p', { class: 'daily__done-text', text: g.doneText || '' }),
        el('p', {
          class: 'daily__streak',
          text: (g.streakLabel || cfg.streakLabel || '連續達成') + ' ' + streak + ' ' + (g.streakUnit || cfg.streakUnit || '天')
        })
      ]);
      card.appendChild(doneBox);
      doneBox.hidden = !all;
      if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));
    }

    paint();
    return card;
  }

  /* [🗓] 每週任務目錄（layout: 'catalog'）：英文作文＋五科 2012–2026 DSE 試卷。
   *   - 按科目分組；每列點擊可展開細節（時間、年份卷別、交付紀錄、XP）。
   *   - 凡是累計交付過一次嘅項目，一律移去列表最底「已交付」區，並加綠色邊框。
   *   - 標題統計全部項目所需總時數（自動加總 estMin），另列已完成／未完成時數。
   *   - 每項可重複交付；本期交付記 week 次數，累計首次交付計入終極任務里程碑。 */
  function buildWeeklyCatalogCard(g, cfg, api) {
    const cycle = g.cycle || 'weekly';
    const items = g.items || [];
    if (!items.length) return null;
    const key = periodKey(cycle, 0);
    const card = el('section', { class: 'daily__group qb-group qb-weekly', 'data-cycle': cycle });
    if (g.repeatable) card.dataset.repeatable = 'true';
    const expanded = {};
    const secOpen = {};
    let catalogOpen = false; /* 預設收合：撳標題先展開，避免一次佔滿成頁 */

    function subjectBadge(item) {
      if (item.dse) return item.subjectShort || item.subjectName || item.subject || 'DSE';
      return item.subject || g.subject || '溫習';
    }

    function buildSections() {
      const rev = [];
      const subs = [];
      const map = {};
      items.forEach(function (it) {
        if (it.dse) {
          const sid = it.subjectId || 'dse';
          if (!map[sid]) {
            map[sid] = {
              id: 'dse:' + sid, title: it.subjectName || it.subject || 'DSE',
              short: it.subjectShort || '', isDse: true, items: []
            };
            subs.push(map[sid]);
          }
          map[sid].items.push(it);
        } else {
          rev.push(it);
        }
      });
      const secs = [];
      if (rev.length) secs.push({ id: 'rev', title: '溫習任務', short: '溫習', isDse: false, items: rev });
      return secs.concat(subs);
    }

    function fmtProofTime(ts) {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return '';
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
        ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function proofSummary(p) {
      if (!p) return '';
      const bits = [];
      if (p.n !== undefined && p.n !== null && p.n !== '') bits.push('做咗 ' + p.n + ' ' + (p.unit || ''));
      if (p.xp) bits.push('+' + p.xp + ' XP');
      if (p.at) { const t = fmtProofTime(p.at); if (t) bits.push(t); }
      if (p.note) bits.push('「' + p.note + '」');
      return bits.join(' · ');
    }

    function cell(k, v) {
      return el('div', { class: 'qb-inline__cell' }, [
        el('span', { class: 'qb-inline__k', text: k }),
        el('span', { class: 'qb-inline__v', text: v })
      ]);
    }

    function buildInlineDetail(item, st, est) {
      const ever = !!(st && st.ever);
      const wrap = el('div', { class: 'qb-inline__body' });
      const grid = el('div', { class: 'qb-inline__grid' });
      if (item.dse) {
        grid.appendChild(cell('科目', item.subjectName || item.subject || ''));
        grid.appendChild(cell('年份／卷別', item.year + ' 年 · ' + item.paperLabel + '（' + item.paperName + '）'));
      } else {
        grid.appendChild(cell('類型', '每週溫習任務'));
        grid.appendChild(cell('科目', item.subject || g.subject || '英文'));
      }
      grid.appendChild(cell('所需時間', fmtDuration(est) + '（' + est + ' 分鐘）'));
      grid.appendChild(cell('累計交付', ever ? (st.total + ' 次 · 首次 ' + st.firstPeriod) : '未交付'));
      grid.appendChild(cell('本週交付', (st && st.week ? st.week + ' 次' : '0 次')));
      grid.appendChild(cell('累計 XP', (st && st.xp ? '+' + st.xp + ' XP' : '0 XP')));
      wrap.appendChild(grid);
      if (ever && st.periods && st.periods.length) {
        const hist = st.periods.map(function (x) {
          return x.period + ' ×' + x.count + (x.legacyId ? '（舊綜合卷）' : '');
        }).join('、');
        wrap.appendChild(el('p', { class: 'qb-inline__hist', text: '交付紀錄：' + hist }));
      }
      if (st && st.lastProof) {
        const line = proofSummary(st.lastProof);
        if (line) wrap.appendChild(el('p', { class: 'qb-inline__proof', text: '最近交付證明：' + line }));
      }
      wrap.appendChild(el('p', {
        class: 'qb-inline__hint',
        text: '每週一重設計數；累計進度同里程碑唔會歸零。可以隨時再交付賺 XP 同時數。'
      }));
      return wrap;
    }

    function buildRow(item, st) {
      const ever = !!(st && st.ever);
      const count = st ? st.total : 0;
      const weekCount = st ? st.week : 0;
      const repeatable = item.repeatable !== undefined ? !!item.repeatable : !!g.repeatable;
      const est = estMinutesOf(item, g);
      const inlineId = 'qb-inline-' + item.id;

      const row = el('li', {
        class: 'daily__item qb-weekrow' + (ever ? ' is-delivered' : ''),
        dataset: { id: item.id }
      });
      const top = el('div', { class: 'qb-weekrow__top' });

      const toggle = el('button', {
        type: 'button', class: 'qb-item__toggle',
        'aria-expanded': expanded[item.id] ? 'true' : 'false',
        'aria-controls': inlineId
      });
      const body = el('span', { class: 'qb-item__body' });
      body.appendChild(el('span', { class: 'daily__text', text: item.text }));
      const meta = el('span', { class: 'qb-weekmeta' });
      meta.appendChild(el('span', { class: 'qb-chip qb-chip--subj', text: subjectBadge(item) }));
      meta.appendChild(el('span', { class: 'qb-chip qb-chip--time', text: '⏱ ' + fmtDuration(est) }));
      if (repeatable) {
        meta.appendChild(el('span', {
          class: 'qb-repeat' + (ever ? ' is-on' : ''),
          text: ever ? '🔁 已交付 ×' + count + ' · 可再交付' : '🔁 可重複交付'
        }));
      }
      if (ever && weekCount > 0) meta.appendChild(el('span', { class: 'qb-chip qb-chip--week', text: '本週 ×' + weekCount }));
      body.appendChild(meta);
      if (item.note) body.appendChild(el('span', { class: 'qb-note', text: item.note }));
      toggle.appendChild(body);
      const caret = el('span', { class: 'qb-item__caret', 'aria-hidden': 'true', text: expanded[item.id] ? '▾' : '▸' });
      toggle.appendChild(caret);

      const deliver = el('button', {
        type: 'button',
        class: 'qb-deliver' + (repeatable && ever ? ' qb-deliver--repeat' : ''),
        text: repeatable && ever ? '再交付' : '交付'
      });
      deliver.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const cur = repeatCountFromStore(readTaskStore(), key, item.id);
        const ordinal = cur + 1;
        const base = key + ':' + item.id;
        api.askProof({
          proofKey: proofKeyFor(base, ordinal),
          title: item.text + (repeatable && ordinal > 1 ? '（第 ' + ordinal + ' 次）' : ''),
          tag: g.title || '',
          metric: resolveMetric(item, g),
          study: resolveStudy(item, null, g),
          repeatable: repeatable,
          markDone: function (s) {
            const arr = Array.isArray(s[key]) ? s[key] : [];
            if (arr.indexOf(item.id) < 0) arr.push(item.id);
            s[key] = arr;
            if (repeatable) {
              if (!s.repeats || typeof s.repeats !== 'object') s.repeats = {};
              s.repeats[base] = Math.max(Number(s.repeats[base]) || 0, ordinal);
            }
          },
          after: paint
        });
      });

      top.appendChild(toggle);
      top.appendChild(deliver);
      row.appendChild(top);

      const inline = el('div', { class: 'qb-inline', id: inlineId, hidden: !expanded[item.id] });
      if (expanded[item.id]) inline.appendChild(buildInlineDetail(item, st, est));
      row.appendChild(inline);

      toggle.addEventListener('click', function () {
        const open = !expanded[item.id];
        expanded[item.id] = open;
        if (open) {
          /* 第一次展開先建立細節 DOM（181 項都唔會預先塞爆版面） */
          if (!inline.firstChild) inline.appendChild(buildInlineDetail(item, collectWeeklyItemStats([item])[item.id], est));
          inline.hidden = false;
        } else {
          inline.hidden = true;
        }
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        caret.textContent = open ? '▾' : '▸';
      });
      return row;
    }

    function paint() {
      card.innerHTML = '';
      const store = readTaskStore();
      const stats = collectWeeklyItemStats(items);
      const doneItems = items.filter(function (it) { return stats[it.id] && stats[it.id].ever; });
      const pendingItems = items.filter(function (it) { return !(stats[it.id] && stats[it.id].ever); });
      const doneCount = doneItems.length;
      const total = items.length;
      const all = total > 0 && doneCount === total;
      const totalMin = items.reduce(function (n, it) { return n + estMinutesOf(it, g); }, 0);
      const doneMin = doneItems.reduce(function (n, it) { return n + estMinutesOf(it, g); }, 0);
      const pendingMin = Math.max(0, totalMin - doneMin);
      const weekTotal = items.reduce(function (n, it) { return n + ((stats[it.id] && stats[it.id].week) || 0); }, 0);
      const weekItems = items.filter(function (it) { return stats[it.id] && stats[it.id].week > 0; }).length;
      const sections = buildSections();
      const pctAll = total ? doneCount / total * 100 : 0;

      card.classList.toggle('is-complete', all);
      card.classList.toggle('is-open', catalogOpen);
      card.classList.toggle('is-collapsed', !catalogOpen);

      /* ── 收合式標題：預設關閉，撳一下先展開內容（避免一次佔滿頁面）── */
      const bodyId = 'qb-weekly-body-' + cycle;
      const head = el('div', { class: 'qb-weekly__head' });
      head.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || 'WEEKLY QUEST' }));
      const toggle = el('button', {
        type: 'button', class: 'qb-weekly__toggle',
        'aria-expanded': catalogOpen ? 'true' : 'false',
        'aria-controls': bodyId
      });
      toggle.appendChild(el('span', { class: 'qb-weekly__titlerow' }, [
        el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: g.icon || '🗓️' }),
        el('span', { class: 'qb-weekly__name', text: g.title || '每週任務' }),
        el('span', { class: 'qb-count', text: doneCount + ' / ' + total })
      ]));
      const toggleHint = el('span', { class: 'qb-weekly__hint' }, [
        el('span', { class: 'qb-weekly__hinttext', text: catalogOpen ? '收起' : '展開' }),
        el('span', { class: 'qb-weekly__caret', 'aria-hidden': 'true', text: catalogOpen ? '▴' : '▾' })
      ]);
      toggle.appendChild(toggleHint);
      toggle.appendChild(el('span', {
        class: 'qb-weekly__summary',
        text: '共 ' + total + ' 項 · ' + fmtDuration(totalMin) + ' · 已交付 ' + doneCount + ' 項'
      }));
      const body = el('div', { class: 'qb-weekly__body', id: bodyId, hidden: !catalogOpen });
      toggle.addEventListener('click', function () {
        catalogOpen = !catalogOpen;
        card.classList.toggle('is-open', catalogOpen);
        card.classList.toggle('is-collapsed', !catalogOpen);
        body.hidden = !catalogOpen;
        toggle.setAttribute('aria-expanded', catalogOpen ? 'true' : 'false');
        toggleHint.firstChild.textContent = catalogOpen ? '收起' : '展開';
        toggleHint.lastChild.textContent = catalogOpen ? '▴' : '▾';
      });
      head.appendChild(toggle);
      card.appendChild(head);

      if (g.description) body.appendChild(el('p', { class: 'qb-desc', text: g.description }));

      /* ── 總學習時數面板（全部項目自動加總）── */
      body.appendChild(el('div', { class: 'qb-hours' }, [
        el('div', { class: 'qb-hours__hero' }, [
          el('span', { class: 'qb-hours__label', text: '全部任務所需總時數' }),
          el('strong', { class: 'qb-hours__total', text: fmtDuration(totalMin) }),
          el('span', { class: 'qb-hours__sub', text: '共 ' + total + ' 項 · ' + totalMin.toLocaleString('en-US') + ' 分鐘' })
        ]),
        el('div', { class: 'qb-hours__grid' }, [
          el('div', { class: 'qb-hours__cell is-done' }, [
            el('span', { text: '已交付（累計）' }),
            el('b', { text: doneCount + ' / ' + total + ' 項' }),
            el('em', { text: fmtDuration(doneMin) })
          ]),
          el('div', { class: 'qb-hours__cell' }, [
            el('span', { text: '未交付' }),
            el('b', { text: (total - doneCount) + ' 項' }),
            el('em', { text: fmtDuration(pendingMin) })
          ]),
          el('div', { class: 'qb-hours__cell' }, [
            el('span', { text: '本週已交付' }),
            el('b', { text: weekTotal + ' 次' }),
            el('em', { text: weekItems + ' 項有交付' })
          ])
        ])
      ]));

      const chips = el('div', { class: 'qb-subjchips', 'aria-label': '各科所需時數同進度' });
      sections.forEach(function (sec) {
        const secMin = sec.items.reduce(function (n, it) { return n + estMinutesOf(it, g); }, 0);
        const secDone = sec.items.filter(function (it) { return stats[it.id] && stats[it.id].ever; }).length;
        const full = secDone === sec.items.length;
        chips.appendChild(el('span', { class: 'qb-subjchip' + (full ? ' is-done' : '') }, [
          el('b', { text: sec.title }),
          el('span', { text: secDone + '/' + sec.items.length + ' 項' }),
          el('em', { text: fmtDuration(secMin) })
        ]));
      });
      body.appendChild(chips);

      body.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: '累計交付進度（首次交付）' }),
          el('span', { class: 'daily__pct', text: doneCount + ' / ' + total + ' · ' + Math.round(pctAll) + '%' })
        ]),
        el('div', {
          class: 'daily__track', role: 'progressbar', 'aria-label': '每週任務累計進度',
          'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(doneCount)
        }, [
          el('div', { class: 'daily__fill', style: 'width:' + pctAll + '%' })
        ])
      ]));

      /* ── 未交付：按科目分組（已交付項目全部移去最底）── */
      if (pendingItems.length) {
        sections.forEach(function (sec) {
          const pending = sec.items.filter(function (it) { return !(stats[it.id] && stats[it.id].ever); });
          if (!pending.length) return;
          const secMin = sec.items.reduce(function (n, it) { return n + estMinutesOf(it, g); }, 0);
          const secDone = sec.items.length - pending.length;
          const det = el('details', { class: 'qb-wsec', dataset: { sec: sec.id } });
          det.open = secOpen[sec.id] !== false;
          det.addEventListener('toggle', function () { secOpen[sec.id] = det.open; });
          det.appendChild(el('summary', { class: 'qb-wsec__head' }, [
            el('span', { class: 'qb-wsec__title', text: sec.title }),
            el('span', {
              class: 'qb-wsec__meta',
              text: '未交付 ' + pending.length + ' 項 · 已交付 ' + secDone + ' / ' + sec.items.length + ' · 共 ' + fmtDuration(secMin)
            })
          ]));
          const ul = el('ul', { class: 'daily__list qb-weeklist' });
          pending.forEach(function (it) { ul.appendChild(buildRow(it, stats[it.id])); });
          det.appendChild(ul);
          body.appendChild(det);
        });
      }

      /* ── 已交付：固定在列表最下方，綠色邊框標記 ── */
      if (doneItems.length) {
        const det = el('details', { class: 'qb-wsec qb-wsec--done', dataset: { sec: 'done' } });
        det.open = secOpen.done !== false;
        det.addEventListener('toggle', function () { secOpen.done = det.open; });
        det.appendChild(el('summary', { class: 'qb-wsec__head' }, [
          el('span', { class: 'qb-wsec__title', text: '✅ 已交付（移至最下方）' }),
          el('span', { class: 'qb-wsec__meta', text: doneCount + ' 項 · ' + fmtDuration(doneMin) + ' · 綠色框 = 已交付過' })
        ]));
        const ul = el('ul', { class: 'daily__list qb-weeklist qb-weeklist--done' });
        doneItems.forEach(function (it) { ul.appendChild(buildRow(it, stats[it.id])); });
        det.appendChild(ul);
        body.appendChild(det);
      }

      if (all) {
        body.appendChild(el('div', { class: 'daily__done' }, [
          el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
          el('h4', { class: 'daily__done-title', text: g.doneTitle || '每週任務全部完成！' }),
          el('p', { class: 'daily__done-text', text: g.doneText || '' }),
          el('p', {
            class: 'daily__streak',
            text: (g.streakLabel || '連續有交付') + ' ' + calcActiveWeekStreak(store) + ' ' + (g.streakUnit || '週')
          })
        ]));
      }
      if (g.resetHint) body.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));
      card.appendChild(body);
    }

    paint();
    return card;
  }

  /* ── 主線任務：唔可以手動交付，進度由每日懸賞／每週任務自動計 ───────── */
  function collectBountyDone() {
    const s = readTaskStore();
    const map = {};
    Object.keys(s).forEach(function (k) {
      if (k.indexOf('bounty:') !== 0) return;
      const r = s[k];
      if (!r || !Array.isArray(r.done)) return;
      const day = k.slice('bounty:'.length);
      r.done.forEach(function (id) {
        if (map[id]) return;
        const proof = (s.proofs && s.proofs[k + ':' + id]) || null;
        map[id] = { date: day, proof: proof };
      });
    });
    return map;
  }

  /* 將主線（終極任務）item.auto 變成進度＋逐項清單（詳情視窗同卡片共用） */
  function describeMainItem(item, cfg) {
    const auto = (item && item.auto) || {};
    let target = Math.max(1, Number(auto.target) || 1);
    const kind = auto.kind || '';
    const unit = auto.unit || '';
    const bcfg = cfg.bounty || {};
    let sourceLabel = '';
    let requirement = '';
    let slots = [];
    let milestone = null;

    function proofMeta(p) {
      if (!p) return '';
      const bits = [];
      if (p.n) bits.push(p.n + ' ' + (p.unit || ''));
      if (p.xp) bits.push('+' + p.xp + ' XP');
      return bits.join(' · ');
    }

    if (kind === 'dailyCat') {
      const cat = (bcfg.cats || []).filter(function (c) { return c.id === auto.cat; })[0] || null;
      const poolItems = (bcfg.pool || []).filter(function (it) { return it.cat === auto.cat; });
      const doneMap = collectBountyDone();
      sourceLabel = '每日懸賞 · ' + ((cat && cat.label) || auto.cat || '');
      requirement = '完成每日懸賞入面嘅 ' + ((cat && cat.label) || auto.cat || '') + ' 項目';
      poolItems.forEach(function (it) {
        const rec = doneMap[it.id];
        slots.push({
          text: it.text,
          done: !!rec,
          date: rec ? rec.date : '',
          proof: rec ? rec.proof : null,
          meta: rec ? proofMeta(rec.proof) : ''
        });
      });
      while (slots.length < target) {
        slots.push({ text: '（未加入嘅項目）', done: false, date: '', proof: null, meta: '' });
      }
      if (slots.length > target) slots = slots.slice(0, target);
    } else if (kind === 'weeklyPeriods') {
      const groups = cfg.groups || [];
      const grp = groups.filter(function (g) { return (g.id || g.cycle) === auto.group; })[0] ||
        groups.filter(function (g) { return (g.cycle || 'daily') === 'weekly'; })[0] || null;
      const cycle = (grp && grp.cycle) || 'weekly';
      const itemId = auto.item || '';
      const itemCfg = ((grp && grp.items) || []).filter(function (it) { return it.id === itemId; })[0] || null;
      const list = collectItemCompletions(cycle, itemId);
      sourceLabel = (grp && grp.title) || '每週任務';
      requirement = (itemCfg && itemCfg.text) || '每週任務';
      list.slice(0, target).forEach(function (rec, i) {
        slots.push({
          text: '第 ' + (i + 1) + (unit ? ' ' + unit : ' 次') + ' · 完成於 ' + rec.period +
            (rec.total > 1 ? '（該週第 ' + rec.index + ' 次交付）' : ''),
          done: true,
          date: rec.period,
          proof: rec.proof,
          meta: proofMeta(rec.proof)
        });
      });
      while (slots.length < target) {
        slots.push({
          text: '第 ' + (slots.length + 1) + (unit ? ' ' + unit : ' 次') + ' · 未完成',
          done: false, date: '', proof: null, meta: ''
        });
      }
      slots = slots.slice(0, target);
    } else if (kind === 'dseMilestones') {
      /* 終極任務：五科 2012–2026 歷屆試題，按每科累計首次交付份數計四個階段；
       * 重複交付同一份唔重複計，亦唔規定年份次序。 */
      const groups = cfg.groups || [];
      const grp = groups.filter(function (g) { return (g.id || g.cycle) === auto.group; })[0] ||
        groups.filter(function (g) { return (g.cycle || 'daily') === 'weekly'; })[0] || null;
      const dseItems = ((grp && grp.items) || []).filter(function (it) { return it.dse === true; });
      milestone = calcDseMilestones(dseItems, auto, auto.stages);
      if (milestone.total > 0) target = milestone.total;
      sourceLabel = (grp && grp.title) || '每週任務';
      requirement = '五科 2012–2026 歷屆試題：每份首次交付計 1 份（重複交付同一份唔重複計）；可自由選擇年份同科目，唔限次序；各科獨立分 25%／50%／75%／100% 四階段。';
      milestone.subjects.forEach(function (sub) {
        sub.papers.forEach(function (p) {
          slots.push({
            text: p.text, done: p.done, date: p.firstPeriod, proof: p.proof,
            meta: p.proof ? proofMeta(p.proof) : ''
          });
        });
      });
    } else {
      sourceLabel = '未設定每日／每週任務來源';
      requirement = '喺 data.js 幫呢個終極任務加 auto 設定';
    }

    const count = milestone ? milestone.count : Math.min(target, slots.filter(function (x) { return x.done; }).length);
    return {
      id: item.id, text: item.text, note: item.note || '',
      kind: kind, target: target, unit: unit, count: count,
      done: count >= target,
      sourceLabel: sourceLabel, requirement: requirement, slots: slots,
      milestone: milestone
    };
  }

  /* 主線詳情視窗：撳主線任何一列即可打開 */
  function openMainDetail(item, cfg) {
    const info = describeMainItem(item, cfg);
    const prevFocus = document.activeElement;
    const overlay = el('div', { class: 'qb-overlay' });
    const dialog = el('div', {
      class: 'qb-modal qb-detail', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'qb-detail-title'
    });
    function onKey(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    }
    function close() {
      if (!overlay.parentNode) return;
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('is-qb-modal');
      overlay.parentNode.removeChild(overlay);
      if (prevFocus && prevFocus.focus) {
        try { prevFocus.focus(); } catch (e) { /* ignore */ }
      }
    }
    const closeBtn = el('button', { type: 'button', class: 'qb-modal__close', 'aria-label': '關閉詳情', text: '✕' });
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });

    dialog.appendChild(el('div', { class: 'qb-modal__head' }, [
      el('div', {}, [
        el('p', { class: 'daily__kicker', text: 'MAIN QUEST · DETAIL' }),
        el('h3', { class: 'qb-modal__title', id: 'qb-detail-title', text: item.text })
      ]),
      closeBtn
    ]));
    if (item.note) dialog.appendChild(el('p', { class: 'qb-detail__note', text: item.note }));

    const pct = info.target ? Math.round(info.count / info.target * 100) : 0;
    dialog.appendChild(el('div', { class: 'qb-detail__progress' }, [
      el('div', { class: 'qb-detail__nums' }, [
        el('span', { class: 'qb-detail__big', text: info.count + ' / ' + info.target + (info.unit ? ' ' + info.unit : '') }),
        el('span', { class: 'qb-detail__pct', text: pct + '%' + (info.done ? ' · 已完成' : '') })
      ]),
      el('div', {
        class: 'daily__track', role: 'progressbar', 'aria-label': '主線進度',
        'aria-valuemin': '0', 'aria-valuemax': String(info.target), 'aria-valuenow': String(info.count)
      }, [
        el('div', { class: 'daily__fill', style: 'width:' + pct + '%' })
      ])
    ]));

    dialog.appendChild(el('p', { class: 'qb-detail__source', text: '來源：' + info.sourceLabel }));
    dialog.appendChild(el('p', { class: 'qb-detail__req', text: '條件：' + info.requirement }));

    const list = el('ul', { class: 'qb-detail__list' });
    info.slots.forEach(function (sl) {
      const metaParts = [];
      if (sl.meta) metaParts.push(sl.meta);
      if (sl.proof && sl.proof.note) metaParts.push('「' + sl.proof.note + '」');
      const body = el('div', { class: 'qb-detail__body' }, [
        el('span', { class: 'qb-detail__text', text: sl.text })
      ]);
      if (metaParts.length) body.appendChild(el('span', { class: 'qb-detail__meta', text: metaParts.join(' · ') }));
      list.appendChild(el('li', { class: 'qb-detail__item' + (sl.done ? ' is-done' : '') }, [
        el('span', { class: 'qb-detail__mark', 'aria-hidden': 'true', text: sl.done ? '✓' : '○' }),
        body
      ]));
    });
    dialog.appendChild(el('div', { class: 'qb-detail__listwrap' }, [list]));
    dialog.appendChild(el('p', { class: 'qb-modal__foot', text: '⚠ 主線唔可以手動交付：進度自動由每日懸賞／每週任務計算。' }));

    document.addEventListener('keydown', onKey);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    document.body.classList.add('is-qb-modal');
    setTimeout(function () { try { closeBtn.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  /* 終極任務里程碑：單科詳情視窗（列出該科全部試卷同四個階段） */
  function openMilestoneDetail(item, cfg, subjectId) {
    const info = describeMainItem(item, cfg);
    const ms = info.milestone;
    const sub = ms && ms.subjects.filter(function (s) { return s.id === subjectId; })[0];
    if (!sub) return;
    const prevFocus = document.activeElement;
    const overlay = el('div', { class: 'qb-overlay' });
    const dialog = el('div', {
      class: 'qb-modal qb-detail qb-milemodal', role: 'dialog', 'aria-modal': 'true',
      'aria-labelledby': 'qb-mile-title'
    });
    function onKey(ev) { if (ev.key === 'Escape') { ev.preventDefault(); close(); } }
    function close() {
      if (!overlay.parentNode) return;
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('is-qb-modal');
      overlay.parentNode.removeChild(overlay);
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) { /* ignore */ } }
    }
    const closeBtn = el('button', { type: 'button', class: 'qb-modal__close', 'aria-label': '關閉里程碑詳情', text: '✕' });
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });

    dialog.appendChild(el('div', { class: 'qb-modal__head' }, [
      el('div', {}, [
        el('p', { class: 'daily__kicker', text: 'ULTIMATE QUEST · DSE MILESTONE' }),
        el('h3', { class: 'qb-modal__title', id: 'qb-mile-title', text: sub.name + ' · 2012–2026 歷屆試題' })
      ]),
      closeBtn
    ]));
    if (item.note) dialog.appendChild(el('p', { class: 'qb-detail__note', text: item.note }));

    const pct = sub.total ? Math.round(sub.count / sub.total * 100) : 0;
    dialog.appendChild(el('div', { class: 'qb-detail__progress' }, [
      el('div', { class: 'qb-detail__nums' }, [
        el('span', { class: 'qb-detail__big', text: sub.count + ' / ' + sub.total + ' 份' }),
        el('span', { class: 'qb-detail__pct', text: pct + '%' + (sub.count >= sub.total ? ' · 全制霸' : '') })
      ]),
      el('div', {
        class: 'daily__track', role: 'progressbar', 'aria-label': sub.name + ' DSE 試卷進度',
        'aria-valuemin': '0', 'aria-valuemax': String(sub.total), 'aria-valuenow': String(sub.count)
      }, [
        el('div', { class: 'daily__fill', style: 'width:' + pct + '%' })
      ])
    ]));
    dialog.appendChild(el('p', {
      class: 'qb-detail__source',
      text: '所需總時數：' + fmtDuration(sub.totalMin) + '（已完成 ' + fmtDuration(sub.doneMin) +
        ' · 未完成 ' + fmtDuration(Math.max(0, sub.totalMin - sub.doneMin)) + '）'
    }));

    const stageRow = el('div', { class: 'qb-milestages' });
    sub.stages.forEach(function (st) {
      const next = sub.nextStage && sub.nextStage.no === st.no;
      stageRow.appendChild(el('span', { class: 'qb-milestage' + (st.done ? ' is-done' : (next ? ' is-next' : '')) }, [
        el('b', { text: (st.done ? '✓ ' : '') + st.label + ' ' + st.pct + '%' + (st.badge ? ' ' + st.badge : '') }),
        el('span', { text: st.done ? '已達成' : (next ? '仲差 ' + st.remain + ' 份' : '需 ' + st.need + ' 份') })
      ]));
    });
    dialog.appendChild(stageRow);

    dialog.appendChild(el('p', {
      class: 'qb-detail__req',
      text: '階段門檻按科目總份數計算（' + sub.total + ' 份）：' +
        sub.stages.map(function (st) { return st.label + ' ' + st.pct + '% = ' + st.need + ' 份'; }).join('、') + '。'
    }));

    const list = el('ul', { class: 'qb-detail__list' });
    sub.papers.forEach(function (p) {
      const bits = [p.estMin + ' 分鐘'];
      if (p.done) {
        bits.push('首次 ' + p.firstPeriod);
        if (p.totalDeliveries > 1) bits.push('累計交付 ' + p.totalDeliveries + ' 次');
        if (p.proof) {
          if (p.proof.n) bits.push('做咗 ' + p.proof.n + ' ' + (p.proof.unit || ''));
          if (p.proof.xp) bits.push('+' + p.proof.xp + ' XP');
          if (p.proof.note) bits.push('「' + p.proof.note + '」');
        }
      }
      list.appendChild(el('li', { class: 'qb-detail__item' + (p.done ? ' is-done' : '') }, [
        el('span', { class: 'qb-detail__mark', 'aria-hidden': 'true', text: p.done ? '✓' : '○' }),
        el('div', { class: 'qb-detail__body' }, [
          el('span', { class: 'qb-detail__text', text: p.text }),
          el('span', { class: 'qb-detail__meta', text: bits.join(' · ') })
        ])
      ]));
    });
    dialog.appendChild(el('div', { class: 'qb-detail__listwrap' }, [list]));
    dialog.appendChild(el('p', { class: 'qb-modal__foot', text: '⚠ 進度由每週任務自動計算，唔使亦唔可以手動交付；重複交付同一份唔會重複計。' }));

    document.addEventListener('keydown', onKey);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    document.body.classList.add('is-qb-modal');
    setTimeout(function () { try { closeBtn.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  /* 終極任務卡內的 DSE 里程碑面板：五科各自進度條 + 四階段 */
  function buildMilestoneBoard(info, item, cfg) {
    const ms = info.milestone;
    if (!ms || !ms.subjects.length) return null;
    const board = el('div', { class: 'qb-mile' });
    const pct = ms.total ? ms.count / ms.total * 100 : 0;
    const stageDefs = ms.subjects[0].stages;

    board.appendChild(el('div', { class: 'qb-mile__head' }, [
      el('div', {}, [
        el('p', { class: 'qb-mile__kicker', text: 'DSE PAST PAPER MILESTONES · 2012–2026' }),
        el('h4', { class: 'qb-mile__title', text: '五科歷屆試題里程碑（不限年份順序）' })
      ]),
      el('span', { class: 'qb-mile__count', text: ms.count + ' / ' + ms.total + ' 份 · ' + Math.round(pct) + '%' })
    ]));
    board.appendChild(el('p', {
      class: 'qb-mile__desc',
      text: '全部 180 份試卷所需總時數 ' + fmtDuration(ms.totalMin) + '；已完成 ' + fmtDuration(ms.doneMin) +
        '，仲差 ' + fmtDuration(Math.max(0, ms.totalMin - ms.doneMin)) + '。每份試卷首次交付就自動計 1 份，重複交付唔重複計。'
    }));
    board.appendChild(el('div', {
      class: 'daily__bar qb-mile__bar'
    }, [
      el('div', {
        class: 'daily__track', role: 'progressbar', 'aria-label': 'DSE 五科總進度',
        'aria-valuemin': '0', 'aria-valuemax': String(ms.total), 'aria-valuenow': String(ms.count)
      }, [
        el('div', { class: 'daily__fill', style: 'width:' + pct + '%' })
      ]),
      el('div', { class: 'qb-mile__ticks', 'aria-hidden': 'true' }, stageDefs.map(function (st) {
        const reached = ms.total > 0 && ms.count >= Math.ceil(ms.total * st.pct / 100);
        return el('span', {
          class: 'qb-mile__tick' + (reached ? ' is-done' : ''),
          style: 'left:' + st.pct + '%',
          text: st.pct + '%' + (st.badge ? ' ' + st.badge : '')
        });
      }))
    ]));

    const grid = el('div', { class: 'qb-mile__grid' });
    ms.subjects.forEach(function (sub) {
      const subPct = sub.total ? sub.count / sub.total * 100 : 0;
      const complete = sub.total > 0 && sub.count >= sub.total;
      const btn = el('button', {
        type: 'button',
        class: 'qb-mile-subj' + (complete ? ' is-complete' : ''),
        'aria-label': sub.name + ' 里程碑：已完成 ' + sub.count + ' / ' + sub.total + ' 份（' + Math.round(subPct) + '%），撳入去睇每份試卷詳情'
      });
      btn.appendChild(el('span', { class: 'qb-mile-subj__top' }, [
        el('span', { class: 'qb-mile-subj__name', text: sub.name }),
        el('span', { class: 'qb-mile-subj__nums', text: sub.count + ' / ' + sub.total + ' 份 · ' + Math.round(subPct) + '%' })
      ]));
      const bar = el('span', { class: 'qb-mile-subj__bar' });
      bar.appendChild(el('span', { class: 'qb-mile-subj__fill', style: 'width:' + subPct + '%' }));
      [25, 50, 75].forEach(function (tick) {
        bar.appendChild(el('span', { class: 'qb-mile-subj__tick', style: 'left:' + tick + '%' }));
      });
      btn.appendChild(bar);
      btn.appendChild(el('span', {
        class: 'qb-mile-subj__meta',
        text: '共 ' + sub.total + ' 份 · 總時數 ' + fmtDuration(sub.totalMin) + ' · 已完成 ' + fmtDuration(sub.doneMin)
      }));
      const stageRow = el('span', { class: 'qb-milestages qb-milestages--sm' });
      sub.stages.forEach(function (st) {
        const next = sub.nextStage && sub.nextStage.no === st.no;
        stageRow.appendChild(el('span', { class: 'qb-milestage' + (st.done ? ' is-done' : (next ? ' is-next' : '')) }, [
          el('b', { text: (st.done ? '✓ ' : '') + st.label + ' ' + st.pct + '%' + (st.badge ? ' ' + st.badge : '') }),
          el('span', { text: st.done ? '已達成' : (next ? '仲差 ' + st.remain + ' 份' : '需 ' + st.need + ' 份') })
        ]));
      });
      btn.appendChild(stageRow);
      btn.appendChild(el('span', { class: 'qb-mile-subj__go', text: '睇 ' + sub.total + ' 份試卷詳情 ▸' }));
      btn.addEventListener('click', function () { openMilestoneDetail(item, cfg, sub.id); });
      grid.appendChild(btn);
    });
    board.appendChild(grid);
    board.appendChild(el('p', { class: 'qb-mile__hint', text: '進度即時跟「每週任務」入面已交付（首次）嘅試卷數量更新；可自由選擇任何年份操練，唔限次序。' }));
    return board;
  }

  /* [★] 終極任務卡：顯示自動進度，點任何一列睇詳情（冇交付掣） */
  function buildMainGroup(g, cfg, api) {
    const items = g.items || [];
    const card = el('section', { class: 'daily__group qb-group qb-main', 'data-cycle': 'persistent' });

    function paint() {
      card.innerHTML = '';
      const infos = items.map(function (it) { return describeMainItem(it, cfg); });
      const doneMain = infos.filter(function (i) { return i.done; }).length;
      const totalCount = infos.reduce(function (n, i) { return n + i.count; }, 0);
      const totalTarget = infos.reduce(function (n, i) { return n + i.target; }, 0);
      const all = items.length > 0 && doneMain === items.length;
      card.classList.toggle('is-complete', all);

      card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || 'ULTIMATE QUESTS' }));
      card.appendChild(el('h3', { class: 'daily__group-title' }, [
        el('span', { class: 'qb-badge qb-badge--main', 'aria-hidden': 'true', text: g.icon || '★' }),
        el('span', { text: g.title || '終極任務' }),
        el('span', { class: 'qb-count', text: doneMain + ' / ' + items.length })
      ]));
      if (g.description) card.appendChild(el('p', { class: 'qb-desc', text: g.description }));

      const pct = totalTarget ? totalCount / totalTarget * 100 : 0;
      card.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: '終極任務總進度' }),
          el('span', { class: 'daily__pct', text: totalCount + ' / ' + totalTarget })
        ]),
        el('div', {
          class: 'daily__track', role: 'progressbar', 'aria-label': '終極任務總進度',
          'aria-valuemin': '0', 'aria-valuemax': String(totalTarget), 'aria-valuenow': String(totalCount)
        }, [
          el('div', { class: 'daily__fill', style: 'width:' + pct + '%' })
        ])
      ]));

      const list = el('ul', { class: 'qb-mainlist' });
      let milestoneBoard = null;
      infos.forEach(function (info, idx) {
        const item = items[idx];
        if (info.kind === 'dseMilestones') {
          milestoneBoard = buildMilestoneBoard(info, item, cfg);
          return;
        }
        const p = info.target ? Math.round(info.count / info.target * 100) : 0;
        const row = el('button', {
          type: 'button',
          class: 'qb-mainrow' + (info.done ? ' is-done' : ''),
          'aria-label': info.text + '（' + info.count + ' / ' + info.target + '）— 撳入去睇詳情'
        });
        row.appendChild(el('span', { class: 'qb-mainrow__top' }, [
          el('span', { class: 'qb-mainrow__title', text: info.text }),
          el('span', { class: 'qb-mainrow__go', 'aria-hidden': 'true', text: (info.done ? '✓ ' : '') + '詳情 ▸' })
        ]));
        row.appendChild(el('span', { class: 'qb-mainrow__bar' }, [
          el('span', { class: 'qb-mainrow__fill', style: 'width:' + p + '%' })
        ]));
        row.appendChild(el('span', { class: 'qb-mainrow__meta' }, [
          el('span', { class: 'qb-mainrow__count', text: info.count + ' / ' + info.target + (info.unit ? ' ' + info.unit : '') }),
          el('span', { class: 'qb-mainrow__src', text: info.sourceLabel })
        ]));
        if (info.note) row.appendChild(el('span', { class: 'qb-note', text: info.note }));
        row.addEventListener('click', function () { openMainDetail(item, cfg); });
        list.appendChild(el('li', { class: 'qb-mainitem' }, [row]));
      });
      if (list.childNodes.length) card.appendChild(list);
      if (milestoneBoard) card.appendChild(milestoneBoard);

      const doneBox = el('div', { class: 'daily__done', hidden: true }, [
        el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
        el('h4', { class: 'daily__done-title', text: g.doneTitle || '終極任務全部完成' }),
        el('p', { class: 'daily__done-text', text: g.doneText || '' })
      ]);
      card.appendChild(doneBox);
      doneBox.hidden = !all;
      if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));
    }

    paint();
    if (api && api.registerCard) api.registerCard(paint);
    return card;
  }

  function renderDailyTasks() {
    const box = document.getElementById('daily-tasks');
    if (!box || !D || !D.dailyTasks) return;
    box.innerHTML = '';   /* 同步到遠端改動時可以安全重畫 */

    const cfg = D.dailyTasks;
    const wrap = el('div', { class: 'daily' });

    /* 金幣：由支線完成情況即時計算 */
    const coinEl = el('span', { class: 'qb__coins', text: '0' });
    function refreshWallet() {
      coinEl.textContent = String(calcCoins(cfg.side));
    }

    function readXp() {
      const s = readTaskStore();
      return Math.max(0, Number(s.xp) || 0);
    }
    function getProof(key) {
      const s = readTaskStore();
      const p = (s.proofs && typeof s.proofs === 'object') ? s.proofs[key] : null;
      return (p && typeof p === 'object') ? p : null;
    }

    /* ── XP 條（每 100 XP 升一級，交付時暴漲）── */
    const xpLevelEl = el('b', { text: '1' });
    const xpNumsEl = el('span', { class: 'qb-xp__nums' });
    const xpFill = el('div', { class: 'qb-xp__fill' });
    const xpTrack = el('div', {
      class: 'qb-xp__track', role: 'progressbar', 'aria-label': '經驗值進度',
      'aria-valuemin': '0', 'aria-valuemax': String(XP_PER_LEVEL), 'aria-valuenow': '0'
    }, [xpFill]);
    const xpFloat = el('span', { class: 'qb-xp__float', 'aria-hidden': 'true' });
    const xpBox = el('div', { class: 'qb-xp' }, [
      el('div', { class: 'qb-xp__head' }, [
        el('span', { class: 'qb-xp__lv' }, [el('span', { text: 'LV ' }), xpLevelEl]),
        el('span', { class: 'qb-xp__label', text: 'EXP' }),
        xpNumsEl
      ]),
      xpTrack,
      xpFloat
    ]);

    function paintXp(total) {
      const lv = Math.floor(total / XP_PER_LEVEL) + 1;
      const rem = total % XP_PER_LEVEL;
      xpLevelEl.textContent = String(lv);
      xpNumsEl.textContent = rem + ' / ' + XP_PER_LEVEL + ' XP　·　總計 ' + total + ' XP';
      xpFill.style.width = (rem / XP_PER_LEVEL * 100) + '%';
      xpTrack.setAttribute('aria-valuenow', String(rem));
    }

    function animateXp(prev, next, gained) {
      const prevLv = Math.floor(prev / XP_PER_LEVEL) + 1;
      const nextLv = Math.floor(next / XP_PER_LEVEL) + 1;
      const rem = next % XP_PER_LEVEL;
      const oldRem = prev % XP_PER_LEVEL;

      xpFill.style.transition = 'none';
      xpFill.style.width = (oldRem / XP_PER_LEVEL * 100) + '%';
      void xpFill.offsetWidth;
      xpFill.style.transition = '';

      xpLevelEl.textContent = String(nextLv);
      xpNumsEl.textContent = rem + ' / ' + XP_PER_LEVEL + ' XP　·　總計 ' + next + ' XP';
      xpTrack.setAttribute('aria-valuenow', String(rem));

      if (nextLv > prevLv) {
        /* 先衝滿 100% 再升級重置 */
        xpFill.style.width = '100%';
        setTimeout(function () {
          xpFill.style.transition = 'none';
          xpFill.style.width = '0%';
          void xpFill.offsetWidth;
          xpFill.style.transition = '';
          requestAnimationFrame(function () {
            xpFill.style.width = (rem / XP_PER_LEVEL * 100) + '%';
          });
        }, 420);
      } else {
        requestAnimationFrame(function () { xpFill.style.width = (rem / XP_PER_LEVEL * 100) + '%'; });
      }

      xpFloat.textContent = (nextLv > prevLv ? 'LEVEL UP! +' : '+') + gained + ' XP';
      xpFloat.classList.remove('is-show');
      xpBox.classList.remove('is-surge');
      void xpFloat.offsetWidth;
      xpFloat.classList.add('is-show');
      xpBox.classList.add('is-surge');
      setTimeout(function () { xpBox.classList.remove('is-surge'); }, 1100);
    }

    /* 交付證明提交：寫入 XP、proof、任務完成狀態（全部一次原子寫入） */
    function tryComplete(proofKey, proof, markDone) {
      const s = readTaskStore();
      if (s.proofs && typeof s.proofs === 'object' && s.proofs[proofKey]) {
        return { ok: false, message: '呢個任務已經交付過，唔可以重複領取。' };
      }
      const prevXp = Math.max(0, Number(s.xp) || 0);
      const nextXp = prevXp + proof.xp;
      s.xp = nextXp;
      if (!s.proofs || typeof s.proofs !== 'object') s.proofs = {};
      s.proofs[proofKey] = proof;
      markDone(s);
      let ok = writeTaskStore(s);
      if (!ok && proof.shot) {
        /* 儲存空間不足：唔存截圖，其餘交付紀錄照存 */
        delete proof.shot;
        ok = writeTaskStore(s);
      }
      if (!ok) {
        return { ok: false, message: '儲存空間不足，請試下唔上傳截圖再交付。' };
      }
      animateXp(prevXp, nextXp, proof.xp);
      refreshWallet();
      return { ok: true, xp: proof.xp, total: nextXp };
    }

    /* 任何卡片交付成功後，全部已登記嘅卡（例如主線）即時重畫 */
    const cardPaints = [];
    function registerCard(fn) { if (typeof fn === 'function') cardPaints.push(fn); }
    function refreshCards() {
      cardPaints.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
    }

    function askProof(o) {
      openProofModal({
        title: o.title,
        tag: o.tag,
        metric: o.metric,
        study: o.study,
        repeatable: !!o.repeatable,
        repeatHint: o.repeatHint || '',
        onComplete: function (proof) {
          const res = tryComplete(o.proofKey, proof, o.markDone);
          if (res.ok) {
            creditStudy(o.study, o.title);
            if (o.after) o.after();
            refreshCards();
          }
          return res;
        }
      });
    }

    const api = {
      askProof: askProof, getProof: getProof, refreshWallet: refreshWallet,
      registerCard: registerCard
    };

    /* ── 音效開關 ── */
    const soundBtn = el('button', { type: 'button', class: 'qb-sound', title: '切換任務音效' });
    function paintSoundBtn() {
      const on = QuestFX.isEnabled();
      soundBtn.textContent = on ? '🔊 音效' : '🔇 靜音';
      soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      soundBtn.classList.toggle('is-off', !on);
    }
    soundBtn.addEventListener('click', function () {
      const on = !QuestFX.isEnabled();
      QuestFX.setEnabled(on);
      paintSoundBtn();
      if (on) QuestFX.preview();
    });
    paintSoundBtn();

    const syncEl = el('span', {
      class: 'qb-sync', role: 'status', 'aria-live': 'polite',
      title: '任務進度會同步到 Study Room 雲端（跨裝置）'
    });
    const head = el('div', { class: 'daily__head qb-head' });
    head.appendChild(el('div', { class: 'qb-head__top' }, [
      el('div', {}, [
        el('p', { class: 'daily__kicker', text: cfg.kicker || 'QUEST BOARD' }),
        el('h2', { class: 'daily__title' }, [
          el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: cfg.icon || '📜' }),
          el('span', { text: cfg.title || '溫習任務欄' })
        ])
      ]),
      el('div', { class: 'qb-head__right' }, [
        el('div', { class: 'qb__wallet', title: '完成支線委託賺返嚟嘅金幣' }, [
          el('span', { class: 'qb__wallet-icon', 'aria-hidden': 'true', text: cfg.walletIcon || '🪙' }),
          coinEl,
          el('span', { class: 'qb__wallet-label', text: cfg.walletLabel || '金幣' })
        ]),
        syncEl,
        soundBtn
      ])
    ]));
    if (cfg.description) head.appendChild(el('p', { class: 'daily__desc', text: cfg.description }));
    wrap.appendChild(head);
    wrap.appendChild(xpBox);

    /* [!] 每日懸賞（全寬） */
    if (cfg.bounty) wrap.appendChild(buildBountyCard(cfg.bounty, api));

    /* [★] 主線／[?] 支線／[🗓] 每週（grid） */
    const grid = el('div', { class: 'daily__grid qb-grid' });
    if (cfg.main) grid.appendChild(buildMainGroup(cfg.main, cfg, api));
    if (cfg.side) {
      grid.appendChild(buildPersistentGroup(cfg.side, {
        storeKey: 'side', className: 'qb-side', badgeClass: 'qb-badge--side', barLabel: 'SIDE PROGRESS'
      }, api));
    }

    /* 舊 groups（每週任務／相容用） */
    const groups = cfg.groups || (cfg.items ? [{
      id: 'daily', cycle: 'daily', kicker: cfg.kicker, title: cfg.title,
      icon: cfg.icon, description: cfg.description, doneTitle: cfg.doneTitle,
      doneText: cfg.doneText, streakLabel: cfg.streakLabel, streakUnit: cfg.streakUnit,
      resetHint: cfg.resetHint, items: cfg.items
    }] : []);
    groups.forEach(function (g) {
      const card = g.layout === 'catalog' ? buildWeeklyCatalogCard(g, cfg, api) : buildCycleGroup(g, cfg, api);
      if (card) grid.appendChild(card);
    });

    wrap.appendChild(grid);
    refreshWallet();
    paintXp(readXp());
    box.appendChild(wrap);
    paintTaskSyncStatus();
  }

  /* ── 啟動 ─────────────────────────────────────────────────────────────── */
  function init() {
    if (PAGE === 'hub') {
      const cfg = (D && D.study) || { title: '溫習' };
      renderHeader(cfg, 'index.html', '← 回到主頁');
      renderCountdown();
      renderHub();
    } else if (PAGE === 'room') {
      const cfg = (D && D.studyRoom) || { title: 'Study Room' };
      renderHeader(cfg, 'study.html', '← 回到溫習');
      renderDailyTasks();
      setupTaskSync();
    } else if (PAGE === 'rest') {
      const cfg = (D && D.rest) || { title: '休息區' };
      renderHeader(cfg, 'study.html', '← 回到溫習');
    } else if (PAGE === 'workspace') {
      const cfg = (D && D.workspace) || { title: '工作區' };
      renderHeader(cfg, 'study.html', '← 回到溫習');
    } else if (PAGE === 'custom') {
      const cfg = (D && D.customTask) || { title: '自訂任務' };
      renderHeader(cfg, 'study-room.html', '← 回到 Study Room');
    } else {
      renderHeader(
        SUBJECT || { title: '找不到專區' },
        'study.html',
        UI.backLabel || '← 回到溫習'
      );
      if (KEY === 'dse') renderDse();
      else renderList();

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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

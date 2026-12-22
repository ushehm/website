/* ============================================================================
 *  study.js —— 溫習相關頁面的共用程式
 * ----------------------------------------------------------------------------
 *  一個檔案同時處理兩種頁面，用 <body> 上的 data 屬性區分：
 *
 *    <body data-study-page="hub">                  → 溫習中轉頁（study.html）
 *    <body data-study-page="subject" data-subject="history">
 *                                                  → 專區頁（history.html / chinese.html）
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
      const meta = count > 0 ? (count + ' ' + unit) : (s.emptyMeta || '尚未加入');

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
   *   daily   → key `daily:2026-12-19`，每日香港 00:00 重置
   *   weekly  → key `weekly:2026-12-14`（該週週一），每週一香港 00:00 重置
   *   monthly → key `monthly:2026-12`，每月 1 號重置（預留，加 group 即可用）
   * 全部存在 localStorage 的 ciallo:tasks:v2。
   * ──────────────────────────────────────────────────────────────────── */
  const TASK_STORE = 'ciallo:tasks:v2';

  const pad2 = function (n) { return String(n).padStart(2, '0'); };

  /* 香港當日日期（不受使用者所在地影響）。offsetDays 負數=往過去。 */
  function hkParts(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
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

  function writeTaskStore(obj) {
    try { localStorage.setItem(TASK_STORE, JSON.stringify(obj)); } catch (e) { /* 私密模式忽略 */ }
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
    if (migrated) writeTaskStore(obj);
    return obj;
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
   *  每日懸賞（bounty）：
   *    - 每日由 pool 揀 4 個「接取」，狀態存 `bounty:YYYY-MM-DD`
   *      → { accepted: [id], done: [id] }（香港日期，每日 00:00 自動新一日）
   *  主線 / 支線：永久保存，存 `main` / `side` 的 id 陣列。
   *  支線金幣 = 已完成支線 items[].reward 總和（即時計算，唔使另存）。
   *  每週（cfg.groups）沿用原本 groups / periodKey / calcStreak。
   * ──────────────────────────────────────────────────────────────────── */
  function readBountyRecord(dayKey) {
    const s = readTaskStore();
    const r = s[dayKey];
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { accepted: [], done: [] };
    return {
      accepted: Array.isArray(r.accepted) ? r.accepted.slice() : [],
      done: Array.isArray(r.done) ? r.done.slice() : []
    };
  }

  function writeBountyRecord(dayKey, rec) {
    const s = readTaskStore();
    s[dayKey] = { accepted: rec.accepted.slice(), done: rec.done.slice() };
    writeTaskStore(s);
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

  function calcBountyStreak(required) {
    const s = readTaskStore();
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const key = 'bounty:' + ymd(hkParts(-i));
      const r = s[key];
      const acc = (r && Array.isArray(r.accepted)) ? r.accepted : [];
      const done = (r && Array.isArray(r.done)) ? r.done : [];
      const complete = acc.length >= required &&
        acc.every(function (id) { return done.indexOf(id) >= 0; });
      if (complete) { n++; continue; }
      if (i === 0) continue;   /* 今日未完成唔打斷之前嘅連續紀錄 */
      break;
    }
    return n;
  }

  function calcCoins(sideCfg) {
    const done = readIdList('side');
    const items = (sideCfg && sideCfg.items) || [];
    return items.reduce(function (sum, it) {
      return sum + (done.indexOf(it.id) >= 0 ? (+it.reward || 0) : 0);
    }, 0);
  }

  /* [!] 每日懸賞卡：4 個懸賞欄 + 懸賞池（可篩分類、接取、放棄、完成） */
  function buildBountyCard(g) {
    const required = (+g.acceptCount) || 4;
    const cats = g.cats || [];
    const pool = g.pool || [];
    const poolById = {};
    pool.forEach(function (it) { poolById[it.id] = it; });
    const catLabel = function (cid) {
      const c = cats.filter(function (x) { return x.id === cid; })[0];
      return c ? c.label : (cid || '');
    };
    const dayKey = 'bounty:' + ymd(hkParts(0));
    const card = el('section', { class: 'daily__group qb-group qb-bounty', 'data-cycle': 'daily' });
    let filter = 'all';

    function clean(rec) {
      /* 夾走唔存在或重複嘅懸賞 id */
      const seen = {};
      const acc = rec.accepted.filter(function (id) {
        if (!poolById[id] || seen[id]) return false;
        seen[id] = true;
        return true;
      });
      return {
        accepted: acc,
        done: rec.done.filter(function (id) { return acc.indexOf(id) >= 0; })
      };
    }

    function paint() {
      card.innerHTML = '';
      const rec = clean(readBountyRecord(dayKey));
      const accepted = rec.accepted;
      const done = rec.done;
      const doneCount = accepted.filter(function (id) { return done.indexOf(id) >= 0; }).length;
      const full = accepted.length >= required;
      const allDone = full && doneCount === accepted.length;

      card.classList.toggle('is-complete', allDone);

      card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || 'DAILY QUESTS' }));
      card.appendChild(el('h3', { class: 'daily__group-title' }, [
        el('span', { class: 'qb-badge qb-badge--bounty', 'aria-hidden': 'true', text: g.icon || '!' }),
        el('span', { text: g.title || '每日懸賞' }),
        el('span', { class: 'qb-count', text: '已接 ' + accepted.length + ' / ' + required })
      ]));
      if (g.description) card.appendChild(el('p', { class: 'qb-desc', text: g.description }));

      card.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: 'BOUNTY PROGRESS' }),
          el('span', { class: 'daily__pct', text: doneCount + ' / ' + required })
        ]),
        el('div', {
          class: 'daily__track', role: 'progressbar', 'aria-label': '每日懸賞進度',
          'aria-valuemin': '0', 'aria-valuemax': String(required), 'aria-valuenow': String(doneCount)
        }, [
          el('div', {
            class: 'daily__fill',
            style: 'width:' + Math.min(100, required ? doneCount / required * 100 : 0) + '%'
          })
        ])
      ]));

      /* ── 4 個懸賞欄 ── */
      const slots = el('div', { class: 'qb-slots' });
      for (let i = 0; i < required; i++) {
        const id = accepted[i];
        if (!id) {
          slots.appendChild(el('div', { class: 'qb-slot is-empty' }, [
            el('span', { class: 'qb-slot__no', 'aria-hidden': 'true', text: pad2(i + 1) }),
            el('span', { class: 'qb-slot__empty', text: full ? '—' : '未接懸賞' })
          ]));
          continue;
        }
        const it = poolById[id];
        const isDone = done.indexOf(id) >= 0;
        const cbId = 'bounty-' + id;
        const cb = el('input', { type: 'checkbox', class: 'daily__check', id: cbId });
        cb.checked = isDone;
        cb.addEventListener('change', function () {
          const r = clean(readBountyRecord(dayKey));
          if (cb.checked) { if (r.done.indexOf(id) < 0) r.done.push(id); }
          else r.done = r.done.filter(function (x) { return x !== id; });
          writeBountyRecord(dayKey, r);
          paint();
        });

        const drop = el('button', {
          type: 'button', class: 'qb-slot__drop', text: isDone ? '已完成' : '放棄'
        });
        if (isDone) {
          drop.disabled = true;
          drop.title = '已完成，唔可以放棄';
        } else {
          drop.title = '放棄呢個懸賞，再揀第個';
          drop.addEventListener('click', function () {
            const r = clean(readBountyRecord(dayKey));
            r.accepted = r.accepted.filter(function (x) { return x !== id; });
            r.done = r.done.filter(function (x) { return x !== id; });
            writeBountyRecord(dayKey, r);
            paint();
          });
        }

        slots.appendChild(el('div', { class: 'qb-slot is-filled' + (isDone ? ' is-done' : '') }, [
          el('span', { class: 'qb-slot__no', 'aria-hidden': 'true', text: pad2(i + 1) }),
          el('label', { class: 'daily__label qb-slot__label', 'for': cbId }, [
            cb,
            el('span', { class: 'daily__box', 'aria-hidden': 'true' }),
            el('span', { class: 'qb-slot__body' }, [
              el('span', { class: 'qb-tag', text: catLabel(it.cat) }),
              el('span', { class: 'daily__text', text: it.text })
            ])
          ]),
          drop
        ]));
      }
      card.appendChild(slots);

      card.appendChild(el('p', {
        class: 'qb-status' + (full ? ' is-full' : ''),
        text: allDone
          ? '今日 ' + required + ' 個懸賞全部完成！'
          : (full
            ? '已接滿 ' + required + ' 個懸賞，努力完成佢哋。'
            : '仲差 ' + (required - accepted.length) + ' 個懸賞未接 —— 每日一定要接 ' + required + ' 個。')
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

      /* ── 懸賞池（分類篩選）── */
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
          const c = cats.filter(function (x) { return x.id === cid; })[0];
          list.appendChild(el('li', { class: 'qb-pool__cat' }, [
            el('span', { class: 'qb-pool__cat-name', text: (c && c.label) || cid }),
            el('span', { class: 'qb-pool__cat-n', text: items.length + ' 個' })
          ]));
        }
        items.forEach(function (it) {
          const isAcc = accepted.indexOf(it.id) >= 0;
          const isDone = done.indexOf(it.id) >= 0;
          const btn = el('button', {
            type: 'button', class: 'qb-take',
            text: isAcc ? (isDone ? '已完成' : '已接取') : (full ? '已滿' : '接取')
          });
          if (isAcc || full) btn.disabled = true;
          else btn.addEventListener('click', function () {
            const r = clean(readBountyRecord(dayKey));
            if (r.accepted.length >= required) return;
            if (r.accepted.indexOf(it.id) < 0) r.accepted.push(it.id);
            writeBountyRecord(dayKey, r);
            paint();
          });
          list.appendChild(el('li', {
            class: 'qb-pool__item' + (isAcc ? ' is-accepted' : ''), dataset: { id: it.id }
          }, [
            el('span', { class: 'qb-tag', text: catLabel(it.cat) }),
            el('span', { class: 'qb-pool__text', text: it.text }),
            btn
          ]));
        });
      }
      if (filter === 'all') catOrder.forEach(renderCat);
      else renderCat(filter);
      card.appendChild(list);

      if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));
    }

    paint();
    return card;
  }

  /* [★] 主線 / [?] 支線：永久清單，勾選即存 */
  function buildPersistentGroup(g, opts) {
    opts = opts || {};
    const storeKey = opts.storeKey;
    const items = g.items || [];
    const card = el('section', {
      class: 'daily__group qb-group ' + (opts.className || ''),
      'data-cycle': 'persistent'
    });

    const countEl = el('span', { class: 'qb-count', text: '0 / ' + items.length });
    card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || '' }));
    card.appendChild(el('h3', { class: 'daily__group-title' }, [
      el('span', { class: 'qb-badge ' + (opts.badgeClass || ''), 'aria-hidden': 'true', text: g.icon || '★' }),
      el('span', { text: g.title || '' }),
      countEl
    ]));
    if (g.description) card.appendChild(el('p', { class: 'qb-desc', text: g.description }));

    const pct = el('span', { class: 'daily__pct', text: '0 / ' + items.length });
    const fill = el('div', { class: 'daily__fill' });
    const track = el('div', {
      class: 'daily__track', role: 'progressbar', 'aria-label': (g.title || '任務') + '進度',
      'aria-valuemin': '0', 'aria-valuemax': String(items.length), 'aria-valuenow': '0'
    }, [fill]);
    card.appendChild(el('div', { class: 'daily__bar' }, [
      el('div', { class: 'daily__bar-head' }, [
        el('span', { class: 'daily__bar-label', text: opts.barLabel || 'QUEST PROGRESS' }),
        pct
      ]),
      track
    ]));

    const doneBefore = readIdList(storeKey);
    const list = el('ul', { class: 'daily__list' });
    const cbs = [];
    items.forEach(function (item) {
      const domId = 'task-' + storeKey + '-' + item.id;
      const input = el('input', {
        type: 'checkbox', class: 'daily__check', id: domId, 'data-id': item.id
      });
      input.checked = doneBefore.indexOf(item.id) >= 0;
      cbs.push(input);
      const body = el('span', { class: 'qb-item__body' }, [
        el('span', { class: 'daily__text', text: item.text })
      ]);
      if (item.reward) body.appendChild(el('span', { class: 'qb-reward', text: '+' + item.reward + ' 🪙' }));
      if (item.note) body.appendChild(el('span', { class: 'qb-note', text: item.note }));
      const li = el('li', { class: 'daily__item' + (input.checked ? ' is-done' : '') }, [
        el('label', { class: 'daily__label qb-persist__label', 'for': domId }, [
          input,
          el('span', { class: 'daily__box', 'aria-hidden': 'true' }),
          body
        ])
      ]);
      input.addEventListener('change', update);
      list.appendChild(li);
    });
    card.appendChild(list);

    const doneBox = el('div', { class: 'daily__done', hidden: true }, [
      el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
      el('h4', { class: 'daily__done-title', text: g.doneTitle || '全部完成' }),
      el('p', { class: 'daily__done-text', text: g.doneText || '' })
    ]);
    card.appendChild(doneBox);
    if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));

    function update() {
      const ids = cbs.filter(function (c) { return c.checked; })
        .map(function (c) { return c.dataset.id; });
      cbs.forEach(function (c) {
        const li = c.closest('.daily__item');
        if (li) li.classList.toggle('is-done', c.checked);
      });
      writeIdList(storeKey, ids);
      const n = ids.length;
      const all = items.length > 0 && n === items.length;
      countEl.textContent = n + ' / ' + items.length;
      pct.textContent = n + ' / ' + items.length;
      fill.style.width = (items.length ? n / items.length * 100 : 0) + '%';
      track.setAttribute('aria-valuenow', String(n));
      doneBox.hidden = !all;
      card.classList.toggle('is-complete', all);
      if (opts.onChange) opts.onChange();
    }
    update();
    return card;
  }

  function renderDailyTasks() {
    const box = document.getElementById('daily-tasks');
    if (!box || !D || !D.dailyTasks) return;

    const cfg = D.dailyTasks;
    const wrap = el('div', { class: 'daily' });

    /* 金幣：由支線完成情況即時計算 */
    const coinEl = el('span', { class: 'qb__coins', text: '0' });
    function refreshWallet() {
      coinEl.textContent = String(calcCoins(cfg.side));
    }

    const head = el('div', { class: 'daily__head qb-head' });
    head.appendChild(el('div', { class: 'qb-head__top' }, [
      el('div', {}, [
        el('p', { class: 'daily__kicker', text: cfg.kicker || 'QUEST BOARD' }),
        el('h2', { class: 'daily__title' }, [
          el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: cfg.icon || '📜' }),
          el('span', { text: cfg.title || '溫習任務欄' })
        ])
      ]),
      el('div', { class: 'qb__wallet', title: '完成支線委託賺返嚟嘅金幣' }, [
        el('span', { class: 'qb__wallet-icon', 'aria-hidden': 'true', text: cfg.walletIcon || '🪙' }),
        coinEl,
        el('span', { class: 'qb__wallet-label', text: cfg.walletLabel || '金幣' })
      ])
    ]));
    if (cfg.description) head.appendChild(el('p', { class: 'daily__desc', text: cfg.description }));
    wrap.appendChild(head);

    /* [!] 每日懸賞（全寬） */
    if (cfg.bounty) wrap.appendChild(buildBountyCard(cfg.bounty));

    /* [★] 主線／[?] 支線／[🗓] 每週（grid） */
    const grid = el('div', { class: 'daily__grid qb-grid' });
    if (cfg.main) {
      grid.appendChild(buildPersistentGroup(cfg.main, {
        storeKey: 'main', className: 'qb-main', badgeClass: 'qb-badge--main', barLabel: 'MAIN PROGRESS'
      }));
    }
    if (cfg.side) {
      grid.appendChild(buildPersistentGroup(cfg.side, {
        storeKey: 'side', className: 'qb-side', badgeClass: 'qb-badge--side',
        barLabel: 'SIDE PROGRESS', onChange: refreshWallet
      }));
    }

    /* 舊 groups（每週任務／相容用）：沿用原本多組渲染 */
    const groups = cfg.groups || (cfg.items ? [{
      id: 'daily', cycle: 'daily', kicker: cfg.kicker, title: cfg.title,
      icon: cfg.icon, description: cfg.description, doneTitle: cfg.doneTitle,
      doneText: cfg.doneText, streakLabel: cfg.streakLabel, streakUnit: cfg.streakUnit,
      resetHint: cfg.resetHint, items: cfg.items
    }] : []);

    groups.forEach(function (g) {
      const cycle = g.cycle || 'daily';
      const gid = g.id || cycle;
      const items = g.items || [];
      if (!items.length) return;

      const store = readTaskStore();
      const key = periodKey(cycle, 0);
      const checked = Array.isArray(store[key]) ? store[key] : [];
      const card = el('section', { class: 'daily__group', 'data-cycle': cycle });

      card.appendChild(el('p', { class: 'daily__kicker', text: g.kicker || cycle.toUpperCase() }));
      card.appendChild(el('h3', { class: 'daily__group-title' }, [
        el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: g.icon || '📜' }),
        el('span', { text: g.title || g.id || '任務' })
      ]));

      /* 進度條 */
      const pct = el('span', { class: 'daily__pct', text: '0 / ' + items.length });
      const fill = el('div', { class: 'daily__fill' });
      const track = el('div', {
        class: 'daily__track', role: 'progressbar',
        'aria-label': (g.title || '任務') + '進度', 'aria-valuemin': '0',
        'aria-valuemax': String(items.length), 'aria-valuenow': '0'
      }, [fill]);
      card.appendChild(el('div', { class: 'daily__bar' }, [
        el('div', { class: 'daily__bar-head' }, [
          el('span', { class: 'daily__bar-label', text: 'TASK PROGRESS' }), pct
        ]),
        track
      ]));

      /* 清單（id 加 group 前綴，避免跨組撞）*/
      const list = el('ul', { class: 'daily__list' });
      const checkboxes = [];
      items.forEach(function (item) {
        const domId = 'task-' + gid + '-' + item.id;
        const input = el('input', {
          type: 'checkbox', class: 'daily__check',
          id: domId, 'data-id': item.id
        });
        input.checked = checked.indexOf(item.id) !== -1;
        checkboxes.push(input);
        const li = el('li', { class: 'daily__item' }, [
          el('label', { class: 'daily__label', 'for': domId }, [
            input,
            el('span', { class: 'daily__box', 'aria-hidden': 'true' }),
            el('span', { class: 'daily__text', text: item.text })
          ])
        ]);
        if (input.checked) li.classList.add('is-done');
        list.appendChild(li);
      });
      card.appendChild(list);

      /* 完成提示 + streak（各自獨立）*/
      const doneBox = el('div', { class: 'daily__done', hidden: true }, [
        el('div', { class: 'daily__done-icon', 'aria-hidden': 'true', text: '🏆' }),
        el('h4', { class: 'daily__done-title', text: g.doneTitle || '本週期任務完成' }),
        el('p', { class: 'daily__done-text', text: g.doneText || '' }),
        el('p', { class: 'daily__streak' })
      ]);
      card.appendChild(doneBox);
      if (g.resetHint) card.appendChild(el('p', { class: 'daily__hint', text: g.resetHint }));

      const pctEl = card.querySelector('.daily__pct');
      const fillEl = card.querySelector('.daily__fill');
      const trackEl = card.querySelector('.daily__track');
      const doneEl = card.querySelector('.daily__done');
      const streakEl = card.querySelector('.daily__streak');
      grid.appendChild(card);

      function update() {
        const ids = checkboxes.filter(function (c) { return c.checked; })
          .map(function (c) { return c.dataset.id; });
        const n = ids.length;
        const allDone = n === items.length;

        checkboxes.forEach(function (c) {
          const li = c.closest('.daily__item');
          if (li) li.classList.toggle('is-done', c.checked);
        });

        pctEl.textContent = n + ' / ' + items.length;
        fillEl.style.width = (items.length ? n / items.length * 100 : 0) + '%';
        trackEl.setAttribute('aria-valuenow', String(n));

        const s = readTaskStore();
        s[key] = ids;
        writeTaskStore(s);

        const streak = calcStreak(s, cycle, items, allDone);
        streakEl.textContent = (g.streakLabel || cfg.streakLabel || '連續達成') +
          ' ' + streak + ' ' + (g.streakUnit || cfg.streakUnit || '天');

        doneEl.hidden = !allDone;
        card.classList.toggle('is-complete', allDone);
      }

      checkboxes.forEach(function (c) { c.addEventListener('change', update); });
      update();
    });

    wrap.appendChild(grid);
    refreshWallet();
    box.appendChild(wrap);
  }

  /* ── 工作區分頁（study.html）─────────────────────────────────────────────
   *  「到站預報」同「CS2 XP 計算器」兩個工具用 tab 切換：
   *    - 記住上次睇緊邊個 tab（localStorage）；URL #bus / #cs2 可直接開嗰個
   *    - 到站預報只喺第一次真正打開嗰個 tab 時 mount；路線資料要等用戶
   *      第一次搜尋／點收藏才下載（見 hkbus-eta.js），唔會拖慢 /study 載入
   * ──────────────────────────────────────────────────────────────────────── */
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

    /* 由其他頁面／書籤直接開 /study#bus：明確想用到站預報，自動開始載入 */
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

  /* ── 啟動 ─────────────────────────────────────────────────────────────── */
  function init() {
    if (PAGE === 'hub') {
      const cfg = (D && D.study) || { title: '溫習' };
      renderHeader(cfg, 'index.html', '← 回到主頁');
      renderCountdown();
      renderHub();
      initWorkspace();
    } else if (PAGE === 'room') {
      const cfg = (D && D.studyRoom) || { title: 'Study Room' };
      renderHeader(cfg, 'study.html', '← 回到溫習');
      renderDailyTasks();
    } else if (PAGE === 'rest') {
      const cfg = (D && D.rest) || { title: '休息區' };
      renderHeader(cfg, 'study.html', '← 回到溫習');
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

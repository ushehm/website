/* ============================================================================
 *  study-room.js — 讀書計時 + 打卡紀錄
 * ----------------------------------------------------------------------------
 *  只喺 study-room.html 載入。紀錄以雲端 (R2) 為主，localStorage 只做快取。
 *  study.js 已處理頁首、任務庫、頁尾；這裡只處理 #focus-timer 同 #study-log。
 *
 *  計時用「累計毫秒」而唔係每秒 +1，避免背景分頁計錯：
 *    elapsed = accumulated + (running ? Date.now() - startedAt : 0)
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.studyRoom) || {};
  const LOG_STORE = 'ciallo:studyRoom:v1';

  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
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

  const pad2 = function (n) { return String(n).padStart(2, '0'); };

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

  /* 任一 timestamp 的香港日期 key */
  function hkDayKey(ts) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date(ts));
    const g = function (t) { return parts.find(function (p) { return p.type === t; }).value; };
    return g('year') + '-' + g('month') + '-' + g('day');
  }
  function mondayOf(p) {
    const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    const back = (dow + 6) % 7;
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d - back));
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }

  /* 快取：只做即時顯示 / 離線 fallback，真正來源係雲端 */
  function readCache() {
    try {
      const raw = localStorage.getItem(LOG_STORE);
      const a = raw ? JSON.parse(raw) : null;
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function writeCache(a) {
    try { localStorage.setItem(LOG_STORE, JSON.stringify(a)); } catch (e) { /* 忽略 */ }
  }

  let cloudLog = null;          /* 雲端權威資料；null = 未載入 */
  const SYNC = (typeof window !== 'undefined' && window.StudySync) ? window.StudySync : null;
  let syncStatusEl = null;

  function setSyncStatus(text, kind) {
    if (!syncStatusEl) return;
    syncStatusEl.textContent = text;
    syncStatusEl.className = 'sync__status' + (kind ? ' is-' + kind : '');
  }

  /* 由雲端載入；失敗就用快取 */
  async function loadLog() {
    if (!SYNC || !SYNC.isLoggedIn()) return readCache();
    setSyncStatus('同步中…', 'loading');
    const r = await SYNC.fetchLog();
    if (r.ok) {
      cloudLog = r.logs;
      writeCache(r.logs);
      setSyncStatus('已同步 · ' + new Date().toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit' }), 'ok');
      return r.logs;
    }
    setSyncStatus('雲端連不上，顯示本機快取', 'warn');
    return readCache();
  }

  /* 寫入：先寫快取即時顯示，再推雲端 */
  async function saveLog(a) {
    writeCache(a);
    cloudLog = a;
    if (!SYNC || !SYNC.isLoggedIn()) return { ok: true, local: true };
    setSyncStatus('上傳中…', 'loading');
    const r = await SYNC.saveLog(a);
    if (r.ok) {
      setSyncStatus('已同步 · ' + new Date().toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit' }), 'ok');
    } else {
      setSyncStatus('上傳失敗：' + r.error, 'error');
    }
    return r;
  }

  function currentLog() {
    return cloudLog || readCache();
  }

  function fmtDuration(ms) {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return (h > 0 ? pad2(h) + ':' : '') + pad2(m) + ':' + pad2(s);
  }
  function fmtMinutes(ms) {
    const sec = Math.floor(ms / 1000);
    const min = Math.floor(sec / 60);
    if (min < 1) return sec + ' 秒';
    if (min < 60) return min + ' 分' + (sec % 60 ? ' ' + (sec % 60) + ' 秒' : '');
    const h = Math.floor(min / 60), m = min % 60;
    return h + ' 小時' + (m ? ' ' + m + ' 分' : '');
  }

  /* ── 計時器 ─────────────────────────────────────────────────────────── */
  let accumulated = 0;   // 已暫停累計的毫秒
  let startedAt = 0;     // 目前这一段開始時間
  let running = false;
  let ticker = null;
  let subject = '';

  function elapsed() { return accumulated + (running ? Date.now() - startedAt : 0); }
  function fmtDate(ts) {
    const d = new Date(ts);
    const p = hkParts();
    // 用 en-GB + HK 時區保证日期時間都是香港
    const s = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hong_Kong', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).format(d);
    return s;
  }

  function renderTimer() {
    const box = document.getElementById('focus-timer');
    if (!box) return;

    const subjects = CFG.subjects || ['其他'];
    subject = subjects[0];

    const wrap = el('div', { class: 'focus' });
    wrap.appendChild(el('p', { class: 'daily__kicker', text: CFG.kicker || 'FOCUS SESSION' }));
    wrap.appendChild(el('h2', { class: 'daily__title' }, [
      el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: CFG.icon || '⏱️' }),
      el('span', { text: (CFG.title || 'Study Room') + ' · 讀書計時' })
    ]));

    /* 科目選擇 */
    const select = el('select', { class: 'focus__select', 'aria-label': '選擇科目' });
    subjects.forEach(function (s) {
      select.appendChild(el('option', { value: s, text: s }));
    });
    select.addEventListener('change', function () { subject = select.value; });
    wrap.appendChild(el('div', { class: 'focus__row' }, [
      el('span', { class: 'focus__label', text: '科目' }), select
    ]));

    /* 時間顯示 */
    const clock = el('div', { class: 'focus__clock', role: 'timer', 'aria-live': 'off', text: '00:00' });
    wrap.appendChild(clock);

    /* 按鈕 */
    const startBtn = el('button', { class: 'focus__btn focus__btn--start', type: 'button', text: '▶ 開始' });
    const pauseBtn = el('button', { class: 'focus__btn focus__btn--pause', type: 'button', text: '⏸ 暫停', disabled: true });
    const finishBtn = el('button', { class: 'focus__btn focus__btn--finish', type: 'button', text: '✓ 完成打卡', disabled: true });
    const resetBtn = el('button', { class: 'focus__btn focus__btn--reset', type: 'button', text: '↺ 重置' });
    const status = el('p', { class: 'focus__status', 'aria-live': 'polite', text: '預備好了。' });
    wrap.appendChild(el('div', { class: 'focus__actions' }, [startBtn, pauseBtn, finishBtn, resetBtn]));
    wrap.appendChild(status);

    /* card 未進文件，用 wrap.querySelector */
    const clockEl = wrap.querySelector('.focus__clock');
    const statusEl = wrap.querySelector('.focus__status');
    box.appendChild(wrap);

    function paint() {
      clockEl.textContent = fmtDuration(elapsed());
      wrap.classList.toggle('is-running', running);
      startBtn.disabled = running;
      pauseBtn.disabled = !running;
      finishBtn.disabled = elapsed() < 1000;
      resetBtn.disabled = running || elapsed() === 0;
      select.disabled = running || elapsed() >= 1000;
    }

    function tick() { clockEl.textContent = fmtDuration(elapsed()); }

    startBtn.addEventListener('click', function () {
      if (running) return;
      running = true;
      startedAt = Date.now();
      statusEl.textContent = '計時中 — ' + subject + '。全力以赴。';
      ticker = setInterval(tick, 250);
      paint();
    });

    pauseBtn.addEventListener('click', function () {
      if (!running) return;
      accumulated += Date.now() - startedAt;
      running = false;
      clearInterval(ticker);
      statusEl.textContent = '已暫停。休息一下再繼續。';
      paint();
    });

    finishBtn.addEventListener('click', async function () {
      if (running) { accumulated += Date.now() - startedAt; running = false; clearInterval(ticker); }
      const ms = accumulated;
      if (ms < 1000) return;
      const log = currentLog().slice();
      log.push({ ts: Date.now(), subject: subject, ms: ms });
      accumulated = 0;
      startedAt = 0;
      renderLog(log); /* 即用新資料更新畫面 */
      statusEl.textContent = '打卡成功 — ' + subject + ' ' + fmtMinutes(ms) + '。';
      paint();
      const r = await saveLog(log);
      if (!r.ok) statusEl.textContent = '打卡已記錄，但上傳失敗：' + r.error;
    });

    resetBtn.addEventListener('click', function () {
      if (running) return;
      accumulated = 0;
      statusEl.textContent = '已重置。';
      paint();
    });

    /* 離開頁面前如果仲計緊，提示（避免唔小心走咗）*/
    window.addEventListener('beforeunload', function (e) {
      if (!running) return;
      e.preventDefault();
      e.returnValue = '';
    });

    paint();
  }

  /* ── 紀錄 + 統計 + 圖表 ─────────────────────────────────────────────── */
  let logSection = null;

  /* 按香港日期聚合每日總毫秒 */
  function dailyTotals(log) {
    const map = {};
    log.forEach(function (r) {
      const day = hkDayKey(r.ts);
      map[day] = (map[day] || 0) + (r.ms || 0);
    });
    return map;
  }

  /* 連續天數：今天有記錄就由今天算，否則由昨天算 */
  function streakDays(totals) {
    let n = 0;
    for (let i = 0; i < 3650; i++) {
      const day = ymd(hkParts(-i));
      if (!totals[day]) break;
      n++;
    }
    return n;
  }

  /* 山峰圖：最近 days 日，每日一根柱 */
  function buildMountain(totals, days) {
    const chart = el('div', { class: 'mtn' });
    const bars = el('div', { class: 'mtn__bars' });
    const labels = el('div', { class: 'mtn__labels' });

    const values = [];
    for (let i = days - 1; i >= 0; i--) {
      const p = hkParts(-i);
      const key = ymd(p);
      const ms = totals[key] || 0;
      values.push({ key: key, ms: ms, label: (p.m) + '/' + (p.d) });
    }
    const max = Math.max.apply(null, values.map(function (v) { return v.ms; }).concat([1]));

    values.forEach(function (v, idx) {
      const pct = v.ms ? Math.max(6, Math.round(v.ms / max * 100)) : 0;
      const bar = el('div', {
        class: 'mtn__bar' + (v.ms ? '' : ' is-empty'),
        title: v.label + ' · ' + (v.ms ? fmtMinutes(v.ms) : '沒有紀錄')
      });
      bar.style.setProperty('--h', pct + '%');
      if (v.ms) bar.appendChild(el('span', { class: 'mtn__cap', text: String(Math.round(v.ms / 60000)) }));
      bars.appendChild(bar);

      if (idx % 6 === 0 || idx === values.length - 1) {
        labels.appendChild(el('span', { class: 'mtn__label', text: v.label }));
      }
    });

    const peak = Math.round(max / 60000);
    chart.appendChild(el('div', { class: 'mtn__head' }, [
      el('span', { class: 'daily__kicker', text: '最近 ' + days + ' 日 · 每日分鐘' }),
      el('span', { class: 'mtn__peak', text: '峰值 ' + peak + ' 分' })
    ]));
    chart.appendChild(bars);
    chart.appendChild(labels);
    return chart;
  }

  /* 連續環：SVG circle + dasharray */
  function buildStreakRing(streak, goal) {
    const box = el('div', { class: 'streak' });
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'streak__svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '連續 ' + streak + ' 日，目標 ' + goal + ' 日');

    function mk(tag, attrs) {
      const n = document.createElementNS(ns, tag);
      for (const k in attrs) n.setAttribute(k, attrs[k]);
      return n;
    }
    const R = 48, C = 2 * Math.PI * R;
    const ratio = Math.min(1, streak / goal);
    svg.appendChild(mk('circle', {
      cx: 60, cy: 60, r: R, class: 'streak__track', fill: 'none', 'stroke-width': 9
    }));
    svg.appendChild(mk('circle', {
      cx: 60, cy: 60, r: R, class: 'streak__fill', fill: 'none', 'stroke-width': 9,
      'stroke-linecap': 'round',
      'stroke-dasharray': Math.max(0.1, C * ratio) + ' ' + C,
      transform: 'rotate(-90 60 60)'
    }));
    const txt1 = mk('text', { x: 60, y: 58, class: 'streak__num', 'text-anchor': 'middle' });
    txt1.textContent = String(streak);
    const txt2 = mk('text', { x: 60, y: 78, class: 'streak__unit', 'text-anchor': 'middle' });
    txt2.textContent = '日連續';
    svg.appendChild(txt1);
    svg.appendChild(txt2);

    box.appendChild(svg);
    box.appendChild(el('p', { class: 'streak__label', text: CFG.streakLabel || '連續達成' }));
    box.appendChild(el('p', { class: 'streak__goal', text: '目標 ' + goal + ' 日' }));
    return box;
  }

  function renderLog(logOverride) {
    const box = document.getElementById('study-log');
    if (!box) return;
    const log = logOverride || currentLog();
    box.innerHTML = '';

    const wrap = el('div', { class: 'daily' });
    wrap.appendChild(el('p', { class: 'daily__kicker', text: 'SESSION LOG' }));
    wrap.appendChild(el('h2', { class: 'daily__title' }, [
      el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: '📖' }),
      el('span', { text: CFG.recordTitle || '打卡紀錄' })
    ]));

    const totals = dailyTotals(log);
    const today = ymd(hkParts());
    const weekStart = ymd(mondayOf(hkParts()));
    let todayMs = 0, weekMs = 0, totalMs = 0;
    log.forEach(function (r) {
      totalMs += r.ms || 0;
      const day = hkDayKey(r.ts);
      if (day === today) todayMs += r.ms || 0;
      if (day >= weekStart) weekMs += r.ms || 0;
    });

    const stats = el('div', { class: 'focus__stats' });
    [
      [CFG.todayLabel || '今日', fmtMinutes(todayMs)],
      [CFG.weekLabel || '本週', fmtMinutes(weekMs)],
      [CFG.totalLabel || '累計', fmtMinutes(totalMs)]
    ].forEach(function (pair) {
      stats.appendChild(el('div', { class: 'focus__stat' }, [
        el('span', { class: 'focus__stat-label', text: pair[0] }),
        el('strong', { class: 'focus__stat-value', text: pair[1] })
      ]));
    });
    wrap.appendChild(stats);

    /* 山峰圖 + 連續環 並排 */
    const visual = el('div', { class: 'focus__visual' });
    visual.appendChild(buildMountain(totals, CFG.chartDays || 30));
    visual.appendChild(buildStreakRing(streakDays(totals), CFG.streakGoal || 30));
    wrap.appendChild(visual);

    if (!log.length) {
      wrap.appendChild(el('p', { class: 'reader__hint', text: CFG.emptyRecordText || '還沒有紀錄。' }));
    } else {
      const list = el('ul', { class: 'focus__log' });
      log.slice().reverse().slice(0, 50).forEach(function (r) {
        list.appendChild(el('li', { class: 'focus__log-item' }, [
          el('span', { class: 'focus__log-time', text: fmtDate(r.ts) }),
          el('span', { class: 'focus__log-subject', text: (r.subject || '其他') + (r.label ? ' · ' + r.label : '') }),
          el('strong', { class: 'focus__log-dur', text: fmtMinutes(r.ms) })
        ]));
      });
      wrap.appendChild(list);

      const clearBtn = el('button', {
        class: 'focus__clear', type: 'button', text: CFG.clearLabel || '清除紀錄'
      });
      clearBtn.addEventListener('click', async function () {
        if (!window.confirm(CFG.clearConfirm || '確定清除所有紀錄？')) return;
        renderLog([]);
        const r = await saveLog([]);
        if (!r.ok) setSyncStatus('清除失敗：' + r.error, 'error');
      });
      wrap.appendChild(clearBtn);
    }

    box.appendChild(wrap);
    logSection = wrap;
  }

  /* ── 同步狀態列 / 登入 ─────────────────────────────────────────────── */
  function renderSyncBar() {
    const sub = document.querySelector('.subhead');
    if (!sub) return;

    const bar = el('div', { class: 'sync' });
    syncStatusEl = el('span', { class: 'sync__status', text: '' });
    bar.appendChild(syncStatusEl);

    if (!SYNC) {
      syncStatusEl.textContent = '同步模組未載入';
      syncStatusEl.className = 'sync__status is-error';
      sub.after(bar);
      return;
    }

    if (SYNC.isLoggedIn()) {
      const outBtn = el('button', { class: 'sync__btn', type: 'button', text: '登出' });
      outBtn.addEventListener('click', function () {
        SYNC.logout();
        cloudLog = null;
        renderSyncBar();
        renderLog();
      });
      bar.appendChild(outBtn);
    } else {
      const pwd = el('input', { class: 'sync__input', type: 'password', placeholder: '同步密碼', 'aria-label': '同步密碼' });
      const inBtn = el('button', { class: 'sync__btn', type: 'button', text: '登入同步' });
      const doLogin = async function () {
        if (!pwd.value) return;
        inBtn.disabled = true;
        setSyncStatus('登入中…', 'loading');
        const r = await SYNC.login(pwd.value);
        inBtn.disabled = false;
        if (!r.ok) {
          setSyncStatus('登入失敗：' + r.error, 'error');
          return;
        }
        pwd.value = '';
        renderSyncBar();
        const logs = await loadLog();
        renderLog(logs);
      };
      inBtn.addEventListener('click', doLogin);
      pwd.addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
      bar.appendChild(pwd);
      bar.appendChild(inBtn);
    }

    sub.after(bar);
  }

  async function init() {
    renderSyncBar();
    renderTimer();

    /* 任務交付（study.js）會加溫習時數紀錄並派呢個 event，即時重畫 */
    document.addEventListener('ciallo:studylog-updated', function (ev) {
      const logs = (ev && ev.detail && Array.isArray(ev.detail.logs)) ? ev.detail.logs : readCache();
      cloudLog = logs;
      renderLog(logs);
    });

    const logs = await loadLog();
    renderLog(logs);

    /* 由其他分頁／裝置同步返嚟：切返分頁或者雲端登入狀態變更時重新拉打卡紀錄 */
    let refreshTimer = null;
    function scheduleRefresh() {
      if (!SYNC || typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) return;
      if (document.hidden) return;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(async function () {
        if (document.hidden || !SYNC.isLoggedIn()) return;
        const fresh = await loadLog();
        renderLog(fresh);
      }, 220);
    }
    window.addEventListener('focus', scheduleRefresh);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) scheduleRefresh(); });
    document.addEventListener('ciallo:studysync-changed', function (ev) {
      if (ev && ev.detail && ev.detail.loggedIn) scheduleRefresh();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

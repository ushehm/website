/* ============================================================================
 *  timetable.js — 時間表 app（暖紙版面、登入後可見）
 * ----------------------------------------------------------------------------
 *  - 登入：StudySync.isLoggedIn()；整頁未登入只顯示登入閘。
 *  - 雲端：/store?key=study/timetable.json（GET 讀／PUT 存）。
 *    本地預覽（localhost／127.0.0.1）用 localStorage 示範資料（ciallo:timetable:demo:v1），
 *    方便未 deploy Worker 前睇 sample；正式站唔會行呢個分支。
 *  - 時間表：Day 1–6 循環（由 calendar.anchorDate 起、只計上課日；假期／考試暫停循環）＋
 *    校曆事件（假期／考試／活動）＋ 單日 overrides（取消／改為／加一堂）。
 *  - 概覽：下個上課日首節、今日已上完／空檔、考試倒數、今日／明日日程、近期校曆。
 *  - 課表：一週 7 日 × 8 節（＋小息／午膳行），可左右滑動、手動新增／編輯／刪除。
 *  - 影相改日程：壓縮 JPEG → /proofs/upload（source: timetable）→ 等 AI 辨識
 *    → 建議清單（可改／可剔）→ 確認先寫入；成功辨識即刪相，未辨識最多 15 日。
 * ========================================================================== */
(function () {
  'use strict';

  const SEED = window.TIMETABLE_SEED;
  const PALETTE = window.TIMETABLE_PALETTE || {};
  const SUBJECT_COLORS = window.TIMETABLE_SUBJECT_COLORS || {};
  const IS_DEMO = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const SYNC = (typeof window !== 'undefined' && window.StudySync) ? window.StudySync : null;

  const STORE_KEY = 'study/timetable.json';
  const DEMO_KEY = 'ciallo:timetable:demo:v1';
  const DEMO_AUTH = 'ciallo:timetable:demo:auth';

  const MAX_INPUT = 25 * 1024 * 1024;
  const MAX_SIDE = 1600;
  const MAX_UPLOAD = 2 * 1024 * 1024;

  const WEEKDAYS = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'];
  const KIND_LABEL = { holiday: '假期', exam: '考試', event: '活動' };

  let state = null;
  const ui = {
    tab: 'overview',
    weekStart: '',
    dayView: 'today',
    pending: null,          /* { at, note } 上載完等 AI 辨識 */
    pendingProposal: null,  /* 最新未套用建議（record 物件） */
    openedProposals: {},    /* 今次 session 已自動彈過嘅 proposal id */
    uploadFile: null,
    uploadPreviewUrl: ''
  };

  let toastTimer = null;
  let pollTimer = null;

  /* ── 小工具 ─────────────────────────────────────────────────────────── */
  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k === 'dataset') { for (const dk in v) n.dataset[dk] = v[dk]; }
        else if (k === 'onClick' && typeof v === 'function') n.addEventListener('click', v);
        else if (typeof v === 'function') continue;
        else n.setAttribute(k, v);
      }
    }
    const list = Array.isArray(kids) ? kids : (kids ? [kids] : []);
    list.forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }
  function $(id) { return document.getElementById(id); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ── 日期（一律用 YYYY-MM-DD 字串；UTC 計日，唔受時區影響）──────────── */
  function dateToUTC(s) {
    const p = String(s).split('-');
    return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function utcToYmd(t) {
    const d = new Date(t);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function addDays(s, n) { return utcToYmd(dateToUTC(s) + n * 86400000); }
  function diffDays(a, b) { return Math.round((dateToUTC(b) - dateToUTC(a)) / 86400000); }
  function wdIdx(s) { return (new Date(dateToUTC(s)).getUTCDay() + 6) % 7; } /* 0=週一 … 6=週日 */
  function mondayOf(s) { return addDays(s, -wdIdx(s)); }
  function isYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }

  function hkNow() {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
    const parts = fmt.formatToParts(new Date());
    const g = function (t) { return (parts.find(function (p) { return p.type === t; }) || {}).value || ''; };
    const date = g('year') + '-' + g('month') + '-' + g('day');
    const hh = g('hour'), mm = g('minute');
    return { date: date, hm: hh + ':' + mm, minutes: Number(hh) * 60 + Number(mm) };
  }
  function fmtMD(s) {
    if (!isYmd(s)) return s || '—';
    const p = s.split('-');
    return Number(p[1]) + '月' + Number(p[2]) + '日';
  }
  function fmtSlash(s) {
    if (!isYmd(s)) return s || '—';
    const p = s.split('-');
    return Number(p[1]) + '/' + Number(p[2]);
  }
  function fmtRangeShort(a, b) {
    if (!b || a === b) return fmtSlash(a);
    return fmtSlash(a) + '–' + fmtSlash(b);
  }
  function fmtRangeLong(a, b) {
    if (!b || a === b) return fmtMD(a);
    return fmtMD(a) + '–' + fmtMD(b);
  }
  function fmtWeekday(s) { return WEEKDAYS[wdIdx(s)] || ''; }
  function fmtHM(mins) {
    mins = Math.max(0, Math.round(mins));
    const h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? (h + 'h' + (m ? ' ' + m + 'm' : '')) : (m + 'm');
  }

  /* ── 時間表基礎：節次、時間、Day 循環 ──────────────────────────────── */
  function periodMap() {
    const m = {};
    (state.settings.periods || []).forEach(function (p) { m[p.n] = p; });
    return m;
  }
  function periodTime(startN, endN) {
    const m = periodMap();
    const a = m[startN], b = m[endN] || m[startN];
    if (!a) return '';
    return a.start + '–' + (b ? b.end : a.end);
  }
  function periodLabel(startN, endN) {
    return startN === endN ? ('第 ' + startN + ' 節') : ('第 ' + startN + '–' + endN + ' 節');
  }
  function minutesOf(hhmm) {
    const p = String(hhmm || '').split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function periodCount() { return (state.settings.periods || []).length; }
  function allPeriodNumbers() {
    return (state.settings.periods || []).map(function (p) { return p.n; });
  }

  function eventsOnDate(date) {
    return (state.calendar.events || []).filter(function (e) { return e && e.start <= date && date <= (e.end || e.start); });
  }
  function stopsCycle(e) { return e && (e.kind === 'holiday' || e.kind === 'exam'); }
  function isCycleSchoolDay(date) {
    if (wdIdx(date) >= 5) return false;
    return !eventsOnDate(date).some(stopsCycle);
  }
  function cycleDay(date) {
    const cal = state.calendar;
    const N = Number(state.settings.cycleDays) || 6;
    const anchor = cal.anchorDate || state.settings.termStart || '2027-01-04';
    const anchorDay = Number(cal.anchorDay) || 1;
    if (date === anchor) return anchorDay;
    let delta = 0;
    if (date > anchor) {
      for (let d = addDays(anchor, 1); d <= date; d = addDays(d, 1)) {
        if (isCycleSchoolDay(d)) delta++;
      }
      return ((anchorDay - 1 + delta) % N) + 1;
    }
    for (let d = addDays(anchor, -1); d >= date; d = addDays(d, -1)) {
      if (isCycleSchoolDay(d)) delta++;
    }
    return (((anchorDay - 1 - delta) % N) + N) % N + 1;
  }
  function dayInfo(date) {
    const evs = eventsOnDate(date);
    const wd = wdIdx(date);
    const holiday = evs.find(function (e) { return e.kind === 'holiday'; }) || null;
    const exam = evs.find(function (e) { return e.kind === 'exam'; }) || null;
    const weekend = wd >= 5;
    const termStart = state.calendar.anchorDate || state.settings.termStart || '2027-01-04';
    const beforeTerm = date < termStart;
    const school = !weekend && !holiday && !exam && !beforeTerm;
    return { date: date, wd: wd, weekend: weekend, holiday: holiday, exam: exam, evs: evs, school: school, beforeTerm: beforeTerm, day: school ? cycleDay(date) : 0 };
  }
  function weekNumber(monday) {
    const termMonday = mondayOf(state.settings.termStart || '2027-01-04');
    return Math.floor(diffDays(termMonday, monday) / 7) + 1;
  }
  function weekLabel(monday) {
    const n = weekNumber(monday);
    return n >= 1 ? ('第 ' + n + ' 週') : '開學前';
  }

  /* ── 顏色／課堂摘要 ─────────────────────────────────────────────────── */
  function hashStr(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
  function subjectColor(subject) {
    const key = SUBJECT_COLORS[subject];
    if (key && PALETTE[key]) return PALETTE[key];
    const keys = Object.keys(PALETTE);
    if (!keys.length) return { c: '#C24E32', bg: '#F7E3DA' };
    return PALETTE[keys[hashStr(String(subject || '')) % keys.length]];
  }
  function summarizeEntries(entries) {
    entries = Array.isArray(entries) ? entries.filter(Boolean) : [];
    const subs = [];
    entries.forEach(function (e) {
      if (e.subject && subs.indexOf(e.subject) === -1) subs.push(e.subject);
    });
    let title = '未命名', sub = '';
    const colorSubject = subs[0] || '';
    if (entries.length === 1) {
      const e = entries[0];
      title = e.subject || '未命名';
      sub = e.room || '';
    } else if (subs.length === 1) {
      title = subs[0];
      sub = entries.map(function (e) { return e.room || ''; }).filter(Boolean).join(' ／ ');
    } else if (entries.length > 1) {
      title = '選修 ' + entries.length + ' 組';
      sub = subs.join(' · ');
    }
    return { title: title, sub: sub, subjects: subs, color: subjectColor(colorSubject) };
  }
  function courseToBlock(c) {
    const sum = summarizeEntries(c.entries || []);
    return {
      id: c.id, source: 'course', courseId: c.id,
      start: Number(c.start), end: Number(c.end),
      title: sum.title, sub: sum.sub, entries: c.entries || [],
      color: sum.color, note: c.note || ''
    };
  }
  function overrideToBlock(o) {
    const entries = [{ subject: o.title || '調課', room: o.room || '' }];
    return {
      id: o.id, source: 'override', overrideId: o.id,
      start: Number(o.start) || 1, end: Number(o.end) || Number(o.start) || 1,
      title: o.title || '調課',
      sub: o.room || '',
      entries: entries, color: PALETTE.coral || { c: '#C24E32', bg: '#F7E3DA' }, note: o.note || ''
    };
  }
  function dayBlocks(date, info) {
    info = info || dayInfo(date);
    if (!info.school) return [];
    let blocks = (state.courses || []).filter(function (c) { return Number(c.day) === info.day; }).map(courseToBlock);
    const ovs = (state.overrides || []).filter(function (o) { return o && o.date === date; })
      .sort(function (a, b) { return (Number(a.start) || 0) - (Number(b.start) || 0); });
    ovs.forEach(function (o) {
      const s = Number(o.start) || 1, e = Number(o.end) || s;
      if (o.action === 'cancel' || o.action === 'replace') {
        blocks = blocks.filter(function (b) { return !(b.start <= e && b.end >= s); });
      }
      if (o.action === 'replace' || o.action === 'add') blocks.push(overrideToBlock(o));
    });
    return blocks.sort(function (a, b) { return a.start - b.start || a.end - b.end; });
  }
  function blockRoom(block) {
    if (!block || !block.entries || !block.entries.length) return '';
    return block.entries[0].room || '';
  }
  function countPeriods(blocks) {
    return blocks.reduce(function (n, b) { return n + (b.end - b.start + 1); }, 0);
  }
  function dayGaps(blocks, nowMinutes) {
    const pm = periodMap();
    const out = [];
    const sorted = blocks.slice().sort(function (a, b) { return a.start - b.start; });
    for (let i = 1; i < sorted.length; i++) {
      const prevEndTime = pm[sorted[i - 1].end] ? pm[sorted[i - 1].end].end : '';
      const nextStartTime = pm[sorted[i].start] ? pm[sorted[i].start].start : '';
      if (!prevEndTime || !nextStartTime) continue;
      const gap = minutesOf(nextStartTime) - minutesOf(prevEndTime);
      if (gap > 0) out.push({ mins: gap, from: prevEndTime, to: nextStartTime });
    }
    return out;
  }
  function nextSchoolDate(today) {
    let d = addDays(today, 1);
    for (let i = 0; i < 120; i++) {
      const inf = dayInfo(d);
      if (inf.school) return d;
      d = addDays(d, 1);
    }
    return null;
  }

  /* ── 同步／儲存（正式站 StudySync；本地 sample 用 localStorage）───────── */
  function isAuthed() {
    if (IS_DEMO) {
      try { return localStorage.getItem(DEMO_AUTH) !== '0'; } catch (e) { return true; }
    }
    return !!(SYNC && SYNC.isLoggedIn());
  }
  let pendingMigration = false; /* normalize() 補入 migration 事件時設 true；之後要存返 */
  function normalize(raw) {
    const out = clone(raw || {});
    out.v = 1;
    out.settings = Object.assign({}, clone(SEED.settings), out.settings || {});
    if (!Array.isArray(out.settings.periods) || !out.settings.periods.length) out.settings.periods = clone(SEED.settings.periods);
    if (!Array.isArray(out.settings.layout) || !out.settings.layout.length) out.settings.layout = clone(SEED.settings.layout);
    out.calendar = Object.assign({}, clone(SEED.calendar), out.calendar || {});
    if (!Array.isArray(out.calendar.events)) out.calendar.events = [];
    if (!Array.isArray(out.courses)) out.courses = [];
    if (!Array.isArray(out.overrides)) out.overrides = [];
    if (!Array.isArray(out.appliedProposals)) out.appliedProposals = [];
    out.migrations = Array.isArray(out.migrations) ? out.migrations.slice() : [];
    (window.TIMETABLE_SEED_MIGRATIONS || []).forEach(function (m) {
      if (!m || !m.id || out.migrations.indexOf(m.id) !== -1) return;
      const have = {};
      out.calendar.events.forEach(function (e) { if (e && e.id) have[e.id] = true; });
      (m.events || []).forEach(function (e) { if (e && e.id && !have[e.id]) out.calendar.events.push(clone(e)); });
      out.migrations.push(m.id);
      pendingMigration = true;
    });
    return out;
  }
  function demoState() {
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.v) {
          pendingMigration = false;
          const n = normalize(d);
          if (pendingMigration) {
            pendingMigration = false;
            try { localStorage.setItem(DEMO_KEY, JSON.stringify(n)); } catch (e) { /* 忽略 */ }
          }
          return n;
        }
      }
    } catch (e) { /* 忽略壞資料，重新 seed */ }
    const s = normalize(clone(SEED));
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(s)); } catch (e) { /* 忽略 */ }
    return s;
  }
  async function loadState() {
    if (IS_DEMO) return { ok: true, data: demoState() };
    if (!SYNC) return { ok: false, error: '同步模組未載入' };
    const r = await SYNC.fetchSpecific(STORE_KEY);
    if (!r.ok) return r;
    if (r.data && r.data.v) {
      pendingMigration = false;
      const n = normalize(r.data);
      if (pendingMigration) {
        pendingMigration = false;
        await SYNC.saveSpecific(STORE_KEY, n); /* 舊 state 補入日程後即刻存返雲端 */
      }
      return { ok: true, data: n };
    }
    /* 第一次：用 seed 建立，立即存返雲端 */
    const s = normalize(clone(SEED));
    const sv = await SYNC.saveSpecific(STORE_KEY, s);
    return { ok: true, data: s, seeded: true, saveRes: sv };
  }
  async function saveState() {
    if (!state) return { ok: false, error: '未有資料' };
    state.updatedAt = new Date().toISOString();
    if (IS_DEMO) {
      try { localStorage.setItem(DEMO_KEY, JSON.stringify(state)); } catch (e) { /* 忽略 */ }
      setSync('本機示範 · 已儲存');
      return { ok: true };
    }
    if (!SYNC) return { ok: false, error: '同步模組未載入' };
    setSync('儲存中…', 'loading');
    const r = await SYNC.saveSpecific(STORE_KEY, state);
    if (r.ok) setSync('已同步 ' + hkNow().hm);
    else setSync('儲存失敗：' + r.error, 'err');
    return r;
  }
  function setSync(text, kind) {
    const n = $('tt-sync');
    if (!n) return;
    n.textContent = text || '';
    n.className = 'tt-sync' + (kind ? ' is-' + kind : '');
  }

  /* ── 登入閘 ─────────────────────────────────────────────────────────── */
  function bootDone() { document.documentElement.classList.remove('tt-booting'); }

  function showGate(message) {
    bootDone();
    const app = $('tt-app'), gate = $('tt-gate'), footer = $('tt-footer'), boot = $('tt-boot');
    if (app) app.hidden = true;
    if (footer) footer.hidden = true;
    if (boot) boot.hidden = true;
    if (gate) gate.hidden = false;
    const st = $('tt-login-status');
    if (st) {
      if (message) { st.textContent = message; st.hidden = false; }
      else { st.textContent = ''; st.hidden = true; }
    }
    const pwd = $('tt-login-pwd');
    if (pwd) { pwd.value = ''; setTimeout(function () { try { pwd.focus(); } catch (e) { /* 忽略 */ } }, 30); }
  }

  function showLoginError(msg) {
    const st = $('tt-login-status');
    if (!st) return;
    st.textContent = msg || '';
    st.hidden = !msg;
  }

  async function handleLogin(ev) {
    if (ev) ev.preventDefault();
    const pwdEl = $('tt-login-pwd');
    const btn = $('tt-login-btn');
    const pwd = pwdEl ? pwdEl.value.trim() : '';
    if (IS_DEMO) {
      if (!pwd) { showLoginError('請輸入密碼（本地示範：求其輸入都得）。'); return; }
      try { localStorage.setItem(DEMO_AUTH, '1'); } catch (e) { /* 忽略 */ }
      await startApp();
      return;
    }
    if (!pwd) { showLoginError('請輸入同步密碼。'); return; }
    if (!SYNC) { showLoginError('同步模組未載入。'); return; }
    if (btn) btn.disabled = true;
    showLoginError('');
    const st = $('tt-login-status');
    if (st) { st.textContent = '登入中…'; st.hidden = false; }
    const r = await SYNC.login(pwd);
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      showLoginError('登入失敗：' + ((r && r.error) || '未知錯誤'));
      return;
    }
    if (pwdEl) pwdEl.value = '';
    await startApp();
  }

  function handleLogout() {
    if (IS_DEMO) {
      try { localStorage.setItem(DEMO_AUTH, '0'); } catch (e) { /* 忽略 */ }
    } else if (SYNC) {
      SYNC.logout();
    }
    state = null;
    ui.pending = null;
    ui.pendingProposal = null;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    closeModal();
    showGate();
  }

  async function startApp() {
    bootDone();
    const gate = $('tt-gate'), app = $('tt-app'), footer = $('tt-footer'), boot = $('tt-boot');
    if (gate) gate.hidden = true;
    if (boot) boot.hidden = true;
    let r;
    try {
      r = await loadState();
    } catch (e) {
      r = { ok: false, error: '載入失敗：' + (e && e.message ? e.message : '未知錯誤') };
    }
    if (!r.ok) {
      if (r.status === 401) {
        if (!IS_DEMO && SYNC) SYNC.logout();
        showGate('登入已過期，請重新登入。');
      } else {
        showGate('載入時間表失敗：' + (r.error || '未知錯誤'));
      }
      return;
    }
    state = r.data;
    if (!ui.weekStart) ui.weekStart = mondayOf(hkNow().date);
    if (app) app.hidden = false;
    if (footer) footer.hidden = false;
    setSync(IS_DEMO ? '本機示範' : '已載入');
    renderAll();
    if (!IS_DEMO) {
      setSync('已同步 ' + hkNow().hm);
      /* 開頁只檢查一次有冇未確認建議；之後喺 focus／visibility 或等 AI 時先再查 */
      setTimeout(function () { checkProposals(false); }, 600);
    }
  }

  /* ── Header／tabs ───────────────────────────────────────────────────── */
  function renderHeaderMeta() {
    const now = hkNow();
    const mid = $('tt-issue-mid');
    if (mid) mid.textContent = (state.settings.className || '時間表') + ' · Day 1–' + (state.settings.cycleDays || 6);
    const d = $('tt-issue-date');
    if (d) d.textContent = now.date.slice(0, 4) + '年' + fmtMD(now.date) + ' · ' + fmtWeekday(now.date);
  }

  function switchTab(tab) {
    ui.tab = tab === 'week' ? 'week' : 'overview';
    document.querySelectorAll('.tt-tab').forEach(function (b) {
      const on = b.dataset.tab === ui.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const ov = $('tt-panel-overview'), wk = $('tt-panel-week');
    if (ov) ov.hidden = ui.tab !== 'overview';
    if (wk) wk.hidden = ui.tab !== 'week';
    if (ui.tab === 'week') renderWeek();
  }

  function renderAll() {
    if (!state) return;
    renderHeaderMeta();
    renderPending();
    renderProposalBanner();
    renderOverview();
    if (ui.tab === 'week') renderWeek();
    else { /* 課表都會預先畫，切過去即時 */ renderWeek(); }
    const ov = $('tt-panel-overview'), wk = $('tt-panel-week');
    if (ov) ov.hidden = ui.tab !== 'overview';
    if (wk) wk.hidden = ui.tab !== 'week';
  }

  /* ── 概覽 ───────────────────────────────────────────────────────────── */
  function renderOverview() {
    const panel = $('tt-panel-overview');
    if (!panel) return;
    panel.innerHTML = '';
    const now = hkNow();
    const today = now.date;
    const ti = dayInfo(today);
    const wrap = el('div', { class: 'tt-ov' });
    wrap.appendChild(nextCard(today, now, ti));

    const row1 = el('div', { class: 'tt-ov__grid' });
    row1.appendChild(todayCard(today, now, ti));
    row1.appendChild(examCard(today));
    wrap.appendChild(row1);

    const row2 = el('div', { class: 'tt-ov__grid tt-ov__grid--lower' });
    row2.appendChild(dayScheduleCard(today, now));
    row2.appendChild(calendarCard(today));
    wrap.appendChild(row2);

    panel.appendChild(wrap);
  }

  function todayPill(ti) {
    if (ti.holiday) return { text: '今日假期', cls: 'is-holiday' };
    if (ti.exam) return { text: '今日考試', cls: 'is-exam' };
    if (ti.weekend) return { text: '今日週末', cls: 'is-weekend' };
    return { text: '今日 Day ' + ti.day, cls: 'is-school' };
  }

  function nextCard(today, now, ti) {
    const pill = todayPill(ti);
    const weekNo = weekLabel(mondayOf(today));
    const nextDate = nextSchoolDate(today);
    const card = el('section', { class: 'tt-next', 'aria-label': '下個上課日' });

    const top = el('div', { class: 'tt-next__top' }, [
      el('span', { class: 'tt-pill ' + pill.cls, text: pill.text }),
      el('span', { class: 'tt-next__week', text: weekNo + ' · ' + fmtWeekday(today) + ' ' + fmtSlash(today) })
    ]);
    card.appendChild(top);

    const main = el('div', { class: 'tt-next__main' });
    main.appendChild(el('span', { class: 'tt-next__bar', 'aria-hidden': 'true' }));
    const body = el('div', { class: 'tt-next__body' });

    if (!nextDate) {
      body.appendChild(el('h2', { class: 'tt-next__title', text: '下個上課日 · 未有資料' }));
    } else {
      const inf = dayInfo(nextDate);
      const blocks = dayBlocks(nextDate, inf);
      const first = blocks[0] || null;
      const dd = diffDays(today, nextDate);
      const label = dd === 1 ? '明日首節' : (dd === 0 ? '今日首節' : '下個上課日');
      if (first) {
        body.appendChild(el('h2', { class: 'tt-next__title', text: label + ' · ' + first.title }));
        body.appendChild(el('p', { class: 'tt-next__meta' }, [
          fmtMD(nextDate) + '（' + fmtWeekday(nextDate) + '）',
          ' · Day ' + inf.day,
          ' · ' + periodLabel(first.start, first.end) + ' ' + periodTime(first.start, first.end),
          blockRoom(first) ? (' · ' + blockRoom(first)) : ''
        ]));
        if (first.sub) body.appendChild(el('p', { class: 'tt-next__sub', text: first.sub }));
      } else {
        body.appendChild(el('h2', { class: 'tt-next__title', text: label + ' · 尚未加入課堂' }));
        body.appendChild(el('p', { class: 'tt-next__meta', text: fmtMD(nextDate) + '（' + fmtWeekday(nextDate) + '）· Day ' + inf.day }));
        body.appendChild(el('p', { class: 'tt-next__sub', text: '可以影相俾 AI，或者按「＋ 新增」加入第一組課堂。' }));
      }
    }
    main.appendChild(body);
    card.appendChild(main);
    return card;
  }

  function todayCard(today, now, ti) {
    const card = el('section', { class: 'tt-card tt-today', 'aria-label': '今日概況' });
    card.appendChild(el('div', { class: 'tt-card__head' }, [
      el('div', null, [
        el('span', { class: 'tt-kicker', text: 'Today' }),
        el('h3', { class: 'tt-card__title', text: '今日概況' })
      ]),
      el('span', { class: 'tt-card__meta', text: fmtWeekday(today) + ' ' + fmtSlash(today) })
    ]));

    if (ti.holiday || ti.exam) {
      const ev = ti.holiday || ti.exam;
      const kind = ev.kind;
      const body = el('div', { class: 'tt-off' }, [
        el('span', { class: 'tt-kind tt-kind--' + kind, text: KIND_LABEL[kind] || kind }),
        el('b', { class: 'tt-off__title', text: ev.title || KIND_LABEL[kind] }),
        el('p', { class: 'tt-off__meta', text: fmtRangeLong(ev.start, ev.end || ev.start) })
      ]);
      if (ev.note) body.appendChild(el('p', { class: 'tt-off__note', text: ev.note }));
      card.appendChild(body);
      return card;
    }
    if (!ti.school) {
      card.appendChild(el('div', { class: 'tt-off' }, [
        el('b', { class: 'tt-off__title', text: '週末' }),
        el('p', { class: 'tt-off__meta', text: '今日沒有課堂，休息一下。' })
      ]));
      return card;
    }
    const blocks = dayBlocks(today, ti);
    const pm = periodMap();
    let total = countPeriods(blocks);
    let done = 0;
    blocks.forEach(function (b) {
      for (let n = b.start; n <= b.end; n++) {
        const p = pm[n];
        if (p && minutesOf(p.end) <= now.minutes) done++;
      }
    });
    const gaps = dayGaps(blocks);
    const maxGap = gaps.reduce(function (m, g) { return Math.max(m, g.mins); }, 0);
    const pct = total ? Math.round(done / total * 100) : 0;
    const stats = el('div', { class: 'tt-stats' }, [
      el('div', { class: 'tt-stat' }, [
        el('span', { class: 'tt-stat__k', text: '已上完' }),
        el('b', { class: 'tt-stat__v' }, [String(done), el('small', { text: ' / ' + total + ' 節' })])
      ]),
      el('div', { class: 'tt-stat' }, [
        el('span', { class: 'tt-stat__k', text: '今日空檔' }),
        el('b', { class: 'tt-stat__v' }, [String(gaps.length), el('small', { text: ' 段' })])
      ]),
      el('div', { class: 'tt-stat' }, [
        el('span', { class: 'tt-stat__k', text: '最長空檔' }),
        el('b', { class: 'tt-stat__v', text: maxGap ? fmtHM(maxGap) : '—' })
      ])
    ]);
    card.appendChild(stats);
    const bar = el('div', { class: 'tt-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), 'aria-label': '今日已上完節數' });
    bar.appendChild(el('span', { class: 'tt-progress__fill', style: 'width:' + pct + '%' }));
    card.appendChild(bar);
    card.appendChild(el('p', { class: 'tt-today__foot', text: blocks.length ? ('Day ' + ti.day + ' · 今日共 ' + blocks.length + ' 組課堂 (' + total + ' 節)') : ('Day ' + ti.day + ' · 今日未有課堂') }));
    return card;
  }

  function examCard(today) {
    const card = el('section', { class: 'tt-card tt-examcard', 'aria-label': '考試倒數' });
    card.appendChild(el('div', { class: 'tt-card__head' }, [
      el('div', null, [
        el('span', { class: 'tt-kicker', text: 'Countdown' }),
        el('h3', { class: 'tt-card__title', text: '考試倒數' })
      ])
    ]));
    const exams = (state.calendar.events || [])
      .filter(function (e) { return e && e.kind === 'exam' && (e.end || e.start) >= today; })
      .sort(function (a, b) { return a.start.localeCompare(b.start); });
    if (!exams.length) {
      card.appendChild(el('p', { class: 'tt-empty', text: '暫無即將開始嘅考試。' }));
      return card;
    }
    const list = el('ul', { class: 'tt-exams' });
    exams.slice(0, 3).forEach(function (ev) {
      const end = ev.end || ev.start;
      const ongoing = ev.start <= today && today <= end;
      const days = ongoing ? diffDays(today, end) : diffDays(today, ev.start);
      const li = el('li', { class: 'tt-exam' }, [
        el('div', { class: 'tt-exam__info' }, [
          el('span', { class: 'tt-kind tt-kind--exam', text: ongoing ? '進行中' : '考試' }),
          el('b', { class: 'tt-exam__title', text: ev.title || '考試' }),
          el('span', { class: 'tt-exam__range', text: fmtRangeLong(ev.start, end) }),
          ev.note ? el('span', { class: 'tt-exam__note', text: ev.note }) : null
        ]),
        el('div', { class: 'tt-exam__num' }, [
          el('b', { text: ongoing ? String(Math.max(0, days)) : String(Math.max(0, days)) }),
          el('span', { text: ongoing ? '日後完結' : '日後' })
        ])
      ]);
      list.appendChild(li);
    });
    card.appendChild(list);
    return card;
  }

  function dayScheduleCard(today, now) {
    const card = el('section', { class: 'tt-card tt-sched', 'aria-label': '日程' });
    const off = ui.dayView === 'tomorrow' ? 1 : 0;
    const date = addDays(today, off);
    const info = dayInfo(date);

    const seg = el('div', { class: 'tt-seg', role: 'group', 'aria-label': '日程日子' });
    [['today', '今日'], ['tomorrow', '明日']].forEach(function (pair) {
      const b = el('button', {
        type: 'button', class: 'tt-seg__btn' + (ui.dayView === pair[0] ? ' is-active' : ''),
        text: pair[1], 'aria-pressed': ui.dayView === pair[0] ? 'true' : 'false', dataset: { dayview: pair[0] }
      });
      b.addEventListener('click', function () {
        ui.dayView = pair[0];
        renderOverview();
      });
      seg.appendChild(b);
    });

    card.appendChild(el('div', { class: 'tt-card__head' }, [
      el('div', null, [
        el('span', { class: 'tt-kicker', text: 'Schedule' }),
        el('h3', { class: 'tt-card__title', text: '日程 · ' + fmtMD(date) + ' ' + fmtWeekday(date) })
      ]),
      seg
    ]));

    info.evs.forEach(function (ev) {
      card.appendChild(el('div', { class: 'tt-daybanner tt-daybanner--' + ev.kind }, [
        el('span', { class: 'tt-kind tt-kind--' + ev.kind, text: KIND_LABEL[ev.kind] || ev.kind }),
        el('div', { class: 'tt-daybanner__body' }, [
          el('b', { text: ev.title || KIND_LABEL[ev.kind] }),
          el('span', { text: [ev.time || '', (ev.end && ev.end !== ev.start) ? fmtRangeLong(ev.start, ev.end) : '', ev.note || ''].filter(Boolean).join(' · ') })
        ])
      ]));
    });

    const blocks = dayBlocks(date, info);
    if (!blocks.length) {
      card.appendChild(el('p', { class: 'tt-empty', text: info.weekend && !info.evs.length ? '週末，沒有課堂。' : '當日沒有課堂。' }));
      return card;
    }
    const pm = periodMap();
    const list = el('ul', { class: 'tt-srows' });
    blocks.forEach(function (b) {
      const p1 = pm[b.start], p2 = pm[b.end] || p1;
      let status = null;
      let rowCls = 'tt-srow';
      if (date === today && p1 && p2) {
        const endMin = minutesOf(p2.end), startMin = minutesOf(p1.start);
        if (now.minutes >= endMin) { status = '已上完'; rowCls += ' is-done'; }
        else if (now.minutes >= startMin) { status = '進行中'; rowCls += ' is-now'; }
      }
      const left = el('div', { class: 'tt-srow__time' }, [
        el('b', { text: p1 ? p1.start : '' }),
        el('span', { text: p2 ? p2.end : '' }),
        el('small', { text: '第' + b.start + (b.end !== b.start ? '–' + b.end : '') + '節' })
      ]);
      const bar = el('span', { class: 'tt-srow__bar', 'aria-hidden': 'true', style: 'background:' + (b.color ? b.color.c : 'var(--coral)') });
      const main = el('div', { class: 'tt-srow__main' }, [
        el('b', { class: 'tt-srow__title', text: b.title }),
        el('span', { class: 'tt-srow__sub', text: b.sub || '' })
      ]);
      const right = el('div', { class: 'tt-srow__right' }, [
        b.source === 'override' ? el('span', { class: 'tt-chip tt-chip--coral', text: '調課' }) : null,
        status ? el('span', { class: 'tt-chip' + (status === '進行中' ? ' tt-chip--olive' : ''), text: status }) : null
      ]);
      const li = el('li', { class: rowCls }, [left, bar, main, right]);
      li.addEventListener('click', function () { openBlockDetail(b, date); });
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBlockDetail(b, date); } });
      list.appendChild(li);
    });
    card.appendChild(list);
    return card;
  }

  function calendarCard(today) {
    const card = el('section', { class: 'tt-card tt-calcard', 'aria-label': '近期校曆' });
    card.appendChild(el('div', { class: 'tt-card__head' }, [
      el('div', null, [
        el('span', { class: 'tt-kicker', text: 'School Calendar' }),
        el('h3', { class: 'tt-card__title', text: '近期校曆' })
      ])
    ]));
    const events = (state.calendar.events || [])
      .filter(function (e) { return e && (e.end || e.start) >= today; })
      .sort(function (a, b) { return a.start.localeCompare(b.start) || String(a.title).localeCompare(String(b.title)); });
    if (!events.length) {
      card.appendChild(el('p', { class: 'tt-empty', text: '暫時未有校曆事項。按「＋ 新增」可以加入考試／假期／活動。' }));
      return card;
    }
    const list = el('ul', { class: 'tt-uplist' });
    const upLimit = 14;
    events.slice(0, upLimit).forEach(function (ev) {
      const end = ev.end || ev.start;
      const ongoing = ev.start <= today && today <= end;
      const li = el('li', { class: 'tt-up' }, [
        el('div', { class: 'tt-up__date' }, [
          el('b', { text: fmtRangeShort(ev.start, end) }),
          el('span', { text: ongoing ? '今日' : (diffDays(today, ev.start) === 0 ? '今日' : diffDays(today, ev.start) + ' 日後') })
        ]),
        el('div', { class: 'tt-up__body' }, [
          el('div', { class: 'tt-up__top' }, [
            el('span', { class: 'tt-kind tt-kind--' + (ev.kind || 'event'), text: KIND_LABEL[ev.kind] || '活動' }),
            el('b', { class: 'tt-up__title', text: ev.title || KIND_LABEL[ev.kind] })
          ]),
          (ev.time || ev.note) ? el('span', { class: 'tt-up__sub', text: [ev.time || '', ev.note || ''].filter(Boolean).join(' · ') }) : null
        ])
      ]);
      li.addEventListener('click', function () { openEventModal(ev); });
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      li.title = '點擊編輯';
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEventModal(ev); } });
      list.appendChild(li);
    });
    card.appendChild(list);
    if (events.length > upLimit) {
      card.appendChild(el('p', { class: 'tt-empty', text: '仲有 ' + (events.length - upLimit) + ' 項未顯示。' }));
    }
    return card;
  }

  /* ── 課表（手機版）：每日 agenda 卡（≤720px 用 CSS 顯示，取代要左右滑嘅週視圖 grid）── */
  function weekListEl(days, today) {
    const wrap = el('div', { class: 'tt-wklist', 'aria-label': '每日課表' });

    days.forEach(function (d) {
      const info = d.info;
      const isToday = d.date === today;
      const isOff = !info.school;
      const tag = info.holiday ? '假期' : (info.exam ? '考試' : (info.weekend ? '週末' : (info.beforeTerm ? '學期前' : ('Day ' + info.day))));
      const tagCls = info.holiday ? ' is-holiday' : (info.exam ? ' is-exam' : ((info.weekend || info.beforeTerm) ? ' is-weekend' : ''));
      const cls = ['tt-day'];
      if (isToday) cls.push('is-today');
      if (isOff) cls.push('is-off');

      const head = el('header', { class: 'tt-day__head' }, [
        el('div', { class: 'tt-day__when' }, [
          el('span', { class: 'tt-day__wd', text: fmtWeekday(d.date) }),
          el('b', { class: 'tt-day__date', text: fmtSlash(d.date) })
        ]),
        el('span', { class: 'tt-ghead__tag' + tagCls, text: tag }),
        isToday ? el('span', { class: 'tt-day__today', text: '今日' }) : null
      ]);

      if (!isOff) {
        const totalP = countPeriods(d.blocks);
        head.appendChild(el('span', {
          class: 'tt-day__count',
          text: d.blocks.length ? (d.blocks.length + ' 組 · ' + totalP + ' 節') : '未有課堂'
        }));
        const add = el('button', {
          type: 'button', class: 'tt-day__add',
          'aria-label': '在 ' + fmtWeekday(d.date) + '（Day ' + info.day + '）新增課堂', text: '＋'
        });
        add.addEventListener('click', function () {
          /* 預設填入嗰日第一個未用嘅節次（冇就由第 1 節開始） */
          const used = {};
          d.blocks.forEach(function (b) { for (let n = b.start; n <= b.end; n++) used[n] = true; });
          const all = allPeriodNumbers();
          const free = all.find(function (n) { return !used[n]; }) || all[0] || 1;
          openCourseModal(null, { day: info.day, start: free, end: free });
        });
        head.appendChild(add);
      }

      const sec = el('section', {
        class: cls.join(' '),
        'aria-label': fmtWeekday(d.date) + ' ' + fmtSlash(d.date) + ' ' + tag
      }, [head]);

      if (isOff) {
        const evs = info.evs.filter(function (e) { return e.kind === 'holiday' || e.kind === 'exam' || e.kind === 'event'; });
        if (evs.length) {
          evs.forEach(function (ev) {
            sec.appendChild(el('div', { class: 'tt-day__ev' }, [
              el('span', { class: 'tt-kind tt-kind--' + ev.kind, text: KIND_LABEL[ev.kind] || ev.kind }),
              el('b', { text: ev.title || KIND_LABEL[ev.kind] }),
              ev.note ? el('span', { text: ev.note }) : null
            ]));
          });
        } else {
          sec.appendChild(el('p', {
            class: 'tt-day__off',
            text: info.weekend ? '週末，沒有課堂。' : (info.beforeTerm ? '學期前，未有課堂。' : '當日沒有課堂。')
          }));
        }
        wrap.appendChild(sec);
        return;
      }

      if (!d.blocks.length) {
        sec.appendChild(el('p', { class: 'tt-day__off', text: '當日未有課堂，按右上角「＋」可以加入。' }));
        wrap.appendChild(sec);
        return;
      }

      const ul = el('ul', { class: 'tt-dlist' });
      d.blocks.forEach(function (b) {
        const color = b.color || { c: '#C24E32', bg: '#F7E3DA' };
        const t = periodTime(b.start, b.end).split('–');
        const li = el('li', {
          class: 'tt-drow', role: 'button', tabindex: '0',
          style: '--c:' + color.c + ';--cbg:' + color.bg + ';'
        }, [
          el('span', { class: 'tt-drow__time' }, [
            el('b', { text: t[0] || '' }),
            el('span', { text: t[1] || '' })
          ]),
          el('span', { class: 'tt-drow__bar', 'aria-hidden': 'true' }),
          el('span', { class: 'tt-drow__body' }, [
            el('b', { class: 'tt-drow__title', text: b.title }),
            b.sub ? el('span', { class: 'tt-drow__sub', text: b.sub }) : null
          ]),
          el('span', { class: 'tt-drow__per' }, [
            b.source === 'override' ? el('span', { class: 'tt-chip tt-chip--coral', text: '調課' }) : null,
            el('span', { text: periodLabel(b.start, b.end) })
          ])
        ]);
        li.setAttribute('aria-label', fmtWeekday(d.date) + ' ' + b.title + ' ' + periodLabel(b.start, b.end));
        li.addEventListener('click', function () { openBlockDetail(b, d.date); });
        li.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBlockDetail(b, d.date); }
        });
        ul.appendChild(li);
      });
      sec.appendChild(ul);
      wrap.appendChild(sec);
    });

    return wrap;
  }

  /* ── 課表（週視圖）─────────────────────────────────────────────────── */
  function renderWeek() {
    const panel = $('tt-panel-week');
    if (!panel || !state) return;
    panel.innerHTML = '';
    if (!ui.weekStart) ui.weekStart = mondayOf(hkNow().date);
    const monday = mondayOf(ui.weekStart);
    ui.weekStart = monday;
    const today = hkNow().date;
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      days.push({ date: d, info: dayInfo(d), blocks: [] });
    }
    days.forEach(function (d) { d.blocks = dayBlocks(d.date, d.info); });

    /* 工具列 */
    const toolbar = el('div', { class: 'tt-weekbar' });
    const nav = el('div', { class: 'tt-weeknav' }, [
      el('button', { type: 'button', class: 'tt-navbtn', id: 'tt-week-prev', 'aria-label': '上一週', text: '‹' }),
      el('button', { type: 'button', class: 'tt-navbtn tt-navbtn--today', id: 'tt-week-now', text: '本週' }),
      el('button', { type: 'button', class: 'tt-navbtn', id: 'tt-week-next', 'aria-label': '下一週', text: '›' })
    ]);
    const range = monday === days[6].date ? fmtMD(monday) : (fmtMD(monday) + ' – ' + fmtMD(days[6].date));
    const title = el('div', { class: 'tt-weekbar__title' }, [
      el('span', { class: 'tt-kicker', text: 'Week' }),
      el('h3', { text: range }),
      el('span', { class: 'tt-weekbar__meta', text: weekLabel(monday) + ' · ' + days[0].date.slice(0, 4) })
    ]);
    const legend = el('div', { class: 'tt-weekbar__legend' }, [
      el('span', { class: 'tt-legend tt-legend--course', text: 'Day 循環課堂' }),
      el('span', { class: 'tt-legend tt-legend--override', text: '單日調課' }),
      el('span', { class: 'tt-legend tt-legend--off', text: '假期／考試' })
    ]);
    toolbar.appendChild(title);
    toolbar.appendChild(legend);
    toolbar.appendChild(nav);
    panel.appendChild(toolbar);

    const scroller = el('div', { class: 'tt-gridscroll', tabindex: '0', role: 'region', 'aria-label': '課表，可左右滑動' });
    const grid = el('div', { class: 'tt-grid' });
    const layout = state.settings.layout || [];
    const headH = 62, breakH = 24, periodH = 86;
    const rowTops = [];
    let rowPx = headH;
    const rowTpl = [headH + 'px'];
    layout.forEach(function (row) {
      rowTops.push({ top: rowPx, h: row.type === 'period' ? periodH : breakH });
      rowPx += row.type === 'period' ? periodH : breakH;
      rowTpl.push((row.type === 'period' ? periodH : breakH) + 'px');
    });
    grid.style.gridTemplateRows = rowTpl.join(' ');

    /* 表頭 */
    grid.appendChild(el('div', { class: 'tt-ghead tt-ghead--corner', style: 'grid-row:1;grid-column:1' }, [
      el('span', { class: 'tt-ghead__corner-k', text: '節' }),
      el('span', { class: 'tt-ghead__corner-s', text: '時間' })
    ]));
    days.forEach(function (d, i) {
      const info = d.info;
      const isToday = d.date === today;
      const classes = ['tt-ghead'];
      if (isToday) classes.push('is-today');
      if (info.holiday || info.exam) classes.push('is-off');
      const tag = info.holiday ? '假期' : (info.exam ? '考試' : (info.weekend ? '週末' : (info.beforeTerm ? '學期前' : ('Day ' + info.day))));
      const tagCls = info.holiday ? ' is-holiday' : (info.exam ? ' is-exam' : ((info.weekend || info.beforeTerm) ? ' is-weekend' : ''));
      const extraEv = info.evs.find(function (e) { return e.kind === 'event'; });
      const cell = el('div', { class: classes.join(' '), style: 'grid-row:1;grid-column:' + (i + 2) }, [
        el('span', { class: 'tt-ghead__wd', text: fmtWeekday(d.date) }),
        el('div', { class: 'tt-ghead__line' }, [
          el('b', { class: 'tt-ghead__date', text: fmtSlash(d.date) }),
          el('span', { class: 'tt-ghead__tag' + tagCls, text: tag })
        ]),
        (extraEv && !info.holiday && !info.exam) ? el('span', { class: 'tt-ghead__ev', text: extraEv.title, title: extraEv.title }) : null,
        isToday ? el('span', { class: 'tt-ghead__todaydot', 'aria-label': '今日' }) : null
      ]);
      grid.appendChild(cell);
    });

    /* 行：時間欄、小息、空格 */
    layout.forEach(function (row, ri) {
      const r = ri + 2;
      if (row.type === 'break') {
        grid.appendChild(el('div', { class: 'tt-gtime tt-gtime--break', style: 'grid-row:' + r + ';grid-column:1' }, [
          el('span', { text: row.label })
        ]));
        grid.appendChild(el('div', { class: 'tt-gbreak', style: 'grid-row:' + r + ';grid-column:2 / -1' }, [
          el('span', { text: row.label + ' · ' + row.start + '–' + row.end })
        ]));
        return;
      }
      grid.appendChild(el('div', { class: 'tt-gtime', style: 'grid-row:' + r + ';grid-column:1' }, [
        el('b', { text: String(row.n) }),
        el('span', { text: periodTime(row.n, row.n).split('–')[0] || '' })
      ]));
      days.forEach(function (d, di) {
        const info = d.info;
        const cellCls = ['tt-gcell'];
        if (d.date === today) cellCls.push('is-today');
        if (info.holiday) cellCls.push('is-holiday');
        if (info.exam) cellCls.push('is-exam');
        if (!info.school) cellCls.push('is-off');
        const cell = el('div', {
          class: cellCls.join(' '),
          style: 'grid-row:' + r + ';grid-column:' + (di + 2),
          dataset: { date: d.date, period: String(row.n) },
          title: info.school ? ('Day ' + info.day + ' · 第 ' + row.n + ' 節（點擊新增課堂）') : (info.holiday ? info.holiday.title : (info.exam ? info.exam.title : (info.beforeTerm ? '學期前' : '週末')))
        });
        cell.addEventListener('click', function () {
          if (!info.school) {
            toast(info.holiday ? info.holiday.title : (info.exam ? info.exam.title : (info.beforeTerm ? '學期前未有課堂' : '週末冇課堂')));
            return;
          }
          openCourseModal(null, { day: info.day, start: row.n, end: row.n });
        });
        grid.appendChild(cell);
      });
    });

    /* 課程卡：疊喺格仔上面 */
    days.forEach(function (d, di) {
      d.blocks.forEach(function (b) {
        const startIdx = layout.findIndex(function (row) { return row.type === 'period' && row.n === b.start; });
        if (startIdx < 0) return;
        let endIdx = layout.findIndex(function (row) { return row.type === 'period' && row.n === b.end; });
        if (endIdx < startIdx) endIdx = startIdx;
        const rStart = startIdx + 2;
        const rEnd = endIdx + 2;
        const col = di + 2;
        const color = b.color || { c: '#C24E32', bg: '#F7E3DA' };
        const card = el('button', {
          type: 'button',
          class: 'tt-course' + (b.source === 'override' ? ' tt-course--override' : ''),
          style: 'grid-row:' + rStart + ' / ' + (rEnd + 1) + ';grid-column:' + col + ';--c:' + color.c + ';--cbg:' + color.bg + ';',
          dataset: { block: b.id, date: d.date }
        }, [
          el('span', { class: 'tt-course__title', text: b.title }),
          b.sub ? el('span', { class: 'tt-course__sub', text: b.sub }) : null,
          b.source === 'override' ? el('span', { class: 'tt-course__flag', text: '調' }) : null
        ]);
        card.setAttribute('aria-label', d.date + ' ' + b.title + ' 第 ' + b.start + (b.end !== b.start ? '–' + b.end : '') + ' 節');
        card.addEventListener('click', function (ev) { ev.stopPropagation(); openBlockDetail(b, d.date); });
        grid.appendChild(card);
      });
    });

    scroller.appendChild(grid);
    panel.appendChild(scroller);
    panel.appendChild(weekListEl(days, today));   /* 手機版：每日 agenda（CSS ≤720px 才顯示） */
    panel.appendChild(el('div', { class: 'tt-gridfoot' }, [
      el('p', { class: 'tt-gridhint' }, [
        el('span', { class: 'tt-hint-desk', text: '點課堂睇詳情／刪除；點空白格可以喺嗰一節新增課堂。' }),
        el('span', { class: 'tt-hint-mob', text: '點課堂睇詳情／刪除；按每日右上角「＋」可以新增課堂。' })
      ]),
      el('a', { class: 'tt-oldlink', href: 'images/timetable.webp', target: '_blank', rel: 'noopener noreferrer', text: '舊時間表原圖（S6-6C）↗' })
    ]));

    $('tt-week-prev').addEventListener('click', function () { ui.weekStart = addDays(monday, -7); renderWeek(); });
    $('tt-week-next').addEventListener('click', function () { ui.weekStart = addDays(monday, 7); renderWeek(); });
    $('tt-week-now').addEventListener('click', function () { ui.weekStart = mondayOf(hkNow().date); renderWeek(); });
  }

  /* ── 彈窗基本 ───────────────────────────────────────────────────────── */
  let lastFocus = null;
  function openModal(title, bodyEl) {
    const m = $('tt-modal');
    if (!m) return;
    lastFocus = document.activeElement;
    $('tt-modal-title').textContent = title || '';
    const body = $('tt-modal-body');
    body.innerHTML = '';
    if (bodyEl) body.appendChild(bodyEl);
    m.hidden = false;
    document.body.classList.add('tt-modal-open');
    const box = m.querySelector('.tt-modal__box');
    setTimeout(function () { try { box.focus(); } catch (e) { /* 忽略 */ } }, 30);
  }
  function closeModal() {
    const m = $('tt-modal');
    if (!m || m.hidden) return;
    m.hidden = true;
    document.body.classList.remove('tt-modal-open');
    const body = $('tt-modal-body');
    if (body) body.innerHTML = '';
    if (ui.uploadPreviewUrl) {
      try { URL.revokeObjectURL(ui.uploadPreviewUrl); } catch (e) { /* 忽略 */ }
      ui.uploadPreviewUrl = '';
    }
    ui.uploadFile = null;
    if (lastFocus && typeof lastFocus.focus === 'function') { try { lastFocus.focus(); } catch (e) { /* 忽略 */ } }
    lastFocus = null;
  }

  function toast(msg) {
    const t = $('tt-toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2800);
  }

  function field(labelText, control, hint) {
    return el('label', { class: 'tt-field' }, [
      el('span', { class: 'tt-field__label', text: labelText }),
      control,
      hint ? el('span', { class: 'tt-field__hint', text: hint }) : null
    ]);
  }
  function inputEl(attrs) {
    const a = Object.assign({ class: 'tt-input', type: 'text' }, attrs || {});
    return el('input', a);
  }
  function selectEl(options, value, attrs) {
    const s = el('select', Object.assign({ class: 'tt-select' }, attrs || {}));
    options.forEach(function (o) {
      const op = el('option', { value: String(o.value), text: o.label });
      if (String(o.value) === String(value)) op.selected = true;
      s.appendChild(op);
    });
    return s;
  }
  function modalActions(buttons) {
    const row = el('div', { class: 'tt-modal__actions' });
    buttons.forEach(function (b) {
      if (!b) return;
      /* 已經整好嘅 DOM 按鈕（例如 twoStepDelete）直接放入； descriptor 先砌新按鈕 */
      if (b.nodeType === 1) { row.appendChild(b); return; }
      const attrs = { type: b.type || 'button', class: b.class || 'tt-btn', text: b.text };
      if (b.id) attrs.id = b.id;
      const btn = el('button', attrs);
      if (b.onClick) btn.addEventListener('click', b.onClick);
      row.appendChild(btn);
    });
    return row;
  }
  function twoStepDelete(btn, label, onConfirm) {
    let armed = false;
    let timer = null;
    btn.addEventListener('click', function () {
      if (!armed) {
        armed = true;
        const old = btn.textContent;
        btn.textContent = '再按一次確認刪除';
        btn.classList.add('is-danger');
        clearTimeout(timer);
        timer = setTimeout(function () { armed = false; btn.textContent = old; btn.classList.remove('is-danger'); }, 3500);
        return;
      }
      clearTimeout(timer);
      btn.disabled = true;
      onConfirm();
    });
  }

  /* ── 新增選單 ───────────────────────────────────────────────────────── */
  function openAddSheet() {
    const wrap = el('div', { class: 'tt-sheet' });
    wrap.appendChild(el('p', { class: 'tt-modal__lead', text: '想加咩？全部改動只會寫入你登入緊嘅時間表。' }));
    const choices = [
      { id: 'tt-add-event', icon: '📅', title: '單次日程', desc: '考試、活動、假期、調課通知；可設開始／結束日期同時間。', onClick: function () { openEventModal(null, hkNow().date); } },
      { id: 'tt-add-course', icon: '📚', title: 'Day 循環課堂', desc: '每 6 個上課日重複一次嘅固定課堂（科目、房間、節次）。', onClick: function () { openCourseModal(null, { day: Math.max(1, dayInfo(hkNow().date).day || 1), start: 1, end: 1 }); } },
      { id: 'tt-add-override', icon: '🔁', title: '調課／取消', desc: '只改指定一日嘅某幾節：取消、改為另一科，或者加一堂。', onClick: function () { openOverrideModal(); } }
    ];
    choices.forEach(function (c) {
      const b = el('button', { type: 'button', class: 'tt-choice', id: c.id }, [
        el('span', { class: 'tt-choice__icon', text: c.icon, 'aria-hidden': 'true' }),
        el('span', { class: 'tt-choice__body' }, [
          el('b', { text: c.title }),
          el('span', { text: c.desc })
        ]),
        el('span', { class: 'tt-choice__go', text: '→', 'aria-hidden': 'true' })
      ]);
      b.addEventListener('click', function () { c.onClick(); });
      wrap.appendChild(b);
    });
    openModal('新增', wrap);
  }

  /* ── 單次日程／校曆事件 modal ───────────────────────────────────────── */
  function openEventModal(existing, prefillDate) {
    const isEdit = !!(existing && existing.id);
    const ev = isEdit ? existing : null;
    const today = hkNow().date;
    const start0 = ev ? ev.start : (prefillDate || today);
    const titleInput = inputEl({ id: 'tt-ev-title', placeholder: '例如：英文科測驗、中六升學講座', value: ev ? (ev.title || '') : '', maxlength: '80' });
    const kindSelect = selectEl([
      { value: 'event', label: '活動' }, { value: 'holiday', label: '假期（暫停 Day 循環）' }, { value: 'exam', label: '考試（暫停 Day 循環）' }
    ], ev ? (ev.kind || 'event') : 'event', { id: 'tt-ev-kind' });
    const startInput = inputEl({ id: 'tt-ev-start', type: 'date', value: start0 });
    const endInput = inputEl({ id: 'tt-ev-end', type: 'date', value: ev ? (ev.end || ev.start) : start0 });
    const timeInput = inputEl({ id: 'tt-ev-time', placeholder: '可選，例如 14:25–15:45', value: ev ? (ev.time || '') : '', maxlength: '40' });
    const noteInput = inputEl({ id: 'tt-ev-note', placeholder: '可選備註', value: ev ? (ev.note || '') : '', maxlength: '200' });
    const err = el('p', { class: 'tt-formerr', id: 'tt-ev-err', role: 'alert', hidden: 'hidden' });

    const form = el('div', { class: 'tt-form' }, [
      field('標題', titleInput),
      field('類型', kindSelect, '假期同考試會將嗰日當作唔使上堂，Day 循環會暫停。'),
      el('div', { class: 'tt-form__row' }, [field('開始日期', startInput), field('結束日期', endInput)]),
      field('時間（可選）', timeInput),
      field('備註（可選）', noteInput),
      err
    ]);

    const actions = [];
    if (isEdit) {
      const del = el('button', { type: 'button', class: 'tt-btn tt-btn--danger', id: 'tt-ev-delete', text: '刪除此日程' });
      twoStepDelete(del, '刪除', function () {
        state.calendar.events = (state.calendar.events || []).filter(function (e) { return e.id !== ev.id; });
        saveAndRefresh('已刪除日程', true);
      });
      actions.push(del);
    }
    actions.push(el('button', { type: 'button', class: 'tt-btn', text: '取消', onClick: closeModal }));
    const saveBtn = el('button', { type: 'button', class: 'btn-ink', id: 'tt-ev-save', text: isEdit ? '儲存更改' : '加入時間表' });
    actions.push(saveBtn);
    form.appendChild(modalActions(actions));

    saveBtn.addEventListener('click', function () {
      const title = titleInput.value.trim();
      const kind = kindSelect.value;
      const start = startInput.value, end = endInput.value || startInput.value;
      const time = timeInput.value.trim(), note = noteInput.value.trim();
      if (!title) { showFormErr(err, '請填寫標題。'); titleInput.focus(); return; }
      if (!isYmd(start) || !isYmd(end)) { showFormErr(err, '日期格式唔啱，請用日期選擇器。'); return; }
      if (end < start) { showFormErr(err, '結束日期唔可以早過開始日期。'); return; }
      if (isEdit) {
        const target = (state.calendar.events || []).find(function (e) { return e.id === ev.id; });
        if (target) {
          target.title = title; target.kind = kind; target.start = start; target.end = end;
          target.time = time; target.note = note;
        }
      } else {
        state.calendar.events.push({ id: uid('ev-'), title: title, kind: kind, start: start, end: end, time: time, note: note });
      }
      saveAndRefresh(isEdit ? '已更新日程' : '已加入日程', true);
    });

    openModal(isEdit ? '編輯日程' : '新增單次日程', form);
  }
  function showFormErr(node, msg) {
    if (!node) return;
    node.textContent = msg || '';
    node.hidden = !msg;
  }

  /* ── Day 循環課堂 modal ─────────────────────────────────────────────── */
  function openCourseModal(course, prefill) {
    const isEdit = !!(course && course.id);
    const single = isEdit && course.entries && course.entries.length === 1 ? course.entries[0] : null;
    const dayOptions = [];
    for (let d = 1; d <= (state.settings.cycleDays || 6); d++) dayOptions.push({ value: d, label: 'Day ' + d });
    const pOptions = allPeriodNumbers().map(function (n) { return { value: n, label: '第 ' + n + ' 節' }; });

    const titleInput = inputEl({ id: 'tt-c-title', placeholder: '例如：CHIN、MACO、數學測驗', value: single ? single.subject : '', maxlength: '40' });
    const roomInput = inputEl({ id: 'tt-c-room', placeholder: '可選，例如 RM401', value: single ? (single.room || '') : '', maxlength: '30' });
    const daySelect = selectEl(dayOptions, course ? course.day : (prefill && prefill.day) || 1, { id: 'tt-c-day' });
    const startSelect = selectEl(pOptions, course ? course.start : (prefill && prefill.start) || 1, { id: 'tt-c-start' });
    const endSelect = selectEl(pOptions, course ? course.end : (prefill && prefill.end) || (prefill && prefill.start) || 1, { id: 'tt-c-end' });
    const noteInput = inputEl({ id: 'tt-c-note', placeholder: '可選備註', value: course ? (course.note || '') : '', maxlength: '200' });
    const err = el('p', { class: 'tt-formerr', id: 'tt-c-err', role: 'alert', hidden: 'hidden' });

    const form = el('div', { class: 'tt-form' }, [
      el('div', { class: 'tt-form__row' }, [field('科目／標題', titleInput), field('Day', daySelect)]),
      el('div', { class: 'tt-form__row' }, [field('由第 N 節', startSelect), field('至第 M 節', endSelect)]),
      field('房間（可選）', roomInput),
      field('備註（可選）', noteInput),
      err
    ]);

    const actions = [];
    if (isEdit) {
      const del = el('button', { type: 'button', class: 'tt-btn tt-btn--danger', id: 'tt-c-delete', text: '刪除此課堂' });
      twoStepDelete(del, '刪除', function () {
        state.courses = (state.courses || []).filter(function (c) { return c.id !== course.id; });
        saveAndRefresh('已刪除課堂', true);
      });
      actions.push(del);
    }
    actions.push(el('button', { type: 'button', class: 'tt-btn', text: '取消', onClick: closeModal }));
    const saveBtn = el('button', { type: 'button', class: 'btn-ink', id: 'tt-c-save', text: isEdit ? '儲存更改' : '加入課堂' });
    actions.push(saveBtn);
    form.appendChild(modalActions(actions));

    saveBtn.addEventListener('click', function () {
      const title = titleInput.value.trim();
      const start = Number(startSelect.value), end = Number(endSelect.value), day = Number(daySelect.value);
      if (!title) { showFormErr(err, '請填寫科目／標題。'); titleInput.focus(); return; }
      if (end < start) { showFormErr(err, '結束節次唔可以早過開始節次。'); return; }
      const entries = [{ subject: title, room: roomInput.value.trim() }];
      if (isEdit) {
        const target = (state.courses || []).find(function (c) { return c.id === course.id; });
        if (target) {
          target.day = day; target.start = start; target.end = end;
          target.entries = entries; target.note = noteInput.value.trim();
        }
      } else {
        state.courses.push({
          id: uid('c-'), day: day, start: start, end: end,
          entries: entries, note: noteInput.value.trim()
        });
      }
      saveAndRefresh(isEdit ? '已更新課堂' : '已加入課堂', true);
    });

    openModal(isEdit ? '編輯課堂' : '新增 Day 循環課堂', form);
  }

  /* ── 調課／取消 modal ───────────────────────────────────────────────── */
  function openOverrideModal() {
    const pOptions = allPeriodNumbers().map(function (n) { return { value: n, label: '第 ' + n + ' 節' }; });
    const dateInput = inputEl({ id: 'tt-o-date', type: 'date', value: hkNow().date });
    const actionSelect = selectEl([
      { value: 'replace', label: '改為其他課堂' },
      { value: 'cancel', label: '取消課堂' },
      { value: 'add', label: '加一堂' }
    ], 'replace', { id: 'tt-o-action' });
    const startSelect = selectEl(pOptions, 1, { id: 'tt-o-start' });
    const endSelect = selectEl(pOptions, 1, { id: 'tt-o-end' });
    const titleInput = inputEl({ id: 'tt-o-title', placeholder: '例如：英文科口試測驗、自修', maxlength: '60' });
    const roomInput = inputEl({ id: 'tt-o-room', placeholder: '可選，例如 RM401', maxlength: '30' });
    const noteInput = inputEl({ id: 'tt-o-note', placeholder: '可選備註', maxlength: '200' });
    const err = el('p', { class: 'tt-formerr', id: 'tt-o-err', role: 'alert', hidden: 'hidden' });
    const titleWrap = el('div', null, field('新課堂標題', titleInput));
    const roomWrap = el('div', null, field('房間（可選）', roomInput));

    function syncAction() {
      const hide = actionSelect.value === 'cancel';
      titleWrap.hidden = hide;
      roomWrap.hidden = hide;
    }
    actionSelect.addEventListener('change', syncAction);

    const form = el('div', { class: 'tt-form' }, [
      el('div', { class: 'tt-form__row' }, [field('日期', dateInput), field('動作', actionSelect)]),
      el('div', { class: 'tt-form__row' }, [field('由第 N 節', startSelect), field('至第 M 節', endSelect)]),
      titleWrap, roomWrap,
      field('備註（可選）', noteInput),
      el('p', { class: 'tt-field__hint', text: '只會影響指定嗰一日嘅嗰幾節；原本課堂（Day 循環）唔會被刪。' }),
      err
    ]);
    const saveBtn = el('button', { type: 'button', class: 'btn-ink', id: 'tt-o-save', text: '套用調課' });
    form.appendChild(modalActions([
      el('button', { type: 'button', class: 'tt-btn', text: '取消', onClick: closeModal }),
      saveBtn
    ]));
    syncAction();

    saveBtn.addEventListener('click', function () {
      const date = dateInput.value, action = actionSelect.value;
      const start = Number(startSelect.value), end = Number(endSelect.value);
      if (!isYmd(date)) { showFormErr(err, '請揀日期。'); return; }
      if (end < start) { showFormErr(err, '結束節次唔可以早過開始節次。'); return; }
      if (action !== 'cancel' && !titleInput.value.trim()) { showFormErr(err, '請填寫新課堂標題。'); titleInput.focus(); return; }
      state.overrides.push({
        id: uid('ov-'), date: date, action: action, start: start, end: end,
        title: action === 'cancel' ? '' : titleInput.value.trim(),
        room: action === 'cancel' ? '' : roomInput.value.trim(),
        note: noteInput.value.trim()
      });
      saveAndRefresh('已套用調課', true);
    });

    openModal('調課／取消', form);
  }

  /* ── 課堂詳情 modal ─────────────────────────────────────────────────── */
  function openBlockDetail(block, date) {
    const info = dayInfo(date);
    const wrap = el('div', { class: 'tt-detail' });
    wrap.appendChild(el('div', { class: 'tt-detail__bar', style: 'background:' + (block.color ? block.color.c : 'var(--coral)') }));
    const metaBits = [
      fmtMD(date) + '（' + fmtWeekday(date) + '）',
      block.source === 'override' ? '單日調課' : ('Day ' + info.day),
      periodLabel(block.start, block.end) + ' ' + periodTime(block.start, block.end)
    ];
    wrap.appendChild(el('p', { class: 'tt-detail__meta', text: metaBits.join(' · ') }));
    wrap.appendChild(el('h3', { class: 'tt-detail__title', text: block.title }));
    if (block.sub) wrap.appendChild(el('p', { class: 'tt-detail__sub', text: block.sub }));
    if (block.entries && block.entries.length > 1) {
      const ul = el('ul', { class: 'tt-detail__entries' });
      block.entries.forEach(function (en) {
        ul.appendChild(el('li', null, [
          el('b', { text: en.subject || '' }),
          el('span', { text: en.room || '' })
        ]));
      });
      wrap.appendChild(el('p', { class: 'tt-detail__hint', text: '呢組由舊時間表整理而成（分組／選修），所以同一格有多個科目；可以刪除整組，或者用「調課」覆蓋某一日。' }));
      wrap.appendChild(ul);
    }
    if (block.note) wrap.appendChild(el('p', { class: 'tt-detail__note', text: '備註：' + block.note }));

    const actions = [];
    if (block.source === 'override') {
      const del = el('button', { type: 'button', class: 'tt-btn tt-btn--danger', id: 'tt-b-delete', text: '刪除調課（還原原本課堂）' });
      twoStepDelete(del, '刪除', function () {
        state.overrides = (state.overrides || []).filter(function (o) { return o.id !== block.overrideId; });
        saveAndRefresh('已刪除調課，還原原本課堂', true);
      });
      actions.push(del);
    } else {
      const course = (state.courses || []).find(function (c) { return c.id === block.courseId; });
      if (course && course.entries && course.entries.length === 1) {
        actions.push(el('button', { type: 'button', class: 'tt-btn', id: 'tt-b-edit', text: '編輯課堂', onClick: function () { openCourseModal(course); } }));
      }
      const del = el('button', { type: 'button', class: 'tt-btn tt-btn--danger', id: 'tt-b-delete', text: '刪除課堂' });
      twoStepDelete(del, '刪除', function () {
        state.courses = (state.courses || []).filter(function (c) { return c.id !== block.courseId; });
        saveAndRefresh('已刪除課堂', true);
      });
      actions.push(del);
    }
    actions.push(el('button', { type: 'button', class: 'tt-btn', text: '關閉', onClick: closeModal }));
    wrap.appendChild(modalActions(actions));
    openModal('課堂詳情', wrap);
  }

  function saveAndRefresh(msg, close) {
    if (state) state.updatedAt = new Date().toISOString();
    if (close) closeModal();
    renderAll();
    saveState().then(function (r) {
      if (r && r.ok) toast(msg || '已儲存');
      else if (r && !r.ok) toast('儲存失敗：' + (r.error || '未知錯誤'));
    });
  }

  /* ── 影相改日程：上載 modal ─────────────────────────────────────────── */
  function openUploadModal() {
    ui.uploadFile = null;
    if (ui.uploadPreviewUrl) { try { URL.revokeObjectURL(ui.uploadPreviewUrl); } catch (e) { /* 忽略 */ } ui.uploadPreviewUrl = ''; }

    const fileInput = el('input', { type: 'file', id: 'tt-file', accept: 'image/*', hidden: 'hidden' });
    const preview = el('div', { class: 'tt-upfile__preview', id: 'tt-upload-preview', hidden: 'hidden' });
    const drop = el('div', { class: 'tt-drop', id: 'tt-drop', role: 'button', tabindex: '0' }, [
      el('span', { class: 'tt-drop__icon', text: '📷', 'aria-hidden': 'true' }),
      el('b', { text: '影相／揀一張相' }),
      el('span', { class: 'tt-drop__hint', text: '點呢度揀相，或者將相片拖落嚟。支援 JPG／PNG／HEIC 等相片。' })
    ]);
    const noteInput = el('textarea', { class: 'tt-textarea', id: 'tt-upload-note', rows: '3', maxlength: '200', placeholder: '可選：補充一句（例如「呢張係 1 月調課通告」）' });
    const noteCount = el('span', { class: 'tt-count', id: 'tt-upload-count', text: '0 / 200' });
    noteInput.addEventListener('input', function () { noteCount.textContent = noteInput.value.length + ' / 200'; });

    const status = el('p', { class: 'tt-uploadstatus', id: 'tt-upload-status', role: 'status', hidden: 'hidden' });
    const err = el('p', { class: 'tt-formerr', id: 'tt-upload-err', role: 'alert', hidden: 'hidden' });

    function setStatus(text, kind) {
      status.textContent = text || '';
      status.hidden = !text;
      status.className = 'tt-uploadstatus' + (kind ? ' is-' + kind : '');
    }
    function showErr(msg) { err.textContent = msg || ''; err.hidden = !msg; }
    function setFile(file) {
      showErr('');
      if (!file) return;
      if (file.type && !/^image\//i.test(file.type)) { showErr('只接受相片檔案（JPG／PNG 等）。'); return; }
      if (file.size > MAX_INPUT) { showErr('相片太大（上限 25MB），請揀細啲嘅相。'); return; }
      ui.uploadFile = file;
      if (ui.uploadPreviewUrl) { try { URL.revokeObjectURL(ui.uploadPreviewUrl); } catch (e) { /* 忽略 */ } }
      ui.uploadPreviewUrl = URL.createObjectURL(file);
      preview.innerHTML = '';
      preview.appendChild(el('img', { class: 'tt-upfile__img', src: ui.uploadPreviewUrl, alt: '已選相片預覽' }));
      preview.appendChild(el('div', { class: 'tt-upfile__meta' }, [
        el('b', { text: file.name || '相片' }),
        el('span', { text: (file.size / 1024).toFixed(0) + ' KB · 上載時會自動壓縮成 JPEG' })
      ]));
      const changeBtn = el('button', { type: 'button', class: 'tt-btn tt-btn--sm', text: '換一張', onClick: function (e) { e.stopPropagation(); fileInput.click(); } });
      preview.appendChild(changeBtn);
      preview.hidden = false;
      drop.hidden = true;
      const sub = $('tt-upload-submit');
      if (sub) sub.disabled = false;
    }
    function pickFile() { fileInput.click(); }
    drop.addEventListener('click', pickFile);
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFile(); } });
    fileInput.addEventListener('change', function () { setFile(fileInput.files && fileInput.files[0]); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('is-drag'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      drop.classList.remove('is-drag');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) setFile(f);
    });

    const submit = el('button', { type: 'button', class: 'btn-ink', id: 'tt-upload-submit', text: '上載並叫 AI 辨識', disabled: 'disabled' });
    submit.addEventListener('click', function () { submitUpload({ fileInput: fileInput, noteInput: noteInput, submit: submit, setStatus: setStatus, showErr: showErr }); });

    const wrap = el('div', { class: 'tt-form tt-uploadform' }, [
      el('p', { class: 'tt-modal__lead', text: '影低時間表、調課通知或者考試通告；AI 會整理成「新增／修改／取消」清單，經你確認先寫入。' }),
      drop, fileInput, preview,
      el('label', { class: 'tt-field' }, [
        el('span', { class: 'tt-field__label' }, ['補充說明（可選）', noteCount]),
        noteInput
      ]),
      err, status,
      el('p', { class: 'tt-uploadhint', text: '相片只作辨識用，AI 辨識完即刻刪除；未辨識最多保留 15 日。' }),
      modalActions([
        el('button', { type: 'button', class: 'tt-btn', text: '取消', onClick: closeModal }),
        submit
      ])
    ]);
    openModal('📷 影相改日程', wrap);
  }

  /* ── 相片壓縮（同自訂任務同一套規則：最長邊 ≤1600px、盡量 ≤600KB、硬上限 2MB）── */
  function loadImageFallback(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  async function decodeImage(file) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* 試 fallback */ }
    }
    try { return await loadImageFallback(file); } catch (e) { throw new Error('decode'); }
  }
  function canvasBlob(canvas, quality) {
    return new Promise(function (resolve) {
      try { canvas.toBlob(function (b) { resolve(b); }, 'image/jpeg', quality); } catch (e) { resolve(null); }
    });
  }
  async function compressImage(file) {
    if (!file) throw new Error('empty');
    if (file.type && !/^image\//i.test(file.type)) throw new Error('type');
    if (file.size > MAX_INPUT) throw new Error('big');
    const src = await decodeImage(file);
    const sw = src.width || src.naturalWidth || 0;
    const sh = src.height || src.naturalHeight || 0;
    if (!sw || !sh) {
      if (src && src.close) { try { src.close(); } catch (e) { /* 忽略 */ } }
      throw new Error('decode');
    }
    const baseScale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * baseScale));
    const h = Math.max(1, Math.round(sh * baseScale));
    const attempts = [
      { q: 0.72, s: 1 }, { q: 0.6, s: 1 }, { q: 0.5, s: 1 },
      { q: 0.42, s: 0.85 }, { q: 0.36, s: 0.7 }
    ];
    let best = null;
    try {
      for (let i = 0; i < attempts.length; i++) {
        const a = attempts[i];
        const cw = Math.max(1, Math.round(w * a.s));
        const ch = Math.max(1, Math.round(h * a.s));
        const canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('compress');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(src, 0, 0, cw, ch);
        const blob = await canvasBlob(canvas, a.q);
        if (!blob) continue;
        if (!best || blob.size < best.blob.size) best = { blob: blob, width: cw, height: ch, quality: a.q };
        if (blob.size <= 600 * 1024) break;
      }
    } finally {
      if (src && src.close) { try { src.close(); } catch (e) { /* 忽略 */ } }
    }
    if (!best || !best.blob || best.blob.size > MAX_UPLOAD) throw new Error('compress');
    return best;
  }
  function friendlyErr(err) {
    const m = err && err.message;
    if (m === 'type') return '只接受相片檔案（JPG／PNG 等）。';
    if (m === 'big') return '相片太大（上限 25MB），請揀細啲嘅相。';
    if (m === 'decode') return '讀唔到呢張相（格式唔支援）。請試 JPG 或 PNG。';
    if (m === 'compress') return '壓縮唔到相片（或者壓完仍然太大），請試另一張。';
    if (m === 'empty') return '冇揀到相片。';
    return '處理相片失敗，請再試。';
  }

  const DEMO_PROPOSAL = {
    summary: '相片係一張調課通告：1 月 12 日（Day 1）第 3–4 節改為英文科口試測驗，另 1 月 15 日下午有中六升學講座。',
    warnings: ['示範資料：正式版由 AI 睇你上載嘅相片產生，唔啱可以取消或者改完先確認。'],
    confidence: 0.92,
    model: 'demo-vision',
    actions: [
      {
        type: 'override_day', date: '2027-01-12', start: 3, end: 4, action: 'replace',
        title: '英文科口試測驗', room: 'RM301', note: '原中文課堂改為口試'
      },
      {
        type: 'add_event', title: '中六升學講座', start: '2027-01-15', end: '2027-01-15', kind: 'event',
        time: '14:25–15:45', note: '禮堂 · 第 7–8 節'
      }
    ]
  };

  async function submitUpload(ctx) {
    const file = ui.uploadFile;
    const note = ctx.noteInput.value.trim();
    ctx.showErr('');
    if (!file) { ctx.showErr('請先揀一張相片。'); return; }
    ctx.submit.disabled = true;
    ctx.setStatus('壓縮相片中…');
    let comp;
    try {
      comp = await compressImage(file);
    } catch (e) {
      ctx.submit.disabled = false;
      ctx.setStatus('');
      ctx.showErr(friendlyErr(e));
      return;
    }
    if (IS_DEMO) {
      ctx.setStatus('上載相片並等 AI 辨識中…（本地示範）');
      ui.pending = { at: Date.now(), note: note };
      renderPending();
      await sleep(1100);
      ui.pending = null;
      renderPending();
      closeModal();
      const rec = {
        id: uid('demo-prop-'),
        at: new Date().toISOString(),
        model: DEMO_PROPOSAL.model,
        confidence: DEMO_PROPOSAL.confidence,
        userNote: note || null,
        source: 'timetable',
        proposal: clone(DEMO_PROPOSAL)
      };
      ui.pendingProposal = rec;
      renderProposalBanner();
      openProposalModal(rec);
      return;
    }
    if (!SYNC || typeof SYNC.uploadProof !== 'function') {
      ctx.submit.disabled = false;
      ctx.setStatus('');
      ctx.showErr('同步模組未載入，暫時上載唔到。');
      return;
    }
    const r = await SYNC.uploadProof(comp.blob, { source: 'timetable', note: note });
    if (!r.ok) {
      ctx.submit.disabled = false;
      ctx.setStatus('');
      ctx.showErr(r.status === 401 ? '登入已過期，請重新登入。' : ('上載失敗：' + (r.error || '未知錯誤')));
      return;
    }
    ctx.setStatus('已上載，等 AI 辨識中…');
    ui.pending = { at: Date.now(), note: note, proofId: r.id || r.proofId || '' };
    closeModal();
    renderPending();
    toast('相片已上載，等 AI 辨識…');
    startPolling();
    setTimeout(function () { checkProposals(true); }, 800);
  }

  /* ── 待 AI 辨識提示／建議 banner／輪詢 ────────────────────────────── */
  function renderPending() {
    const box = $('tt-pending');
    if (!box) return;
    if (!ui.pending) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '';
    box.appendChild(el('span', { class: 'tt-notice__spinner', 'aria-hidden': 'true' }));
    box.appendChild(el('div', { class: 'tt-notice__body' }, [
      el('b', { text: '📷 相片已上載，等 AI 辨識中…' }),
      el('span', { text: 'AI 辨識完會喺度顯示建議清單，經你確認先會改時間表；相片辨識後即刪（未辨識最多留 15 日）。' })
    ]));
    const dis = el('button', { type: 'button', class: 'tt-notice__x', 'aria-label': '收起提示', text: '✕' });
    dis.addEventListener('click', function () { ui.pending = null; renderPending(); });
    box.appendChild(dis);
  }

  function renderProposalBanner() {
    const box = $('tt-proposal-banner');
    if (!box) return;
    const rec = ui.pendingProposal;
    if (!rec) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '';
    const p = normalizeProposal(rec.proposal) || { actions: [] };
    box.appendChild(el('div', { class: 'tt-notice__body' }, [
      el('b', { text: '🤖 AI 已辨識好，有 ' + p.actions.length + ' 項建議改動' }),
      el('span', { text: '未寫入時間表；請核對後再確認。' })
    ]));
    const open = el('button', { type: 'button', class: 'tt-btn tt-btn--sm tt-notice__act', id: 'tt-proposal-open', text: '查看建議' });
    open.addEventListener('click', function () { openProposalModal(rec); });
    box.appendChild(open);
  }

  function startPolling() {
    if (IS_DEMO || pollTimer) return;
    /* 只喺有相片上載等緊 AI 嗰陣輪詢；有結果或者用戶收咗提示就停 */
    pollTimer = setInterval(function () {
      if (!ui.pending || !SYNC || !SYNC.isLoggedIn()) {
        clearInterval(pollTimer); pollTimer = null; return;
      }
      checkProposals(true);
    }, 9000);
  }

  async function checkProposals(openIfNew) {
    if (IS_DEMO || !SYNC || !SYNC.isLoggedIn() || !state) return;
    let r;
    try { r = await SYNC.fetchRecords(); } catch (e) { return; }
    if (!r || !r.ok) return;
    const records = Array.isArray(r.records) ? r.records : [];
    const fresh = records.filter(function (rec) {
      return rec && rec.source === 'timetable' && rec.proposal && (state.appliedProposals || []).indexOf(rec.id) === -1;
    }).sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
    if (!fresh.length) {
      if (ui.pending) renderPending();
      return;
    }
    const rec = fresh[0];
    if (ui.pending) { ui.pending = null; renderPending(); }
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    ui.pendingProposal = rec;
    renderProposalBanner();
    if (openIfNew && !ui.openedProposals[rec.id]) {
      ui.openedProposals[rec.id] = true;
      openProposalModal(rec);
    }
  }

  /* ── 建議確認 modal ─────────────────────────────────────────────────── */
  function normalizeProposal(p) {
    let obj = p;
    if (typeof p === 'string') { try { obj = JSON.parse(p); } catch (e) { return null; } }
    if (!obj || typeof obj !== 'object' || !Array.isArray(obj.actions)) return null;
    obj.actions = obj.actions.filter(function (a) { return a && typeof a === 'object' && a.type; });
    return obj;
  }
  function actionLabel(a) {
    if (a.type === 'add_event') return '新增日程';
    if (a.type === 'delete_event') return '刪除日程';
    if (a.type === 'override_day') return a.action === 'cancel' ? '取消課堂' : (a.action === 'add' ? '加一堂' : '調課');
    if (a.type === 'replace_courses') return '重寫課表';
    return a.type;
  }
  function findEventByProposal(a) {
    const list = state.calendar.events || [];
    if (a.id) {
      const byId = list.find(function (e) { return e.id === a.id; });
      if (byId) return byId;
    }
    const title = String(a.title || a.matchTitle || '').trim();
    return list.find(function (e) {
      if (title && (e.title || '').trim() !== title) return false;
      if (a.date && !(e.start <= a.date && a.date <= (e.end || e.start))) return false;
      return true;
    }) || null;
  }

  function openProposalModal(rec) {
    const p = normalizeProposal(rec && rec.proposal);
    if (!p) { toast('AI 建議格式唔啱，暫時套用唔到。'); return; }
    const items = p.actions.map(function (a) { return { checked: true, data: clone(a), err: '' }; });

    const wrap = el('div', { class: 'tt-proposal' });
    const conf = (typeof rec.confidence === 'number') ? Math.round(rec.confidence * 100) + '%' : (p.confidence ? Math.round(p.confidence * 100) + '%' : '—');
    wrap.appendChild(el('div', { class: 'tt-proposal__summary' }, [
      el('div', { class: 'tt-proposal__tags' }, [
        el('span', { class: 'tt-kicker', text: 'AI Proposal' }),
        el('span', { class: 'tt-chip', text: '信心 ' + conf }),
        rec.model ? el('span', { class: 'tt-chip', text: String(rec.model) }) : null
      ]),
      el('p', { class: 'tt-proposal__lead', text: p.summary || 'AI 整理咗以下改動：' }),
      rec.userNote ? el('p', { class: 'tt-proposal__note', text: '你嘅補充：' + rec.userNote }) : null,
      el('p', { class: 'tt-proposal__warn', text: '未寫入時間表。請核對每項，可以改內容或者剔走唔要嘅項目，確認後先套用。' })
    ]));
    (Array.isArray(p.warnings) ? p.warnings : []).forEach(function (w) {
      if (w) wrap.appendChild(el('p', { class: 'tt-proposal__warning', text: '⚠ ' + w }));
    });

    const list = el('div', { class: 'tt-props' });
    wrap.appendChild(list);

    const errBox = el('p', { class: 'tt-formerr', id: 'tt-prop-err', role: 'alert', hidden: 'hidden' });
    wrap.appendChild(errBox);
    const confirmBtn = el('button', { type: 'button', class: 'btn-ink', id: 'tt-prop-confirm', text: '確認並寫入時間表' });
    const countEl = el('span', { class: 'tt-proposal__count', id: 'tt-prop-count' });
    confirmBtn.addEventListener('click', function () { applyProposalFromUI(rec, items, errBox, confirmBtn); });
    wrap.appendChild(el('div', { class: 'tt-modal__actions' }, [
      countEl,
      el('button', { type: 'button', class: 'tt-btn', text: '取消', onClick: closeModal }),
      confirmBtn
    ]));

    function paint() {
      list.innerHTML = '';
      let checkedCount = 0, invalid = 0;
      items.forEach(function (item, idx) {
        const a = item.data;
        const card = el('div', { class: 'tt-prop' + (item.checked ? '' : ' is-off') });
        const head = el('div', { class: 'tt-prop__head' });
        const cb = el('input', { type: 'checkbox', class: 'tt-check', id: 'tt-prop-chk-' + idx });
        cb.checked = item.checked;
        cb.addEventListener('change', function () { item.checked = cb.checked; paint(); });
        head.appendChild(el('label', { class: 'tt-prop__check', for: 'tt-prop-chk-' + idx }, [
          cb, el('span', { class: 'tt-kind tt-kind--' + (a.type === 'add_event' ? (a.kind || 'event') : (a.type === 'override_day' && a.action === 'cancel' ? 'holiday' : 'exam')), text: actionLabel(a) })
        ]));
        head.appendChild(el('span', { class: 'tt-prop__idx', text: '#' + (idx + 1) }));
        card.appendChild(head);

        function upd(mutator) {
          return function () { mutator(); paint(); };
        }
        const body = el('div', { class: 'tt-prop__body' });

        if (a.type === 'add_event') {
          const ti = inputEl({ id: 'tt-p-' + idx + '-title', value: a.title || '', placeholder: '標題' });
          const si = inputEl({ id: 'tt-p-' + idx + '-start', type: 'date', value: a.start || '' });
          const ei = inputEl({ id: 'tt-p-' + idx + '-end', type: 'date', value: a.end || a.start || '' });
          const ks = selectEl([{ value: 'event', label: '活動' }, { value: 'holiday', label: '假期' }, { value: 'exam', label: '考試' }], a.kind || 'event', { id: 'tt-p-' + idx + '-kind' });
          const tmi = inputEl({ id: 'tt-p-' + idx + '-time', value: a.time || '', placeholder: '時間（可選）' });
          const ni = inputEl({ id: 'tt-p-' + idx + '-note', value: a.note || '', placeholder: '備註（可選）' });
          ti.addEventListener('input', function () { a.title = ti.value; });
          si.addEventListener('input', function () { a.start = si.value; });
          ei.addEventListener('input', function () { a.end = ei.value; });
          ks.addEventListener('change', function () { a.kind = ks.value; });
          tmi.addEventListener('input', function () { a.time = tmi.value; });
          ni.addEventListener('input', function () { a.note = ni.value; });
          body.appendChild(el('div', { class: 'tt-form__row' }, [field('標題', ti), field('類型', ks)]));
          body.appendChild(el('div', { class: 'tt-form__row' }, [field('開始日期', si), field('結束日期', ei)]));
          body.appendChild(el('div', { class: 'tt-form__row' }, [field('時間（可選）', tmi), field('備註（可選）', ni)]));
        } else if (a.type === 'delete_event') {
          const ev = findEventByProposal(a);
          body.appendChild(el('p', { class: 'tt-prop__desc', text: ev ? ('刪除校曆事件「' + ev.title + '」（' + fmtRangeLong(ev.start, ev.end || ev.start) + '）') : ('找不到相符嘅校曆事件：' + (a.title || a.id || '')) }));
          if (!ev) item.err = '搵唔到要刪除嘅事件';
        } else if (a.type === 'override_day') {
          const di = inputEl({ id: 'tt-p-' + idx + '-date', type: 'date', value: a.date || '' });
          const pOptions = allPeriodNumbers().map(function (n) { return { value: n, label: '第 ' + n + ' 節' }; });
          const ss = selectEl(pOptions, a.start || 1, { id: 'tt-p-' + idx + '-start' });
          const es = selectEl(pOptions, a.end || a.start || 1, { id: 'tt-p-' + idx + '-end' });
          const as = selectEl([{ value: 'replace', label: '改為其他課堂' }, { value: 'cancel', label: '取消課堂' }, { value: 'add', label: '加一堂' }], a.action || 'replace', { id: 'tt-p-' + idx + '-action' });
          const ti = inputEl({ id: 'tt-p-' + idx + '-title', value: a.title || '', placeholder: '新課堂標題' });
          const ri = inputEl({ id: 'tt-p-' + idx + '-room', value: a.room || '', placeholder: '房間（可選）' });
          const ni = inputEl({ id: 'tt-p-' + idx + '-note', value: a.note || '', placeholder: '備註（可選）' });
          di.addEventListener('input', function () { a.date = di.value; });
          ss.addEventListener('change', function () { a.start = Number(ss.value); });
          es.addEventListener('change', function () { a.end = Number(es.value); });
          as.addEventListener('change', function () { a.action = as.value; paint(); });
          ti.addEventListener('input', function () { a.title = ti.value; });
          ri.addEventListener('input', function () { a.room = ri.value; });
          ni.addEventListener('input', function () { a.note = ni.value; });
          body.appendChild(el('div', { class: 'tt-form__row' }, [field('日期', di), field('動作', as)]));
          body.appendChild(el('div', { class: 'tt-form__row' }, [field('由第 N 節', ss), field('至第 M 節', es)]));
          if (a.action !== 'cancel') {
            body.appendChild(el('div', { class: 'tt-form__row' }, [field('新課堂標題', ti), field('房間（可選）', ri)]));
          }
          body.appendChild(field('備註（可選）', ni));
        } else if (a.type === 'replace_courses') {
          const courses = Array.isArray(a.courses) ? a.courses : [];
          body.appendChild(el('p', { class: 'tt-prop__desc', text: '用相片入面嘅時間表重寫整張 Day 1–6 課表，共 ' + courses.length + ' 組課堂。' }));
          if (courses.length) {
            const det = el('details', { class: 'tt-prop__details' });
            det.appendChild(el('summary', { text: '睇下會寫入咩（' + courses.length + ' 組）' }));
            const ul = el('ul', { class: 'tt-prop__clist' });
            courses.slice(0, 60).forEach(function (c) {
              const ents = Array.isArray(c.entries) ? c.entries : [];
              const subs = Array.from(new Set(ents.map(function (e) { return e && e.subject; }).filter(Boolean)));
              ul.appendChild(el('li', { text: 'Day ' + c.day + ' · 第 ' + c.start + (c.start !== c.end ? '–' + c.end : '') + ' 節 · ' + (subs.join('／') || c.title || '未命名') }));
            });
            det.appendChild(ul);
            body.appendChild(det);
          }
        } else {
          body.appendChild(el('p', { class: 'tt-prop__desc', text: '未支援嘅建議類型：' + a.type }));
        }

        if (item.checked) {
          checkedCount++;
          let bad = '';
          if (a.type === 'add_event') {
            if (!String(a.title || '').trim()) bad = '請填標題';
            else if (!isYmd(a.start)) bad = '開始日期無效';
            else if (a.end && !isYmd(a.end)) bad = '結束日期無效';
            else if (a.end && a.end < a.start) bad = '結束日期早過開始日期';
          } else if (a.type === 'delete_event') {
            bad = item.err || '';
          } else if (a.type === 'override_day') {
            const s = Number(a.start) || 0, e = Number(a.end) || 0;
            if (!isYmd(a.date)) bad = '日期無效';
            else if (e < s) bad = '結束節次早過開始節次';
            else if (a.action !== 'cancel' && !String(a.title || '').trim()) bad = '請填新課堂標題';
          } else if (a.type === 'replace_courses') {
            const courses = Array.isArray(a.courses) ? a.courses : [];
            if (!courses.length) bad = '冇課堂資料';
            else {
              const badCourse = courses.find(function (c) {
                return !c || !(Number(c.day) >= 1) || !(Number(c.start) >= 1) || !(Number(c.end) >= Number(c.start)) || !Array.isArray(c.entries) || !c.entries.length;
              });
              if (badCourse) bad = '有課堂資料唔完整';
            }
          }
          if (bad) { invalid++; card.classList.add('has-err'); body.appendChild(el('p', { class: 'tt-formerr', text: '⚠ ' + bad })); }
        }
        card.appendChild(body);
        list.appendChild(card);
      });
      countEl.textContent = '已選 ' + checkedCount + ' / ' + items.length + ' 項' + (invalid ? (' · ' + invalid + ' 項要修正') : '');
      confirmBtn.disabled = checkedCount === 0 || invalid > 0;
    }
    paint();

    openModal('🤖 AI 辨識結果 — 請確認', wrap);
  }

  function applyProposalFromUI(rec, items, errBox, btn) {
    const chosen = items.filter(function (it) { return it.checked; }).map(function (it) { return it.data; });
    if (!chosen.length) { showFormErr(errBox, '最少揀一項改動。'); return; }
    const newEvents = (state.calendar.events || []).slice();
    const newOverrides = (state.overrides || []).slice();
    let newCourses = (state.courses || []).slice();
    let affectedDate = '';

    for (let i = 0; i < chosen.length; i++) {
      const a = chosen[i];
      if (a.type === 'add_event') {
        newEvents.push({
          id: uid('ev-'), title: String(a.title).trim(), kind: a.kind === 'holiday' || a.kind === 'exam' ? a.kind : 'event',
          start: a.start, end: a.end || a.start, time: a.time || '', note: a.note || ''
        });
      } else if (a.type === 'delete_event') {
        const ev = findEventByProposal(a);
        if (ev) {
          const idx = newEvents.findIndex(function (e) { return e.id === ev.id; });
          if (idx >= 0) newEvents.splice(idx, 1);
        }
      } else if (a.type === 'override_day') {
        const ov = {
          id: uid('ov-'), date: a.date, action: a.action === 'cancel' ? 'cancel' : (a.action === 'add' ? 'add' : 'replace'),
          start: Number(a.start), end: Number(a.end),
          title: a.action === 'cancel' ? '' : String(a.title || '').trim(),
          room: a.room || '', note: a.note || ''
        };
        newOverrides.push(ov);
        if (!affectedDate) affectedDate = a.date;
      } else if (a.type === 'replace_courses') {
        newCourses = a.courses.map(function (c, ci) {
          return {
            id: c.id || uid('c-'),
            day: Number(c.day), start: Number(c.start), end: Number(c.end),
            entries: (c.entries || []).map(function (e) {
              return { subject: String(e.subject || e.title || '').trim(), room: String(e.room || '').trim() };
            }).filter(function (e) { return e.subject; }),
            note: c.note || ''
          };
        }).filter(function (c) { return c.entries.length; });
      }
    }

    state.calendar.events = newEvents;
    state.overrides = newOverrides;
    state.courses = newCourses;
    if (rec.id && state.appliedProposals.indexOf(rec.id) === -1) state.appliedProposals.push(rec.id);
    ui.pendingProposal = null;
    closeModal();
    if (affectedDate) {
      ui.weekStart = mondayOf(affectedDate);
      ui.tab = 'week';
    }
    renderAll();
    if (ui.tab === 'week') switchTab('week'); else renderOverview();
    saveState().then(function (r) {
      if (r && r.ok) toast('已寫入時間表 · ' + chosen.length + ' 項改動');
      else if (r && !r.ok) toast('已改本機顯示，但儲存失敗：' + (r.error || '未知錯誤'));
    });
  }

  /* ── 初始化 ─────────────────────────────────────────────────────────── */
  function bindStatic() {
    const form = $('tt-login-form');
    if (form) form.addEventListener('submit', handleLogin);
    const logout = $('tt-logout');
    if (logout) logout.addEventListener('click', handleLogout);
    const upload = $('tt-upload-btn');
    if (upload) upload.addEventListener('click', openUploadModal);
    const add = $('tt-add-btn');
    if (add) add.addEventListener('click', openAddSheet);
    document.querySelectorAll('.tt-tab').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });
    const m = $('tt-modal');
    if (m) {
      m.addEventListener('click', function (ev) {
        if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-close') === '1') closeModal();
      });
    }
    const close = $('tt-modal-close');
    if (close) close.addEventListener('click', closeModal);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && m && !m.hidden) closeModal();
    });
    window.addEventListener('focus', function () { if (!IS_DEMO && state) checkProposals(true); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !IS_DEMO && state) checkProposals(true); });
  }

  function init() {
    bindStatic();
    if (!isAuthed()) { showGate(); return; }
    startApp();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ============================================================================
 *  study-room.js — 讀書計時 + 打卡紀錄
 * ----------------------------------------------------------------------------
 *  只喺 study-room.html 載入。紀錄以雲端 (R2) 為主，localStorage 只做快取。
 *  study-core.js 負責頁首／頁尾、study-tasks.js 負責任務庫；這裡只處理 #focus-timer 同 #study-log。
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

  /* ── 手動計時：可選細項 ＋ 可選相片憑證（source: manual-timer）──────────
   *  細項最多 200 字，一節一個；完成打卡後可揀一張相上載（內容壓縮後 JPEG、
   *  最長邊 ≤1600px、<2MB），Worker 存 temp-proofs/，AI 辨識完即刪（最多留 15 日）。
   *  上載時唔會傳 X-Proof-Study-Minutes：時數已經由計時器計咗，避免重複加時。
   * ──────────────────────────────────────────────────────────────────── */
  const MANUAL_DETAIL_MAX = 200;
  const PROOF_SOURCE_MANUAL = 'manual-timer';
  const PROOF_MAX_UPLOAD = 2 * 1024 * 1024;
  const PROOF_MAX_INPUT = 25 * 1024 * 1024;
  const PROOF_MAX_SIDE = 1600;

  function loadProofImgFallback(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  async function decodeProofImage(file) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* fallback */ }
    }
    try { return await loadProofImgFallback(file); } catch (e) { throw new Error('decode'); }
  }
  function proofCanvasBlob(canvas, quality) {
    return new Promise(function (resolve) {
      try { canvas.toBlob(function (b) { resolve(b); }, 'image/jpeg', quality); }
      catch (e) { resolve(null); }
    });
  }
  async function compressProofImage(file) {
    if (!file) throw new Error('empty');
    if (file.type && !/^image\//i.test(file.type)) throw new Error('type');
    if (file.size > PROOF_MAX_INPUT) throw new Error('big');
    const src = await decodeProofImage(file);
    const sw = src.width || src.naturalWidth || 0;
    const sh = src.height || src.naturalHeight || 0;
    if (!sw || !sh) {
      if (src && src.close) { try { src.close(); } catch (e) { /* ignore */ } }
      throw new Error('decode');
    }
    const baseScale = Math.min(1, PROOF_MAX_SIDE / Math.max(sw, sh));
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
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('compress');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(src, 0, 0, cw, ch);
        const blob = await proofCanvasBlob(canvas, a.q);
        if (!blob) continue;
        if (!best || blob.size < best.blob.size) best = { blob: blob, width: cw, height: ch, quality: a.q };
        if (blob.size <= 600 * 1024) break;
      }
    } finally {
      if (src && src.close) { try { src.close(); } catch (e) { /* ignore */ } }
    }
    if (!best || !best.blob || best.blob.size > PROOF_MAX_UPLOAD) throw new Error('compress');
    return best;
  }
  function proofPhotoError(err) {
    const m = err && err.message;
    if (m === 'type') return '只接受相片檔案（JPG／PNG 等）。';
    if (m === 'big') return '相片太大（上限 25MB），請揀細啲嘅相。';
    if (m === 'decode') return '讀唔到呢張相（格式唔支援）。請試 JPG 或 PNG。';
    if (m === 'compress') return '壓縮唔到相片（或者壓完仍然太大），請試另一張。';
    if (m === 'empty') return '冇揀到相片。';
    return '處理相片失敗，請再試。';
  }

  /* ── 計時器 ─────────────────────────────────────────────────────────── */
  let accumulated = 0;   // 已暫停累計的毫秒
  let startedAt = 0;     // 目前这一段開始時間
  let running = false;
  let ticker = null;
  let subject = '';

  function elapsed() { return accumulated + (running ? Date.now() - startedAt : 0); }
  function renderTimer() {
    const box = document.getElementById('focus-timer');
    if (!box) return;

    let lastSession = null;   /* 剛完成嘅一節（打卡後仍可改細項／上載相片，開始下一節先清）*/
    let proofBusy = false;
    let proofUploaded = false;
    let detailDirty = false;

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

    /* 可選細項（文字說明，最多 200 字；一節一個，留空照計時） */
    const detailInput = el('textarea', {
      class: 'focus__detail', id: 'focus-detail', rows: '2', maxlength: String(MANUAL_DETAIL_MAX),
      placeholder: '例如：文言文第 3 課（可選，留空照計時）', 'aria-label': '細項（可選，最多 200 字）'
    });
    const detailCount = el('span', { class: 'focus__detailcount', 'aria-hidden': 'true', text: '0 / ' + MANUAL_DETAIL_MAX });
    detailInput.addEventListener('input', function () {
      detailCount.textContent = detailInput.value.length + ' / ' + MANUAL_DETAIL_MAX;
      /* 打卡後仍然可以修改剛完成嗰節嘅細項（時間線 label 即時跟住變；失焦／上載／開始下一節時儲存）*/
      if (lastSession && lastSession.rec && !running) {
        const v = detailInput.value.trim().slice(0, MANUAL_DETAIL_MAX);
        if (v !== lastSession.note) {
          lastSession.note = v;
          if (v) lastSession.rec.label = v; else delete lastSession.rec.label;
          detailDirty = true;
        }
      }
    });
    detailInput.addEventListener('change', commitFinishedDetail);
    wrap.appendChild(el('div', { class: 'focus__detailbox' }, [
      el('div', { class: 'focus__detailhead' }, [
        el('label', { class: 'focus__label', for: 'focus-detail', text: '細項（可選）' }),
        detailCount
      ]),
      detailInput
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

    /* 完成打卡後才出現：可選上載一張相片憑證（來源標明「手動計時」） */
    const proofFile = el('input', {
      type: 'file', accept: 'image/*', class: 'focus__prooffile', tabindex: '-1', 'aria-hidden': 'true'
    });
    proofFile.hidden = true;
    const proofBtn = el('button', { type: 'button', class: 'focus__btn focus__proofbtn', text: '📷 加相片憑證' });
    const proofStatus = el('p', { class: 'focus__proofstatus', role: 'status', 'aria-live': 'polite' });
    const proofBox = el('div', { class: 'focus__proof', hidden: true }, [
      el('p', { class: 'focus__proofhead', text: '📷 相片憑證（可選）' }),
      el('p', { class: 'focus__proofhint', text: '完成打卡後可加一張相片，AI 會寫成「手動計時」文字紀錄；相片辨識後即刪，未辨識最多留 15 日。' }),
      proofBtn,
      proofFile,
      proofStatus
    ]);
    wrap.appendChild(proofBox);

    /* card 未進文件，用 wrap.querySelector */
    const clockEl = wrap.querySelector('.focus__clock');
    const statusEl = wrap.querySelector('.focus__status');
    box.appendChild(wrap);

    function resetProofUi() {
      proofUploaded = false;
      proofBusy = false;
      proofBtn.disabled = false;
      proofBtn.textContent = '📷 加相片憑證';
      proofStatus.textContent = '';
      proofStatus.className = 'focus__proofstatus';
      proofFile.value = '';
      proofBox.hidden = true;
    }
    function setProofStatus(kind, text) {
      proofStatus.className = 'focus__proofstatus' + (kind ? ' is-' + kind : '');
      proofStatus.textContent = text || '';
    }
    function openProofForSession(session) {
      lastSession = session;
      detailDirty = false;
      resetProofUi();
      proofBox.hidden = false;
      if (!SYNC || typeof SYNC.uploadProof !== 'function') {
        proofBtn.disabled = true;
        setProofStatus('err', '同步模組未載入，暫時未能上載相片。');
      } else if (typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) {
        setProofStatus('', '上載相片前請先喺上方登入同步。');
      }
    }
    function commitFinishedDetail() {
      if (!detailDirty || !lastSession || !lastSession.log) return;
      detailDirty = false;
      const log = lastSession.log;
      renderLog(log);
      saveLog(log);
    }
    function clearDetailAfterSession() {
      detailInput.value = '';
      detailCount.textContent = '0 / ' + MANUAL_DETAIL_MAX;
    }
    async function handleProofFile(file) {
      if (!file || !lastSession || proofBusy || proofUploaded) return;
      commitFinishedDetail();
      if (!SYNC || typeof SYNC.uploadProof !== 'function' || typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) {
        setProofStatus('err', '請先喺上方登入同步，先可以上載相片憑證。');
        return;
      }
      proofBusy = true;
      proofBtn.disabled = true;
      setProofStatus('loading', '處理緊相片…');
      try {
        const comp = await compressProofImage(file);
        setProofStatus('loading', '上傳緊相片憑證…（' + Math.max(1, Math.round(comp.blob.size / 1024)) + ' KB）');
        const r = await SYNC.uploadProof(comp.blob, { note: lastSession.note || '', source: PROOF_SOURCE_MANUAL });
        if (!r || !r.ok) {
          const st = r && r.status;
          let msg = (r && r.error) || '未知錯誤';
          if (st === 401) msg = '登入已過期，請重新登入同步。';
          else if (st === 413) msg = '相片太大（伺服器上限 2MB）。';
          else if (st === 415) msg = '伺服器只接受 JPEG 相片。';
          else if (!st) msg = '連唔到雲端，請檢查網絡後再試。';
          else msg = '上傳失敗：' + msg;
          throw new Error(msg);
        }
        proofUploaded = true;
        proofBtn.textContent = '✓ 已上載相片';
        setProofStatus('ok', '已上載相片憑證！AI 會自動辨識，相片辨識後即刪。');
      } catch (err) {
        const known = /^(type|big|decode|compress|empty)$/.test(err && err.message);
        setProofStatus('err', known ? proofPhotoError(err) : ('上傳失敗：' + ((err && err.message) || '未知錯誤')));
        proofBtn.disabled = false;
        proofBtn.textContent = '📷 再試一次';
      } finally {
        proofBusy = false;
        proofFile.value = '';
      }
    }
    proofBtn.addEventListener('click', function () {
      if (!lastSession || proofBusy || proofUploaded) return;
      commitFinishedDetail();
      if (!SYNC || typeof SYNC.uploadProof !== 'function' || typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) {
        setProofStatus('err', '請先喺上方登入同步，先可以上載相片憑證。');
        return;
      }
      proofFile.value = '';
      proofFile.click();
    });
    proofFile.addEventListener('change', function () {
      const f = proofFile.files && proofFile.files[0];
      if (f) handleProofFile(f);
    });

    function paint() {
      clockEl.textContent = fmtDuration(elapsed());
      wrap.classList.toggle('is-running', running);
      startBtn.disabled = running;
      pauseBtn.disabled = !running;
      finishBtn.disabled = elapsed() < 1000;
      resetBtn.disabled = running || elapsed() === 0;
      select.disabled = running || elapsed() >= 1000;
    }

    function tick() { clockEl.textContent = fmtDuration(elapsed()); finishBtn.disabled = elapsed() < 1000; }

    startBtn.addEventListener('click', function () {
      if (running) return;
      if (lastSession) {
        /* 上一節已打卡：先儲存細項修改，再清空細項欄（唔會帶到新一節）*/
        commitFinishedDetail();
        lastSession = null;
        detailDirty = false;
        clearDetailAfterSession();
      }
      resetProofUi();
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
      const finishedAt = Date.now();
      const detail = (detailInput.value || '').trim().slice(0, MANUAL_DETAIL_MAX);
      const rec = { ts: finishedAt, subject: subject, ms: ms };
      if (detail) rec.label = detail;   /* 細項（可選；每日詳情時間線顯示「手動計時 · 細項」）*/
      const log = currentLog().slice();
      log.push(rec);
      accumulated = 0;
      startedAt = 0;
      selectedDay = ymd(hkParts()); /* 打完卡跳返今日詳情 */
      renderLog(log); /* 即用新資料更新畫面 */
      statusEl.textContent = '打卡成功 — ' + subject + ' ' + fmtMinutes(ms) + '。';
      paint();
      /* 打卡後細項欄留住（可再改），開始下一節先用 clearDetailAfterSession() 清空 */
      openProofForSession({ note: detail, rec: rec, log: log, subject: subject, ms: ms, ts: finishedAt });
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

  /* ── 紀錄 + 統計 + 圖表 + 每日詳情 ───────────────────────────────────
   *  打卡紀錄分三層：
   *    1. 統計（今日／本週／累計）＋ 30 日山峰圖（每根柱可撳）＋ 連續環
   *    2. 每日詳情（揀日子睇）：總時長／節數／科目／學習時段、科目時間分佈、
   *       逐節時間線（可單條刪除）、當日完成任務（任務欄 proofs）、
   *       當日自訂任務文字紀錄（登入後向 /records?date= 拎）
   *    3. 每日列表（有紀錄嘅日子，新至舊，可「顯示更多」）
   *  日子一律用香港時區自然日（同 hkDayKey 一致）；任務 proof 用 proof.at 對日。
   * ──────────────────────────────────────────────────────────────────── */
  let logSection = null;
  const TASK_STORE = 'ciallo:tasks:v2';
  const DAY_LIST_STEP = 30;
  /* 暖紙色票（對應暖紙版面 study-room-paper.css 的墨／珊瑚／橄欖／金／梅紫）*/
  const SUBJECT_COLORS = ['#DD5230', '#5F7A4B', '#BE882B', '#4A3D6B', '#2F6F7E', '#A9524B', '#8A6A3F', '#6B7A8F'];
  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

  let selectedDay = null;      /* 'YYYY-MM-DD'；null = 自動揀（今日／最近有紀錄嘅一日）*/
  let dayListLimit = DAY_LIST_STEP;
  let activeLog = [];          /* 而家畫面用緊嗰份紀錄（單條刪除靠佢）*/
  let taskCatalog = null;
  let taskStoreCache = null;   /* { raw, data }：proofs 解析結果快取 */
  const customCache = new Map();   /* day → { state, records, error } */

  /* ── 時間 / 日期小工具（全部香港時區）────────────────────────────────── */
  let hmFmt = null;
  function hkTime(ts) {
    if (!hmFmt) {
      hmFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      });
    }
    const parts = hmFmt.formatToParts(new Date(ts));
    const g = function (t) { const p = parts.find(function (x) { return x.type === t; }); return p ? p.value : ''; };
    return g('hour') + ':' + g('minute');
  }
  function parseDay(day) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }
  function dayMs(day) {
    const p = parseDay(day);
    return p ? Date.UTC(p.y, p.m - 1, p.d) : NaN;
  }
  function weekdayOf(day) {
    const p = parseDay(day);
    return p ? WEEKDAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] : '';
  }
  function relDayLabel(day) {
    const diff = Math.round((dayMs(ymd(hkParts())) - dayMs(day)) / 86400000);
    if (diff === 0) return '今日';
    if (diff === 1) return '昨日';
    if (diff === 2) return '前天';
    return '';
  }
  function fmtDayTitle(day) {
    const p = parseDay(day);
    if (!p) return String(day || '');
    const cy = hkParts().y;
    return (p.y !== cy ? p.y + '年' : '') + p.m + '月' + p.d + '日 · 週' + weekdayOf(day);
  }
  function fmtNum(n) {
    const v = Number(n);
    if (!isFinite(v)) return String(n);
    return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1);
  }
  function subjectOf(rec) {
    const s = rec && typeof rec.subject === 'string' ? rec.subject.trim() : '';
    return s || '其他';
  }
  function subjectColor(sub) {
    const list = (Array.isArray(CFG.subjects) ? CFG.subjects : []);
    let i = list.indexOf(sub);
    if (i < 0) {
      /* 唔喺設定清單入面（例如舊紀錄）：用名穩定 hash，每次同色 */
      let h = 0;
      for (let k = 0; k < sub.length; k++) h = (h * 31 + sub.charCodeAt(k)) >>> 0;
      i = h + list.length;
    }
    return SUBJECT_COLORS[i % SUBJECT_COLORS.length];
  }

  /* ── 任務交付紀錄（proofs）→ 每日完成任務 ───────────────────────────── */
  function buildTaskCatalog() {
    const DT = (D && D.dailyTasks) || {};
    const bounty = {}, side = {}, weekly = {}, all = {};
    const b = DT.bounty || {};
    const catById = {}, catLabel = {};
    (b.cats || []).forEach(function (c) {
      if (!c || !c.id) return;
      catById[c.id] = c;
      catLabel[c.id] = c.label || c.id;
    });
    (b.pool || []).forEach(function (it) {
      if (!it || !it.id) return;
      const c = catById[it.cat] || {};
      const info = { text: it.text || it.id, cat: catLabel[it.cat] || '', subject: it.subject || c.subject || '' };
      bounty[it.id] = info;
      all[it.id] = info;
    });
    const s = DT.side || {};
    (s.items || []).forEach(function (it) {
      if (!it || !it.id) return;
      const info = { text: it.text || it.id, reward: Number(it.reward) || 0, subject: it.subject || s.subject || '其他' };
      side[it.id] = info;
      all[it.id] = info;
    });
    (DT.groups || []).forEach(function (g) {
      if (!g) return;
      (g.items || []).forEach(function (it) {
        if (!it || !it.id) return;
        const info = { text: it.text || it.id, subject: it.subject || g.subject || '', group: g.title || '' };
        weekly[it.id] = info;
        all[it.id] = info;
      });
    });
    return { bounty: bounty, side: side, weekly: weekly, all: all };
  }

  function readTaskStoreCached() {
    let raw = '';
    try { raw = localStorage.getItem(TASK_STORE) || ''; } catch (e) { return null; }
    if (taskStoreCache && taskStoreCache.raw === raw) return taskStoreCache.data;
    let data = null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        data = (parsed && typeof parsed === 'object') ? parsed : null;
      } catch (e) { data = null; }
    }
    taskStoreCache = { raw: raw, data: data };
    return data;
  }

  function describeProof(key, p, catalog) {
    const raw = String(key || '');
    let base = raw, nth = 1;
    const h = raw.lastIndexOf('#');
    if (h > 0) {
      const tail = raw.slice(h + 1);
      if (/^\d+$/.test(tail)) { base = raw.slice(0, h); nth = +tail; }
    }
    const parts = base.split(':');
    const kindRaw = parts[0];
    let kind = 'other', dateKey = '', id = '';
    if (kindRaw === 'bounty' || kindRaw === 'daily') {
      kind = 'bounty'; dateKey = parts[1] || ''; id = parts.slice(2).join(':');
    } else if (kindRaw === 'side') {
      kind = 'side';
      /* v17 起：side:YYYY-MM-DD:<id>（每日支線）；舊版：side:<id>（永久，歷史紀錄相容） */
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts[1] || '')) {
        dateKey = parts[1];
        id = parts.slice(2).join(':');
      } else {
        id = parts.slice(1).join(':');
      }
    } else if (kindRaw === 'weekly' || kindRaw === 'monthly') {
      kind = 'weekly'; dateKey = parts[1] || ''; id = parts.slice(2).join(':');
    } else {
      id = parts.slice(1).join(':') || base;
    }
    const item = (kind === 'bounty' && catalog.bounty[id]) ||
      (kind === 'side' && catalog.side[id]) ||
      (kind === 'weekly' && catalog.weekly[id]) ||
      catalog.all[id] || null;
    const at = Number(p.at) || 0;
    let day = '';
    if (at > 0) day = hkDayKey(at);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) day = dateKey;
    if (!day) return null;
    const kindLabel = kind === 'bounty' ? '每日懸賞' : kind === 'side' ? '支線委託' : kind === 'weekly' ? '每週任務' : '任務';
    const subLabel = kind === 'bounty' ? ((item && item.cat) || '')
      : kind === 'side' ? '生活習慣'
        : ((item && item.group && item.group !== kindLabel) ? item.group : '');
    return {
      key: raw, kind: kind, kindLabel: kindLabel, subLabel: subLabel,
      title: item ? item.text : (id || base),
      nth: nth, n: Number(p.n) || 0, unit: (typeof p.unit === 'string' ? p.unit : ''),
      xp: Number(p.xp) || 0,
      note: typeof p.note === 'string' ? p.note : '',
      hasShot: !!p.shot,
      reward: (kind === 'side' && item && item.reward) ? item.reward : 0,
      at: at, day: day
    };
  }

  function indexTaskProofs(catalog) {
    const store = readTaskStoreCached();
    const byDay = {};
    const proofs = (store && store.proofs && typeof store.proofs === 'object') ? store.proofs : null;
    if (!proofs) return byDay;
    Object.keys(proofs).forEach(function (key) {
      const p = proofs[key];
      if (!p || typeof p !== 'object') return;
      const info = describeProof(key, p, catalog);
      if (!info || !info.day) return;
      (byDay[info.day] || (byDay[info.day] = [])).push(info);
    });
    Object.keys(byDay).forEach(function (d) {
      byDay[d].sort(function (a, b) { return (a.at || 0) - (b.at || 0) || String(a.key).localeCompare(String(b.key)); });
    });
    return byDay;
  }

  /* ── 自訂任務文字紀錄（按日；登入後向 Worker /records?date= 拎）──────── */
  function customState(day) {
    if (!SYNC || typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) return { state: 'guest' };
    const st = customCache.get(day);
    return st || { state: 'loading' };
  }
  function invalidateCustom(day) {
    if (day) customCache.delete(day); else customCache.clear();
  }
  function ensureCustom(day, force) {
    if (!SYNC || typeof SYNC.fetchRecords !== 'function' || typeof SYNC.isLoggedIn !== 'function' || !SYNC.isLoggedIn()) return;
    const cur = customCache.get(day);
    if (cur && cur.state === 'loading') return;
    if (cur && cur.state === 'ok' && !force) return;
    if (cur && cur.state === 'err' && !force) return;
    const keep = (cur && cur.state === 'ok') ? cur : null;
    if (!keep) customCache.set(day, { state: 'loading' });
    SYNC.fetchRecords(day).then(function (r) {
      if (r && r.ok) {
        customCache.set(day, { state: 'ok', records: Array.isArray(r.records) ? r.records : [] });
      } else if (!keep) {
        customCache.set(day, { state: 'err', error: (r && r.error) || '載入失敗' });
      }
      refreshCustom(day);
    }, function () {
      if (!keep) customCache.set(day, { state: 'err', error: '連唔到雲端' });
      refreshCustom(day);
    });
  }
  function refreshCustom(day) {
    [['[data-day-custom]', 'custom'], ['[data-day-manual]', 'manual']].forEach(function (pair) {
      const sec = document.querySelector(pair[0]);
      if (!sec || sec.getAttribute('data-day') !== day) return;
      paintRecordsInto(sec, day, pair[1]);
    });
  }
  function isManualRecord(rec) { return !!(rec && rec.source === 'manual-timer'); }
  function isTimetableRecord(rec) { return !!(rec && rec.source === 'timetable'); }
  function paintRecordsInto(sec, day, kind) {
    const isManual = kind === 'manual';
    sec.innerHTML = '';
    const st = customState(day);
    const all = st.state === 'ok' && Array.isArray(st.records) ? st.records : [];
    const recs = all.filter(function (rec) { return isManual ? isManualRecord(rec) : (!isManualRecord(rec) && !isTimetableRecord(rec)); });
    const meta = st.state === 'ok' ? ('AI 辨識 · ' + recs.length + ' 條') : '';
    sec.appendChild(el('h4', { class: 'day-sec__title' }, [
      el('span', { text: isManual ? '⏱ 手動計時文字紀錄' : '📷 自訂任務文字紀錄' }),
      el('span', { class: 'day-sec__meta', text: meta })
    ]));
    if (st.state === 'guest') {
      sec.appendChild(el('p', { class: 'day-empty', text: isManual ? '登入同步後，可以喺呢度睇每日嘅手動計時文字紀錄。' : '登入同步後，可以喺呢度睇每日嘅自訂任務文字紀錄。' }));
      return;
    }
    if (st.state === 'loading') {
      sec.appendChild(el('p', { class: 'day-empty', text: isManual ? '載入手動計時紀錄中…' : '載入自訂任務紀錄中…' }));
      return;
    }
    if (st.state === 'err') {
      const retry = el('button', { type: 'button', class: 'day-retry', text: '重試' });
      retry.addEventListener('click', function () {
        invalidateCustom(day);
        paintRecordsInto(sec, day, kind);
        ensureCustom(day);
      });
      sec.appendChild(el('div', { class: 'day-err' }, [
        el('span', { text: '載入失敗：' + (st.error || '未知錯誤') }),
        retry
      ]));
      return;
    }
    if (!recs.length) {
      sec.appendChild(el('p', { class: 'day-empty', text: isManual ? '當日未有手動計時文字紀錄。' : '當日未有自訂任務文字紀錄。' }));
      return;
    }
    const ul = el('ul', { class: 'day-crecs' });
    recs.forEach(function (rec) {
      if (!rec || typeof rec !== 'object') return;
      let t = '';
      if (rec.at) {
        const ts = Date.parse(rec.at);
        if (isFinite(ts)) t = hkTime(ts);
      }
      if (!t && rec.time) t = String(rec.time).slice(0, 5);
      const tagText = isManual
        ? ('⏱ 手動計時' + (rec.activity ? ' · ' + rec.activity : ''))
        : (rec.activity ? ('📷 ' + rec.activity) : '📷 自訂任務');
      const head = el('div', { class: 'day-crec__head' }, [
        el('span', { class: 'day-crec__time', text: t || '—' }),
        el('span', { class: 'day-crec__tag', text: tagText }),
        (Number(rec.studyMinutes) > 0)
          ? el('span', { class: 'day-chip', text: '⏱ ' + Number(rec.studyMinutes) + ' 分鐘' })
          : null
      ]);
      (Array.isArray(rec.tags) ? rec.tags : []).slice(0, 6).forEach(function (tag) {
        if (typeof tag === 'string' && tag) head.appendChild(el('span', { class: 'day-chip', text: '#' + tag }));
      });
      const li = el('li', { class: 'day-crec' + (isManual ? ' day-crec--manual' : '') }, [head]);
      if (rec.userNote) {
        li.appendChild(el('p', { class: 'day-crec__note' }, [
          el('span', { class: 'day-crec__note-k', text: isManual ? '你嘅細項：' : '你嘅說明：' }),
          String(rec.userNote)
        ]));
      }
      const text = typeof rec.text === 'string' ? rec.text : '';
      if (text) {
        const body = el('p', { class: 'day-crec__text', text: text });
        li.appendChild(body);
        if (text.length > 220) {
          body.classList.add('is-clamped');
          const more = el('button', { type: 'button', class: 'day-crec__more', text: '展開全文', 'aria-expanded': 'false' });
          more.addEventListener('click', function () {
            const clamped = body.classList.toggle('is-clamped');
            more.textContent = clamped ? '展開全文' : '收起';
            more.setAttribute('aria-expanded', clamped ? 'false' : 'true');
          });
          li.appendChild(more);
        }
      }
      ul.appendChild(li);
    });
    sec.appendChild(ul);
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

  /* 山峰圖：最近 days 日，每日一根柱（全高按鈕，撳一下揀嗰日睇詳情）*/
  function buildMountain(totals, days, selected, onPick) {
    const chart = el('div', { class: 'mtn' });
    const bars = el('div', { class: 'mtn__bars', role: 'group', 'aria-label': '最近 ' + days + ' 日每日分鐘，撳柱睇當日詳情' });
    const labels = el('div', { class: 'mtn__labels', 'aria-hidden': 'true' });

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
      const sel = v.key === selected;
      const desc = v.label + '，' + (v.ms ? fmtMinutes(v.ms) : '沒有紀錄');
      const col = el('button', {
        type: 'button',
        class: 'mtn__col' + (sel ? ' is-selected' : ''),
        dataset: { day: v.key },
        title: desc + '（撳一下睇當日詳情）',
        'aria-label': desc + '，查看當日詳情',
        'aria-pressed': sel ? 'true' : 'false'
      });
      const bar = el('span', { class: 'mtn__bar' + (v.ms ? '' : ' is-empty') });
      bar.style.setProperty('--h', pct + '%');
      if (v.ms) bar.appendChild(el('span', { class: 'mtn__cap', text: String(Math.round(v.ms / 60000)) }));
      col.appendChild(bar);
      col.addEventListener('click', function () { if (onPick) onPick(v.key); });
      bars.appendChild(col);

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

  /* 較新／較舊嘅「有資料日子」（ctx.orderedDays 新至舊）*/
  function stepDay(ctx, dir) {
    const cur = dayMs(ctx.selected);
    const list = ctx.orderedDays;
    if (!isFinite(cur)) return null;
    if (dir === 'newer') {
      for (let i = list.length - 1; i >= 0; i--) { if (dayMs(list[i]) > cur) return list[i]; }
    } else {
      for (let i = 0; i < list.length; i++) { if (dayMs(list[i]) < cur) return list[i]; }
    }
    return null;
  }

  /* 每日詳情：摘要 + 科目分佈 + 逐節時間線（可刪單條）+ 當日完成任務 + 自訂任務紀錄 */
  function buildDayDetail(day, ctx) {
    const entries = ctx.byDay[day] || [];
    const tasks = ctx.tasksByDay[day] || [];
    const totalMs = entries.reduce(function (s, e) { return s + e.ms; }, 0);
    const wrap = el('div', { class: 'day', id: 'day-detail', tabindex: '-1' });

    /* 標題 + 較舊／較新 */
    const newer = stepDay(ctx, 'newer');
    const older = stepDay(ctx, 'older');
    const rel = relDayLabel(day);
    const titleRow = el('div', { class: 'day__head' }, [
      el('div', {}, [
        el('p', { class: 'day__kicker', text: 'DAY DETAILS · 每日詳情' }),
        el('h3', { class: 'day__date' }, [
          el('span', { text: fmtDayTitle(day) }),
          rel ? el('span', { class: 'day__rel', text: rel }) : null
        ])
      ])
    ]);
    const nav = el('div', { class: 'day__nav' });
    const olderBtn = el('button', {
      type: 'button', class: 'day__navbtn', dataset: { dayNav: 'older' },
      text: '‹ 較舊', disabled: !older,
      'aria-label': older ? ('較舊嘅一日：' + fmtDayTitle(older)) : '冇更早嘅紀錄'
    });
    const newerBtn = el('button', {
      type: 'button', class: 'day__navbtn', dataset: { dayNav: 'newer' },
      text: '較新 ›', disabled: !newer,
      'aria-label': newer ? ('較新嘅一日：' + fmtDayTitle(newer)) : '冇更新嘅紀錄'
    });
    olderBtn.addEventListener('click', function () { if (older) pickDay(older, { from: 'nav', nav: 'older' }); });
    newerBtn.addEventListener('click', function () { if (newer) pickDay(newer, { from: 'nav', nav: 'newer' }); });
    nav.appendChild(olderBtn);
    nav.appendChild(newerBtn);
    titleRow.appendChild(nav);
    wrap.appendChild(titleRow);

    /* 摘要四格 */
    const subs = {};
    entries.forEach(function (en) {
      const s = subjectOf(en.rec);
      subs[s] = (subs[s] || 0) + en.ms;
    });
    const subKeys = Object.keys(subs).sort(function (a, b) { return subs[b] - subs[a]; });
    const firstStart = entries.length ? entries[0].start : 0;
    const lastEnd = entries.length ? Math.max.apply(null, entries.map(function (e) { return e.ts; })) : 0;
    const spanTxt = entries.length ? hkTime(firstStart) + '–' + hkTime(lastEnd) : '—';
    const summary = el('div', { class: 'day__summary' });
    [
      ['總時長', totalMs ? fmtMinutes(totalMs) : '—'],
      ['節數', entries.length ? entries.length + ' 節' : '—'],
      ['科目', subKeys.length ? subKeys.length + ' 科' : '—'],
      ['學習時段', spanTxt]
    ].forEach(function (pair) {
      summary.appendChild(el('div', { class: 'day__cell' }, [
        el('span', { class: 'day__cell-label', text: pair[0] }),
        el('strong', { class: 'day__cell-value', text: pair[1] })
      ]));
    });
    wrap.appendChild(summary);

    /* 1. 計時明細 */
    const sec1 = el('section', { class: 'day-sec', 'aria-label': '計時明細' });
    sec1.appendChild(el('h4', { class: 'day-sec__title' }, [
      el('span', { text: '⏱ 計時明細' }),
      el('span', { class: 'day-sec__meta', text: entries.length ? entries.length + ' 節 · ' + fmtMinutes(totalMs) : '0 節' })
    ]));
    if (!entries.length) {
      sec1.appendChild(el('p', { class: 'day-empty', text: '當日未有學習紀錄。' }));
    } else {
      const subsBox = el('div', { class: 'day-subs', 'aria-label': '科目時間分佈' });
      const maxSub = Math.max.apply(null, subKeys.map(function (k) { return subs[k]; }).concat([1]));
      subKeys.forEach(function (sub) {
        const ms = subs[sub];
        const pct = totalMs ? Math.round(ms / totalMs * 100) : 0;
        const track = el('span', { class: 'day-sub__track', 'aria-hidden': 'true' });
        const fill = el('span', { class: 'day-sub__fill' });
        fill.style.width = Math.max(4, Math.round(ms / maxSub * 100)) + '%';
        fill.style.background = subjectColor(sub);
        track.appendChild(fill);
        subsBox.appendChild(el('div', { class: 'day-sub' }, [
          el('span', { class: 'day-sub__name', text: sub }),
          track,
          el('span', { class: 'day-sub__val', text: fmtMinutes(ms) + (pct ? ' · ' + pct + '%' : '') })
        ]));
      });
      sec1.appendChild(subsBox);

      const rows = el('ul', { class: 'day-rows' });
      entries.forEach(function (en) {
        const r = en.rec;
        const isTask = r.source === 'task';
        const isCustom = r.source === 'custom';
        const subj = subjectOf(r);
        const timeTxt = hkTime(en.start) + '–' + hkTime(en.ts);
        const label = (typeof r.label === 'string') ? r.label.trim() : '';
        const del = el('button', {
          type: 'button', class: 'day-row__del', title: '刪除呢一節紀錄',
          'aria-label': '刪除 ' + timeTxt + ' ' + subj + ' ' + fmtMinutes(en.ms) + ' 嘅紀錄',
          text: '✕'
        });
        del.addEventListener('click', function () { deleteEntry(en); });
        const tagCls = isTask ? 'day-tag--task' : (isCustom ? 'day-tag--custom' : 'day-tag--timer');
        const tagTxt = isTask
          ? ('任務' + (label ? ' · ' + label : ''))
          : (isCustom ? ('自訂任務' + (label ? ' · ' + label : '')) : ('手動計時' + (label ? ' · ' + label : '')));
        rows.appendChild(el('li', { class: 'day-row' + (isTask ? ' is-task' : '') + (isCustom ? ' is-custom' : '') }, [
          el('span', { class: 'day-row__time', text: timeTxt }),
          el('span', { class: 'day-row__main' }, [
            el('span', { class: 'day-row__subject', text: subj }),
            el('span', { class: 'day-tag ' + tagCls, text: tagTxt })
          ]),
          el('strong', { class: 'day-row__dur', text: fmtMinutes(en.ms) }),
          del
        ]));
      });
      sec1.appendChild(rows);
    }
    wrap.appendChild(sec1);

    /* 2. 當日完成任務（來自任務欄 proofs）*/
    const sec2 = el('section', { class: 'day-sec', 'aria-label': '當日完成任務' });
    const xpSum = tasks.reduce(function (s, t) { return s + (t.xp || 0); }, 0);
    sec2.appendChild(el('h4', { class: 'day-sec__title' }, [
      el('span', { text: '📜 當日完成任務' }),
      el('span', { class: 'day-sec__meta', text: tasks.length ? tasks.length + ' 項 · +' + xpSum + ' XP' : '0 項' })
    ]));
    if (!tasks.length) {
      sec2.appendChild(el('p', { class: 'day-empty', text: '當日未有任務交付紀錄。' }));
    } else {
      const ul = el('ul', { class: 'day-tasks' });
      tasks.forEach(function (t) {
        const head = el('div', { class: 'day-task__head' }, [
          el('span', { class: 'day-task__time', text: t.at ? hkTime(t.at) : '—' }),
          el('span', { class: 'day-task__title', text: t.title }),
          el('span', {
            class: 'day-chip day-chip--' + t.kind,
            text: t.kindLabel + (t.subLabel ? ' · ' + t.subLabel : '')
          })
        ]);
        if (t.nth > 1) head.appendChild(el('span', { class: 'day-chip', text: '第 ' + t.nth + ' 次' }));
        if (t.n > 0) head.appendChild(el('span', { class: 'day-task__n', text: fmtNum(t.n) + (t.unit ? ' ' + t.unit : '') }));
        if (t.xp) head.appendChild(el('span', { class: 'day-task__xp', text: '+' + t.xp + ' XP' }));
        if (t.reward) head.appendChild(el('span', { class: 'day-task__coin', text: '+' + t.reward + ' 🪙' }));
        const li = el('li', { class: 'day-task' }, [head]);
        if (t.note) li.appendChild(el('p', { class: 'day-task__note', text: t.note }));
        else if (t.hasShot) li.appendChild(el('p', { class: 'day-task__note day-task__note--muted', text: '📎 已附截圖證明' }));
        ul.appendChild(li);
      });
      sec2.appendChild(ul);
    }
    wrap.appendChild(sec2);

    /* 3. 自訂任務文字紀錄 */
    const sec3 = el('section', {
      class: 'day-sec day-sec--custom', 'aria-label': '自訂任務文字紀錄',
      dataset: { dayCustom: '1', day: day, dayKind: 'custom' }
    });
    paintRecordsInto(sec3, day, 'custom');
    wrap.appendChild(sec3);

    /* 4. 手動計時文字紀錄（手動計時完成後上載相片憑證，source: manual-timer）*/
    const sec4 = el('section', {
      class: 'day-sec day-sec--manual', 'aria-label': '手動計時文字紀錄',
      dataset: { dayManual: '1', day: day, dayKind: 'manual' }
    });
    paintRecordsInto(sec4, day, 'manual');
    wrap.appendChild(sec4);

    return wrap;
  }

  function focusSel(sel) {
    const node = document.querySelector(sel);
    if (!node) return;
    try { node.focus({ preventScroll: true }); } catch (e) { try { node.focus(); } catch (e2) { /* ignore */ } }
  }

  /* 揀一日睇詳情（由柱狀圖、每日列表或者上一日／下一日按鈕）*/
  function pickDay(day, opts) {
    opts = opts || {};
    if (!parseDay(day)) return;
    selectedDay = day;
    renderLog(activeLog);
    const detail = document.getElementById('day-detail');
    if (detail && opts.from !== 'nav') {
      try {
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        detail.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: opts.from === 'row' ? 'start' : 'nearest' });
      } catch (e) { try { detail.scrollIntoView(); } catch (e2) { /* ignore */ } }
    }
    if (opts.from === 'bar') focusSel('.mtn__col[data-day="' + day + '"]');
    else if (opts.from === 'row') focusSel('.dayrow[data-day="' + day + '"]');
    else if (opts.from === 'nav') {
      const nb = document.querySelector('.day__navbtn[data-day-nav="' + opts.nav + '"]');
      if (nb && !nb.disabled) focusSel('.day__navbtn[data-day-nav="' + opts.nav + '"]');
      else if (detail) { try { detail.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }

  /* 單條刪除（例如誤打卡）；任務來源嘅紀錄會額外提示唔影響任務 XP／完成狀態 */
  async function deleteEntry(en) {
    const log = activeLog || [];
    const i = log.indexOf(en.rec);
    if (i < 0) return;
    let msg = '刪除呢一節紀錄？\n' + hkTime(en.start) + '–' + hkTime(en.ts) + ' · ' + subjectOf(en.rec) + ' · ' + fmtMinutes(en.ms);
    if (en.rec.source === 'task') {
      msg += '\n\n呢筆嚟自任務交付：刪除只會扣返溫習時數，唔會影響任務 XP 或完成狀態。';
    } else if (en.rec.source === 'custom') {
      msg += '\n\n呢筆嚟自自訂任務嘅學習時間：刪除只會扣返溫習時數，唔會影響自訂任務文字紀錄。';
    }
    if (!window.confirm(msg)) return;
    const next = log.slice();
    next.splice(i, 1);
    renderLog(next);
    const r = await saveLog(next);
    if (!r.ok) setSyncStatus('刪除已記錄，但上傳失敗：' + r.error, 'error');
  }

  /* 每日列表（有計時紀錄或者有任務交付嘅日子）*/
  function buildDayList(ctx) {
    const box = el('div', { class: 'day-list' });
    const totalDays = ctx.orderedDays.length;
    box.appendChild(el('h3', { class: 'day-list__title' }, [
      el('span', { text: '🗂 每日列表' }),
      el('small', { text: '共 ' + totalDays + ' 日有紀錄 · 撳一日睇詳情' })
    ]));
    if (!totalDays) {
      box.appendChild(el('p', { class: 'day-empty', text: CFG.emptyRecordText || '還沒有紀錄。' }));
      return box;
    }
    const rows = el('div', { class: 'day-list__rows' });
    ctx.orderedDays.slice(0, dayListLimit).forEach(function (d) {
      const entries = ctx.byDay[d] || [];
      const tasks = ctx.tasksByDay[d] || [];
      const totalMs = entries.reduce(function (s, e) { return s + e.ms; }, 0);
      const subMs = {};
      entries.forEach(function (en) {
        const s = subjectOf(en.rec);
        subMs[s] = (subMs[s] || 0) + en.ms;
      });
      const subs = Object.keys(subMs).sort(function (a, b) { return subMs[b] - subMs[a]; });
      const p = parseDay(d);
      const rel = relDayLabel(d);
      const btn = el('button', {
        type: 'button',
        class: 'dayrow' + (d === ctx.selected ? ' is-selected' : ''),
        dataset: { day: d },
        'aria-pressed': d === ctx.selected ? 'true' : 'false',
        'aria-label': fmtDayTitle(d) + '，' + (totalMs ? fmtMinutes(totalMs) : '冇計時紀錄') +
          (tasks.length ? '，完成 ' + tasks.length + ' 項任務' : '') + '，查看當日詳情'
      });
      btn.appendChild(el('span', { class: 'dayrow__date' }, [
        el('strong', { text: p.m + '/' + p.d }),
        el('small', { text: '週' + weekdayOf(d) })
      ]));
      if (rel) btn.appendChild(el('span', { class: 'dayrow__rel', text: rel }));
      const chips = el('span', { class: 'dayrow__chips' });
      subs.slice(0, 3).forEach(function (s) {
        const dot = el('i', { 'aria-hidden': 'true' });
        dot.style.background = subjectColor(s);
        chips.appendChild(el('span', { class: 'dayrow__chip' }, [dot, s]));
      });
      if (subs.length > 3) chips.appendChild(el('span', { class: 'dayrow__chip', text: '+' + (subs.length - 3) }));
      if (tasks.length) chips.appendChild(el('span', { class: 'dayrow__chip dayrow__chip--task', text: '任務 ' + tasks.length }));
      btn.appendChild(chips);
      if (entries.length) btn.appendChild(el('span', { class: 'dayrow__meta', text: entries.length + ' 節' }));
      btn.appendChild(el('strong', { class: 'dayrow__dur', text: totalMs ? fmtMinutes(totalMs) : '—' }));
      btn.appendChild(el('span', { class: 'dayrow__caret', 'aria-hidden': 'true', text: '›' }));
      btn.addEventListener('click', function () { pickDay(d, { from: 'row' }); });
      rows.appendChild(btn);
    });
    box.appendChild(rows);
    if (totalDays > dayListLimit) {
      const more = el('button', {
        type: 'button', class: 'day-list__more',
        text: '顯示更多日子（仲有 ' + (totalDays - dayListLimit) + ' 日）'
      });
      more.addEventListener('click', function () {
        dayListLimit += DAY_LIST_STEP;
        renderLog(activeLog);
        focusSel('.day-list__more');
      });
      box.appendChild(more);
    }
    return box;
  }

  function renderLog(logOverride, opts) {
    opts = opts || {};
    const box = document.getElementById('study-log');
    if (!box) return;
    let log = Array.isArray(logOverride) ? logOverride : currentLog();
    if (!Array.isArray(log)) log = [];
    activeLog = log;
    box.innerHTML = '';

    const today = ymd(hkParts());
    const weekStart = ymd(mondayOf(hkParts()));
    const totals = {};
    const byDay = {};
    let todayMs = 0, weekMs = 0, totalMs = 0;
    log.forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      const ts = Number(r.ts) || 0;
      if (!ts) return;
      const ms = Math.max(0, Number(r.ms) || 0);
      const day = hkDayKey(ts);
      totals[day] = (totals[day] || 0) + ms;
      totalMs += ms;
      if (day === today) todayMs += ms;
      if (day >= weekStart) weekMs += ms;
      (byDay[day] || (byDay[day] = [])).push({ rec: r, day: day, ts: ts, ms: ms, start: Math.max(0, ts - ms) });
    });
    Object.keys(byDay).forEach(function (d) {
      byDay[d].sort(function (a, b) { return a.start - b.start || a.ts - b.ts; });
    });

    /* hero 的 issue 細線：今日時長＋連續日數 */
    const heroToday = document.getElementById('sr-today');
    if (heroToday) {
      const stk = streakDays(totals);
      heroToday.textContent = '今日 ' + fmtMinutes(todayMs) + (stk > 0 ? '・連續 ' + stk + ' 日' : '');
    }

    if (!taskCatalog) taskCatalog = buildTaskCatalog();
    const tasksByDay = indexTaskProofs(taskCatalog);
    const daySet = {};
    Object.keys(byDay).forEach(function (d) { daySet[d] = true; });
    Object.keys(tasksByDay).forEach(function (d) { daySet[d] = true; });
    const orderedDays = Object.keys(daySet).sort().reverse();

    if (opts.resetDay) { selectedDay = null; dayListLimit = DAY_LIST_STEP; }
    if (!selectedDay || !parseDay(selectedDay)) {
      selectedDay = orderedDays.indexOf(today) >= 0 ? today : (orderedDays[0] || today);
    }
    const sel = selectedDay;

    const wrap = el('div', { class: 'daily' });
    wrap.appendChild(el('p', { class: 'daily__kicker', text: 'SESSION LOG' }));
    wrap.appendChild(el('h2', { class: 'daily__title' }, [
      el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: '📖' }),
      el('span', { text: CFG.recordTitle || '打卡紀錄' })
    ]));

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

    /* 山峰圖（每根柱可撳揀日）+ 連續環 並排 */
    const visual = el('div', { class: 'focus__visual' });
    visual.appendChild(buildMountain(totals, CFG.chartDays || 30, sel, function (day) {
      pickDay(day, { from: 'bar' });
    }));
    visual.appendChild(buildStreakRing(streakDays(totals), CFG.streakGoal || 30));
    wrap.appendChild(visual);

    if (!log.length && !orderedDays.length) {
      /* 完全冇紀錄：保持原本清爽嘅空狀態 */
      wrap.appendChild(el('p', { class: 'reader__hint', text: CFG.emptyRecordText || '還沒有紀錄。' }));
      box.appendChild(wrap);
      logSection = wrap;
      return;
    }

    const ctx = { byDay: byDay, tasksByDay: tasksByDay, today: today, orderedDays: orderedDays, selected: sel };
    wrap.appendChild(buildDayDetail(sel, ctx));
    wrap.appendChild(buildDayList(ctx));

    if (log.length) {
      const clearBtn = el('button', {
        class: 'focus__clear', type: 'button', text: CFG.clearLabel || '清除紀錄'
      });
      clearBtn.addEventListener('click', async function () {
        if (!window.confirm(CFG.clearConfirm || '確定清除所有紀錄？')) return;
        selectedDay = null;
        dayListLimit = DAY_LIST_STEP;
        renderLog([]);
        const r = await saveLog([]);
        if (!r.ok) setSyncStatus('清除失敗：' + r.error, 'error');
      });
      wrap.appendChild(clearBtn);
    }

    box.appendChild(wrap);
    logSection = wrap;
    /* 自訂任務文字紀錄：登入後按日向雲端拎（有快取就即刻顯示）*/
    ensureCustom(sel);
  }

  /* ── 同步狀態列 / 登入 ─────────────────────────────────────────────── */
  function renderSyncBar() {
    const sub = document.querySelector('.subhead') || document.getElementById('banner');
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
        invalidateCustom();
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
        invalidateCustom();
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

    /* 任務交付（study-tasks.js）會加溫習時數紀錄並派呢個 event，即時重畫 */
    document.addEventListener('ciallo:studylog-updated', function (ev) {
      const logs = (ev && ev.detail && Array.isArray(ev.detail.logs)) ? ev.detail.logs : readCache();
      cloudLog = logs;
      selectedDay = ymd(hkParts()); /* 有新交付／打卡：跳返今日詳情 */
      renderLog(logs);
    });

    /* 任務欄交付／接取／雲端合併（study-tasks.js）：更新「當日完成任務」，保留而家睇緊嘅日子 */
    document.addEventListener('ciallo:tasks-updated', function () {
      renderLog(activeLog);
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
        /* 自訂任務文字紀錄喺背景再拉一次（保留舊資料直到有新結果）*/
        if (selectedDay) ensureCustom(selectedDay, true);
      }, 220);
    }
    window.addEventListener('focus', scheduleRefresh);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) scheduleRefresh(); });
    document.addEventListener('ciallo:studysync-changed', function (ev) {
      const loggedIn = !!(ev && ev.detail && ev.detail.loggedIn);
      if (!loggedIn) {
        /* 登出：即刻收起自訂任務紀錄 */
        invalidateCustom();
        renderLog(activeLog);
        return;
      }
      invalidateCustom();
      scheduleRefresh();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

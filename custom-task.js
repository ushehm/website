/* ============================================================================
 *  custom-task.js — 自訂任務：極簡相片上載（可選打字說明）+ 文字紀錄時間線
 * ----------------------------------------------------------------------------
 *  只喺 custom-task.html 載入（<body data-study-page="custom">）。
 *  頁首／頁尾由 study-core.js 產生；呢個檔案負責 #custom-task-app：
 *    1. 登入狀態（重用 StudySync token localStorage['ciallo:studySync:token']）
 *    2. 影相／揀相／拖放 → 前端 canvas 壓縮 JPEG ≤1600px、<2MB → POST /proofs/upload
 *    3. 待 AI 辨識清單（GET /proofs/pending）
 *    4. 文字紀錄時間線（GET /records、DELETE /records?id=）
 *  唯一文字輸入係可選「打字說明」textarea（#ct-note，≤200 字，留空照上傳）；
 *  有寫就加 header X-Proof-Note（URL-encoded）畀 Worker 存喺相片 metadata。
 *  可選「學習時間」（#ct-minutes，1–600 分鐘，留空照上傳）：有填就加 header
 *  X-Proof-Study-Minutes，成功上傳後同步加一條 Study Room 打卡紀錄
 *  （ciallo:studyRoom:v1，subject「自訂任務」、source「custom」、refId「ct:<proofId>」；
 *   經 /data GET→追加→PUT；失敗入 ciallo:customStudyPending 佇列，focus／載入時重試）。
 *  所有文字用 textContent 插入，唔用 innerHTML 塞紀錄內容。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.customTask) || {};
  const SR = (D && D.studyRoom) || {};
  const API = String(SR.syncApiUrl || '').replace(/\/$/, '');
  const TOKEN_KEY = 'ciallo:studySync:token';
  const MAX_UPLOAD = 2 * 1024 * 1024;     /* Worker 硬上限 2MB */
  const MAX_INPUT = 25 * 1024 * 1024;     /* 原始檔上限（壓縮前） */
  const MAX_SIDE = 1600;                  /* 壓縮後最長邊 */
  const PENDING_SHOW = 8;                 /* 待辨識清單最多顯示幾行 */
  const MAX_NOTE = 200;                   /* 可選打字說明上限（Worker 亦會再截） */
  const MAX_STUDY_MIN = 600;              /* 可選學習時間上限（分鐘；Worker 同樣 1–600） */
  const QUICK_MINUTES = [15, 30, 45, 60, 90];
  const STUDY_LOG_KEY = 'ciallo:studyRoom:v1';        /* 同 study-room.js 共用嘅打卡快取 */
  const STUDY_QUEUE_KEY = 'ciallo:customStudyPending'; /* 未成功寫入打卡嘅學習時間佇列 */
  const STUDY_SUBJECT = '自訂任務';

  const root = document.getElementById('custom-task-app');
  if (!root) return;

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

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return b + ' B';
  }

  /* 任何 timestamp → 香港時間字串 YYYY-MM-DD HH:mm */
  function hkDateTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(d);
    const g = function (t) { return (parts.find(function (p) { return p.type === t; }) || {}).value || ''; };
    return g('year') + '-' + g('month') + '-' + g('day') + ' ' + g('hour') + ':' + g('minute');
  }

  function recDateTime(rec) {
    if (!rec) return '';
    if (rec.date && rec.time) return rec.date + ' ' + String(rec.time).slice(0, 5);
    return hkDateTime(rec.at);
  }

  /* ── API 小工具：自動帶 Bearer token，統一錯誤分類 ───────────────────── */
  async function apiFetch(path, options) {
    const token = getToken();
    if (!token) return { ok: false, auth: true, error: '請先喺 Study Room 登入同步。' };
    if (!API) return { ok: false, error: '未設定同步 API 網址。' };
    const opts = Object.assign({}, options || {});
    opts.headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + token });
    let res;
    try {
      res = await fetch(API + path, opts);
    } catch (e) {
      return { ok: false, network: true, error: '連唔到雲端，請檢查網絡。' };
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* 忽略 */ }
    if (!res.ok) {
      return {
        ok: false, status: res.status, auth: res.status === 401,
        error: (data && data.error) || ('HTTP ' + res.status)
      };
    }
    return Object.assign({ ok: true }, data || {});
  }

  /* ── 相片壓縮：canvas JPEG，最長邊 ≤1600px、盡量 ≤600KB、一定 <2MB ──── */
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
      try {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch (e) { /* 試 fallback */ }
    }
    try { return await loadImageFallback(file); } catch (e) { throw new Error('decode'); }
  }

  function canvasBlob(canvas, quality) {
    return new Promise(function (resolve) {
      try {
        canvas.toBlob(function (b) { resolve(b); }, 'image/jpeg', quality);
      } catch (e) { resolve(null); }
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
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('compress');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(src, 0, 0, cw, ch);
        const blob = await canvasBlob(canvas, a.q);
        if (!blob) continue;
        if (!best || blob.size < best.blob.size) {
          best = { blob: blob, width: cw, height: ch, quality: a.q };
        }
        if (blob.size <= 600 * 1024) break;
      }
    } finally {
      if (src && src.close) { try { src.close(); } catch (e) { /* 忽略 */ } }
    }
    if (!best || !best.blob || best.blob.size > MAX_UPLOAD) throw new Error('compress');
    return best;
  }

  function friendlyError(err) {
    const m = err && err.message;
    if (m === 'type') return '只接受相片檔案（JPG／PNG 等）。';
    if (m === 'big') return '相片太大（上限 25MB），請揀細啲嘅相。';
    if (m === 'decode') return '讀唔到呢張相（格式唔支援）。請試 JPG 或 PNG。';
    if (m === 'compress') return '壓縮唔到相片（或者壓完仍然太大），請試另一張。';
    if (m === 'empty') return '冇揀到相片。';
    return '處理相片失敗，請再試。';
  }

  async function uploadProof(blob, note, minutes) {
    const token = getToken();
    if (!token) return { ok: false, auth: true, error: '請先去 Study Room 登入同步，返嚟再上載。' };
    const headers = { 'Content-Type': 'image/jpeg', 'Authorization': 'Bearer ' + token };
    if (note) headers['X-Proof-Note'] = encodeURIComponent(note);
    if (minutes > 0) headers['X-Proof-Study-Minutes'] = String(minutes);
    let res;
    try {
      res = await fetch(API + '/proofs/upload', {
        method: 'POST',
        headers: headers,
        body: blob
      });
    } catch (e) {
      return { ok: false, network: true, error: '連唔到雲端，請檢查網絡。' };
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* 忽略 */ }
    if (!res.ok) {
      if (res.status === 401) return { ok: false, auth: true, error: '登入已過期，請去 Study Room 重新登入。' };
      if (res.status === 413) return { ok: false, error: '相片太大（伺服器上限 2MB）。' };
      if (res.status === 415) return { ok: false, error: '伺服器只接受 JPEG 相片。' };
      return { ok: false, status: res.status, error: (data && data.error) || ('上傳失敗（HTTP ' + res.status + '）') };
    }
    return { ok: true, data: data || {} };
  }

  /* ── 狀態 ─────────────────────────────────────────────────────────────── */
  let uploading = false;
  let authError = false;
  let lastToken = getToken();
  let uploadSeq = 0;
  let previewUrl = '';
  let pendingSeq = 0;
  let recordsSeq = 0;
  let refreshTimer = null;

  /* ── 登入狀態列 ───────────────────────────────────────────────────────── */
  const authBar = el('div', { class: 'ct-auth', role: 'status' });

  /* ── 上載卡片 ─────────────────────────────────────────────────────────── */
  const uploadCard = el('section', { class: 'ct-card ct-card--upload', 'aria-labelledby': 'ct-upload-title' });
  uploadCard.appendChild(el('div', { class: 'ct-card__head' }, [
    el('h2', { class: 'ct-card__title', id: 'ct-upload-title' }, [
      el('span', { 'aria-hidden': 'true', text: '📷' }),
      el('span', { text: '上載相片憑證' })
    ]),
    el('p', { class: 'ct-card__desc', text: '影低你而家做緊嘅嘢；可以揀打幾句說明（唔打都得）。揀相／影相之後自動壓縮上傳，AI 會喺背景辨識。相片辨識完即刪，唔會保留。' })
  ]));

  /* 可選打字說明：可以留空，AI 會自己睇相；有寫就一齊送去畀 AI 參考，並顯示喺紀錄 */
  const noteInput = el('textarea', {
    class: 'ct-note__area', id: 'ct-note', rows: '2', maxlength: String(MAX_NOTE),
    placeholder: '可選：打幾句說明今次做咗咩（例如：做咗邊份練習／睇咗邊章）… 唔打都得，AI 會自己睇相',
    'aria-label': '可選打字說明'
  });
  const noteCount = el('span', { class: 'ct-note__count', 'aria-hidden': 'true', text: '0 / ' + MAX_NOTE });
  noteInput.addEventListener('input', function () {
    noteCount.textContent = noteInput.value.length + ' / ' + MAX_NOTE;
  });
  uploadCard.appendChild(el('div', { class: 'ct-note' }, [
    el('div', { class: 'ct-note__head' }, [
      el('label', { class: 'ct-note__label', 'for': 'ct-note', text: '打字說明（可選）' }),
      noteCount
    ]),
    noteInput
  ]));

  /* 可選學習時間（分鐘）：可以留空；有填先計入 Study Room 打卡學習時數 */
  const minInput = el('input', {
    class: 'ct-min__input', id: 'ct-minutes', type: 'text', inputmode: 'numeric',
    pattern: '[0-9]*', maxlength: '3', autocomplete: 'off', placeholder: '例如 30',
    'aria-label': '可選學習時間（分鐘）'
  });
  const minChips = [];
  const minChipBox = el('div', { class: 'ct-quick', role: 'group', 'aria-label': '快速填學習時間（分鐘）' });
  QUICK_MINUTES.forEach(function (n) {
    const chip = el('button', {
      type: 'button', class: 'ct-quick__chip', dataset: { min: String(n) },
      'aria-pressed': 'false', text: n + ' 分鐘'
    });
    chip.addEventListener('click', function () {
      setStudyMinutes(minInput.value.trim() === String(n) ? '' : String(n));
    });
    minChips.push(chip);
    minChipBox.appendChild(chip);
  });
  minInput.addEventListener('input', function () {
    const clean = minInput.value.replace(/\D+/g, '').slice(0, 3);
    if (clean !== minInput.value) minInput.value = clean;
    syncMinChips();
  });
  uploadCard.appendChild(el('div', { class: 'ct-min' }, [
    el('div', { class: 'ct-note__head' }, [
      el('label', { class: 'ct-note__label', 'for': 'ct-minutes', text: '學習時間（可選）' }),
      el('span', { class: 'ct-min__unit', text: '分鐘 · 1–600' })
    ]),
    el('div', { class: 'ct-min__row' }, [minInput, minChipBox]),
    el('p', { class: 'ct-min__hint', text: '可選：填咗會計入 Study Room 打卡學習時間（科目「自訂任務」）；留空都得，唔會影響上傳。' })
  ]));

  function syncMinChips() {
    const v = minInput.value.trim();
    minChips.forEach(function (c) {
      const on = v !== '' && c.dataset.min === v;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setStudyMinutes(v) {
    minInput.value = v == null ? '' : String(v);
    syncMinChips();
  }
  function readStudyMinutes() {
    const raw = minInput.value.trim();
    if (!raw) return { minutes: 0, error: '' };
    if (!/^\d+$/.test(raw)) return { minutes: 0, error: 'bad' };
    const n = parseInt(raw, 10);
    if (!(n >= 1 && n <= MAX_STUDY_MIN)) return { minutes: 0, error: 'range' };
    return { minutes: n, error: '' };
  }

  const camInput = el('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'ct-file', id: 'ct-cam-input', tabindex: '-1', 'aria-hidden': 'true' });
  const pickInput = el('input', { type: 'file', accept: 'image/*', class: 'ct-file', id: 'ct-pick-input', tabindex: '-1', 'aria-hidden': 'true' });
  camInput.hidden = true;
  pickInput.hidden = true;

  const cameraBtn = el('button', { type: 'button', class: 'ct-btn ct-btn--primary ct-big', id: 'ct-camera-btn' }, [
    el('span', { 'aria-hidden': 'true', text: '📷' }),
    el('span', { text: '影相' })
  ]);
  const pickBtn = el('button', { type: 'button', class: 'ct-btn ct-btn--ghost ct-big', id: 'ct-pick-btn' }, [
    el('span', { 'aria-hidden': 'true', text: '🖼' }),
    el('span', { text: '揀相片' })
  ]);
  uploadCard.appendChild(el('div', { class: 'ct-actions' }, [cameraBtn, pickBtn]));

  const previewImg = el('img', { class: 'ct-preview__img', alt: '已揀選相片預覽' });
  const previewMeta = el('span', { class: 'ct-preview__meta', text: '' });
  const preview = el('div', { class: 'ct-preview' }, [previewImg, previewMeta]);
  preview.hidden = true;
  uploadCard.appendChild(preview);

  const drop = el('div', {
    class: 'ct-drop', id: 'ct-drop', role: 'button', tabindex: '0',
    'aria-label': '拖放相片到呢度，或者撳呢度揀相片'
  }, [
    el('span', { class: 'ct-drop__icon', 'aria-hidden': 'true', text: '🖼' }),
    el('span', { class: 'ct-drop__text', text: '拖一張相入嚟，或者撳上面「影相／揀相片」' }),
    el('span', { class: 'ct-drop__hint', text: '上傳前自動壓縮成 JPEG（最長邊 ≤1600px、< 2MB）；相片辨識後即刪。' })
  ]);
  uploadCard.appendChild(drop);

  const statusEl = el('p', { class: 'ct-status', id: 'ct-status', role: 'status', 'aria-live': 'polite' });
  uploadCard.appendChild(statusEl);
  uploadCard.appendChild(camInput);
  uploadCard.appendChild(pickInput);

  /* ── 待 AI 辨識卡片 ───────────────────────────────────────────────────── */
  const pendingCountEl = el('span', { class: 'ct-badge', id: 'ct-pending-count', text: '—' });
  const pendingRefreshBtn = el('button', { type: 'button', class: 'ct-btn ct-btn--sm ct-btn--ghost', id: 'ct-pending-refresh', text: '🔄 重新整理' });
  const pendingBody = el('div', { class: 'ct-pending', id: 'ct-pending' });
  const pendingCard = el('section', { class: 'ct-card', 'aria-labelledby': 'ct-pending-title' }, [
    el('div', { class: 'ct-card__head ct-card__head--row' }, [
      el('h2', { class: 'ct-card__title', id: 'ct-pending-title' }, [
        el('span', { 'aria-hidden': 'true', text: '⏳' }),
        el('span', { text: '待 AI 辨識' })
      ]),
      el('div', { class: 'ct-card__tools' }, [pendingCountEl, pendingRefreshBtn])
    ]),
    pendingBody
  ]);

  /* ── 文字紀錄卡片 ─────────────────────────────────────────────────────── */
  const recordsMetaEl = el('span', { class: 'ct-muted', id: 'ct-records-meta', text: '' });
  const recordsRefreshBtn = el('button', { type: 'button', class: 'ct-btn ct-btn--sm ct-btn--ghost', id: 'ct-records-refresh', text: '🔄 重新整理' });
  const recordsBody = el('div', { class: 'ct-records', id: 'ct-records' });
  const recordsCard = el('section', { class: 'ct-card', 'aria-labelledby': 'ct-records-title' }, [
    el('div', { class: 'ct-card__head ct-card__head--row' }, [
      el('h2', { class: 'ct-card__title', id: 'ct-records-title' }, [
        el('span', { 'aria-hidden': 'true', text: '📝' }),
        el('span', { text: '文字紀錄' })
      ]),
      el('div', { class: 'ct-card__tools' }, [recordsMetaEl, recordsRefreshBtn])
    ]),
    recordsBody
  ]);

  root.appendChild(authBar);
  root.appendChild(uploadCard);
  root.appendChild(pendingCard);
  root.appendChild(recordsCard);

  /* ── 狀態小工具 ───────────────────────────────────────────────────────── */
  function setStatus(kind, text) {
    statusEl.className = 'ct-status' + (kind ? ' is-' + kind : '') + (text ? '' : ' is-empty');
    statusEl.textContent = text || '';
  }

  function clearPreview() {
    if (previewUrl) {
      try { URL.revokeObjectURL(previewUrl); } catch (e) { /* 忽略 */ }
      previewUrl = '';
    }
    previewImg.removeAttribute('src');
    previewMeta.textContent = '';
    preview.hidden = true;
  }

  function showPreview(file) {
    clearPreview();
    try {
      previewUrl = URL.createObjectURL(file);
      previewImg.src = previewUrl;
      previewMeta.textContent = '已揀選：' + (file.name || '相片') + ' · ' + fmtSize(file.size) + '（上傳前會自動壓縮）';
      preview.hidden = false;
    } catch (e) {
      clearPreview();
    }
  }

  function canUpload() {
    return !!getToken() && !authError;
  }

  function setBusy(b) {
    const ok = canUpload();
    uploadCard.classList.toggle('is-busy', b);
    uploadCard.setAttribute('aria-busy', b ? 'true' : 'false');
    cameraBtn.disabled = b || !ok;
    pickBtn.disabled = b || !ok;
    drop.classList.toggle('is-disabled', b || !ok);
    drop.setAttribute('aria-disabled', (b || !ok) ? 'true' : 'false');
  }

  function renderAuth() {
    authBar.innerHTML = '';
    if (canUpload()) {
      authBar.className = 'ct-auth is-ok';
      authBar.appendChild(el('span', { class: 'ct-auth__dot', 'aria-hidden': 'true', text: '●' }));
      authBar.appendChild(el('span', { class: 'ct-auth__text', text: '已登入同步' }));
      authBar.appendChild(el('span', { class: 'ct-auth__hint', text: '相片上傳到雲端暫存（最多 15 日），AI 辨識完即刪。' }));
    } else {
      authBar.className = 'ct-auth is-guest';
      authBar.appendChild(el('span', { class: 'ct-auth__dot', 'aria-hidden': 'true', text: '●' }));
      authBar.appendChild(el('span', { class: 'ct-auth__text', text: authError ? '登入已過期或無效' : '未登入同步' }));
      authBar.appendChild(el('span', {
        class: 'ct-auth__hint',
        text: authError ? '請去 Study Room 重新登入，返嚟就可以繼續。' : '請先去 Study Room 登入，返嚟就可以影相／上載。'
      }));
      authBar.appendChild(el('a', { class: 'ct-btn ct-btn--sm ct-btn--primary', href: 'study-room.html', text: '去 Study Room 登入 →' }));
    }
    setBusy(uploading);
  }

  function checkTokenFresh() {
    const t = getToken();
    if (t !== lastToken) {
      lastToken = t;
      authError = false;
    }
  }

  /* ── 相片處理主流程 ───────────────────────────────────────────────────── */
  function handleFile(file) {
    if (!file || uploading) return;
    const seq = ++uploadSeq;
    const note = (noteInput.value || '').trim().slice(0, MAX_NOTE);
    if (!canUpload()) {
      setStatus('err', authError ? '登入已過期，請去 Study Room 重新登入。' : '請先去 Study Room 登入同步，返嚟再上載。');
      return;
    }
    const minRead = readStudyMinutes();
    if (minRead.error) {
      setStatus('err', '學習時間要係 1–600 分鐘嘅整數，或者留空（可選）。');
      return;
    }
    const minutes = minRead.minutes;
    if (file.type && !/^image\//i.test(file.type)) {
      setStatus('err', friendlyError({ message: 'type' }));
      return;
    }
    if (file.size > MAX_INPUT) {
      setStatus('err', friendlyError({ message: 'big' }));
      return;
    }

    uploading = true;
    setBusy(true);
    clearPreview();
    showPreview(file);
    setStatus('busy', '壓縮緊相片…');

    (async function () {
      try {
        const out = await compressImage(file);
        if (seq !== uploadSeq) return;
        previewMeta.textContent = '壓縮後：' + out.width + '×' + out.height + ' · ' + fmtSize(out.blob.size) + ' · JPEG' +
          (note ? ' · 附說明' : '') + (minutes ? ' · 學習 ' + minutes + ' 分鐘' : '');
        setStatus('busy', '上傳緊相片…');
        const r = await uploadProof(out.blob, note, minutes);
        if (seq !== uploadSeq) return;
        if (!r.ok) {
          if (r.auth) { authError = true; renderAuth(); loadPending(); loadRecords(); }
          setStatus('err', r.error || '上傳失敗，請再試。');
          return;
        }
        const extras = [];
        if (note) extras.push('已附上打字說明');
        if (minutes) extras.push('學習 ' + minutes + ' 分鐘');
        let okMsg = '已上傳' + (extras.length ? '（' + extras.join('、') + '）' : '') +
          '！AI 會自動辨識，之後喺下面「文字紀錄」睇到結果。';
        noteInput.value = '';
        noteCount.textContent = '0 / ' + MAX_NOTE;
        setStudyMinutes('');
        if (minutes) {
          queueStudyCredit(r.data && r.data.id, minutes, note);
          const cr = await flushStudyCredits();
          okMsg += (cr && cr.ok)
            ? ' 已計入今日打卡學習時間 ' + minutes + ' 分鐘。'
            : ' 學習時間已排隊，連線後會自動補記入打卡。';
        }
        setStatus('ok', okMsg);
        await Promise.all([loadPending(), loadRecords()]);
        setTimeout(function () {
          if (seq === uploadSeq && !uploading) clearPreview();
        }, 1400);
      } catch (err) {
        if (seq === uploadSeq) setStatus('err', friendlyError(err));
      } finally {
        if (seq === uploadSeq) {
          uploading = false;
          setBusy(false);
        }
      }
    })();
  }

  /* ── 待 AI 辨識清單 ───────────────────────────────────────────────────── */
  async function loadPending() {
    if (!canUpload()) {
      pendingCountEl.textContent = '—';
      pendingBody.innerHTML = '';
      pendingBody.appendChild(el('p', {
        class: 'ct-muted',
        text: authError ? '登入已過期，請去 Study Room 重新登入。' : '登入同步後先可以睇待辨識相片。'
      }));
      return;
    }
    const seq = ++pendingSeq;
    const r = await apiFetch('/proofs/pending?limit=200');
    if (seq !== pendingSeq) return;
    if (!r.ok) {
      if (r.auth) { authError = true; renderAuth(); }
      pendingCountEl.textContent = '—';
      pendingBody.innerHTML = '';
      pendingBody.appendChild(el('p', { class: 'ct-msg is-err', text: r.auth ? '登入已過期，請去 Study Room 重新登入。' : '載入待辨識清單失敗：' + r.error }));
      return;
    }
    /* 手動計時相片憑證（manual-timer）同時間表相片（timetable）各有自己頁面，唔屬自訂任務清單 */
    const allItems = Array.isArray(r.items) ? r.items : [];
    const items = allItems.filter(function (it) { return !it || (it.source !== 'manual-timer' && it.source !== 'timetable'); });
    const hiddenCount = allItems.length - items.length;
    const total = (typeof r.total === 'number') ? Math.max(0, r.total - hiddenCount) : items.length;
    pendingCountEl.textContent = total + ' 張';
    pendingBody.innerHTML = '';
    if (!items.length) {
      pendingBody.appendChild(el('p', { class: 'ct-muted', text: '暫時冇待辨識相片。上載之後會顯示喺呢度，等 AI 辨識完就會自動消失。' }));
      return;
    }
    const ul = el('ul', { class: 'ct-pendlist' });
    items.slice(0, PENDING_SHOW).forEach(function (it) {
      const when = hkDateTime(it.uploadedAt || it.uploaded);
      const rowMin = Number(it.studyMinutes) || 0;
      const row = el('li', { class: 'ct-pendrow' }, [
        el('span', { class: 'ct-pendrow__dot', 'aria-hidden': 'true', text: '📷' }),
        el('span', { class: 'ct-pendrow__time', text: when || '剛剛上載' }),
        el('span', { class: 'ct-pendrow__size', text: fmtSize(it.size) }),
        rowMin > 0 ? el('span', { class: 'ct-pendrow__min', text: '⏱ ' + rowMin + ' 分鐘' }) : null,
        el('span', { class: 'ct-pendrow__state', text: '等 AI 辨識' })
      ]);
      const rowNote = typeof it.note === 'string' ? it.note.trim() : '';
      if (rowNote) row.appendChild(el('span', { class: 'ct-pendrow__note', text: '📝 ' + rowNote }));
      ul.appendChild(row);
    });
    pendingBody.appendChild(ul);
    if (items.length > PENDING_SHOW) {
      pendingBody.appendChild(el('p', { class: 'ct-muted', text: '仲有 ' + (items.length - PENDING_SHOW) + ' 張未顯示。' }));
    }
    pendingBody.appendChild(el('p', { class: 'ct-muted ct-muted--sm', text: 'AI 未跑時相片最多留 15 日，之後會自動刪除。' }));
  }

  /* ── 文字紀錄時間線 ───────────────────────────────────────────────────── */
  function buildRecord(rec) {
    const li = el('li', { class: 'ct-rec', dataset: { id: rec.id || '' } });
    const delBtn = el('button', {
      type: 'button', class: 'ct-btn ct-btn--sm ct-btn--danger ct-rec__del',
      text: '🗑 刪除', 'aria-label': '刪除呢條文字紀錄'
    });
    const recMin = Number(rec.studyMinutes) || 0;
    const head = el('div', { class: 'ct-rec__head' }, [
      el('span', { class: 'ct-rec__time', text: recDateTime(rec) || '時間不詳' }),
      recMin > 0 ? el('span', { class: 'ct-chip ct-chip--min', text: '⏱ ' + recMin + ' 分鐘' }) : null,
      rec.activity ? el('span', { class: 'ct-chip ct-chip--act', text: rec.activity }) : null,
      rec.model ? el('span', { class: 'ct-chip', text: rec.model }) : null,
      (typeof rec.confidence === 'number') ? el('span', { class: 'ct-chip', text: '信心 ' + Math.round(rec.confidence * 100) + '%' }) : null,
      delBtn
    ]);
    li.appendChild(head);
    li.appendChild(el('p', { class: 'ct-rec__text', text: rec.text || '' }));
    if (rec.userNote) {
      li.appendChild(el('p', { class: 'ct-rec__usernote' }, [
        el('span', { class: 'ct-rec__usernote-k', text: '📝 你嘅說明：' }),
        el('span', { text: String(rec.userNote) })
      ]));
    }
    const tags = Array.isArray(rec.tags) ? rec.tags.filter(function (t) { return typeof t === 'string' && t; }) : [];
    if (tags.length) {
      const tagBox = el('div', { class: 'ct-rec__tags' });
      tags.forEach(function (t) { tagBox.appendChild(el('span', { class: 'ct-chip ct-chip--tag', text: '# ' + t })); });
      li.appendChild(tagBox);
    }
    const errEl = el('p', { class: 'ct-msg is-err ct-rec__err', role: 'alert' });
    errEl.hidden = true;
    li.appendChild(errEl);
    if (rec.at) li.dataset.at = String(rec.at);

    delBtn.addEventListener('click', async function () {
      if (!rec.id) return;
      if (!window.confirm('確定刪除呢條文字紀錄？刪除後不能復原。')) return;
      delBtn.disabled = true;
      const oldText = delBtn.textContent;
      delBtn.textContent = '刪除中…';
      errEl.hidden = true;
      const r = await apiFetch('/records?id=' + encodeURIComponent(rec.id), { method: 'DELETE' });
      if (!r.ok) {
        delBtn.disabled = false;
        delBtn.textContent = oldText;
        if (r.auth) { authError = true; renderAuth(); loadPending(); loadRecords(); return; }
        errEl.textContent = '刪除失敗：' + r.error;
        errEl.hidden = false;
        return;
      }
      await loadRecords();
    });
    return li;
  }

  async function loadRecords() {
    if (!canUpload()) {
      recordsMetaEl.textContent = '';
      recordsBody.innerHTML = '';
      recordsBody.appendChild(el('p', {
        class: 'ct-muted',
        text: authError ? '登入已過期，請去 Study Room 重新登入。' : '登入同步後先可以睇文字紀錄。'
      }));
      return;
    }
    const seq = ++recordsSeq;
    recordsBody.innerHTML = '';
    recordsBody.appendChild(el('p', { class: 'ct-muted', text: '載入中…' }));
    const r = await apiFetch('/records?limit=100');
    if (seq !== recordsSeq) return;
    if (!r.ok) {
      if (r.auth) { authError = true; renderAuth(); }
      recordsMetaEl.textContent = '';
      recordsBody.innerHTML = '';
      recordsBody.appendChild(el('p', { class: 'ct-msg is-err', text: r.auth ? '登入已過期，請去 Study Room 重新登入。' : '載入文字紀錄失敗：' + r.error }));
      return;
    }
    /* 只顯示自訂任務紀錄；manual-timer（手動計時）同 timetable（時間表建議）各自顯示 */
    const recs = (Array.isArray(r.records) ? r.records : []).filter(function (rec) {
      return !rec || (rec.source !== 'manual-timer' && rec.source !== 'timetable');
    });
    recordsMetaEl.textContent = recs.length ? ('最近 ' + recs.length + ' 條 · 相片已自動刪除') : '相片只作辨識用，已自動刪除';
    recordsBody.innerHTML = '';
    if (!recs.length) {
      recordsBody.appendChild(el('p', { class: 'ct-empty', text: '仲未有紀錄。上載相片之後，AI 辨識完就會出現喺呢度。' }));
      return;
    }
    const ul = el('ul', { class: 'ct-recs' });
    recs.forEach(function (rec) { ul.appendChild(buildRecord(rec)); });
    recordsBody.appendChild(ul);
  }

  /* ── 自訂任務學習時間 → Study Room 打卡紀錄（ciallo:studyRoom:v1）──────
   *  上傳成功（有填分鐘）→ 入佇列 ciallo:customStudyPending →
   *  GET /data 拎最新 logs → 追加 { ts, subject:'自訂任務', ms, label,
   *  source:'custom', refId:'ct:<proofId>' }（refId 去重，重試冪等）→
   *  寫本機快取 → PUT /data。連唔到／401／失敗：保留佇列，
   *  下次載入或者 focus 再試。
   * ──────────────────────────────────────────────────────────────────── */
  function readJsonArray(key) {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function readStudyQueue() {
    return readJsonArray(STUDY_QUEUE_KEY).filter(function (it) {
      return it && typeof it === 'object' && typeof it.id === 'string' && it.id &&
        Number(it.minutes) > 0;
    });
  }
  function writeStudyQueue(q) {
    try { localStorage.setItem(STUDY_QUEUE_KEY, JSON.stringify(q || [])); } catch (e) { /* 忽略 */ }
  }
  function writeStudyLogLocal(logs) {
    try { localStorage.setItem(STUDY_LOG_KEY, JSON.stringify(logs)); } catch (e) { /* 忽略 */ }
  }
  function queueStudyCredit(id, minutes, label) {
    if (!id || !(minutes > 0)) return;
    const q = readStudyQueue();
    if (q.some(function (it) { return it.id === id; })) return;
    q.push({
      id: String(id), ts: Date.now(), minutes: Math.min(MAX_STUDY_MIN, Math.round(minutes)),
      label: String(label || '').trim().slice(0, 60)
    });
    writeStudyQueue(q);
  }

  async function flushStudyBatch(queue, token) {
    let res;
    try {
      res = await fetch(API + '/data', { headers: { Authorization: 'Bearer ' + token } });
    } catch (e) {
      return { ok: false, network: true };
    }
    if (res.status === 401) return { ok: false, auth: true };
    let data = null;
    try { data = await res.json(); } catch (e) { /* 忽略 */ }
    if (!res.ok || !data || !Array.isArray(data.logs)) return { ok: false, error: 'HTTP ' + res.status };
    const logs = data.logs.slice();
    let added = false;
    queue.forEach(function (it) {
      const refId = 'ct:' + it.id;
      if (logs.some(function (x) { return x && x.refId === refId; })) return;
      logs.push({
        ts: Number(it.ts) || Date.now(),
        subject: STUDY_SUBJECT,
        ms: Math.round(it.minutes * 60000),
        label: typeof it.label === 'string' ? it.label.slice(0, 60) : '',
        source: 'custom',
        refId: refId
      });
      added = true;
    });
    if (added) {
      let put;
      try {
        put = await fetch(API + '/data', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ logs: logs })
        });
      } catch (e) {
        return { ok: false, network: true };
      }
      if (put.status === 401) return { ok: false, auth: true };
      if (!put.ok) return { ok: false, error: 'HTTP ' + put.status };
    }
    writeStudyLogLocal(logs);
    try { document.dispatchEvent(new CustomEvent('ciallo:studylog-updated', { detail: { logs: logs } })); } catch (e) { /* 忽略 */ }
    return { ok: true, added: added };
  }

  let studyFlushInFlight = null;
  function flushStudyCredits() {
    if (studyFlushInFlight) return studyFlushInFlight;
    const p = (async function () {
      await Promise.resolve(); /* 等 studyFlushInFlight 賦值之後先開始 */
      try {
        for (let round = 0; round < 5; round++) {
          const queue = readStudyQueue();
          if (!queue.length) return { ok: true, pending: 0 };
          const token = getToken();
          if (!token) return { ok: false, auth: true, pending: queue.length };
          const batchIds = {};
          queue.forEach(function (it) { batchIds[it.id] = true; });
          const r = await flushStudyBatch(queue, token);
          if (!r.ok) return { ok: false, auth: !!r.auth, network: !!r.network, pending: readStudyQueue().length };
          const rest = readStudyQueue().filter(function (it) { return !batchIds[it.id]; });
          writeStudyQueue(rest);
          if (!rest.length) return { ok: true, pending: 0 };
        }
        return { ok: true, pending: readStudyQueue().length };
      } catch (e) {
        return { ok: false, pending: readStudyQueue().length };
      } finally {
        if (studyFlushInFlight === p) studyFlushInFlight = null;
      }
    })();
    studyFlushInFlight = p;
    return p;
  }

  /* ── 事件綁定 ─────────────────────────────────────────────────────────── */
  cameraBtn.addEventListener('click', function () {
    if (!canUpload()) { setStatus('err', authError ? '登入已過期，請去 Study Room 重新登入。' : '請先去 Study Room 登入同步，返嚟再上載。'); return; }
    camInput.click();
  });
  pickBtn.addEventListener('click', function () {
    if (!canUpload()) { setStatus('err', authError ? '登入已過期，請去 Study Room 重新登入。' : '請先去 Study Room 登入同步，返嚟再上載。'); return; }
    pickInput.click();
  });
  camInput.addEventListener('change', function () {
    const f = camInput.files && camInput.files[0];
    camInput.value = '';
    if (f) handleFile(f);
  });
  pickInput.addEventListener('change', function () {
    const f = pickInput.files && pickInput.files[0];
    pickInput.value = '';
    if (f) handleFile(f);
  });

  drop.addEventListener('click', function () {
    if (!canUpload()) { setStatus('err', authError ? '登入已過期，請去 Study Room 重新登入。' : '請先去 Study Room 登入同步，返嚟再上載。'); return; }
    pickInput.click();
  });
  drop.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    drop.click();
  });
  ['dragenter', 'dragover'].forEach(function (type) {
    drop.addEventListener(type, function (ev) {
      ev.preventDefault();
      if (!uploading && canUpload()) drop.classList.add('is-over');
    });
  });
  drop.addEventListener('dragleave', function () { drop.classList.remove('is-over'); });
  drop.addEventListener('drop', function (ev) {
    ev.preventDefault();
    drop.classList.remove('is-over');
    const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) handleFile(f);
  });

  pendingRefreshBtn.addEventListener('click', function () { if (!uploading) loadPending(); });
  recordsRefreshBtn.addEventListener('click', function () { if (!uploading) loadRecords(); });

  function refreshAll() {
    checkTokenFresh();
    authError = false;
    renderAuth();
    if (!canUpload()) {
      loadPending();
      loadRecords();
      return;
    }
    loadPending();
    loadRecords();
    flushStudyCredits(); /* 之前未成功寫入打卡嘅學習時間：重試 */
  }

  function scheduleRefresh() {
    if (uploading) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      if (!uploading) refreshAll();
    }, 250);
  }
  window.addEventListener('focus', scheduleRefresh);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) scheduleRefresh();
  });

  /* 啟動 */
  renderAuth();
  loadPending();
  loadRecords();
  if (canUpload()) flushStudyCredits();
})();

/* ============================================================================
 *  link-gate.js — 首頁「受保護連結」入口（零知識前端）
 * ----------------------------------------------------------------------------
 *  呢個檔案同其他靜態資源入面永遠冇目標連結、路徑或者密鑰。
 *  前端只做三件事：
 *    1. GET  {api}/api/quiz           拎題目（Worker 只回題目／選項，唔會回答案）
 *    2. POST {api}/api/apply          提交答案＋身分備註 → 只會收到 requestId
 *    3. 每 3 秒 GET {api}/api/status  輪詢：
 *         pending → 繼續等；approved → 自動去 {api}/api/go?token=...；
 *         rejected／expired → 顯示結果，可以重新申請
 *  真正連結只存喺 Worker 機密設定；只有本人喺 Telegram 批准先會
 *  簽發一次性 token（60 秒有效，用一次即刪）。
 *  鐘意改入口文字／Worker 網址：改 data.js 嘅 linkGate。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.linkGate) || {};
  const API = String(CFG.apiUrl || '').replace(/\/+$/, '');
  const POLL_MS = 3000;
  const PENDING_KEY = 'ciallo:linkgate:pending';
  const PENDING_MAX_AGE_MS = 55 * 60 * 1000;

  if (!API || CFG.enabled === false) return;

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
  function reduceMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  function apiJson(path, opts) {
    return fetch(API + path, Object.assign({ cache: 'no-store' }, opts || {})).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { res: res, data: data };
      });
    });
  }

  /* ── 錯誤文案：分清「設定問題／答案錯／太頻繁／伺服器壞／網絡斷」──────────
   *  以前一律寫「請檢查網絡」，但 403 Origin not allowed 其實係 Worker
   *  ALLOWED_ORIGINS 漏咗網站網址，唔係訪客網絡問題。 */
  function errorTextOf(data) {
    return (data && typeof data.error === 'string') ? data.error : '';
  }
  function isOriginBlocked(data) {
    return /origin not allowed/i.test(errorTextOf(data));
  }
  const MSG_ORIGIN = '受保護連結服務暫時拒絕咗呢個網站嘅請求（設定問題），請通知站長。';
  const MSG_NOTFOUND = '搵唔到受保護連結服務（可能未部署或網址有誤），請通知站長。';
  const MSG_NOTREADY = '受保護連結服務暫時未準備好，請稍後再試。';
  const MSG_SERVER = '伺服器暫時出錯，請稍後再試。';
  const MSG_NETWORK = '連唔到伺服器，請檢查網絡後再試。';
  const MSG_BADRESP = '伺服器回應異常，請稍後再試。';

  function loadErrorText(res, data) {
    if (res.status === 403) return MSG_ORIGIN; /* /api/quiz 嘅 403 只會係 Origin 被拒 */
    if (res.status === 404) return MSG_NOTFOUND;
    if (res.status === 503) return MSG_NOTREADY;
    if (res.status >= 500) return MSG_SERVER;
    return '暫時未能載入問題，請稍後再試。';
  }
  function applyErrorText(res, data) {
    if (res.status === 403) return isOriginBlocked(data) ? MSG_ORIGIN : '答案不正確，請再試一次。';
    if (res.status === 429) {
      const sec = Number(data && data.retryAfter) || 0;
      return '提交太頻繁，請 ' + (sec >= 60 ? Math.ceil(sec / 60) + ' 分鐘' : Math.max(1, sec) + ' 秒') + '後再試。';
    }
    if (res.status === 400) {
      const m = errorTextOf(data);
      if (m) return m;
    }
    if (res.status === 404) return MSG_NOTFOUND;
    if (res.status === 500 && /未設定完成/.test(errorTextOf(data))) return '受保護連結服務未設定完成，暫時未能處理申請，請通知站長。';
    if (res.status === 502) return errorTextOf(data) || '通知站長失敗，請稍後再試。';
    if (res.status === 503) return MSG_NOTREADY;
    if (res.status >= 500) return MSG_SERVER;
    return '系統暫時未能處理，請稍後再試。';
  }
  function pollErrorText(res, data) {
    if (res.status === 403) return '服務暫時拒絕咗本站請求（設定問題），請通知站長。';
    if (res.status === 404) return '搵唔到服務端點，請通知站長。';
    if (res.status >= 500) return '伺服器暫時出錯，重試中…';
    return '伺服器忙緊，重試中…';
  }

  let gateCard = null;
  let panel = null;
  let bodyEl = null;
  let pollTimer = null;
  let questions = null;       /* 題目（Worker 只會回題目／選項）*/
  let activeRequestId = '';
  let view = 'closed';        /* closed | loading | form | waiting | approved | rejected | expired | error */

  /* ── 等待中嘅申請（重新載入／收起再開都接得返）──────────────────────── */
  function getPending() {
    try {
      const o = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
      if (o && typeof o.id === 'string' && /^[0-9a-f-]{36}$/i.test(o.id) &&
          Date.now() - Number(o.at || 0) < PENDING_MAX_AGE_MS) return o;
    } catch (e) { /* ignore */ }
    return null;
  }
  function setPending(id) {
    try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ id: id, at: Date.now() })); } catch (e) { /* ignore */ }
    updateCard();
  }
  function clearPending() {
    try { sessionStorage.removeItem(PENDING_KEY); } catch (e) { /* ignore */ }
    updateCard();
  }
  function updateCard() {
    if (!gateCard) return;
    const noteEl = gateCard.querySelector('.link-card__note');
    if (!noteEl) return;
    noteEl.textContent = getPending()
      ? '⏳ 申請等待批准中…（撳一下查看）'
      : (CFG.note || '要答問題＋本人批准');
  }

  /* ── 掛載入口卡＋面板 ─────────────────────────────────────────────────── */
  function mount() {
    const grid = document.getElementById('links-grid');
    const sec = document.getElementById('sec-links');
    if (!grid || !sec) return;
    if (sec.hidden) sec.hidden = false;
    if (document.getElementById('link-gate-card')) return;

    gateCard = el('button', {
      type: 'button', class: 'link-card link-card--gate', id: 'link-gate-card',
      'aria-expanded': 'false', 'aria-controls': 'link-gate-panel', style: '--brand:#f5c542'
    }, [
      el('span', { class: 'link-card__icon link-card__icon--lock', 'aria-hidden': 'true', text: '🔒' }),
      el('span', { class: 'link-card__body' }, [
        el('span', { class: 'link-card__label' }, [
          el('span', { text: CFG.label || 'Pixiv' }),
          el('span', { class: 'linkgate__badge', text: '受保護' })
        ]),
        el('span', { class: 'link-card__note', text: CFG.note || '要答問題＋本人批准' })
      ])
    ]);
    gateCard.addEventListener('click', function () { openGate(); });
    grid.appendChild(gateCard);

    panel = el('div', { class: 'linkgate', id: 'link-gate-panel', hidden: true });
    const closeBtn = el('button', { type: 'button', class: 'linkgate__close', 'aria-label': '收起受保護連結區', text: '✕' });
    closeBtn.addEventListener('click', closeGate);
    const box = el('div', { class: 'linkgate__box' }, [
      el('div', { class: 'linkgate__head' }, [
        el('div', {}, [
          el('p', { class: 'linkgate__kicker', text: 'PROTECTED LINK' }),
          el('h3', { class: 'linkgate__title' }, [
            el('span', { 'aria-hidden': 'true', text: '🔒 ' }),
            el('span', { text: (CFG.label || 'Pixiv') + '（受保護連結）' })
          ])
        ]),
        closeBtn
      ]),
      el('p', {
        class: 'linkgate__desc',
        text: (CFG.desc || '回答以下問題，再等本人喺 Telegram 批准。批准後會自動前往；連結只可以用一次（60 秒內有效）。')
      })
    ]);
    bodyEl = el('div', { class: 'linkgate__body' });
    box.appendChild(bodyEl);
    panel.appendChild(box);
    panel.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.stopPropagation(); closeGate(); }
    });
    grid.insertAdjacentElement('afterend', panel);
    updateCard();
  }

  function scrollToPanel() {
    if (!panel || panel.hidden) return;
    try { panel.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' }); } catch (e) { /* ignore */ }
  }
  function setBody(node) {
    bodyEl.innerHTML = '';
    if (node) bodyEl.appendChild(node);
  }

  /* ── 開／收 ───────────────────────────────────────────────────────────── */
  async function openGate() {
    if (!panel) return;
    panel.hidden = false;
    gateCard.setAttribute('aria-expanded', 'true');
    const pending = getPending();
    if (pending) {
      activeRequestId = pending.id;
      showWaiting(true);
      startPolling();
      scrollToPanel();
      return;
    }
    if (questions && questions.length) { showForm(); scrollToPanel(); return; }
    showLoading();
    scrollToPanel();
    const retryLoad = function () { questions = null; openGate(); };
    let out;
    try {
      out = await apiJson('/api/quiz');
    } catch (e) {
      if (panel.hidden) return;
      showError(MSG_NETWORK, retryLoad);
      return;
    }
    if (panel.hidden) return;
    if (!out.res.ok) {
      showError(loadErrorText(out.res, out.data), retryLoad);
      return;
    }
    const data = out.data;
    if (!data || !Array.isArray(data.questions) || !data.questions.length) {
      showError(MSG_BADRESP, retryLoad);
      return;
    }
    questions = data.questions;
    showForm();
  }

  function closeGate() {
    stopPolling();
    view = 'closed';
    if (panel) panel.hidden = true;
    if (gateCard) gateCard.setAttribute('aria-expanded', 'false');
    updateCard();
  }

  /* ── 各種狀態畫面 ─────────────────────────────────────────────────────── */
  function showLoading() {
    view = 'loading';
    setBody(el('p', { class: 'linkgate__msg is-waiting', text: '載入問題中…' }));
  }
  function showError(msg, retry) {
    view = 'error';
    const box = el('div', { class: 'linkgate__msg is-err', role: 'alert' }, [el('p', { text: msg })]);
    if (typeof retry === 'function') {
      const b = el('button', { type: 'button', class: 'linkgate__btn linkgate__btn--ghost', text: '重試' });
      b.addEventListener('click', retry);
      box.appendChild(el('div', { class: 'linkgate__actions' }, [b]));
    }
    setBody(box);
  }

  function showForm() {
    view = 'form';
    activeRequestId = '';
    const form = el('form', { class: 'linkgate__form', novalidate: 'novalidate' });
    const errEl = el('p', { class: 'linkgate__err', role: 'alert', hidden: true });
    function showFormError(msg) { errEl.textContent = msg; errEl.hidden = false; }

    questions.forEach(function (q, idx) {
      const fid = 'lg-' + q.id;
      if (q.type === 'choice' && Array.isArray(q.options)) {
        const fs = el('fieldset', { class: 'linkgate__field linkgate__field--choice' });
        fs.appendChild(el('legend', { class: 'linkgate__label', text: (idx + 1) + '. ' + q.q }));
        const opts = el('div', { class: 'linkgate__opts' });
        q.options.forEach(function (opt, oi) {
          const rid = fid + '-' + oi;
          const input = el('input', { type: 'radio', id: rid, name: fid, value: opt });
          const lab = el('label', { class: 'linkgate__opt', 'for': rid }, [input, el('span', { text: opt })]);
          opts.appendChild(lab);
        });
        fs.appendChild(opts);
        form.appendChild(fs);
      } else {
        const wrap = el('div', { class: 'linkgate__field' });
        wrap.appendChild(el('label', { class: 'linkgate__label', 'for': fid, text: (idx + 1) + '. ' + q.q }));
        wrap.appendChild(el('input', {
          type: 'text', class: 'linkgate__input', id: fid, name: fid,
          maxlength: '80', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
          placeholder: '輸入答案'
        }));
        form.appendChild(wrap);
      }
    });

    const noteWrap = el('div', { class: 'linkgate__field' });
    noteWrap.appendChild(el('label', { class: 'linkgate__label', 'for': 'lg-note' }, [
      el('span', { text: (questions.length + 1) + '. 身分備註（必填）' }),
      el('span', { class: 'linkgate__label-hint', text: '畀本人核對你係邊個' })
    ]));
    const noteInput = el('input', {
      type: 'text', class: 'linkgate__input', id: 'lg-note', name: 'note', maxlength: '120',
      autocomplete: 'off', placeholder: '例如：你嘅名／我哋喺邊度識／你嘅 IG'
    });
    noteWrap.appendChild(noteInput);
    form.appendChild(noteWrap);

    form.appendChild(errEl);
    const submitBtn = el('button', { type: 'submit', class: 'linkgate__btn', text: '提交申請' });
    const cancelBtn = el('button', { type: 'button', class: 'linkgate__btn linkgate__btn--ghost', text: '收起' });
    cancelBtn.addEventListener('click', closeGate);
    form.appendChild(el('div', { class: 'linkgate__actions' }, [submitBtn, cancelBtn]));
    form.appendChild(el('p', { class: 'linkgate__tiny', text: '提交後要等本人在 Telegram 按「批准」；批准後連結只可以用一次，60 秒內有效。' }));

    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (submitBtn.disabled) return;
      errEl.hidden = true;

      const answers = {};
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const fid = 'lg-' + q.id;
        let val = '';
        if (q.type === 'choice') {
          const picked = form.querySelector('input[name="' + fid + '"]:checked');
          val = picked ? picked.value : '';
        } else {
          const inp = form.querySelector('#' + fid);
          val = inp ? inp.value.trim() : '';
        }
        if (!val) { showFormError('請回答所有問題。'); return; }
        answers[q.id] = val;
      }
      const note = noteInput.value.trim();
      if (!note) { showFormError('請填寫身分備註（話畀我知你係邊個）。'); try { noteInput.focus(); } catch (e) { /* ignore */ } return; }

      submitBtn.disabled = true;
      submitBtn.textContent = '提交中…';
      let out;
      try {
        out = await apiJson('/api/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers: answers, note: note })
        });
      } catch (e) {
        submitBtn.disabled = false;
        submitBtn.textContent = '提交申請';
        showFormError('連唔到伺服器，請檢查網絡後再試。');
        return;
      }
      const res = out.res, data = out.data;
      if (res.ok && data && data.requestId) {
        activeRequestId = String(data.requestId);
        setPending(activeRequestId);
        showWaiting(false);
        startPolling();
        return;
      }
      submitBtn.disabled = false;
      submitBtn.textContent = '提交申請';
      showFormError(applyErrorText(res, data));
      try { errEl.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    });

    setBody(form);
    const first = form.querySelector('input[type="text"], input[type="radio"]');
    if (first && first.focus) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  function showWaiting(isResume) {
    view = 'waiting';
    const closeBtn = el('button', { type: 'button', class: 'linkgate__btn linkgate__btn--ghost', text: '收起' });
    closeBtn.addEventListener('click', closeGate);
    setBody(el('div', { class: 'linkgate__msg is-waiting' }, [
      el('p', { class: 'linkgate__waiting' }, [
        el('span', { class: 'linkgate__spinner', 'aria-hidden': 'true' }),
        el('span', { text: isResume ? '繼續等待本人批准…' : '已提交，等本人喺 Telegram 批准…' })
      ]),
      el('p', { class: 'linkgate__tiny', text: '每 3 秒自動檢查一次；批准後會自動前往。連結只可以用一次（60 秒內有效）。' }),
      el('p', { class: 'linkgate__tiny linkgate__pollnote', 'aria-live': 'polite' }),
      el('p', { class: 'linkgate__id', text: '申請編號：' + activeRequestId }),
      el('div', { class: 'linkgate__actions' }, [closeBtn])
    ]));
  }
  function setPollNote(text) {
    if (!bodyEl) return;
    const n = bodyEl.querySelector('.linkgate__pollnote');
    if (n) n.textContent = text || '';
  }

  function showApproved(token) {
    view = 'approved';
    const go = API + '/api/go?token=' + encodeURIComponent(token);
    const goBtn = el('button', { type: 'button', class: 'linkgate__btn', text: '前往連結' });
    goBtn.addEventListener('click', function () { window.location.href = go; });
    setBody(el('div', { class: 'linkgate__msg is-ok' }, [
      el('p', { text: '✅ 本人已批准，正在前往…' }),
      el('p', { class: 'linkgate__tiny', text: '如果冇自動跳轉，請撳下面按鈕（連結只可以用一次，60 秒內有效）。' }),
      el('div', { class: 'linkgate__actions' }, [goBtn])
    ]));
    window.location.href = go;
  }

  function resultBox(title, desc, btnText, onClick) {
    const box = el('div', { class: 'linkgate__msg is-err' }, [
      el('p', { text: title }),
      el('p', { class: 'linkgate__tiny', text: desc })
    ]);
    const b = el('button', { type: 'button', class: 'linkgate__btn', text: btnText });
    b.addEventListener('click', onClick);
    box.appendChild(el('div', { class: 'linkgate__actions' }, [b]));
    return box;
  }
  function reapply() {
    activeRequestId = '';
    clearPending();
    if (questions && questions.length) showForm();
    else openGate();
  }
  function showRejected() {
    view = 'rejected';
    setBody(resultBox('❌ 本人已拒絕呢次申請，未能提供連結。',
      '如果覺得係誤會，可以填多次表再申請（短時間內有提交次數限制）。', '重新申請', reapply));
  }
  function showExpired() {
    view = 'expired';
    setBody(resultBox('⌛ 申請或連結已過期。',
      '可能係等待太久，或者一次性連結已經用過。需要嘅話可以重新申請。', '重新申請', reapply));
  }

  /* ── 每 3 秒輪詢 /api/status ──────────────────────────────────────────── */
  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function startPolling() {
    stopPolling();
    const id = activeRequestId;
    if (!id) return;
    const tick = async function () {
      if (!id || id !== activeRequestId || view !== 'waiting') return;
      let out;
      try {
        out = await apiJson('/api/status?id=' + encodeURIComponent(id));
      } catch (e) {
        if (id === activeRequestId && view === 'waiting') setPollNote('網絡唔穩定，重試中…');
        return;
      }
      if (id !== activeRequestId || view !== 'waiting') return;
      const res = out.res, data = out.data;
      if (!res || !res.ok || !data || !data.status) {
        setPollNote(res ? pollErrorText(res, data) : '伺服器忙緊，重試中…');
        return;
      }
      const st = data.status;
      if (st === 'pending') { setPollNote(''); return; }
      if (st === 'approved' && typeof data.token === 'string' && data.token) {
        stopPolling();
        clearPending();
        showApproved(data.token);
        return;
      }
      if (st === 'rejected') { stopPolling(); clearPending(); showRejected(); return; }
      if (st === 'expired') { stopPolling(); clearPending(); showExpired(); return; }
      setPollNote('收到未知狀態，重試中…');
    };
    pollTimer = setInterval(tick, POLL_MS);
    tick();
  }

  function init() { mount(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

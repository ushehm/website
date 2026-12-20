/* ============================================================================
 *  erosion.js —— 輕量版「貪饕侵蝕（Voracity Erosion）」氛圍特效
 * ----------------------------------------------------------------------------
 *  純視覺點綴：所有圖層 pointer-events: none，唔會阻擋點擊、滾動、選字。
 *
 *  進度跟住 DSE 進度條（data.js 的 dseCountdown.startISO → targetISO）：
 *    ratio        = (現在 - 起點) / (終點 - 起點)      0 → 1
 *    erosionLevel = ratio × 50%                         0% → 50%（封頂）
 *    潛伏期：ratio 50%–75%（level 25%–37.5%）
 *    蔓延期：ratio 75%–100%（level 37.5%–50%，之後維持上限）
 *
 *  全站只出現一次：狀態存 localStorage（firstSeenAt / purgedAt）。
 *    - 未清除：轉頁／重新整理都係「同一次」，進度照時間線延續，唔會重播。
 *    - 已清除（purgedAt）：任何分頁永久唔再出現，連按鈕都唔會建。
 *
 *  ⚠ 同 study.js 一樣：節點未插入 document 之前唔可以用 getElementById，
 *    所有新節點都用變數直接操作。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__voracityErosion) return;
  window.__voracityErosion = true;

  const D = (typeof SITE_DATA !== 'undefined' && SITE_DATA) ? SITE_DATA : null;
  const DC = (D && D.dseCountdown) || {};
  const CFG = Object.assign({
    storageKey: 'ciallo:erosion:v1',
    maxLevel: 50,
    stage1At: 50,
    stage2At: 75,
    fadeMs: 1000,
    revealDelayMs: 650,
    glitchMinMs: 5000,
    glitchMaxMs: 8000,
    glitchDurationMs: 280,
    hoverChance: 0.35,
    hoverGlowMs: 1100,
    glitchTargets: ['.quest__kicker', '.daily__kicker'],
    hoverTargets: ['.quest', '.daily', '.eng-card', '.subject', '.book', '.subhead',
                   '.quest-item', '.daily__item', '.btn', '.section-nav a', 'button'],
    buttonLabel: '解除侵蝕',
    buttonSub: 'PURGE',
    ariaLabel: '解除侵蝕特效，淨化系統'
  }, (D && D.erosion) || {});

  /* 時間線唯一來源：dseCountdown（跟 DSE 進度條同一條線） */
  const START_MS = Date.parse(CFG.startISO || DC.startISO || '2026-09-01T00:00:00+08:00');
  const TARGET_MS = Date.parse(CFG.targetISO || DC.targetISO || '2027-04-08T00:00:00+08:00');

  const REDUCED = !!(window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ── 狀態儲存 ─────────────────────────────────────────────────────────── */
  function readState() {
    try {
      const raw = localStorage.getItem(CFG.storageKey);
      const o = raw ? JSON.parse(raw) : null;
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function writeState(o) {
    try { localStorage.setItem(CFG.storageKey, JSON.stringify(o)); } catch (e) { /* 私密模式：唔記住，照樣運作 */ }
  }

  /* ── 進度計算 ─────────────────────────────────────────────────────────── */
  function ratioAt(now) {
    if (!(TARGET_MS > START_MS)) return 1;
    const r = (now - START_MS) / (TARGET_MS - START_MS);
    return Math.max(0, Math.min(1, r));
  }
  function stageOf(r) {
    const p = r * 100;
    if (p >= CFG.stage2At) return 2;
    if (p >= CFG.stage1At) return 1;
    return 0;
  }

  /* ── 執行期變數 ───────────────────────────────────────────────────────── */
  let root = null, canvas = null, ctx = null, btn = null;
  let blobs = null, vw = 0, vh = 0, dpr = 1;
  let stage = -1, inkT2 = 0;
  let purged = false, purging = false;
  let rafId = 0, inkRunning = false, inkLast = 0, inkStart = 0;
  let glitchTimer = 0, refreshTimer = 0, revealTimer = 0;
  const activeTimers = new Set();
  const hoverLast = new WeakMap();

  /* 細 timer 統一管理，清除時一次過殺晒 */
  function later(fn, ms) {
    const id = setTimeout(function () {
      activeTimers.delete(id);
      fn();
    }, ms);
    activeTimers.add(id);
    return id;
  }

  /* rAF 唔存在（舊環境／測試）時用慢 timer 頂住 */
  function nextFrame(fn) {
    if (typeof window.requestAnimationFrame === 'function') {
      return window.requestAnimationFrame(fn);
    }
    return setTimeout(function () { fn(Date.now()); }, 70);
  }
  function cancelFrame(id) {
    if (typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(id);
    } else {
      clearTimeout(id);
    }
  }

  /* ── 建立 DOM（全部用變數，唔靠 getElementById）──────────────────────── */
  function build() {
    root = document.createElement('div');
    root.className = 'erosion';
    root.id = 'erosion-root';
    root.setAttribute('aria-hidden', 'true');

    const vig = document.createElement('div');
    vig.className = 'erosion__vignette';
    const vigIn = document.createElement('div');
    vigIn.className = 'erosion__vignette-inner';
    vig.appendChild(vigIn);
    root.appendChild(vig);

    canvas = document.createElement('canvas');
    canvas.className = 'erosion__ink';
    root.appendChild(canvas);

    document.body.appendChild(root);

    /* 解除侵蝕按鈕：唯一可點擊嘅元素，獨立喺 pointer-events:none 圖層之外 */
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'erosion-purge';
    btn.className = 'erosion__purge';
    btn.setAttribute('aria-label', CFG.ariaLabel || '解除侵蝕特效');

    const icon = document.createElement('span');
    icon.className = 'erosion__purge-icon';
    icon.setAttribute('aria-hidden', 'true');
    /* 靜態 SVG（冇任何外部資料），係一粒「淨化星印」 */
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">' +
      '<path d="M12 2.6l2.25 6.15L20.4 11l-6.15 2.25L12 19.4l-2.25-6.15L3.6 11l6.15-2.25z" ' +
      'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<circle cx="12" cy="11" r="1.5" fill="currentColor"/></svg>';

    const txt = document.createElement('span');
    txt.className = 'erosion__purge-text';
    const lab = document.createElement('span');
    lab.className = 'erosion__purge-label';
    lab.textContent = CFG.buttonLabel || '解除侵蝕';
    const sub = document.createElement('span');
    sub.className = 'erosion__purge-sub';
    sub.textContent = CFG.buttonSub || 'PURGE';
    txt.appendChild(lab);
    txt.appendChild(sub);

    btn.appendChild(icon);
    btn.appendChild(txt);
    btn.addEventListener('click', function () { purge(true); });
    document.body.appendChild(btn);

    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('storage', onStorage);
    document.addEventListener('mouseover', onHover, { passive: true });

    /* 按鈕自然浮現（侵蝕已經開始先會 build，所以呢度一定係 level > 0） */
    revealTimer = later(function () {
      if (!purging && btn) btn.classList.add('is-visible');
    }, CFG.revealDelayMs == null ? 650 : CFG.revealDelayMs);
  }

  /* ── 套用階段／強度 ───────────────────────────────────────────────────── */
  function apply(r) {
    if (!root || purged) return;

    const st = stageOf(r);
    /* 暗角整體不透明度：r=0 → 0.18、r=0.5 → 0.54、r=1 → 0.90（配合 CSS 低 alpha 漸層） */
    root.style.setProperty('--erosion-v', (0.18 + 0.72 * r).toFixed(3));

    if (st !== stage) {
      const prev = stage;
      stage = st;
      root.setAttribute('data-stage', String(stage));
      if (stage >= 1) {
        if (prev < 1) scheduleGlitch();
      } else {
        stopGlitch();
      }
      if (stage >= 2) startInk();
      else stopInk();
    }

    if (stage >= 2) {
      const span = Math.max(1, 100 - CFG.stage2At);
      inkT2 = Math.max(0, Math.min(1, (r * 100 - CFG.stage2At) / span));
      /* 剛入蔓延期就有 45% 濃度，到 DSE 開考日升至 100% */
      root.style.setProperty('--erosion-ink', (0.45 + 0.55 * inkT2).toFixed(3));
    } else {
      inkT2 = 0;
      root.style.setProperty('--erosion-ink', '0');
    }

    API.ratio = r;
    API.level = Math.round(r * CFG.maxLevel * 10) / 10;
    API.stage = stage;
  }

  /* ── RGB 偏移（只郁裝飾文字）──────────────────────────────────────────── */
  function glitchSelector() {
    return Array.isArray(CFG.glitchTargets)
      ? CFG.glitchTargets.join(',')
      : String(CFG.glitchTargets || '');
  }

  function pickGlitchTargets() {
    const sel = glitchSelector();
    if (!sel) return [];
    let all = [];
    try { all = Array.prototype.slice.call(document.querySelectorAll(sel)); } catch (e) { return []; }
    const vis = all.filter(function (n) {
      if (n.closest && n.closest('.erosion')) return false;
      const b = n.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < window.innerHeight;
    });
    const out = [];
    const want = 1 + (Math.random() < 0.55 ? 1 : 0);   /* 1–2 個 */
    while (vis.length && out.length < want) {
      out.push(vis.splice(Math.floor(Math.random() * vis.length), 1)[0]);
    }
    return out;
  }

  function fireGlitch() {
    glitchTimer = 0;
    if (purged || stage < 1) return;
    const targets = pickGlitchTargets();
    targets.forEach(function (n) {
      n.classList.add('is-erosion-glitch');
      later(function () { n.classList.remove('is-erosion-glitch'); }, CFG.glitchDurationMs || 280);
    });
    scheduleGlitch();
  }

  function scheduleGlitch() {
    clearTimeout(glitchTimer);
    glitchTimer = 0;
    if (purged || stage < 1 || REDUCED) return;
    const min = CFG.glitchMinMs || 5000;
    const max = Math.max(min, CFG.glitchMaxMs || 8000);
    glitchTimer = setTimeout(fireGlitch, min + Math.random() * (max - min));
  }

  function stopGlitch() {
    clearTimeout(glitchTimer);
    glitchTimer = 0;
  }

  /* ── 蔓延期：游標經過元素偶爾泛紫光 ───────────────────────────────────── */
  function hoverSelector() {
    return Array.isArray(CFG.hoverTargets)
      ? CFG.hoverTargets.join(',')
      : String(CFG.hoverTargets || '');
  }

  function onHover(e) {
    if (purged || stage < 2 || REDUCED) return;
    const t = e.target;
    if (!t || t.nodeType !== 1) return;
    const sel = hoverSelector();
    if (!sel) return;
    let node = null;
    try { node = t.closest(sel); } catch (err) { node = null; }
    if (!node) return;
    if (node.closest('.erosion') || node.closest('.erosion__purge')) return;

    const now = Date.now();
    const last = hoverLast.get(node) || 0;
    if (now - last < 1500) return;                 /* 同一元素唔好連續閃 */
    if (Math.random() > (CFG.hoverChance == null ? 0.35 : CFG.hoverChance)) return;

    hoverLast.set(node, now);
    node.classList.add('erosion-hover');
    later(function () { node.classList.remove('erosion-hover'); }, CFG.hoverGlowMs || 1100);
  }

  /* ── 蔓延期：Canvas 墨漬邊界 ──────────────────────────────────────────── */
  function buildBlobs() {
    /* 固定種子：每次載入形狀一樣，唔會亂跳 */
    let seed = 20270408;
    function rnd() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    blobs = [];
    const plan = [['top', 9], ['bottom', 9], ['left', 7], ['right', 7]];
    plan.forEach(function (p) {
      const edge = p[0], count = p[1];
      for (let i = 0; i < count; i++) {
        blobs.push({
          edge: edge,
          along: (i + 0.15 + rnd() * 0.7) / count,   /* 沿岸位置 0..1 */
          drift: 0.025 + rnd() * 0.04,               /* 沿岸漂移幅度 */
          speed: 0.06 + rnd() * 0.08,                /* 蠕動速度（rad/s，好慢） */
          phase: rnd() * Math.PI * 2,
          rBase: 0.9 + rnd() * 0.8,                  /* 半徑倍數 */
          depth: -0.08 + rnd() * 0.24,               /* 向內偏移（負 = 凸出畫面外） */
          pulse: 0.06 + rnd() * 0.08,                /* 半徑呼吸幅度 */
          violet: rnd() < 0.3                        /* 少數帶暗紫調 */
        });
      }
    });
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    vw = Math.max(1, window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 1);
    vh = Math.max(1, window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 1);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const pw = Math.max(1, Math.round(vw * dpr));
    const ph = Math.max(1, Math.round(vh * dpr));
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (REDUCED && blobs) drawInk(0);
  }

  function drawInk(t) {
    if (!ctx || !blobs || !vw || !vh) return;
    ctx.clearRect(0, 0, vw, vh);
    const m = Math.min(vw, vh);
    /* 墨漬最大內侵半徑：只停留喺邊框四周，中心閱讀區保持乾淨 */
    const band = m * (0.06 + 0.032 * inkT2);

    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const wob = Math.sin(t * b.speed + b.phase);
      const wob2 = Math.sin(t * b.speed * 0.53 + b.phase * 1.7);
      const r = Math.max(8, band * b.rBase * (1 + b.pulse * wob));
      const shift = band * (b.depth + b.drift * wob2);
      const along = Math.max(0, Math.min(1, b.along + b.drift * 0.6 * wob));
      let x, y;
      if (b.edge === 'top')         { x = along * vw; y = shift; }
      else if (b.edge === 'bottom') { x = along * vw; y = vh - shift; }
      else if (b.edge === 'left')   { x = shift;      y = along * vh; }
      else                          { x = vw - shift; y = along * vh; }

      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (b.violet) {
        g.addColorStop(0, 'rgba(84, 28, 134, 0.32)');
        g.addColorStop(0.42, 'rgba(54, 17, 92, 0.21)');
        g.addColorStop(0.76, 'rgba(28, 8, 48, 0.07)');
      } else {
        g.addColorStop(0, 'rgba(18, 5, 30, 0.72)');
        g.addColorStop(0.42, 'rgba(11, 3, 20, 0.45)');
        g.addColorStop(0.76, 'rgba(6, 1, 12, 0.14)');
      }
      g.addColorStop(1, 'rgba(4, 1, 9, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function inkLoop(ts) {
    if (!inkRunning) return;
    rafId = nextFrame(inkLoop);
    if (!inkStart) inkStart = ts;
    if (ts - inkLast < 62) return;      /* 約 16fps：柔慢蠕動唔使高 frame rate */
    inkLast = ts;
    drawInk((ts - inkStart) / 1000);
  }

  function startInk() {
    if (!canvas) return;
    if (!ctx) {
      try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
      if (!ctx) return;                 /* 環境唔支援 Canvas：只保留暗角，其餘照常 */
      buildBlobs();
    }
    if (!blobs) buildBlobs();
    resizeCanvas();
    if (REDUCED) { drawInk(0); return; }
    if (inkRunning) return;
    inkRunning = true;
    inkStart = 0;
    inkLast = 0;
    rafId = nextFrame(inkLoop);
  }

  function stopInk() {
    inkRunning = false;
    if (rafId) { cancelFrame(rafId); rafId = 0; }
    if (ctx) {
      try { ctx.clearRect(0, 0, vw, vh); } catch (e) { /* 忽略 */ }
    }
  }

  function onResize() {
    if (purged) return;
    if (stage >= 2 && canvas && ctx) resizeCanvas();
  }

  /* ── 解除侵蝕（Purge）─────────────────────────────────────────────────── */
  function purge(persist) {
    if (purging || !root) return;
    purging = true;
    purged = true;

    if (persist) {
      const st = readState() || {};
      st.purgedAt = Date.now();
      writeState(st);
    }

    /* 停晒所有動畫同計時 */
    stopGlitch();
    stopInk();
    clearInterval(refreshTimer);
    refreshTimer = 0;
    clearTimeout(revealTimer);
    revealTimer = 0;
    activeTimers.forEach(function (id) { clearTimeout(id); });
    activeTimers.clear();

    window.removeEventListener('resize', onResize);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('mouseover', onHover);

    /* 清走殘留喺其他元素上嘅暫態 class */
    const dirty = document.querySelectorAll('.is-erosion-glitch, .erosion-hover');
    for (let i = 0; i < dirty.length; i++) {
      dirty[i].classList.remove('is-erosion-glitch');
      dirty[i].classList.remove('erosion-hover');
    }

    /* 1 秒流暢淡出 */
    root.classList.add('is-purging');
    if (btn) {
      btn.classList.remove('is-visible');
      btn.classList.add('is-purging');
      btn.disabled = true;
    }

    const fade = Math.max(200, CFG.fadeMs || 1000);
    setTimeout(function () {
      if (root && root.parentNode) root.parentNode.removeChild(root);
      if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
      root = null; btn = null; canvas = null; ctx = null; blobs = null;
      API.active = false;
    }, fade + 80);
  }

  /* ── 同步：其他分頁清除咗，呢一頁即刻跟住淡出 ─────────────────────────── */
  function onStorage(e) {
    if (!e || e.key !== CFG.storageKey || !e.newValue) return;
    let o = null;
    try { o = JSON.parse(e.newValue); } catch (err) { return; }
    if (o && o.purgedAt && root) purge(false);
  }

  /* ── 每次刷新：建立（如需要）＋套用進度 ───────────────────────────────── */
  function refresh() {
    if (purged) return;
    const r = ratioAt(Date.now());
    if (!root) {
      if (r <= 0) return;               /* 未到起點：乜都唔顯示 */
      build();
    }
    apply(r);
  }

  /* ── 啟動 ─────────────────────────────────────────────────────────────── */
  function boot() {
    const st = readState();
    if (st && st.purgedAt) return;      /* 已清除：永久唔再出現 */
    if (!st) writeState({ firstSeenAt: Date.now() });

    refresh();
    refreshTimer = setInterval(refresh, 30000);
  }

  const API = {
    active: true,
    level: 0,
    stage: 0,
    ratio: 0,
    purge: function () { purge(true); },
    refresh: refresh,
    _ratioAt: ratioAt,
    _stageOf: stageOf
  };
  window.VoracityErosion = API;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

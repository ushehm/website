/* ============================================================================
 *  english.js — DSE 英文主動拼寫特訓
 * ----------------------------------------------------------------------------
 *  四大模組：
 *    1. 主動拼寫特訓：挖空例句 + 中文 + 詞性 → 盲打 → 逐字母紅字糾錯
 *    2. 雙語速發音：Web Speech API (en-GB)，0.95x / 0.75x
 *    3. 寫作升級復盤卡：配搭 / 升級 / 易混淆
 *    4. 主題篩選 + Steam 進度反饋
 *
 *  進度存雲端（sync-client → Worker → R2），localStorage 做快取。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.english) || {};
  const UI = CFG.ui || {};
  const WORDS = CFG.words || [];
  const TOPICS = CFG.topics || [];
  const SYNC = (window.StudySync) ? window.StudySync : null;

  const PROG_STORE = 'ciallo:english:v1';
  const PROG_KEY = 'english/progress.json';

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

  /* ── 進度 ─────────────────────────────────────────────────────────────
   * 結構：{ [id]: { correct: n, wrong: n, streak: n, mastered: bool } }
   * ──────────────────────────────────────────────────────────────────── */
  let progress = {};
  let pendingQueue = [];    // 錯詞待重練：[{ id, dueAfter }]
  let askedSince = 0;       // 自從上次錯詞後問咗幾多題

  function loadCache() {
    try {
      const o = JSON.parse(localStorage.getItem(PROG_STORE) || '{}');
      progress = (o && o.progress && typeof o.progress === 'object') ? o.progress : {};
      pendingQueue = Array.isArray(o.pendingQueue) ? o.pendingQueue : [];
      askedSince = Number(o.askedSince) || 0;
    } catch (e) { progress = {}; pendingQueue = []; askedSince = 0; }
  }
  function saveCache() {
    try {
      localStorage.setItem(PROG_STORE, JSON.stringify({
        progress: progress, pendingQueue: pendingQueue, askedSince: askedSince
      }));
    } catch (e) { /* 忽略 */ }
  }

  async function loadProgress() {
    loadCache();
    if (!SYNC || !SYNC.isLoggedIn()) return false;
    const r = await SYNC.fetchSpecific(PROG_KEY);
    if (r && r.ok && r.data) {
      progress = (r.data.progress && typeof r.data.progress === 'object') ? r.data.progress : {};
      pendingQueue = Array.isArray(r.data.pendingQueue) ? r.data.pendingQueue : [];
      askedSince = Number(r.data.askedSince) || 0;
      saveCache();
      return true;
    }
    return false;
  }
  async function saveProgress() {
    saveCache();
    if (!SYNC || !SYNC.isLoggedIn()) return;
    await SYNC.saveSpecific(PROG_KEY, {
      progress: progress, pendingQueue: pendingQueue, askedSince: askedSince
    });
  }

  function pOf(id) {
    if (!progress[id]) progress[id] = { correct: 0, wrong: 0, streak: 0, mastered: false };
    return progress[id];
  }

  /* ── 進度計算（唯一來源）─────────────────────────────────────────────
   * 進度條跟「累計答對次數」行，唔係只跟「已掌握字數」：
   *   - correct：所有字嘅 correct 總和（每答啱一題 +1）
   *   - need：未掌握嘅字仲要連續答啱幾多次（masterStreak - 目前 streak）
   *   - pct = correct / (correct + need)
   * 咁樣：
   *   ① 每答啱一次，correct +1、need -1 → 進度即刻升（唔使等連續答啱 2 次）
   *   ② 答錯令 streak 歸零 → need 回升，進度會略跌（反映要重新累積）
   *   ③ 全部字掌握（need = 0）先會 100%，即使答錯過都唔會提早爆錶
   * ──────────────────────────────────────────────────────────────────── */
  function calcProgress() {
    const total = WORDS.length;
    const goal = Math.max(1, Number(CFG.masterStreak) || 2);
    let mastered = 0;
    let correct = 0;
    let wrong = 0;
    let need = 0;
    for (let i = 0; i < total; i++) {
      const w = WORDS[i];
      const p = progress[w.id] || {};
      correct += Math.max(0, Number(p.correct) || 0);
      wrong += Math.max(0, Number(p.wrong) || 0);
      if (p.mastered) {
        mastered++;
      } else {
        const streak = Math.max(0, Math.min(goal, Number(p.streak) || 0));
        need += goal - streak;
      }
    }
    const denom = correct + need;
    let pct = 0;
    if (total > 0) {
      if (mastered >= total) pct = 100;
      else if (denom > 0) pct = Math.min(99, Math.round(correct / denom * 100));
    }
    return { total: total, mastered: mastered, correct: correct, wrong: wrong, need: need, pct: pct };
  }

  /* ── 答案比對（支援英美拼法變體）─────────────────────────────────────
   * 1. 精確比對（大小寫不敏感）
   * 2. word.accept[] 逐個比對（人手指定變體）
   * 3. -ise/-ize 自動互通：marginalised ↔ marginalized
   * ─────────────────────────────────────────────────────────────────── */
  function normalizeSpelling(s) {
    return String(s).toLowerCase().trim()
      .replace(/isations$/, 'izations')
      .replace(/isation$/, 'ization')
      .replace(/ised$/, 'ized')
      .replace(/ising$/, 'izing')
      .replace(/ises$/, 'izes')
      .replace(/ise$/, 'ize');
  }

  function isCorrectAnswer(w, val) {
    const v = normalizeSpelling(val);
    if (!v) return false;
    const forms = [w.word].concat(Array.isArray(w.accept) ? w.accept : []);
    for (let i = 0; i < forms.length; i++) {
      if (normalizeSpelling(forms[i]) === v) return true;
    }
    return false;
  }

  /* ── 逐字母 diff（LCS）────────────────────────────────────────────────
   * 回傳 [{ ch, state }]，state = 'ok' | 'wrong' | 'missing' | 'extra'
   * ──────────────────────────────────────────────────────────────────── */
  function letterDiff(expected, actual) {
    const a = (expected || '').toLowerCase();
    const b = (actual || '').toLowerCase().trim();
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    const out = [];
    let i = n, j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
        out.unshift({ ch: a[i - 1], state: 'ok' }); i--; j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        out.unshift({ ch: b[j - 1], state: 'extra' }); j--;
      } else {
        out.unshift({ ch: a[i - 1], state: 'missing' }); i--;
      }
    }
    return out;
  }

  /* ── 選題 ───────────────────────────────────────────────────────────── */
  let currentTopic = UI.allTopics || '全部主題';
  let current = null;
  let submitted = false;
  let nextReady = false;      // 提交後冷卻完畢，可以 Enter 去下一題
  let goNext = null;          // 當前題的下一題動作
  let drillGen = 0;           // 每次 renderDrill +1，舊題 timer 見 gen 唔啱就唔准生效

  function eligible() {
    return WORDS.filter(function (w) {
      return (currentTopic === UI.allTopics || w.topic === currentTopic) && !pOf(w.id).mastered;
    });
  }

  function pickNext() {
    /* 先處理到期嘅錯詞 — 但只限「當前主題」，
       避免揀緊科技卻突然出環境字（跨主題污染）。 */
    const due = pendingQueue.filter(function (q) {
      if (q.dueAfter > askedSince) return false;
      const w = WORDS.filter(function (x) { return x.id === q.id; })[0];
      return w && (currentTopic === UI.allTopics || w.topic === currentTopic) && !pOf(q.id).mastered;
    });
    if (due.length) {
      const q = due[0];
      pendingQueue = pendingQueue.filter(function (x) { return x !== q; });
      /* ⚠ 唔好 reset askedSince：佢係絕對計數器，其他 pending 項嘅 dueAfter 靠佢 */
      const w = WORDS.filter(function (x) { return x.id === q.id; })[0];
      if (w) return w;
    }

    const pool = eligible();
    if (!pool.length) return null;
    /* 優先未見過嘅字，其次重複最少嘅 */
    pool.sort(function (x, y) {
      const px = progress[x.id] || {}, py = progress[y.id] || {};
      return ((px.correct || 0) + (px.wrong || 0)) - ((py.correct || 0) + (py.wrong || 0));
    });
    return pool[0];
  }

  /* ── 發音 ───────────────────────────────────────────────────────────── */
  let rate = 0.95;
  function speak(text) {
    if (!('speechSynthesis' in window)) return false;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-GB';
    u.rate = rate;
    window.speechSynthesis.speak(u);
    return true;
  }

  /* ── 渲染：頁首 + 同步列 ────────────────────────────────────────────── */
  function renderHeader() {
    document.getElementById('eng-title').textContent = CFG.title || '英文專區';
    document.getElementById('eng-sub').textContent = CFG.subtitle || 'Active Recall';
    document.getElementById('eng-desc').textContent = CFG.description || '';

    const back = document.getElementById('eng-back');
    if (back) back.textContent = '← 回到溫習';

    /* 暖紙版面：issue 細線（Zone 02 — Active Recall）＋單字數＋01 右邊註腳 */
    const subs = (D && D.study && D.study.subjects) || [];
    let idx = -1;
    subs.forEach(function (s, i) { if (s.key === 'english') idx = i; });
    const issue = document.getElementById('eng-issue');
    if (issue) issue.textContent = (idx >= 0 ? 'Zone ' + (idx < 9 ? '0' : '') + (idx + 1) + ' — ' : '') + (CFG.subtitle || 'English');
    const cnt = document.getElementById('eng-count');
    if (cnt) cnt.textContent = WORDS.length + ' 個單字';
    const tc = document.getElementById('eng-topic-count');
    if (tc) tc.textContent = WORDS.length + ' 個單字・' + TOPICS.length + ' 個主題';

    const f = document.getElementById('eng-footer');
    if (f) {
      f.appendChild(el('div', { class: 'footer__inner' }, [
        el('div', { class: 'footer__brand' }, [
          el('b', { text: 'ciallo' }),
          el('span', { html: 'Playlog<br>遊戲手帖' })
        ]),
        el('div', { class: 'footer__note' }, [
          el('p', { text: '題庫與進度只存放在這部裝置及你的雲端。' }),
          el('p', { text: '英文專區共 ' + WORDS.length + ' 個單字，僅供個人溫習使用。' })
        ]),
        el('div', { class: 'footer__meta' }, [
          el('span', { text: '© ' + new Date().getFullYear() + ' ciallo' }),
          el('a', { class: 'footer__link', href: 'index.html', text: '回到主頁 ↗' }),
          el('a', { class: 'footer__link', href: 'study.html', text: '回到溫習' })
        ])
      ]));
    }
  }

  /* 手機選單（暖紙 masthead；同 study-core.js initHubUi 一樣嘅開關行為） */
  function initMasthead() {
    const btn = document.getElementById('menu-btn');
    const menu = document.getElementById('mobile-menu');
    if (!btn || !menu) return;
    function set(open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      set(menu.hidden);
    });
    document.addEventListener('click', function (ev) {
      if (!menu.hidden && !menu.contains(ev.target) && !btn.contains(ev.target)) set(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') set(false);
    });
  }

  let syncStatus = null;
  function renderSync() {
    const box = document.getElementById('eng-sync');
    if (!box) return;
    box.innerHTML = '';
    const bar = el('div', { class: 'sync' });
    syncStatus = el('span', { class: 'sync__status', text: '' });
    bar.appendChild(syncStatus);

    if (!SYNC) {
      syncStatus.textContent = '同步模組未載入';
      syncStatus.className = 'sync__status is-error';
      box.appendChild(bar);
      return;
    }
    if (SYNC.isLoggedIn()) {
      const out = el('button', { class: 'sync__btn', type: 'button', text: '登出' });
      out.addEventListener('click', function () {
        SYNC.logout();
        renderSync();
      });
      bar.appendChild(out);
      syncStatus.textContent = '已登入同步';
      syncStatus.className = 'sync__status is-ok';
    } else {
      const pwd = el('input', { class: 'sync__input', type: 'password', placeholder: '同步密碼', 'aria-label': '同步密碼' });
      const btn = el('button', { class: 'sync__btn', type: 'button', text: '登入同步' });
      const doIt = async function () {
        if (!pwd.value) return;
        btn.disabled = true;
        syncStatus.textContent = '登入中…';
        const r = await SYNC.login(pwd.value);
        btn.disabled = false;
        if (!r.ok) { syncStatus.textContent = '登入失敗：' + r.error; syncStatus.className = 'sync__status is-error'; return; }
        pwd.value = '';
        renderSync();
        await loadProgress();
        renderFilter();
        renderDrill();
      };
      btn.addEventListener('click', doIt);
      pwd.addEventListener('keydown', function (e) { if (e.key === 'Enter') doIt(); });
      bar.appendChild(pwd);
      bar.appendChild(btn);
    }
    box.appendChild(bar);
  }

  /* ── 渲染：主題篩選 + 進度 ──────────────────────────────────────────── */
  function renderFilter() {
    const box = document.getElementById('eng-filter');
    if (!box) return;
    box.innerHTML = '';

    const wrap = el('div', { class: 'eng-filter' });
    const chips = el('div', { class: 'eng-chips' });

    function chip(name, icon) {
      const b = el('button', {
        class: 'eng-chip' + (currentTopic === name ? ' is-active' : ''),
        type: 'button'
      }, [
        icon ? el('span', { 'aria-hidden': 'true', text: icon }) : null,
        el('span', { text: name })
      ]);
      b.addEventListener('click', function () {
        currentTopic = name;
        renderFilter();
        renderDrill();
      });
      return b;
    }
    chips.appendChild(chip(UI.allTopics, '📚'));
    TOPICS.forEach(function (t) { chips.appendChild(chip(t.name, t.icon)); });
    wrap.appendChild(chips);

    /* 進度條：跟累計答對次數即時更新（calcProgress） */
    const pg = calcProgress();
    const prog = el('div', { class: 'eng-progress' }, [
      el('div', { class: 'eng-progress__head' }, [
        el('span', { class: 'daily__kicker', text: UI.progress || '進度' }),
        el('span', {
          class: 'eng-progress__pct',
          text: '答對 ' + pg.correct + ' 次 · 已掌握 ' + pg.mastered + ' / ' + pg.total + ' 字 (' + pg.pct + '%)'
        })
      ]),
      el('div', {
        class: 'eng-progress__track', role: 'progressbar', 'aria-label': '英文答題進度',
        'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pg.pct),
        'aria-valuetext': '答對 ' + pg.correct + ' 次，已掌握 ' + pg.mastered + ' / ' + pg.total + ' 字'
      }, [
        el('div', { class: 'eng-progress__fill' })
      ])
    ]);
    prog.querySelector('.eng-progress__fill').style.width = pg.pct + '%';
    wrap.appendChild(prog);

    box.appendChild(wrap);
  }

  /* ── 渲染：主動拼寫特訓 ─────────────────────────────────────────────── */
  function renderDrill() {
    const box = document.getElementById('eng-drill');
    if (!box) return;
    box.innerHTML = '';
    document.getElementById('eng-review').innerHTML = '';

    /* 清掉已畢業嘅重練項目 */
    pendingQueue = pendingQueue.filter(function (q) { return !pOf(q.id).mastered; });
    drillGen++;  /* 令上一題嘅 timer 全部失效 */
    current = pickNext();
    submitted = false;
    nextReady = false;
    goNext = null;

    if (!current) {
      box.appendChild(el('div', { class: 'daily' }, [
        el('h2', { class: 'daily__title', text: '🎉 ' + (UI.mastered || '全部掌握！') }),
        el('p', { class: 'reader__hint', text: '呢個主題嘅字都畢業了。換個主題或者加新字啦。' })
      ]));
      return;
    }

    const w = current;
    const p = pOf(w.id);
    const card = el('div', { class: 'eng-card' });

    /* 頂部：主題 + 狀態 */
    card.appendChild(el('div', { class: 'eng-card__top' }, [
      el('span', { class: 'eng-topic', text: w.topic || '' }),
      el('span', { class: 'eng-status' + (p.mastered ? ' is-mastered' : ''), text: p.mastered ? (UI.mastered || '已掌握') : (UI.learning || '學習中') })
    ]));

    /* 中文 + 詞性 */
    card.appendChild(el('div', { class: 'eng-meaning' }, [
      el('span', { class: 'eng-pos', text: w.pos || '' }),
      el('span', { class: 'eng-zh', text: w.zh || '' })
    ]));

    /* 挖空例句 */
    const example = w.example || '';
    const parts = example.split('___');
    const exEl = el('p', { class: 'eng-example' }, [
      el('span', { text: parts[0] || '' }),
      el('span', { class: 'eng-blank', text: '______' }),
      el('span', { text: parts[1] || '' })
    ]);
    card.appendChild(exEl);

    /* 發音控制 */
    const speakWord = el('button', { class: 'eng-speak', type: 'button', text: '🔊 ' + (UI.replay || '重播發音') });
    speakWord.addEventListener('click', function () { speak(w.word); });
    const speakEx = el('button', { class: 'eng-speak', type: 'button', text: '🔊 讀例句' });
    speakEx.addEventListener('click', function () { speak(example.replace('___', w.word)); });
    /* 兩個速率按鈕：邊個高亮就係當前速率（所見即所得）。
       ⚠ 之前用單一 toggle 顯示「下一檔」，搞到顯示同實際相反。 */
    const rateNormal = el('button', { class: 'eng-rate', type: 'button', text: UI.normal || '正常 0.95x' });
    const rateSlow = el('button', { class: 'eng-rate', type: 'button', text: UI.slow || '慢速 0.75x' });
    function paintRate() {
      rateNormal.classList.toggle('is-active', rate === 0.95);
      rateSlow.classList.toggle('is-active', rate === 0.75);
    }
    rateNormal.addEventListener('click', function () { rate = 0.95; paintRate(); });
    rateSlow.addEventListener('click', function () { rate = 0.75; paintRate(); });
    paintRate();
    card.appendChild(el('div', { class: 'eng-speak-row' }, [speakWord, speakEx, rateNormal, rateSlow]));

    /* 輸入框 */
    const input = el('input', {
      class: 'eng-input', type: 'text', autocomplete: 'off', autocapitalize: 'off',
      spellcheck: 'false', placeholder: UI.answerLabel || '打出英文生字…'
    });
    const submitBtn = el('button', { class: 'eng-submit', type: 'button', text: UI.submit || '提交答案 ↗' });
    const hintBtn = el('button', { class: 'eng-hint', type: 'button', text: UI.hint || '提示' });
    const hintArea = el('p', { class: 'eng-hint-area', text: '' });

    const feedback = el('div', { class: 'eng-feedback', hidden: true });
    card.appendChild(el('div', { class: 'eng-answer-row' }, [input, submitBtn]));
    card.appendChild(el('div', { class: 'eng-hint-row' }, [hintBtn, hintArea]));
    card.appendChild(feedback);
    card.appendChild(el('p', { class: 'eng-keyhint', text: UI.keyboardHint || '快捷鍵：Tab 重播發音 · Enter 提交' }));

    box.appendChild(card);

    /* 提示 */
    hintBtn.addEventListener('click', function () {
      if (submitted) return;
      const letter = w.word.charAt(0).toUpperCase();
      hintArea.textContent = (w.hint || (letter + ' · ' + w.word.length + ' 個字母 · ' + (w.pos || '')));
    });

    /* 提交 */
    async function doSubmit() {
      if (submitted) return;
      const val = input.value.trim();
      if (!val) return;
      submitted = true;
      const isExact = val.toLowerCase() === w.word.toLowerCase();
      const correct = isCorrectAnswer(w, val);

      feedback.hidden = false;
      feedback.className = 'eng-feedback ' + (correct ? 'is-correct' : 'is-wrong');

      if (correct) {
        feedback.appendChild(el('p', { class: 'eng-feedback__title', text: '✓ ' + (UI.correct || '正確！') }));
        if (!isExact) {
          /* 用咗美式／變體拼法都算啱，順便話佢知英式寫法 */
          feedback.appendChild(el('p', { class: 'eng-feedback__sub', text: '（變體拼法都算正確；英式：' + w.word + '）' }));
        }
        p.correct++; p.streak++;
        if (p.streak >= (CFG.masterStreak || 2)) {
          p.mastered = true;
          feedback.appendChild(el('p', { class: 'eng-feedback__sub', text: UI.streakDone || '連續答啱 2 次，呢個字畢業了' }));
        }
      } else {
        feedback.appendChild(el('p', { class: 'eng-feedback__title', text: '✗ ' + (UI.wrong || '串錯咗') }));
        const diff = letterDiff(w.word, val);
        const diffEl = el('div', { class: 'eng-diff' });
        diff.forEach(function (d) {
          diffEl.appendChild(el('span', { class: 'eng-diff__ch is-' + d.state, text: d.ch }));
        });
        feedback.appendChild(diffEl);
        feedback.appendChild(el('p', { class: 'eng-feedback__sub', text: '答案：' + w.word }));
        feedback.appendChild(el('p', { class: 'eng-feedback__sub', text: UI.retryLater || '呢個字會喺 3 題後再考你' }));
        p.wrong++; p.streak = 0;
        /* 隔 N 題之後再考：askedSince 喺下面先 ++，所以要 +1 補返，否則少一題 */
        pendingQueue.push({ id: w.id, dueAfter: askedSince + (CFG.retryAfter || 3) + 1 });
      }

      askedSince++;
      saveCache();

      /* 進度條即時更新（之前冇更新，要切主題先見到）*/
      renderFilter();

      /* 復盤卡 */
      renderReview(w);

      /* 下一題：冷卻後先可以按（防止誤觸，亦留時間睇復盤）*/
      input.disabled = true;
      submitBtn.disabled = true;
      const next = el('button', { class: 'eng-next', type: 'button', disabled: true });
      feedback.appendChild(next);

      const myGen = drillGen;
      let sec = CFG.nextCooldown || 2;
      function paintNext() {
        next.textContent = sec > 0
          ? (sec + 's 後可繼續 · Enter')
          : (UI.next || '下一題 →') + ' · Enter';
        next.disabled = sec > 0;
      }
      paintNext();
      const timer = setInterval(function () {
        if (myGen !== drillGen) { clearInterval(timer); return; }  /* 舊題 timer 失效 */
        sec--;
        paintNext();
        if (sec <= 0) clearInterval(timer);
      }, 1000);

      nextReady = false;
      goNext = function () { if (nextReady && myGen === drillGen) renderDrill(); };
      setTimeout(function () {
        if (myGen !== drillGen) return;   /* 舊題 timer 唔准解鎖新題 */
        nextReady = true;
        paintNext();
      }, (CFG.nextCooldown || 2) * 1000);
      next.addEventListener('click', function () {
        if (nextReady && myGen === drillGen) renderDrill();
      });

      await saveProgress();
    }

    submitBtn.addEventListener('click', doSubmit);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doSubmit(); }
      /* Tab 重播（唔阻止預設，但可以同時發音）*/
      if (e.key === 'Tab') speak(w.word);
    });

    input.focus();
  }

  /* ── 渲染：復盤卡 ───────────────────────────────────────────────────── */
  function renderReview(w) {
    const box = document.getElementById('eng-review');
    if (!box) return;
    box.innerHTML = '';
    const wrap = el('div', { class: 'daily' });
    wrap.appendChild(el('p', { class: 'daily__kicker', text: 'WRITING UPGRADE' }));
    wrap.appendChild(el('h2', { class: 'daily__title' }, [
      el('span', { class: 'daily__icon', 'aria-hidden': 'true', text: '📈' }),
      el('span', { text: w.word + ' · ' + (w.zh || '') })
    ]));

    function block(title, items, cls) {
      if (!items || !items.length) return null;
      const b = el('div', { class: 'eng-review-block ' + (cls || '') });
      b.appendChild(el('p', { class: 'eng-review-title', text: title }));
      const list = el('ul', { class: 'eng-review-list' });
      items.forEach(function (x) {
        /* 支援新格式 { w, zh } 同舊字串格式 */
        if (x && typeof x === 'object' && x.w) {
          list.appendChild(el('li', {}, [
            el('strong', { class: 'eng-review-word', text: x.w }),
            x.zh ? el('span', { class: 'eng-review-zh', text: ' ' + x.zh }) : null
          ]));
        } else {
          list.appendChild(el('li', { text: x }));
        }
      });
      b.appendChild(list);
      return b;
    }

    /* ⚠ 易混淆字自動過濾自己（避免「溫 mitigate 卻顯示 mitigate」）*/
    const confusables = (w.confusable || []).filter(function (c) {
      const word = (c && typeof c === 'object') ? c.w : c;
      return word && String(word).toLowerCase() !== String(w.word).toLowerCase();
    });

    const b1 = block(UI.collocations || '地道配搭', w.collocations, 'is-blue');
    const b2 = block(UI.upgrade || '寫作升級', w.upgrade ? [w.upgrade] : [], 'is-gold');
    const b3 = block(UI.confusable || '易混淆字', confusables, 'is-red');

    if (!b1 && !b2 && !b3) {
      wrap.appendChild(el('p', { class: 'reader__hint', text: '呢個字暫時未有復盤資料。' }));
    } else {
      const grid = el('div', { class: 'eng-review-grid' });
      [b1, b2, b3].forEach(function (b) { if (b) grid.appendChild(b); });
      wrap.appendChild(grid);
    }
    box.appendChild(wrap);
  }

  /* ── 啟動 ───────────────────────────────────────────────────────────── */
  async function init() {
    renderHeader();
    initMasthead();
    renderSync();
    await loadProgress();
    renderFilter();
    renderDrill();

    /* 全域 Enter：提交後（input 已 disabled）按 Enter 去下一題。
       只註冊一次，用 goNext 指向當前題的動作，避免 listener 累積。 */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      if (nextReady && goNext) { e.preventDefault(); goNext(); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

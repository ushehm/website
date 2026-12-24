/* ============================================================================
 *  link-gate — 「零知識前端 + 人工授權閘道」Cloudflare Worker
 * ----------------------------------------------------------------------------
 *  用途：喺公開靜態網站放一個受保護嘅個人連結。前端（HTML/JS/CSS）永遠
 *  唔會出現目標連結、路徑或者可以還原連結嘅密鑰；真正連結只存喺 Worker
 *  機密 env.PIXIV_URL，只有「答啱問題 + 本人喺 Telegram 按批准 + 一次性
 *  token 未過期未用過」先會被 302 跳轉出去。
 *
 *  端點：
 *    GET  /api/quiz      → 題目（只回題目／選項，唔會回答案）
 *    POST /api/apply     → { answers:{qid:value}, note }，答啱只寫 pending + 回 requestId；
 *                          同時經 Telegram Bot API 通知本人（附批准／拒絕連結）
 *    GET  /api/status    → ?id=<requestId> → pending / approved(+token) / rejected / expired
 *    GET  /api/approve   → ?rid=&exp=&sig=（Telegram 按鈕；HMAC-SHA256 + 過期時間）
 *                          批准後簽發 60 秒一次性 token
 *    GET  /api/reject    → ?rid=&exp=&sig=（同上簽名；拒絕，若已批准會撤銷未用 token）
 *    GET  /api/go        → ?token= 驗證後即刻刪 token（防重放）再 302 去 env.PIXIV_URL
 *    GET  /api/health    → 部署自檢：{ok, checks:{kv,target,signing,telegram,quiz,origins},
 *                          missing:[], quiz:{questions,choice,veto}, origins, limits}
 *                          只回布林值／數量，唔會回任何機密值、題目內容或目標連結
 *
 *  設定（wrangler secret / vars，見 wrangler.toml 同 README.md）：
 *    GATE_KV（KV binding）、PIXIV_URL、SIGN_SECRET、TG_BOT_TOKEN、TG_CHAT_ID、
 *    QUIZ_CONFIG；變數 ALLOWED_ORIGINS、REQUEST_TTL_SEC、APPROVAL_TTL_SEC、
 *    TOKEN_TTL_SEC、RATE_LIMIT_APPLY、RATE_WINDOW_APPLY_SEC。
 *
 *  注意：Workers KV 係 eventually consistent；一次性 token 用「先 delete 再
 *  302」+ 短 TTL（60 秒）已經大幅收窄重放窗口，但唔係嚴格原子。如果要喺
 *  全球任何節點同一毫秒都絕對單次，應改用 Durable Object。詳見 README。
 * ========================================================================== */

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
};
const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
};
const API_PATHS = ['/api/quiz', '/api/apply', '/api/status', '/api/approve', '/api/reject', '/api/go', '/api/health'];
const WORKER_VERSION = '2026-12-24';
const K_REQ = 'req:';
const K_TOK = 'tok:';
const K_RL = 'rl:';
const MAX_BODY = 8192;

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      /* 唔好將內部錯誤（可能含設定細節）回畀訪客 */
      console.error('link-gate error:', (e && e.message) ? e.message : 'unknown');
      return json({ error: '伺服器暫時出錯，請稍後再試' }, 500, {});
    }
  }
};

/* ── 路由 ─────────────────────────────────────────────────────────────── */
async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const cors = corsFor(request, env);

  if (method === 'OPTIONS') {
    /* preflight：允許嘅 origin 回 CORS 標頭；其他 origin 回 204 但冇 ACAO（瀏覽器會擋）*/
    return new Response(null, { status: 204, headers: cors.headers });
  }

  if (API_PATHS.indexOf(path) !== -1) {
    if (cors.blocked) return json({ error: 'Origin not allowed' }, 403, {});
  }

  if (path === '/' && method === 'GET') {
    return new Response('OK', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  if (path === '/api/health') {
    if (method !== 'GET') return methodNotAllowed('GET', cors.headers);
    return handleHealth(env, cors.headers);
  }
  if (path === '/api/quiz') {
    if (method !== 'GET') return methodNotAllowed('GET', cors.headers);
    return handleQuiz(env, cors.headers);
  }
  if (path === '/api/apply') {
    if (method !== 'POST') return methodNotAllowed('POST', cors.headers);
    return handleApply(request, env, url, cors.headers);
  }
  if (path === '/api/status') {
    if (method !== 'GET') return methodNotAllowed('GET', cors.headers);
    return handleStatus(env, url, cors.headers);
  }
  if (path === '/api/approve') {
    if (method !== 'GET') return methodNotAllowed('GET', {});
    return handleDecision(env, url, 'approve');
  }
  if (path === '/api/reject') {
    if (method !== 'GET') return methodNotAllowed('GET', {});
    return handleDecision(env, url, 'reject');
  }
  if (path === '/api/go') {
    if (method !== 'GET') return methodNotAllowed('GET', {});
    return handleGo(env, url);
  }

  return json({ error: 'Not found' }, 404, cors.headers);
}

/* ── CORS ─────────────────────────────────────────────────────────────── */
function parseOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}
function corsFor(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return { headers: {}, blocked: false }; /* curl／伺服器對伺服器（瀏覽器以外）*/
  if (parseOrigins(env).indexOf(origin) === -1) return { headers: {}, blocked: true };
  return {
    blocked: false,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600'
    }
  };
}

/* ── 通用回應 ─────────────────────────────────────────────────────────── */
function json(obj, status, extraHeaders) {
  return new Response(JSON.stringify(obj), {
    status: status,
    headers: Object.assign({}, JSON_HEADERS, extraHeaders || {})
  });
}
function methodNotAllowed(allow, extraHeaders) {
  return json({ error: 'Method not allowed' }, 405, Object.assign({ 'Allow': allow }, extraHeaders || {}));
}
function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function htmlPage(title, message, status, tone, backUrl) {
  const color = tone === 'ok' ? '#beee11' : (tone === 'err' ? '#e05c5c' : '#66c0f4');
  const back = backUrl
    ? '<p class="back"><a href="' + escHtml(backUrl) + '">← 返回網站</a></p>'
    : '';
  const html = '<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow">' +
    '<title>' + escHtml(title) + '</title>' +
    '<style>' +
    'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e1621;color:#c7d5e0;' +
    'font-family:system-ui,"Segoe UI","Noto Sans TC","Microsoft JhengHei",sans-serif;padding:20px;box-sizing:border-box}' +
    '.box{max-width:460px;width:100%;background:#1b2838;border:1px solid #2a475e;border-radius:14px;padding:24px 22px;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.45)}' +
    'h1{margin:0 0 10px;font-size:1.15rem;color:' + color + '}' +
    'p{margin:0;line-height:1.7;font-size:.92rem;color:#c7d5e0}' +
    '.back{margin-top:16px}.back a{color:#66c0f4}' +
    '</style></head><body><div class="box"><h1>' + escHtml(title) + '</h1><p>' + escHtml(message) + '</p>' + back + '</div></body></html>';
  return new Response(html, { status: status, headers: HTML_HEADERS });
}

/* ── 小工具 ───────────────────────────────────────────────────────────── */
const enc = new TextEncoder();

function num(v, dflt, min, max) {
  const n = Number(v);
  if (!isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, Math.floor(n)));
}
function isUuid(s) {
  return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
function b64urlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function sha256Bytes(str) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(str)));
}
async function hmacB64(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return b64urlEncode(new Uint8Array(sig));
}
async function ipHash(env, ip) {
  const s = await hmacB64(String(env.SIGN_SECRET || 'no-secret'), 'ip|' + (ip || 'unknown'));
  return s.slice(0, 22);
}
function approvalPayload(action, rid, expSec) {
  return 'v1|' + action + '|' + rid + '|' + expSec;
}
async function verifyApprovalSig(env, action, rid, expSec, sig) {
  if (typeof sig !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(sig)) return false;
  const expect = await hmacB64(String(env.SIGN_SECRET || ''), approvalPayload(action, rid, expSec));
  return timingSafeEqual(enc.encode(expect), enc.encode(sig));
}
function randomToken() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return b64urlEncode(a);
}
function cleanLine(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function normalizeAnswer(v) {
  return String(v == null ? '' : v).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}
async function kvGetJson(kv, key) {
  let raw = null;
  try { raw = await kv.get(key); } catch (e) { return null; }
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    return (o && typeof o === 'object') ? o : null;
  } catch (e) { return null; }
}

/* ── QUIZ_CONFIG 解析（答案只留喺 Worker 機密，唔會回畀前端）────────────── */
function parseQuiz(env) {
  let data;
  try { data = JSON.parse(String(env.QUIZ_CONFIG || '')); } catch (e) { return null; }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
  if (!list || !list.length || list.length > 12) return null;
  const qs = [];
  const ids = {};
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || typeof it !== 'object') return null;
    const id = String(it.id || '').trim();
    const q = String(it.q || '').trim();
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(id) || ids[id] || !q || q.length > 200) return null;
    ids[id] = true;
    const type = it.type === 'choice' ? 'choice' : 'text';
    let options = null;
    if (type === 'choice') {
      if (!Array.isArray(it.options) || it.options.length < 2 || it.options.length > 10) return null;
      options = it.options.map(function (x) { return String(x == null ? '' : x).trim(); });
      if (options.some(function (x) { return !x || x.length > 80; })) return null;
    }
    const accRaw = Array.isArray(it.accept) ? it.accept
      : ((it.accept !== undefined ? it.accept : it.answer) !== undefined ? [it.accept !== undefined ? it.accept : it.answer] : []);
    const accept = [];
    for (let j = 0; j < accRaw.length; j++) {
      const v = accRaw[j];
      if (typeof v !== 'string' && typeof v !== 'number') continue;
      const n = normalizeAnswer(v);
      if (n && accept.indexOf(n) === -1) accept.push(n);
    }
    if (!accept.length) return null;
    for (let j = 0; j < accept.length; j++) {
      if (accept[j].length > 200) return null;
    }
    qs.push({ id: id, q: q, type: type, options: options, accept: accept, veto: it.veto === true });
  }
  return qs;
}
async function answerMatches(givenNormalized, acceptList) {
  const g = await sha256Bytes(givenNormalized);
  let hit = false;
  for (let i = 0; i < acceptList.length; i++) {
    const h = await sha256Bytes(acceptList[i]);
    if (timingSafeEqual(g, h)) hit = true; /* 唔提早 break，時間唔會透露係第幾個答案 */
  }
  return hit;
}

/* ── 速率限制（KV 固定窗口）────────────────────────────────────────────── */
async function rateLimit(kv, scopeKey, limit, windowSec) {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const win = Math.floor(now / windowMs);
  const key = K_RL + scopeKey + ':' + win;
  let cur = 0;
  try { cur = parseInt((await kv.get(key)) || '0', 10) || 0; } catch (e) { cur = 0; }
  if (cur >= limit) {
    const retryAfter = Math.max(1, Math.ceil(((win + 1) * windowMs - now) / 1000));
    return { ok: false, retryAfter: retryAfter };
  }
  try { await kv.put(key, String(cur + 1), { expirationTtl: Math.max(60, windowSec) }); } catch (e) { /* 寫入失敗就唔阻住正常流程 */ }
  return { ok: true, remaining: limit - cur - 1 };
}

/* ── Telegram Bot API 通知 ────────────────────────────────────────────── */
async function sendTelegram(env, text, buttons) {
  const token = String(env.TG_BOT_TOKEN || '');
  const chatId = String(env.TG_CHAT_ID || '');
  if (!token || !chatId) throw new Error('telegram secrets missing');
  const payload = { chat_id: chatId, text: text, disable_web_page_preview: true };
  if (Array.isArray(buttons) && buttons.length) {
    payload.reply_markup = { inline_keyboard: [buttons] };
  }
  const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok !== true) throw new Error('telegram send failed');
}

/* ── GET /api/health ─────────────────────────────────────────────────────
 *  部署後自檢用：只報告「設定有冇齊」同數量，唔回任何值。
 *  - 200 { ok:true, checks 全部 true }
 *  - 503 { ok:false, missing:[...] }（例如漏咗 ALLOWED_ORIGINS／QUIZ_CONFIG）
 * ─────────────────────────────────────────────────────────────────────── */
function handleHealth(env, cors) {
  const quiz = parseQuiz(env);
  const origins = parseOrigins(env);
  const checks = {
    kv: !!env.GATE_KV,
    target: typeof env.PIXIV_URL === 'string' && /^https:\/\/\S+$/i.test(env.PIXIV_URL),
    signing: typeof env.SIGN_SECRET === 'string' && env.SIGN_SECRET.length >= 16,
    telegram: !!(env.TG_BOT_TOKEN && env.TG_CHAT_ID),
    quiz: !!(quiz && quiz.length),
    origins: origins.length > 0
  };
  const missing = Object.keys(checks).filter(function (k) { return !checks[k]; });
  const ok = missing.length === 0;
  const body = {
    ok: ok,
    service: 'link-gate',
    version: WORKER_VERSION,
    time: new Date().toISOString(),
    checks: checks,
    missing: missing,
    quiz: quiz ? {
      questions: quiz.length,
      choice: quiz.filter(function (q) { return q.type === 'choice'; }).length,
      veto: quiz.filter(function (q) { return q.veto; }).length
    } : null,
    origins: origins.length,
    limits: {
      tokenTtlSec: num(env.TOKEN_TTL_SEC, 60, 60, 600),
      requestTtlSec: num(env.REQUEST_TTL_SEC, 3600, 300, 86400),
      approvalTtlSec: num(env.APPROVAL_TTL_SEC, 3600, 60, 86400),
      rateLimitApply: num(env.RATE_LIMIT_APPLY, 5, 1, 100),
      rateWindowApplySec: num(env.RATE_WINDOW_APPLY_SEC, 600, 60, 86400)
    }
  };
  return json(body, ok ? 200 : 503, cors);
}

/* ── GET /api/quiz ────────────────────────────────────────────────────── */
async function handleQuiz(env, cors) {
  const quiz = parseQuiz(env);
  if (!quiz) return json({ error: '系統未設定完成' }, 500, cors);
  return json({
    questions: quiz.map(function (q) {
      const out = { id: q.id, q: q.q, type: q.type };
      if (q.type === 'choice') out.options = q.options.slice();
      return out;
    })
  }, 200, cors);
}

/* ── POST /api/apply ──────────────────────────────────────────────────── */
async function handleApply(request, env, url, cors) {
  if (!env.GATE_KV || !env.SIGN_SECRET || !env.PIXIV_URL) return json({ error: '系統未設定完成' }, 500, cors);
  const quiz = parseQuiz(env);
  if (!quiz) return json({ error: '系統未設定完成' }, 500, cors);

  const ip = request.headers.get('CF-Connecting-IP') || '';

  /* 先做速率限制（連答錯都計，防爆破／刷 Telegram）*/
  const limit = num(env.RATE_LIMIT_APPLY, 5, 1, 100);
  const windowSec = num(env.RATE_WINDOW_APPLY_SEC, 600, 60, 86400);
  const rl = await rateLimit(env.GATE_KV, 'apply:' + await ipHash(env, ip || 'unknown'), limit, windowSec);
  if (!rl.ok) {
    const mins = Math.max(1, Math.ceil(rl.retryAfter / 60));
    return json(
      { error: '提交太頻繁，請 ' + mins + ' 分鐘後再試', retryAfter: rl.retryAfter },
      429,
      Object.assign({ 'Retry-After': String(rl.retryAfter) }, cors)
    );
  }

  /* 讀 body（限大小）*/
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > MAX_BODY) return json({ error: '提交內容過大' }, 413, cors);
  let text = '';
  try { text = await request.text(); } catch (e) { return json({ error: '請求格式錯誤' }, 400, cors); }
  if (text.length > MAX_BODY) return json({ error: '提交內容過大' }, 413, cors);
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: '請求格式錯誤' }, 400, cors);

  const note = cleanLine(typeof body.note === 'string' ? body.note : '', 200);
  if (!note) return json({ error: '請填寫身分備註（話畀我知你係邊個）' }, 400, cors);

  const answers = body.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return json({ error: '請回答所有問題' }, 400, cors);

  const given = {};
  for (let i = 0; i < quiz.length; i++) {
    const q = quiz[i];
    const raw = answers[q.id];
    if (typeof raw !== 'string' || !raw.trim()) return json({ error: '請回答所有問題' }, 400, cors);
    if (raw.length > 200) return json({ error: '答案太長' }, 400, cors);
    given[q.id] = raw;
  }

  /* 核對答案：普通題錯 → 403 唔開申請；veto 題錯 → 照開 pending 但永遠唔可以批准 */
  let wrongNormal = false;
  let vetoFailed = false;
  for (let i = 0; i < quiz.length; i++) {
    const q = quiz[i];
    const v = normalizeAnswer(given[q.id]);
    let ok = false;
    if (q.type === 'choice') {
      let optNorm = null;
      for (let j = 0; j < q.options.length; j++) {
        if (normalizeAnswer(q.options[j]) === v) { optNorm = normalizeAnswer(q.options[j]); break; }
      }
      if (optNorm !== null) ok = await answerMatches(optNorm, q.accept);
    } else {
      ok = await answerMatches(v, q.accept);
    }
    if (!ok) {
      if (q.veto) vetoFailed = true;
      else wrongNormal = true;
    }
  }
  if (wrongNormal) return json({ error: '答案不正確，請再試一次' }, 403, cors);

  /* 建立 pending 申請 + Telegram 通知 */
  const kv = env.GATE_KV;
  const now = Date.now();
  const reqTtl = num(env.REQUEST_TTL_SEC, 3600, 300, 86400);
  const approvalTtl = num(env.APPROVAL_TTL_SEC, 3600, 60, 86400);
  const expiresAt = now + reqTtl * 1000;
  const expSec = Math.floor(Math.min(now + approvalTtl * 1000, expiresAt) / 1000);
  const rid = crypto.randomUUID();
  const ipH = await ipHash(env, ip || 'unknown');

  const record = {
    v: 1,
    status: 'pending',
    vetoed: vetoFailed,
    note: note,
    ipHash: ipH,
    createdAt: now,
    expiresAt: expiresAt
  };
  await kv.put(K_REQ + rid, JSON.stringify(record), { expirationTtl: reqTtl });

  const origin = url.origin;
  const approveUrl = origin + '/api/approve?rid=' + encodeURIComponent(rid) + '&exp=' + expSec +
    '&sig=' + await hmacB64(env.SIGN_SECRET, approvalPayload('approve', rid, expSec));
  const rejectUrl = origin + '/api/reject?rid=' + encodeURIComponent(rid) + '&exp=' + expSec +
    '&sig=' + await hmacB64(env.SIGN_SECRET, approvalPayload('reject', rid, expSec));

  let when = '';
  try {
    when = new Intl.DateTimeFormat('zh-HK', {
      timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(now));
  } catch (e) { when = new Date(now).toISOString(); }

  const minutesValid = Math.max(1, Math.round((expSec * 1000 - now) / 60000));
  let msg = '🔐 新連結申請\n';
  msg += '申請編號：' + rid + '\n';
  msg += '時間：' + when + '（香港時間）\n';
  msg += '身分備註：' + note + '\n';
  msg += '訪客 IP：' + (cleanLine(ip, 64) || '未知') + '\n';
  if (vetoFailed) {
    msg += '狀態：⚠️ 否決題答錯 — 此申請唔可以批准（只可以拒絕）\n';
  } else {
    msg += '狀態：待你批准\n';
  }
  msg += '撳下面按鈕授權；連結 ' + minutesValid + ' 分鐘內有效。';

  const buttons = vetoFailed
    ? [{ text: '❌ 拒絕', url: rejectUrl }]
    : [{ text: '✅ 批准', url: approveUrl }, { text: '❌ 拒絕', url: rejectUrl }];

  try {
    await sendTelegram(env, msg, buttons);
  } catch (e) {
    try { await kv.delete(K_REQ + rid); } catch (e2) { /* ignore */ }
    return json({ error: '通知本人失敗，請稍後再試' }, 502, cors);
  }

  /* 只回 requestId；永遠唔回連結、token、答案或者任何可取回連結嘅嘢 */
  return json({ ok: true, requestId: rid, status: 'pending' }, 200, cors);
}

/* ── GET /api/status?id=<requestId> ───────────────────────────────────── */
async function handleStatus(env, url, cors) {
  const id = String(url.searchParams.get('id') || '').trim();
  if (!isUuid(id)) return json({ status: 'expired' }, 200, cors);
  const kv = env.GATE_KV;
  const rec = await kvGetJson(kv, K_REQ + id);
  const now = Date.now();
  if (!rec || (rec.expiresAt && now > rec.expiresAt)) return json({ status: 'expired' }, 200, cors);
  if (rec.status === 'pending') return json({ status: 'pending' }, 200, cors);
  if (rec.status === 'rejected') return json({ status: 'rejected' }, 200, cors);
  if (rec.status === 'approved' && rec.tokenId) {
    const tok = await kvGetJson(kv, K_TOK + rec.tokenId);
    if (!tok || (tok.exp && now > tok.exp)) return json({ status: 'expired' }, 200, cors);
    return json({ status: 'approved', token: rec.tokenId }, 200, cors);
  }
  return json({ status: 'expired' }, 200, cors);
}

/* ── GET /api/approve 或 /api/reject（Telegram 按鈕；GET 導航）──────────── */
async function handleDecision(env, url, action) {
  if (!env.GATE_KV || !env.SIGN_SECRET) return htmlPage('系統未設定', '系統未設定完成。', 500, 'err');
  const rid = String(url.searchParams.get('rid') || '').trim();
  const expStr = String(url.searchParams.get('exp') || '').trim();
  const sig = String(url.searchParams.get('sig') || '').trim();

  if (!isUuid(rid) || !/^\d{9,12}$/.test(expStr) || !sig) {
    return htmlPage('連結無效', '授權連結格式不正確。', 400, 'err');
  }
  const expSec = Number(expStr);
  const sigOk = await verifyApprovalSig(env, action, rid, expSec, sig);
  if (!sigOk) {
    return htmlPage('連結無效', '簽名驗證失敗：呢條授權連結無效，或者已經被改過。', 403, 'err');
  }
  if (expSec * 1000 < Date.now()) {
    return htmlPage('連結已過期', '呢條授權連結已經過期，請叫訪客重新提交申請。', 410, 'err');
  }

  const kv = env.GATE_KV;
  const key = K_REQ + rid;
  const rec = await kvGetJson(kv, key);
  if (!rec) return htmlPage('申請不存在', '呢個申請已經過期或者唔存在。', 404, 'err');

  const now = Date.now();
  if (rec.expiresAt && now > rec.expiresAt) {
    return htmlPage('申請已過期', '呢個申請已經過期，請叫訪客重新提交申請。', 410, 'err');
  }
  const remainTtl = Math.max(60, Math.ceil(((rec.expiresAt || (now + 60000)) - now) / 1000));

  if (action === 'approve') {
    if (rec.status === 'approved') {
      return htmlPage('已批准', '呢個申請之前已經批准過，唔會重複簽發連結。', 200, 'ok');
    }
    if (rec.status === 'rejected') {
      return htmlPage('已拒絕', '呢個申請已經被拒絕，唔可以再批准。', 409, 'err');
    }
    if (rec.status !== 'pending') return htmlPage('已失效', '呢個申請已經失效。', 410, 'err');
    if (rec.vetoed) {
      return htmlPage('不能批准', '呢個申請觸發咗否決題（答錯），系統唔允許批准。請返去 Telegram 撳「拒絕」。', 403, 'err');
    }
    const tokenTtl = num(env.TOKEN_TTL_SEC, 60, 60, 600);
    const token = randomToken();
    const updated = Object.assign({}, rec, { status: 'approved', tokenId: token, approvedAt: now });
    /* 先寫 token（TTL 60 秒），再更新申請狀態（保留到 token 過期後少少，畀 /api/status 查到 expired）*/
    await kv.put(K_TOK + token, JSON.stringify({ rid: rid, exp: now + tokenTtl * 1000 }), { expirationTtl: tokenTtl });
    await kv.put(key, JSON.stringify(updated), { expirationTtl: Math.max(60, Math.min(remainTtl, tokenTtl + 300)) });
    return htmlPage('已批准', '已批准呢個申請，並簽發一次性連結（' + tokenTtl + ' 秒內有效、只可以用一次）。訪客頁面會喺幾秒內自動跳轉；可以關閉呢一頁。', 200, 'ok');
  }

  /* reject */
  if (rec.status === 'rejected') {
    return htmlPage('已拒絕', '呢個申請之前已經拒絕過。', 200, 'ok');
  }
  const wasApproved = rec.status === 'approved';
  const updated = Object.assign({}, rec, { status: 'rejected', rejectedAt: now });
  if (rec.tokenId) {
    try { await kv.delete(K_TOK + rec.tokenId); } catch (e) { /* ignore */ }
    delete updated.tokenId;
    updated.revoked = true;
  }
  await kv.put(key, JSON.stringify(updated), { expirationTtl: remainTtl });
  return htmlPage(
    '已拒絕',
    wasApproved ? '已拒絕呢個申請，之前簽發而未使用嘅連結亦已即刻撤銷。' : '已拒絕呢個申請，訪客會見到「已被拒絕」。',
    200, 'ok'
  );
}

/* ── GET /api/go?token=<token> ────────────────────────────────────────── */
async function handleGo(env, url) {
  const token = String(url.searchParams.get('token') || '').trim();
  const origins = parseOrigins(env);
  const backUrl = origins.length ? (origins[0].replace(/\/+$/, '') + '/#sec-links') : '';
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) {
    return htmlPage('連結無效', '連結無效。請返去網站重新申請。', 400, 'err', backUrl);
  }
  if (!env.GATE_KV) return htmlPage('系統未設定', '系統未設定完成。', 500, 'err', backUrl);
  const kv = env.GATE_KV;
  const key = K_TOK + token;
  const tok = await kvGetJson(kv, key);
  if (!tok) {
    return htmlPage('連結已失效', '呢條一次性連結已經用過、過期或者無效。請返去網站重新申請。', 410, 'err', backUrl);
  }
  /* 用完即刪：先 delete，之後先檢查過期／跳轉（防止同一 token 被重複使用）*/
  await kv.delete(key);
  if (tok.exp && Date.now() > tok.exp) {
    return htmlPage('連結已過期', '呢條一次性連結已經過期（60 秒內有效）。請返去網站重新申請。', 410, 'err', backUrl);
  }
  const target = String(env.PIXIV_URL || '').trim();
  if (!/^https?:\/\//i.test(target)) {
    return htmlPage('系統未設定', '系統未設定完成。', 500, 'err', backUrl);
  }
  return new Response(null, {
    status: 302,
    headers: {
      'Location': target,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow'
    }
  });
}

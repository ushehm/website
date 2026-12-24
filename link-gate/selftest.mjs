/* ============================================================================
 *  link-gate/selftest.mjs — 本機自動測試 worker.js（唔使 Cloudflare 帳號）
 * ----------------------------------------------------------------------------
 *  用法：node selftest.mjs
 *  用 Mock KV + Mock Telegram fetch 直接呼叫 Worker 嘅 fetch handler，檢查：
 *    問答核對、否決題、Telegram 通知內容、CORS、速率限制、HMAC 篡改／過期、
 *    批准／拒絕、一次性 token、重放失效、token 過期、前端唔會收到目標連結。
 *  呢個檔冇任何真實連結／密碼。
 * ========================================================================== */
import crypto from 'node:crypto';
import worker from './worker.js';

const ORIGIN = 'https://site.example';
const TARGET = 'https://target.example/secret/user/998877';
const SIGN_SECRET = 'test-sign-secret-0123456789abcdef0123456789abcdef';
const QUIZ = {
  questions: [
    { id: 'q1', q: '示例文字題（否決題）', type: 'text', accept: ['114514', '67'], veto: true },
    { id: 'q2', q: '示例選擇題', type: 'choice', options: ['甲', '乙', '丙'], accept: ['乙'] },
    { id: 'q3', q: '示例文字題', type: 'text', accept: 'Blue' }
  ]
};

class MockKV {
  constructor() { this.map = new Map(); }
  _live(key) {
    const e = this.map.get(key);
    if (!e) return null;
    if (e.exp && Date.now() > e.exp) { this.map.delete(key); return null; }
    return e;
  }
  async get(key) { const e = this._live(key); return e ? e.value : null; }
  async put(key, value, opts) {
    const ttl = opts && opts.expirationTtl ? Number(opts.expirationTtl) : 0;
    this.map.set(key, { value: String(value), exp: ttl ? Date.now() + ttl * 1000 : 0 });
  }
  async delete(key) { this.map.delete(key); }
  keys(prefix) { return [...this.map.keys()].filter((k) => k.startsWith(prefix) && !!this._live(k)); }
}

const tgCalls = [];
let tgFailNext = false;
globalThis.fetch = async function (url, init) {
  const u = typeof url === 'string' ? url : url.url;
  if (u.startsWith('https://api.telegram.org/bot')) {
    tgCalls.push({ url: u, body: JSON.parse(init.body) });
    if (tgFailNext) {
      tgFailNext = false;
      return new Response('{"ok":false,"description":"mock failure"}', { status: 500 });
    }
    return new Response('{"ok":true,"result":{"message_id":1}}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  throw new Error('selftest: unexpected fetch to ' + u);
};

const kv = new MockKV();
const env = {
  GATE_KV: kv,
  ALLOWED_ORIGINS: ORIGIN + ',http://127.0.0.1:8766',
  PIXIV_URL: TARGET,
  SIGN_SECRET,
  TG_BOT_TOKEN: '123456:TEST-TOKEN-NOT-REAL',
  TG_CHAT_ID: '999000',
  QUIZ_CONFIG: JSON.stringify(QUIZ),
  REQUEST_TTL_SEC: '3600',
  APPROVAL_TTL_SEC: '3600',
  TOKEN_TTL_SEC: '60',
  RATE_LIMIT_APPLY: '5',
  RATE_WINDOW_APPLY_SEC: '600'
};

const BASE = 'https://gate.example';
let pass = 0, fail = 0;
function t(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail !== undefined ? '  →  ' + JSON.stringify(detail) : '')); }
}
function sign(action, rid, exp) {
  return crypto.createHmac('sha256', SIGN_SECRET).update('v1|' + action + '|' + rid + '|' + exp).digest('base64url');
}
async function call(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  const init = { method: opts.method || 'GET', headers };
  if (opts.body !== undefined) init.body = opts.body;
  return worker.fetch(new Request(BASE + path, init), opts.env || env);
}
async function jsonBody(res) { try { return await res.json(); } catch (e) { return null; } }
function applyHeaders(ip, origin = ORIGIN) {
  const h = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
  if (origin) h.Origin = origin;
  return h;
}
async function apply(ip, answers, note, extra) {
  return call('/api/apply', {
    method: 'POST',
    headers: applyHeaders(ip),
    body: JSON.stringify(Object.assign({ answers, note }, extra || {}))
  });
}
async function status(id, origin = ORIGIN) {
  const headers = {};
  if (origin) headers.Origin = origin;
  const res = await call('/api/status?id=' + encodeURIComponent(id), { headers });
  return { res, body: await jsonBody(res) };
}
function buttonsOf(callItem) {
  const kb = callItem.body && callItem.body.reply_markup && callItem.body.reply_markup.inline_keyboard;
  return (kb && kb[0]) || [];
}
function qOf(url) { const u = new URL(url); return u.pathname + u.search; }
const RIGHT = { q1: '67', q2: '乙', q3: 'blue' };

async function main() {
  /* 1. /api/quiz：只回題目，唔回答案／veto */
  {
    const res = await call('/api/quiz', { headers: { Origin: ORIGIN } });
    const body = await jsonBody(res);
    const raw = JSON.stringify(body);
    t('GET /api/quiz 200 + CORS', res.status === 200 && res.headers.get('Access-Control-Allow-Origin') === ORIGIN);
    t('/api/quiz 唔會洩露答案或 veto 設定',
      body && body.questions && body.questions.length === 3 &&
      !raw.includes('114514') && !raw.includes('67') && !raw.includes('veto') && !raw.includes('accept') &&
      body.questions[1].options.length === 3 && !('options' in body.questions[0]), raw);
    t('/api/quiz 回應 no-store', res.headers.get('Cache-Control') === 'no-store');
  }

  /* 2. CORS preflight / 阻擋外來 Origin */
  {
    const pre = await call('/api/apply', { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' } });
    t('CORS preflight 204 + 允許 header/origin',
      pre.status === 204 && pre.headers.get('Access-Control-Allow-Origin') === ORIGIN &&
      (pre.headers.get('Access-Control-Allow-Headers') || '').includes('Content-Type'));
    const preBad = await call('/api/apply', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    t('外來 Origin preflight 唔會回 ACAO', preBad.status === 204 && !preBad.headers.get('Access-Control-Allow-Origin'));
    const tgBefore = tgCalls.length;
    const resBad = await call('/api/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.2', Origin: 'https://evil.example' },
      body: JSON.stringify({ answers: RIGHT, note: '壞 origin' })
    });
    t('外來 Origin POST /api/apply → 403，唔會通知 Telegram', resBad.status === 403 && !resBad.headers.get('Access-Control-Allow-Origin') && tgCalls.length === tgBefore);
    const noOriginRes = await call('/api/status?id=not-a-uuid');
    const nb = await jsonBody(noOriginRes);
    t('冇 Origin（curl）可以讀 /api/status，但只係 expired', noOriginRes.status === 200 && nb && nb.status === 'expired');
  }

  /* 3. 驗證與普通答錯 */
  {
    const tgBefore = tgCalls.length;
    let r = await apply('203.0.113.3', RIGHT, '   ');
    t('空身分備註 → 400', r.status === 400 && (await jsonBody(r)).error.includes('身分備註'));
    r = await apply('203.0.113.3', { q1: '67', q2: '乙' }, '少答一題');
    t('漏答題目 → 400', r.status === 400);
    r = await apply('203.0.113.3', { q1: '67', q2: '甲', q3: 'blue' }, '答錯選擇題');
    const b3 = await jsonBody(r);
    t('普通題答錯 → 403 通用錯誤、唔開申請、唔通知 TG、唔透露出錯題目',
      r.status === 403 && b3.error === '答案不正確，請再試一次' && tgCalls.length === tgBefore &&
      !JSON.stringify(b3).includes('q2') && kv.keys('req:').length === 0, b3);
    r = await apply('203.0.113.3', { q1: '67', q2: '甲', q3: 'blue' }, 'x', {});
    r = await apply('203.0.113.4', { q1: '錯', q2: '甲', q3: 'blue' }, '否決題錯＋普通題錯');
    t('否決題同普通題一齊錯 → 仍然 403（唔會開申請）', r.status === 403 && kv.keys('req:').length === 0);
    r = await call('/api/apply', { method: 'GET', headers: { Origin: ORIGIN } });
    t('GET /api/apply → 405 + Allow POST', r.status === 405 && r.headers.get('Allow') === 'POST');
    r = await call('/api/apply', { method: 'POST', headers: applyHeaders('203.0.113.5'), body: '{bad json' });
    t('壞 JSON → 400', r.status === 400);
    r = await call('/api/apply', { method: 'POST', headers: applyHeaders('203.0.113.6'), body: JSON.stringify({ answers: RIGHT, note: 'x'.repeat(9000) }) });
    t('過大 body → 413', r.status === 413);
  }

  /* 4. 否決題：答錯照開 pending，但永遠唔可以批准 */
  {
    const tgBefore = tgCalls.length;
    const wrongQ1 = { q1: '999999', q2: '乙', q3: 'blue' };
    const res = await apply('203.0.113.10', wrongQ1, '否決題測試員');
    const body = await jsonBody(res);
    t('否決題答錯 → 照樣 200 pending（唔即時揭穿）',
      res.status === 200 && body && body.status === 'pending' && /^[0-9a-f-]{36}$/.test(body.requestId || ''), body);
    t('apply 回應只有 requestId／status，冇任何 token 或目標連結',
      body && Object.keys(body).sort().join(',') === 'ok,requestId,status' && !JSON.stringify(body).includes('target.example') && !JSON.stringify(body).includes('token'));
    const call4 = tgCalls[tgCalls.length - 1];
    const btns = buttonsOf(call4);
    t('TG 通知（否決）：有身分備註＋申請編號＋IP＋「否決題」警告，只有拒絕按鈕',
      tgCalls.length === tgBefore + 1 && call4.body.text.includes('否決題測試員') &&
      call4.body.text.includes(body.requestId) && call4.body.text.includes('203.0.113.10') &&
      call4.body.text.includes('否決題') && btns.length === 1 && btns[0].text.includes('拒絕') &&
      call4.body.chat_id === '999000', call4.body);
    const rejUrl = new URL(btns[0].url);
    const exp = rejUrl.searchParams.get('exp');
    const rid = body.requestId;
    /* 用已知 SIGN_SECRET 幫佢偽造一個「有效簽名」嘅批准連結 → 幾都係 403 */
    const forgedApprove = '/api/approve?rid=' + rid + '&exp=' + exp + '&sig=' + sign('approve', rid, exp);
    let r = await call(forgedApprove);
    let html = await r.text();
    t('否決題申請：就算有有效簽名嘅批准連結都係 403「不能批准」', r.status === 403 && html.includes('不能批准'), { status: r.status });
    let st = await status(rid);
    t('否決題申請狀態仍然係 pending', st.res.status === 200 && st.body.status === 'pending');
    t('否決題申請冇簽發任何 token', kv.keys('tok:').length === 0, kv.keys('tok:'));
    r = await call(qOf(btns[0].url));
    html = await r.text();
    t('否決題申請可以正常拒絕（200）', r.status === 200 && html.includes('已拒絕'));
    st = await status(rid);
    t('拒絕後 /api/status → rejected', st.body.status === 'rejected', st.body);
    r = await call(forgedApprove);
    t('已拒絕後再批准 → 409', r.status === 409, r.status);
  }

  /* 5. 正常流程：apply → TG → 批准 → status approved → /api/go 302 → 重放 410 */
  {
    const note = '阿明 <b>同學</b> & "test" 203.0.113.11';
    const tgBefore = tgCalls.length;
    const res = await apply('203.0.113.11', { q1: '114514', q2: '乙', q3: 'BLUE' }, note);
    const body = await jsonBody(res);
    const rid = body.requestId;
    t('答啱（另一個可接受答案 114514、大小寫寬容）→ 200 pending + requestId（UUID）',
      res.status === 200 && body.status === 'pending' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(rid), body);
    t('apply 回應唔包含目標連結／token／答案',
      !JSON.stringify(body).includes('998877') && !JSON.stringify(body).includes('target.example'));
    const call5 = tgCalls[tgCalls.length - 1];
    const btns = buttonsOf(call5);
    t('TG 通知：批准＋拒絕兩個 inline URL 按鈕，連結帶 rid/exp/sig (HMAC-SHA256)',
      tgCalls.length === tgBefore + 1 && btns.length === 2 &&
      btns[0].url.startsWith('https://gate.example/api/approve?rid=' + rid + '&exp=') &&
      /[?&]sig=[A-Za-z0-9_-]{43}/.test(btns[0].url) && btns[1].url.startsWith('https://gate.example/api/reject') &&
      call5.body.text.includes('身分備註：' + note) && call5.body.text.includes('203.0.113.11'));
    let st = await status(rid);
    t('未批准前 /api/status → pending（冇 token 欄位）', st.body.status === 'pending' && !('token' in st.body), st.body);

    const approveUrl = new URL(btns[0].url);
    const rejectUrl = new URL(btns[1].url);
    const exp = approveUrl.searchParams.get('exp');
    const sig = approveUrl.searchParams.get('sig');

    /* 簽名／參數篡改 */
    let r = await call('/api/approve?rid=' + rid + '&exp=' + exp + '&sig=' + sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A'));
    t('篡改簽名 → 403', r.status === 403);
    r = await call('/api/approve?rid=' + rid.replace(/.$/, (c) => (c === '0' ? '1' : '0')) + '&exp=' + exp + '&sig=' + sig);
    t('篡改 rid → 403', r.status === 403);
    r = await call('/api/approve?rid=' + rid + '&exp=' + (Number(exp) + 60) + '&sig=' + sig);
    t('篡改 exp → 403', r.status === 403);
    r = await call('/api/approve?rid=' + rid + '&exp=' + exp + '&sig=' + sign('reject', rid, exp));
    t('拎拒絕簽名去批准 → 403', r.status === 403);
    const pastExp = Math.floor(Date.now() / 1000) - 10;
    r = await call('/api/approve?rid=' + rid + '&exp=' + pastExp + '&sig=' + sign('approve', rid, pastExp));
    t('已過期（簽名正確但 exp 已過）→ 410', r.status === 410, r.status);
    r = await call('/api/approve?rid=not-a-uuid&exp=' + exp + '&sig=' + sig);
    t('壞參數 → 400', r.status === 400, r.status);
    st = await status(rid);
    t('篡改／過期嘗試後狀態仍然 pending、未簽發 token', st.body.status === 'pending' && kv.keys('tok:').length === 0);

    /* 真批准 */
    r = await call(qOf(btns[0].url));
    let html = await r.text();
    t('批准（按鈕 URL）→ 200 HTML「已批准」＋講明 60 秒一次性', r.status === 200 && html.includes('已批准') && html.includes('60 秒') && html.includes('一次'), r.status);
    const tok1 = kv.keys('tok:')[0];
    const tokRec = JSON.parse(await kv.get(tok1));
    t('批准後 KV 有 tok:* 記錄，TTL 60 秒、有效期 60 秒',
      kv.keys('tok:').length === 1 && tokRec && tokRec.exp - Date.now() < 61000 && tokRec.exp - Date.now() > 50000 && tokRec.rid === rid, tokRec);
    st = await status(rid);
    t('/api/status → approved + token（43 字元 base64url）',
      st.body.status === 'approved' && st.body.token === tok1.replace(/^tok:/, '') && /^[A-Za-z0-9_-]{43}$/.test(st.body.token), st.body);

    /* 重複批准唔會再簽發 */
    r = await call(qOf(btns[0].url));
    html = await r.text();
    t('重複撳批准 → 200「唔會重複簽發」，token 數量不變',
      r.status === 200 && html.includes('唔會重複簽發') && kv.keys('tok:').length === 1);

    /* 一次性跳轉 */
    const token = st.body.token;
    r = await call('/api/go?token=' + encodeURIComponent(token));
    t('/api/go 第一次 → 302 去 env.PIXIV_URL，並帶 no-store / no-referrer',
      r.status === 302 && r.headers.get('Location') === TARGET &&
      r.headers.get('Cache-Control') === 'no-store' && r.headers.get('Referrer-Policy') === 'no-referrer', { status: r.status, loc: r.headers.get('Location') });
    t('/api/go 用完即刻刪除 token', kv.keys('tok:').length === 0);
    r = await call('/api/go?token=' + encodeURIComponent(token));
    html = await r.text();
    t('重放同一個 token → 410，唔會再 302，HTML 亦唔含目標連結',
      r.status === 410 && !r.headers.get('Location') && !html.includes('target.example') && !html.includes('998877'), { status: r.status });
    st = await status(rid);
    t('用過之後 /api/status → expired（唔再回 token）', st.body.status === 'expired' && !('token' in st.body), st.body);
    /* 拒絕已批准嘅申請 → 撤銷 */
    // (呢個 token 已用，下面第 8 節再測撤銷)
  }

  /* 6. token 過期（直接用 Mock KV 寫過期記錄）*/
  {
    const rid = crypto.randomUUID();
    const token = 'A'.repeat(43);
    await kv.put('req:' + rid, JSON.stringify({ v: 1, status: 'approved', tokenId: token, note: 'x', createdAt: Date.now(), expiresAt: Date.now() + 3600000 }), { expirationTtl: 3600 });
    await kv.put('tok:' + token, JSON.stringify({ rid: rid, exp: Date.now() - 1000 }), { expirationTtl: 60 });
    let st = await status(rid);
    t('token 邏輯過期 → /api/status 回 expired', st.body.status === 'expired', st.body);
    const r = await call('/api/go?token=' + token);
    const html = await r.text();
    t('token 邏輯過期 → /api/go 410「已過期」並刪除 token', r.status === 410 && html.includes('過期') && kv.keys('tok:').length === 0, r.status);
    let r2 = await call('/api/go?token=bad-token');
    t('亂打 token → 400，唔會 302', r2.status === 400 && !r2.headers.get('Location'));
  }

  /* 7. 未設定 PIXIV_URL 時安全失敗 */
  {
    const token = 'B'.repeat(43);
    const rid = crypto.randomUUID();
    await kv.put('tok:' + token, JSON.stringify({ rid: rid, exp: Date.now() + 60000 }), { expirationTtl: 60 });
    await kv.put('req:' + rid, JSON.stringify({ v: 1, status: 'approved', tokenId: token, expiresAt: Date.now() + 3600000 }), { expirationTtl: 3600 });
    const envNoUrl = Object.assign({}, env, { PIXIV_URL: '' });
    const r = await call('/api/go?token=' + token, { env: envNoUrl });
    t('PIXIV_URL 未設定 → 500、無 Location、token 已消耗', r.status === 500 && !r.headers.get('Location') && kv.keys('tok:').length === 0);
  }

  /* 8. 拒絕流程＋已批准撤銷 */
  {
    const res = await apply('203.0.113.12', RIGHT, '拒絕測試');
    const rid = (await jsonBody(res)).requestId;
    const btns = buttonsOf(tgCalls[tgCalls.length - 1]);
    let r = await call(qOf(btns[1].url));
    let html = await r.text();
    t('撳拒絕 → 200「已拒絕」', r.status === 200 && html.includes('已拒絕'));
    let st = await status(rid);
    t('拒絕後 status → rejected', st.body.status === 'rejected');
    r = await call(qOf(btns[0].url));
    t('已拒絕後批准 → 409', r.status === 409);
    r = await call(qOf(btns[1].url));
    html = await r.text();
    t('重複拒絕（idempotent）→ 200', r.status === 200 && html.includes('已拒絕'));

    /* 先批准再拒絕 → 撤銷未用 token */
    const res2 = await apply('203.0.113.13', RIGHT, '撤銷測試');
    const rid2 = (await jsonBody(res2)).requestId;
    const btns2 = buttonsOf(tgCalls[tgCalls.length - 1]);
    r = await call(qOf(btns2[0].url));
    t('批准第二個申請 → 200', r.status === 200);
    st = await status(rid2);
    const tok2 = st.body.token;
    t('簽發 token 2', st.body.status === 'approved' && !!tok2);
    r = await call(qOf(btns2[1].url));
    html = await r.text();
    t('批准後再撳拒絕 → 200「已撤銷」＋刪除未用 token', r.status === 200 && html.includes('撤銷') && kv.keys('tok:').length === 0, { status: r.status });
    r = await call('/api/go?token=' + encodeURIComponent(tok2 || 'x'));
    t('被撤銷嘅 token → 410', r.status === 410);
    st = await status(rid2);
    t('被撤銷後 status → rejected', st.body.status === 'rejected', st.body);
  }

  /* 9. Telegram 失敗 → 502 並清除 pending 記錄 */
  {
    const reqBefore = kv.keys('req:').length;
    tgFailNext = true;
    const r = await apply('203.0.113.14', RIGHT, 'TG 失敗測試');
    const b = await jsonBody(r);
    t('Telegram 發送失敗 → 502、唔會回 requestId、pending 記錄已刪除',
      r.status === 502 && !b.requestId && kv.keys('req:').length === reqBefore, { status: r.status, body: b });
  }

  /* 10. 速率限制（每個 IP 5 次／窗口，包括答錯）*/
  {
    for (let i = 0; i < 5; i++) {
      const r = await apply('203.0.113.30', { q1: '67', q2: '甲', q3: 'blue' }, '刷請求 ' + i);
      if (r.status !== 403) { t('速率限制：前 5 次都係 403', false, { i, status: r.status }); break; }
    }
    const r6 = await apply('203.0.113.30', RIGHT, '第 6 次就算答啱都應該被限');
    const b6 = await jsonBody(r6);
    t('速率限制：第 6 次（就算答啱）→ 429 + Retry-After + 中文提示',
      r6.status === 429 && Number(r6.headers.get('Retry-After')) > 0 && b6.retryAfter > 0 && b6.error.includes('太頻繁'), { status: r6.status, body: b6 });
    const tgBefore = tgCalls.length;
    const other = await apply('203.0.113.31', RIGHT, '另一個 IP 唔受影響');
    t('速率限制：另一個 IP 照常可以提交（200）', other.status === 200 && tgCalls.length === tgBefore + 1, other.status);
  }

  /* 10b. /api/health 自檢 */
  {
    const res = await call('/api/health');
    const b = await jsonBody(res);
    const raw = JSON.stringify(b);
    const allowedKeys = ['ok', 'service', 'version', 'time', 'checks', 'missing', 'quiz', 'origins', 'limits'];
    t('GET /api/health（完整設定）→ 200 ok:true、全部 checks true、missing 空',
      res.status === 200 && b.ok === true && b.service === 'link-gate' && typeof b.version === 'string' &&
      ['kv', 'target', 'signing', 'telegram', 'quiz', 'origins'].every((k) => b.checks[k] === true) &&
      Array.isArray(b.missing) && b.missing.length === 0, b);
    t('/api/health 只回白名單欄位＋quiz 數量（questions 3、choice 1、veto 1）＋origins 2',
      Object.keys(b).every((k) => allowedKeys.includes(k)) && b.quiz && b.quiz.questions === 3 && b.quiz.choice === 1 && b.quiz.veto === 1 && b.origins === 2, b);
    t('/api/health 唔會洩露目標連結、簽名金鑰、TG token／chat id、題目／答案',
      !raw.includes(TARGET) && !raw.includes('998877') && !raw.includes(SIGN_SECRET) &&
      !raw.includes('TEST-TOKEN-NOT-REAL') && !raw.includes('999000') &&
      !raw.includes('示例') && !raw.includes('114514') && !raw.includes('Blue'), raw);
    t('/api/health 有 no-store', res.headers.get('Cache-Control') === 'no-store');
    const resO = await call('/api/health', { headers: { Origin: ORIGIN } });
    t('/api/health 允許 Origin → 200 + ACAO', resO.status === 200 && resO.headers.get('Access-Control-Allow-Origin') === ORIGIN);
    const resBad = await call('/api/health', { headers: { Origin: 'https://evil.example' } });
    t('/api/health 外來 Origin → 403、冇 ACAO', resBad.status === 403 && !resBad.headers.get('Access-Control-Allow-Origin'), resBad.status);
    const resPost = await call('/api/health', { method: 'POST' });
    t('POST /api/health → 405 + Allow GET', resPost.status === 405 && resPost.headers.get('Allow') === 'GET');
    const rNoOrigin = await call('/api/health', { env: Object.assign({}, env, { ALLOWED_ORIGINS: '' }) });
    const bNoOrigin = await jsonBody(rNoOrigin);
    t('漏設 ALLOWED_ORIGINS → 503 ok:false、missing:["origins"]（curl 冇 Origin 都照提示）',
      rNoOrigin.status === 503 && bNoOrigin.ok === false && bNoOrigin.missing.join(',') === 'origins' && bNoOrigin.checks.origins === false, bNoOrigin);
    const rMissing = await call('/api/health', {
      env: { QUIZ_CONFIG: '{bad json', ALLOWED_ORIGINS: ORIGIN }
    });
    const bMissing = await jsonBody(rMissing);
    t('缺 KV／目標／簽名／TG／壞 QUIZ → 503、missing 列出 [' + bMissing.missing.join(',') + ']、quiz:null',
      rMissing.status === 503 && bMissing.ok === false &&
      ['kv', 'target', 'signing', 'telegram', 'quiz'].every((k) => bMissing.missing.includes(k)) &&
      bMissing.quiz === null, bMissing);
  }

  /* 11. 其他 */
  {
    let r = await call('/api/status?id=00000000-0000-4000-8000-000000000000', { headers: { Origin: ORIGIN } });
    t('唔存在嘅 requestId → 200 expired（唔洩露任何資訊）', r.status === 200 && (await jsonBody(r)).status === 'expired');
    r = await call('/api/nope');
    t('未知路徑 → 404 JSON', r.status === 404);
    const list = kv.keys('req:');
    let bad = 0;
    for (const k of list) {
      const raw = await kv.get(k);
      if (raw.includes(TARGET) || raw.includes('998877')) bad++;
    }
    t('KV 內所有 req 記錄都唔含目標連結', bad === 0, { count: list.length });
  }

  console.log('\n===== selftest: ' + pass + ' / ' + (pass + fail) + ' 通過 =====');
  if (fail) process.exitCode = 1; else console.log('SELFTEST_OK');
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

#!/usr/bin/env node
/* ============================================================================
 *  wishlist/selftest.mjs — 本機單元＋整合測試（唔使 wrangler、唔使上網）
 * ----------------------------------------------------------------------------
 *  用法：node selftest.mjs
 *  做法：用記憶體 Mock R2（完整模擬 ETag 同 onlyIf 條件寫入）直接呼叫
 *        worker.fetch()，覆蓋：
 *          - 健康檢查、公開端點、CORS／Origin 白名單
 *          - Bearer token／HttpOnly Cookie／CSRF／密碼節流
 *          - CRUD、白名單驗證、https 限制、狀態轉換（已購入自動補預設值）
 *          - 冷靜期、加入天數、必要／全部未購總金額（排除已購入／已放棄）
 *          - 篩選、排序、快速貼入（一行／多行、原子性）
 *          - 匯入驗證＋備份、匯出格式、匯入匯出 roundtrip
 *          - ETag／If-Match 樂觀鎖：重試、併發、409、損壞檔案唔覆蓋
 *          - SSR 管理頁（XSS 轉義、CSP、內嵌 JS 語法）
 *  全部通過印 SELFTEST_OK（連同項目數）；任何失敗 exit 1。
 * ========================================================================== */
import vm from 'node:vm';
import crypto from 'node:crypto';
import worker, { __test } from './worker.js';

const T = __test;
const BASE = 'https://wishlist.ciall0.workers.dev';
const ORIGIN = 'https://website.ciall0.workers.dev';
const PW = 'test-password-123';
const SECRET = 'test-session-secret-0123456789abcdef';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else {
    fails.push(name);
    console.log('FAIL ' + name + (detail !== undefined ? '  →  ' + JSON.stringify(detail).slice(0, 600) : ''));
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── Mock R2（支援 ETag、onlyIf.etagMatches、onlyIf.etagDoesNotMatch '*'） ── */
class MockR2 {
  constructor() {
    this.m = new Map();
    this.counter = 0;
    this.failNextPuts = 0;
    this.alwaysFailPut = false;
    this.putDelay = 0;
    this.putCalls = [];
    this.failPutError = null;
  }
  async get(key) {
    const rec = this.m.get(key);
    if (!rec) return null;
    return {
      key, etag: rec.etag, uploaded: new Date(rec.uploaded), customMetadata: rec.meta || {},
      text: async () => rec.text
    };
  }
  async put(key, value, opts) {
    if (this.putDelay) await sleep(this.putDelay);
    this.putCalls.push({ key, opts });
    if (this.failPutError) throw this.failPutError;
    if (this.alwaysFailPut) return null;
    if (this.failNextPuts > 0) { this.failNextPuts--; return null; }
    const cur = this.m.get(key);
    if (opts && opts.onlyIf) {
      const c = opts.onlyIf;
      if ('etagMatches' in c && (!cur || cur.etag !== c.etagMatches)) return null;
      if ('etagDoesNotMatch' in c) {
        if (c.etagDoesNotMatch === '*' && cur) return null;
        if (c.etagDoesNotMatch !== '*' && cur && cur.etag === c.etagDoesNotMatch) return null;
      }
    }
    const text = typeof value === 'string' ? value : new TextDecoder().decode(value);
    const etag = 'e' + (++this.counter).toString(16) + Math.random().toString(16).slice(2, 8);
    this.m.set(key, { text, etag, uploaded: Date.now(), meta: opts && opts.customMetadata });
    return { etag, key };
  }
  raw(key) { const r = this.m.get(key); return r ? r.text : null; }
  seed(key, objOrText) {
    const text = typeof objOrText === 'string' ? objOrText : JSON.stringify(objOrText, null, 2) + '\n';
    this.m.set(key, { text, etag: 'seed' + (++this.counter).toString(16), uploaded: Date.now(), meta: {} });
  }
}

function makeEnv(r2) {
  return {
    WISHLIST_DATA: r2 || new MockR2(),
    WISHLIST_PASSWORD: PW,
    WISHLIST_SESSION_SECRET: SECRET,
    ALLOWED_ORIGINS: ORIGIN,
    SITE_URL: ORIGIN,
    SESSION_TTL_SEC: '604800'
  };
}

function mkReq(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  const init = { method: opts.method || 'GET', headers };
  if (opts.body !== undefined) {
    if (opts.raw) init.body = opts.body;
    else {
      init.body = JSON.stringify(opts.body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
  }
  if (opts.origin !== null && !headers['Origin']) headers['Origin'] = opts.origin || ORIGIN;
  if (opts.cookie) headers['Cookie'] = opts.cookie;
  if (opts.token) headers['Authorization'] = 'Bearer ' + opts.token;
  if (opts.ip) headers['CF-Connecting-IP'] = opts.ip;
  return new Request(BASE + path, init);
}

async function call(env, path, opts = {}) {
  const res = await worker.fetch(mkReq(path, opts), env);
  let body = null;
  const txt = await res.text();
  try { body = txt ? JSON.parse(txt) : null; } catch (e) { body = null; }
  return { res, status: res.status, body, text: txt, headers: res.headers };
}

async function login(env, password = PW, ip = '10.0.0.1') {
  const r = await call(env, '/wishlist/auth/login', { method: 'POST', body: { password }, ip });
  return r;
}

function validItem(over = {}) {
  return Object.assign({ name: '測試項目', price: 100, category: '遊戲', priority: '想要' }, over);
}

/* 固定「現在」嘅基準，只用作檢查日期差距（± 幾秒容差） */
const NOW = Date.now();
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

/* ========================================================================== */
async function run() {
  /* ══ 1. 健康檢查 ══════════════════════════════════════════════════════ */
  {
    const env = makeEnv();
    let r = await call(env, '/wishlist/health', { origin: null });
    ok('health: 200 ok:true configured 全 true', r.status === 200 && r.body.ok === true && r.body.configured.r2 && r.body.configured.password && r.body.configured.sessionSecret && r.body.missing.length === 0, r.body);
    ok('health: 冇洩漏密碼／secret', !r.text.includes(PW) && !r.text.includes(SECRET));
    ok('health: store readable count 0', r.body.store.readable === true && r.body.store.count === 0);

    const envNoPw = Object.assign({}, env, { WISHLIST_PASSWORD: undefined });
    r = await call(envNoPw, '/wishlist/health', { origin: null });
    ok('health: 缺 WISHLIST_PASSWORD → 503 + missing', r.status === 503 && r.body.ok === false && r.body.missing.includes('WISHLIST_PASSWORD'), r.body);

    const envNoR2 = Object.assign({}, env, { WISHLIST_DATA: undefined });
    r = await call(envNoR2, '/wishlist/health', { origin: null });
    ok('health: 缺 R2 binding → 503 + missing WISHLIST_DATA', r.status === 503 && r.body.missing.includes('WISHLIST_DATA') && r.body.store.readable === null, r.body);

    r = await call(env, '/', { origin: null });
    ok('root: 302 → /wishlist/admin', r.status === 302 && r.headers.get('Location') === '/wishlist/admin', { s: r.status, loc: r.headers.get('Location') });
    r = await call(env, '/unknown', { origin: null });
    ok('unknown route: 404 JSON', r.status === 404 && r.body && r.body.ok === false);
  }

  /* ══ 2. 未授權保護 ════════════════════════════════════════════════════ */
  {
    const env = makeEnv();
    const paths = [
      ['GET', '/wishlist'], ['POST', '/wishlist/items'], ['PATCH', '/wishlist/items/wl_x'], ['DELETE', '/wishlist/items/wl_x'],
      ['POST', '/wishlist/quick-add'], ['GET', '/wishlist/export'], ['POST', '/wishlist/import'], ['GET', '/wishlist/auth/session']
    ];
    for (const [method, path] of paths) {
      const r = await call(env, path, { method, body: method === 'GET' || method === 'DELETE' ? undefined : validItem(), origin: null });
      ok('401 未授權：' + method + ' ' + path, r.status === 401 && r.body && r.body.ok === false, { s: r.status, b: r.body });
    }
    const env2 = makeEnv();
    const r = await call(env2, '/wishlist/admin', { headers: { Accept: 'text/html' }, origin: null });
    ok('401 未授權 GET /wishlist/admin（HTML 登入表單）', r.status === 401 && r.text.includes('/wishlist/admin/login') && r.text.includes('name="password"') && (r.headers.get('Content-Security-Policy') || '').includes("default-src 'none'"), { s: r.status });
    ok('admin 未授權頁冇 cache（no-store + noindex）', (r.headers.get('Cache-Control') || '').includes('no-store') && r.text.includes('noindex'));

    const r2 = await call(env2, '/wishlist/admin/login', { origin: null });
    ok('GET /wishlist/admin/login → 200 登入頁', r2.status === 200 && r2.text.includes('管理員密碼'));
  }

  /* ══ 3. Origin／CORS ══════════════════════════════════════════════════ */
  {
    const env = makeEnv();
    let r = await call(env, '/wishlist/public', { origin: ORIGIN });
    ok('public: 允許 Origin → ACAO 回傳 + credentials', r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === ORIGIN && r.headers.get('Access-Control-Allow-Credentials') === 'true' && r.headers.get('Vary') === 'Origin');
    ok('public: 空清單 summary 全 0', r.body.ok && r.body.total === 0 && r.body.count === 0 && r.body.summary.unpurchasedTotal === 0 && r.body.summary.necessaryTotal === 0 && r.body.summary.unpurchasedTotalText === 'HK$0', r.body);

    r = await call(env, '/wishlist/public', { origin: 'https://evil.example' });
    ok('public: 陌生 Origin → 403', r.status === 403 && r.body.error === 'Origin not allowed');

    r = await call(env, '/wishlist/public', { method: 'OPTIONS', origin: ORIGIN });
    ok('OPTIONS: 204 + CORS 方法／headers', r.status === 204 && (r.headers.get('Access-Control-Allow-Methods') || '').includes('PATCH') && (r.headers.get('Access-Control-Allow-Headers') || '').includes('X-CSRF-Token'));

    r = await call(env, '/wishlist/public', { method: 'OPTIONS', origin: 'https://evil.example' });
    ok('OPTIONS: 陌生 Origin → 403', r.status === 403);

    /* 有 token 但 Origin 唔啱一樣 403 */
    const tok = (await login(env)).body.token;
    r = await call(env, '/wishlist', { token: tok, origin: 'https://evil.example' });
    ok('API: 有效 token + 陌生 Origin → 403', r.status === 403);
  }

  /* ══ 4. 登入／Session／CSRF ══════════════════════════════════════════ */
  {
    const env = makeEnv();
    let r = await login(env, 'wrong-pass', '10.9.9.1');
    ok('login: 錯誤密碼 → 401 唔洩漏細節', r.status === 401 && r.body.error === '密碼不正確');
    r = await login(env, PW, '10.9.9.1');
    ok('login: 正確密碼 → token + expiresAt', r.status === 200 && r.body.ok && typeof r.body.token === 'string' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(r.body.token) && r.body.expiresInSec > 0, r.body);
    const token = r.body.token;
    ok('login: token 唔包含密碼／secret', !token.includes(PW) && !r.text.includes(SECRET));

    r = await call(env, '/wishlist/auth/session', { token, origin: null });
    ok('session: Bearer → authenticated true mode bearer', r.status === 200 && r.body.authenticated === true && r.body.mode === 'bearer');

    r = await call(env, '/wishlist/auth/session', { token: token.slice(0, -2) + 'xx', origin: null });
    ok('session: 竄改簽名 → 401', r.status === 401);

    /* 過期 token（用同一 secret 自簽） */
    const payload = Buffer.from(JSON.stringify({ sub: 'admin', iat: NOW - 999999, exp: NOW - 1000, jti: 'x' })).toString('base64url');
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    r = await call(env, '/wishlist', { token: payload + '.' + sig, origin: null });
    ok('session: 過期 token → 401', r.status === 401);

    r = await call(env, '/wishlist', { token, origin: null });
    ok('Bearer: GET /wishlist → 200', r.status === 200 && Array.isArray(r.body.items) && r.body.summary.totalItems === 0);

    /* 表單登入 → HttpOnly cookie */
    const form = 'password=' + encodeURIComponent(PW);
    r = await call(env, '/wishlist/admin/login', { method: 'POST', body: form, raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '10.9.9.2' }, origin: null });
    const sc = r.headers.get('Set-Cookie') || '';
    ok('form login: 303 → /wishlist/admin + Set-Cookie', r.status === 303 && r.headers.get('Location') === '/wishlist/admin' && sc.includes('wl_session='), { s: r.status, sc: sc.slice(0, 40) });
    const lpRef = await call(env, '/wishlist/admin/login', { origin: null });
    ok('login page Referrer-Policy = same-origin（唔會令表單 Origin 變 null）', (lpRef.headers.get('Referrer-Policy') || '') === 'same-origin', lpRef.headers.get('Referrer-Policy'));
    /* 同源表單送 Origin: null + Sec-Fetch-Site: same-origin 都要接受；跨站就 403 */
    let ro = await call(env, '/wishlist/admin/login', { method: 'POST', body: 'password=' + encodeURIComponent(PW), raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '10.9.9.22', 'Origin': 'null', 'Sec-Fetch-Site': 'same-origin' }, origin: null });
    ok('form login: Origin null + Sec-Fetch-Site same-origin → 303', ro.status === 303 && ro.headers.get('Location') === '/wishlist/admin', { s: ro.status });
    ro = await call(env, '/wishlist/admin/login', { method: 'POST', body: 'password=' + encodeURIComponent(PW), raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '10.9.9.23', 'Origin': 'null', 'Sec-Fetch-Site': 'cross-site' }, origin: null });
    ok('form login: Origin null + Sec-Fetch-Site cross-site → 403', ro.status === 403, { s: ro.status });
    ok('form login: Cookie HttpOnly + SameSite=Lax + Secure(https) + Path=/', /HttpOnly/i.test(sc) && /SameSite=Lax/i.test(sc) && /Secure/i.test(sc) && /Path=\//.test(sc) && /Max-Age=604800/.test(sc), sc.replace(/wl_session=[^;]+/, 'wl_session=<redacted>'));
    const cookie = sc.split(';')[0];

    r = await call(env, '/wishlist/admin', { cookie, headers: { Accept: 'text/html' }, origin: null });
    ok('Cookie: GET /wishlist/admin → 200 管理頁', r.status === 200 && r.text.includes('願望購買清單') && r.text.includes('id="wa-list"'), r.status);
    const csrc = (r.text.match(/"csrf":"([A-Za-z0-9_-]{32})"/) || [])[1] || '';
    ok('admin: bootstrap 有 csrf（32 字）', csrc.length === 32, csrc);

    /* Cookie 寫入：冇 CSRF → 403；有 CSRF → 201 */
    r = await call(env, '/wishlist/items', { method: 'POST', cookie, body: validItem({ name: 'Cookie 新增' }), origin: null });
    ok('Cookie 寫入冇 CSRF → 403', r.status === 403 && r.body.error === 'CSRF 驗證失敗');
    r = await call(env, '/wishlist/items', { method: 'POST', cookie, headers: { 'X-CSRF-Token': 'deadbeef' }, body: validItem({ name: 'Cookie 新增' }), origin: null });
    ok('Cookie 寫入錯 CSRF → 403', r.status === 403);
    r = await call(env, '/wishlist/items', { method: 'POST', cookie, headers: { 'X-CSRF-Token': csrc }, body: validItem({ name: 'Cookie 新增' }), origin: null });
    ok('Cookie 寫入 + 正確 CSRF → 201', r.status === 201 && r.body.ok && r.body.item.name === 'Cookie 新增', { s: r.status, b: r.body });
    const cookieId = r.body.item.id;

    /* Bearer 唔使 CSRF */
    r = await call(env, '/wishlist/items', { method: 'POST', token, body: validItem({ name: 'Bearer 新增' }), origin: null });
    ok('Bearer 寫入唔使 CSRF → 201', r.status === 201);

    /* 表單登入錯密碼 → 401 HTML */
    r = await call(env, '/wishlist/admin/login', { method: 'POST', body: 'password=nope', raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '10.9.9.3' }, origin: null });
    ok('form login: 錯密碼 → 401 HTML 顯示錯誤', r.status === 401 && r.text.includes('密碼不正確'));

    /* 登出表單要 CSRF */
    r = await call(env, '/wishlist/admin/logout', { method: 'POST', cookie, body: '_csrf=bad', raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, origin: null });
    ok('logout 表單錯 CSRF → 403', r.status === 403);
    r = await call(env, '/wishlist/admin/logout', { method: 'POST', cookie, body: '_csrf=' + csrc, raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, origin: null });
    ok('logout 表單正確 → 303 清 Cookie', r.status === 303 && (r.headers.get('Set-Cookie') || '').includes('Max-Age=0'));

    /* 密碼節流：同一 IP 連續錯 5 次 → 429 */
    const ip = '10.9.9.99';
    for (let i = 0; i < 5; i++) await login(env, 'bad-' + i, ip);
    r = await login(env, PW, ip);
    ok('login 節流：同一 IP 錯 5 次 → 429（正確密碼都暫時拒絕）', r.status === 429 && r.headers.get('Retry-After'), { s: r.status });

    /* 刪走 cookie 建立嘅項目（保持之後測試乾淨） */
    r = await call(env, '/wishlist/items/' + cookieId, { method: 'DELETE', token, origin: null });
    ok('DELETE 清理 cookie 測試項目 → 200', r.status === 200 && r.body.deleted === cookieId);
    const all = await call(env, '/wishlist', { token, origin: null });
    const extra = all.body.items.find((x) => x.name === 'Bearer 新增');
    if (extra) await call(env, '/wishlist/items/' + extra.id, { method: 'DELETE', token, origin: null });
  }

  /* ══ 5. CRUD 與欄位驗證 ══════════════════════════════════════════════ */
  {
    const env = makeEnv();
    const token = (await login(env)).body.token;
    const auth = { token, origin: null };

    /* 新增（最小欄位） */
    let r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '  薩爾達傳說  ', price: 428 }) });
    const it = r.body && r.body.item;
    ok('POST 最小欄位 → 201 + 預設值', r.status === 201 && it && it.name === '薩爾達傳說' && it.price === 428 && it.category === '遊戲' && it.priority === '想要' && it.status === '想買' && it.url === '' && it.imageUrl === '' && it.note === '' && it.purchasedAt === null && it.actualPrice === null && /^wl_[a-z0-9]+$/.test(it.id), r.body);
    ok('POST 後即時計算：天數 0、冷靜中 7 天、HK$428', it.daysSinceAdded === 0 && it.isCooling === true && it.coolingDaysLeft === 7 && it.coolingText === '冷靜中 · 剩餘 7 天' && it.priceText === 'HK$428' && it.addedText === '已加入 0 天', it);
    ok('POST createdAt === updatedAt（ISO）', it.createdAt === it.updatedAt && !isNaN(Date.parse(it.createdAt)));

    /* 新增（完整欄位＋已購入） */
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '顯卡', price: 3299.5, category: '3C數碼', priority: '必要', status: '已購入', url: 'https://example.com/gpu?a=1', imageUrl: 'https://example.com/gpu.jpg', note: '等咗好耐', actualPrice: 3199, purchasedAt: '2026-12-01T10:00:00.000Z' }) });
    const bought = r.body.item;
    ok('POST 完整欄位（已購入 + 實付價 + 購買時間）', r.status === 201 && bought.status === '已購入' && bought.actualPrice === 3199 && bought.purchasedAt === '2026-12-01T10:00:00.000Z' && bought.url === 'https://example.com/gpu?a=1' && bought.imageUrl === 'https://example.com/gpu.jpg' && bought.note === '等咗好耐' && bought.isCooling === false && bought.coolingText === '已購入' && bought.actualPriceText === 'HK$3,199', bought);

    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '已購無實付', price: 200, status: '已購入' }) });
    ok('POST 已購入冇 actualPrice → 自動填 price + purchasedAt=now', r.status === 201 && r.body.item.actualPrice === 200 && Math.abs(Date.parse(r.body.item.purchasedAt) - Date.now()) < 5000, r.body.item);

    /* 各種 invalid */
    const badCases = [
      ['name 空白', { name: '   ', price: 10, category: '遊戲', priority: '想要' }, 'name'],
      ['name 超過 100 字', { name: '字'.repeat(101), price: 10, category: '遊戲', priority: '想要' }, 'name'],
      ['缺 price', { name: 'x', category: '遊戲', priority: '想要' }, 'price'],
      ['price 係字串', { name: 'x', price: '100', category: '遊戲', priority: '想要' }, 'price'],
      ['price 負數', { name: 'x', price: -1, category: '遊戲', priority: '想要' }, 'price'],
      ['price 超過上限', { name: 'x', price: 10000001, category: '遊戲', priority: '想要' }, 'price'],
      ['price 三位小數', { name: 'x', price: 1.234, category: '遊戲', priority: '想要' }, 'price'],
      ['category 無效', { name: 'x', price: 1, category: '食物', priority: '想要' }, 'category'],
      ['priority 無效', { name: 'x', price: 1, category: '遊戲', priority: '緊急' }, 'priority'],
      ['status 無效', { name: 'x', price: 1, category: '遊戲', priority: '想要', status: '買咗' }, 'status'],
      ['url 係 http', { name: 'x', price: 1, category: '遊戲', priority: '想要', url: 'http://example.com' }, 'https'],
      ['url 係 javascript:', { name: 'x', price: 1, category: '遊戲', priority: '想要', url: 'javascript:alert(1)' }, 'https'],
      ['url 係 ftp', { name: 'x', price: 1, category: '遊戲', priority: '想要', url: 'ftp://example.com' }, 'https'],
      ['url 有空白', { name: 'x', price: 1, category: '遊戲', priority: '想要', url: 'https://exa mple.com' }, '空白'],
      ['imageUrl 係 http', { name: 'x', price: 1, category: '遊戲', priority: '想要', imageUrl: 'http://example.com/a.jpg' }, 'https'],
      ['note 超過 500 字', { name: 'x', price: 1, category: '遊戲', priority: '想要', note: 'a'.repeat(501) }, 'note'],
      ['未知欄位 foo', { name: 'x', price: 1, category: '遊戲', priority: '想要', foo: 1 }, 'foo'],
      ['未知欄位 id', { id: 'hack', name: 'x', price: 1, category: '遊戲', priority: '想要' }, 'id'],
      ['非已購入帶 actualPrice', { name: 'x', price: 1, category: '遊戲', priority: '想要', actualPrice: 1 }, 'actualPrice'],
      ['非已購入帶 purchasedAt', { name: 'x', price: 1, category: '遊戲', priority: '想要', purchasedAt: '2026-12-01T00:00:00Z' }, 'purchasedAt']
    ];
    for (const [label, body, keyword] of badCases) {
      r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body });
      ok('POST 拒絕：' + label + ' → 400', r.status === 400 && r.body.ok === false && r.body.error.includes(keyword), { s: r.status, e: r.body && r.body.error });
    }
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: [1, 2], raw: false });
    ok('POST 非物件 body → 400', r.status === 400);
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: '{bad json', raw: true, headers: { 'Content-Type': 'application/json' } });
    ok('POST 壞 JSON → 400', r.status === 400 && r.body.error === 'JSON 格式錯誤');
    r = await call(env, '/wishlist/items', { method: 'PUT', ...auth, body: validItem() });
    ok('PUT /wishlist/items → 405 + Allow', r.status === 405 && r.headers.get('Allow') === 'POST', { s: r.status, allow: r.headers.get('Allow') });
    r = await call(env, '/wishlist', { method: 'POST', ...auth, body: {} });
    ok('POST /wishlist → 405', r.status === 405);

    /* PATCH */
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { name: '薩爾達傳說 2', price: 450.25, category: '書籍', priority: '必要', url: 'https://example.com/2', imageUrl: 'https://example.com/2.png', note: '更新備註' } });
    ok('PATCH 更新多個欄位 → 200', r.status === 200 && r.body.item.name === '薩爾達傳說 2' && r.body.item.price === 450.25 && r.body.item.category === '書籍' && r.body.item.priority === '必要' && r.body.item.url === 'https://example.com/2' && r.body.item.note === '更新備註' && r.body.item.priceText === 'HK$450.25' && r.body.item.updatedAt >= it.updatedAt, r.body.item);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { unknown: 1 } });
    ok('PATCH 未知欄位 → 400', r.status === 400 && r.body.error.includes('unknown'));
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: {} });
    ok('PATCH 空物件 → 400', r.status === 400);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { id: 'other' } });
    ok('PATCH id → 400', r.status === 400);
    r = await call(env, '/wishlist/items/wl_not_exist', { method: 'PATCH', ...auth, body: { name: 'x' } });
    ok('PATCH 唔存在 id → 404', r.status === 404 && r.body.error.includes('搵唔到'));

    /* 狀態轉換：想買 → 已購入（auto actualPrice=price、purchasedAt=now） */
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { status: '已購入' } });
    ok('PATCH 想買→已購入：actualPrice 自動＝price、purchasedAt 自動＝now', r.status === 200 && r.body.item.status === '已購入' && r.body.item.actualPrice === 450.25 && r.body.item.actualPriceText === 'HK$450.25' && r.body.item.purchasedAt && Math.abs(Date.parse(r.body.item.purchasedAt) - Date.now()) < 5000 && r.body.item.isCooling === false && r.body.item.coolingText === '已購入', r.body.item);

    /* PATCH 已購入 actualPrice */
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { actualPrice: 399.9 } });
    ok('PATCH 已購入改 actualPrice → 200', r.status === 200 && r.body.item.actualPrice === 399.9 && r.body.item.actualPriceText === 'HK$399.90');
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { actualPrice: '' } });
    ok('PATCH 已購入 actualPrice 空 → 保留舊實付價', r.status === 200 && r.body.item.actualPrice === 399.9);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { actualPrice: -5 } });
    ok('PATCH actualPrice 負數 → 400', r.status === 400);

    /* 切返其他狀態 → 清空 actualPrice／purchasedAt */
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { status: '等特價' } });
    ok('PATCH 已購入→等特價：清空 actualPrice + purchasedAt，重新冷靜中', r.status === 200 && r.body.item.actualPrice === null && r.body.item.purchasedAt === null && r.body.item.isCooling === true && r.body.item.coolingDaysLeft === 7, r.body.item);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { actualPrice: 10 } });
    ok('PATCH 非已購入帶 actualPrice → 400', r.status === 400 && r.body.error.includes('actualPrice'));
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { status: '已放棄' } });
    ok('PATCH → 已放棄：coolingText 已放棄、唔冷靜', r.status === 200 && r.body.item.status === '已放棄' && r.body.item.isCooling === false && r.body.item.coolingText === '已放棄');

    /* 已購入帶自訂 purchasedAt（驗證 ISO） */
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { status: '已購入', purchasedAt: '2026-12-20T08:30:00.000Z' } });
    ok('PATCH 已購入 + 自訂 purchasedAt', r.status === 200 && r.body.item.purchasedAt === '2026-12-20T08:30:00.000Z' && r.body.item.actualPrice === 450.25, r.body.item);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { purchasedAt: 'not-a-date' } });
    ok('PATCH purchasedAt 無效 → 400', r.status === 400);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'PATCH', ...auth, body: { purchasedAt: '1999-01-01T00:00:00.000Z' } });
    ok('PATCH purchasedAt 太早 → 400', r.status === 400);

    /* DELETE */
    r = await call(env, '/wishlist/items/' + it.id, { method: 'DELETE', ...auth });
    ok('DELETE → 200 + count', r.status === 200 && r.body.deleted === it.id && typeof r.body.count === 'number', r.body);
    r = await call(env, '/wishlist/items/' + it.id, { method: 'DELETE', ...auth });
    ok('DELETE 唔存在 → 404', r.status === 404);

    /* 清理 */
    const list = await call(env, '/wishlist', { ...auth });
    for (const x of list.body.items) await call(env, '/wishlist/items/' + x.id, { method: 'DELETE', ...auth });
  }

  /* ══ 6. 後端計算（冷靜期／天數／必要／全部未購總金額） ═══════════════ */
  {
    const r2 = new MockR2();
    const env = makeEnv(r2);
    const token = (await login(env, PW, '10.0.0.5')).body.token;
    const seedItems = [
      /* A: 想買、必要、100、0.2 日前 → 冷靜剩 7 日（0 日） */
      { id: 'a', name: 'A 想買必要', price: 100, category: '3C數碼', priority: '必要', status: '想買', url: '', imageUrl: '', note: 'alpha', createdAt: daysAgo(0.2), updatedAt: daysAgo(0.2), purchasedAt: null, actualPrice: null },
      /* B: 觀望中、想要、200.5、3.2 日前 → 剩 4 日 */
      { id: 'b', name: 'B 觀望想要', price: 200.5, category: '遊戲', priority: '想要', status: '觀望中', url: 'https://example.com/b', imageUrl: '', note: 'beta', createdAt: daysAgo(3.2), updatedAt: daysAgo(3.2), purchasedAt: null, actualPrice: null },
      /* C: 等特價、必要、300、6.5 日前 → 剩 1 日 */
      { id: 'c', name: 'C 等特價必要', price: 300, category: '書籍', priority: '必要', status: '等特價', url: '', imageUrl: '', note: '', createdAt: daysAgo(6.5), updatedAt: daysAgo(6.5), purchasedAt: null, actualPrice: null },
      /* D: 想買、純收藏、400、7 日＋1 分鐘前 → 冷靜期已過 */
      { id: 'd', name: 'D 想買過期', price: 400, category: '服飾', priority: '純收藏', status: '想買', url: '', imageUrl: '', note: '', createdAt: daysAgo(7 + 1 / 1440), updatedAt: daysAgo(7 + 1 / 1440), purchasedAt: null, actualPrice: null },
      /* E: 已購入、必要、500、實付 450 → 唔計未購／必要／冷靜 */
      { id: 'e', name: 'E 已購入必要', price: 500, category: '3C數碼', priority: '必要', status: '已購入', url: '', imageUrl: '', note: '', createdAt: daysAgo(1), updatedAt: daysAgo(0.5), purchasedAt: daysAgo(0.5), actualPrice: 450 },
      /* F: 已放棄、必要、600 → 唔計未購／必要／冷靜 */
      { id: 'f', name: 'F 已放棄必要', price: 600, category: '其他', priority: '必要', status: '已放棄', url: '', imageUrl: '', note: '', createdAt: daysAgo(1), updatedAt: daysAgo(1), purchasedAt: null, actualPrice: null }
    ];
    r2.seed(T.STORE_KEY, { version: 1, updatedAt: daysAgo(0.1), items: seedItems });

    let r = await call(env, '/wishlist', { token, origin: null });
    ok('GET /wishlist → 200 + 6 項', r.status === 200 && r.body.total === 6 && r.body.count === 6);
    const byId = {};
    r.body.items.forEach((x) => { byId[x.id] = x; });
    ok('冷靜期：A 0 日/剩 7 天', byId.a.daysSinceAdded === 0 && byId.a.isCooling === true && byId.a.coolingDaysLeft === 7 && byId.a.coolingText === '冷靜中 · 剩餘 7 天', byId.a);
    ok('冷靜期：B 3 日/剩 4 天', byId.b.daysSinceAdded === 3 && byId.b.coolingDaysLeft === 4 && byId.b.coolingText === '冷靜中 · 剩餘 4 天', byId.b);
    ok('冷靜期：C 6 日/剩 1 天', byId.c.daysSinceAdded === 6 && byId.c.coolingDaysLeft === 1 && byId.c.coolingText === '冷靜中 · 剩餘 1 天', byId.c);
    ok('冷靜期：D 7 日/已過（唔冷靜）', byId.d.daysSinceAdded === 7 && byId.d.isCooling === false && byId.d.coolingDaysLeft === 0 && byId.d.coolingText === '冷靜期已過', byId.d);
    ok('冷靜期：已購入 E／已放棄 F 唔冷靜', byId.e.isCooling === false && byId.e.coolingText === '已購入' && byId.f.isCooling === false && byId.f.coolingText === '已放棄');

    const s = r.body.summary;
    ok('summary：全部未購總額＝1000.5（排除已購入／已放棄）', s.unpurchasedTotal === 1000.5 && s.unpurchasedTotalText === 'HK$1,000.50' && s.unpurchasedCount === 4, s);
    ok('summary：必要項目總額＝400（只計未購且必要）', s.necessaryTotal === 400 && s.necessaryTotalText === 'HK$400', s);
    ok('summary：冷靜中 3 件、總數 6、已購入 1、已放棄 1', s.coolingCount === 3 && s.totalItems === 6 && s.purchasedCount === 1 && s.abandonedCount === 1 && s.coolingCountText === '3 件' && s.totalItemsText === '6 件', s);
    ok('summary：已購入實付總額（spentTotal）450', s.spentTotal === 450 && s.spentTotalText === 'HK$450', s);

    /* 篩選 */
    let q = await call(env, '/wishlist?status=unpurchased', { token, origin: null });
    ok('篩選 status=unpurchased → A,B,C,D', q.body.count === 4 && q.body.items.map((x) => x.id).sort().join('') === 'abcd', q.body.items.map((x) => x.id));
    q = await call(env, '/wishlist?status=' + encodeURIComponent('已購入'), { token, origin: null });
    ok('篩選 status=已購入 → E', q.body.count === 1 && q.body.items[0].id === 'e');
    q = await call(env, '/wishlist?status=' + encodeURIComponent('想買,觀望中'), { token, origin: null });
    ok('篩選 status=想買,觀望中 → A,B,D', q.body.count === 3 && q.body.items.map((x) => x.id).sort().join('') === 'abd', q.body.items.map((x) => x.id));
    q = await call(env, '/wishlist?category=' + encodeURIComponent('遊戲'), { token, origin: null });
    ok('篩選 category=遊戲 → B', q.body.count === 1 && q.body.items[0].id === 'b');
    q = await call(env, '/wishlist?priority=' + encodeURIComponent('必要'), { token, origin: null });
    ok('篩選 priority=必要 → A,C,E,F', q.body.count === 4 && q.body.items.map((x) => x.id).sort().join('') === 'acef', q.body.items.map((x) => x.id));
    q = await call(env, '/wishlist?cooling=1', { token, origin: null });
    ok('篩選 cooling=1 → A,B,C', q.body.count === 3 && q.body.items.map((x) => x.id).sort().join('') === 'abc', q.body.items.map((x) => x.id));
    q = await call(env, '/wishlist?q=BETA', { token, origin: null });
    ok('搜尋 q=BETA（name/note 不分大小寫）→ B', q.body.count === 1 && q.body.items[0].id === 'b');
    q = await call(env, '/wishlist?q=' + encodeURIComponent('觀望中'), { token, origin: null });
    ok('搜尋 q=觀望中（只搜 name/note，唔搜 status）→ 0', q.body.count === 0, q.body.count);
    q = await call(env, '/wishlist?category=' + encodeURIComponent('遊戲') + '&status=' + encodeURIComponent('已放棄'), { token, origin: null });
    ok('組合篩選（category + status）→ 0', q.body.count === 0);
    ok('篩選後 summary 仍然係全局（4 件未購）', q.body.summary.unpurchasedCount === 4 && q.body.total === 6);

    /* 排序 */
    q = await call(env, '/wishlist?sort=price&order=asc', { token, origin: null });
    ok('排序 price asc', q.body.items.map((x) => x.id).join('') === 'abcdfe' || q.body.items.map((x) => x.price).every((v, i, arr) => i === 0 || arr[i - 1] <= v), q.body.items.map((x) => [x.id, x.price]));
    q = await call(env, '/wishlist?sort=price:desc', { token, origin: null });
    ok('排序 price:desc（preset 語法）', q.body.items[0].price >= q.body.items[q.body.items.length - 1].price && q.body.query.sort === 'price' && q.body.query.order === 'desc');
    q = await call(env, '/wishlist?sort=createdAt&order=asc', { token, origin: null });
    ok('排序 createdAt asc（最舊先）→ D', q.body.items[0].id === 'd', q.body.items.map((x) => x.id));
    q = await call(env, '/wishlist?sort=cooling', { token, origin: null });
    ok('排序 cooling（最緊急先）→ C,B,A 之後非冷靜', q.body.items.slice(0, 3).map((x) => x.id).join('') === 'cba' && q.body.items.slice(3).every((x) => !x.isCooling), q.body.items.map((x) => [x.id, x.coolingDaysLeft, x.isCooling]));
    q = await call(env, '/wishlist?sort=name&order=asc', { token, origin: null });
    ok('排序 name asc → A…F', q.body.items[0].id === 'a' && q.body.items[5].id === 'f');

    /* 無效查詢參數 */
    for (const qs of ['status=unknown', 'category=xx', 'priority=xx', 'cooling=maybe', 'sort=foo', 'order=up']) {
      q = await call(env, '/wishlist?' + qs, { token, origin: null });
      ok('無效查詢參數 → 400：' + qs, q.status === 400 && q.body.ok === false, { s: q.status, e: q.body.error });
    }

    /* Public 端點：唔可以洩漏私人欄位 */
    q = await call(env, '/wishlist/public', { origin: ORIGIN });
    ok('public: 6 項 + summary 同後端一致', q.status === 200 && q.body.total === 6 && q.body.summary.unpurchasedTotal === 1000.5 && q.body.summary.necessaryTotal === 400 && q.body.summary.coolingCount === 3, q.body.summary);
    const pubKeys = Object.keys(q.body.items[0]).sort().join(',');
    ok('public: item 只回公開欄位（冇 note／actualPrice／purchasedAt／updatedAt）', pubKeys === 'addedText,category,coolingDaysLeft,coolingText,createdAt,daysSinceAdded,id,imageUrl,isCooling,name,price,priceText,priority,status,statusTone,url', pubKeys);
    ok('public: 全個回應唔包含私人字串 alpha/beta/450', !JSON.stringify(q.body).includes('alpha') && !JSON.stringify(q.body).includes('450'));
    q = await call(env, '/wishlist/public?cooling=1&sort=cooling', { origin: ORIGIN });
    ok('public: 支援後端篩選＋排序（cooling=1 → C,B,A）', q.body.count === 3 && q.body.items[0].id === 'c' && q.body.items[2].id === 'a', q.body.items.map((x) => x.id));
  }

  /* ══ 7. 快速貼入／一行新增 ═══════════════════════════════════════════ */
  {
    const env = makeEnv();
    const token = (await login(env)).body.token;
    const auth = { token, origin: null };

    let r = await call(env, '/wishlist/quick-add', { method: 'POST', ...auth, body: { text: '薩爾達傳說 王國之淚 | HK$428 | 遊戲 | 必要 | https://example.com/zelda | 等特價再買' } });
    ok('quick-add: 一行完整格式 → 201', r.status === 201 && r.body.count === 1 && r.body.total === 1 && r.body.ids.length === 1, r.body);
    let list = await call(env, '/wishlist', auth);
    let x = list.body.items[0];
    ok('quick-add: 解析正確（價格 HK$428、分類遊戲、必要、備註）', x.name === '薩爾達傳說 王國之淚' && x.price === 428 && x.category === '遊戲' && x.priority === '必要' && x.url === 'https://example.com/zelda' && x.note === '等特價再買' && x.status === '想買', x);

    r = await call(env, '/wishlist/quick-add', { method: 'POST', ...auth, body: { text: 'A 書 | $1,280.50 | 書籍\nB 衫 | 88\nC 嘢 | 12 | 3C數碼 | 純收藏 | https://example.com/c' } });
    ok('quick-add: 多行＋省略欄位預設 → 201 count 3', r.status === 201 && r.body.count === 3 && r.body.total === 4, r.body);
    list = await call(env, '/wishlist', auth);
    const names = list.body.items.map((i) => i.name);
    const a = list.body.items.find((i) => i.name === 'A 書');
    const b = list.body.items.find((i) => i.name === 'B 衫');
    const c = list.body.items.find((i) => i.name === 'C 嘢');
    ok('quick-add: 千分位／小數價格 $1,280.50 → 1280.5', a.price === 1280.5 && a.category === '書籍' && a.priority === '想要' && a.url === '');
    ok('quick-add: 只填名稱＋價格 → 分類其他、優先級想要', b.price === 88 && b.category === '其他' && b.priority === '想要');
    ok('quick-add: 五欄格式＋省略備註', c.price === 12 && c.category === '3C數碼' && c.priority === '純收藏' && c.url === 'https://example.com/c' && c.note === '');
    ok('quick-add: 新項目全部 status 想買、冷靜中', list.body.items.every((i) => i.status === '想買' && i.isCooling));

    /* 錯誤：任何一行錯 → 全部唔寫入 */
    const before = list.body.total;
    r = await call(env, '/wishlist/quick-add', { method: 'POST', ...auth, body: { text: '合格 | 10 | 遊戲\n壞價錢 | abc | 遊戲\nhttp 連結 | 20 | 遊戲 | 想要 | http://example.com' } });
    ok('quick-add: 有錯行 → 400 + 列出錯誤行號、原子唔寫入', r.status === 400 && r.body.details && r.body.details.errors.length === 2 && r.body.details.errors[0].includes('第 2 行') && r.body.details.errors[1].includes('第 3 行'), r.body);
    list = await call(env, '/wishlist', auth);
    ok('quick-add: 失敗後總數不變', list.body.total === before, { before, after: list.body.total });

    for (const [label, text, kw] of [
      ['缺價格', '只有名', '缺少價格'],
      ['缺名稱', ' | 10 | 遊戲', '缺少名稱'],
      ['欄位太多', 'a | 1 | 遊戲 | 想要 | https://a.com | n | extra', '欄位太多'],
      ['分類無效', 'a | 1 | 食物', 'category'],
      ['優先級無效', 'a | 1 | 遊戲 | 緊急', 'priority'],
      ['負數／非數字', 'a | -5', '價格'],
      ['空白', '   \n  ', '至少一行']
    ]) {
      r = await call(env, '/wishlist/quick-add', { method: 'POST', ...auth, body: { text } });
      ok('quick-add 拒絕：' + label + ' → 400', r.status === 400 && (r.body.error.includes(kw) || (r.body.details && r.body.details.errors.join(' ').includes(kw))), { s: r.status, b: r.body });
    }
    r = await call(env, '/wishlist/quick-add', { method: 'POST', ...auth, body: { text: 123 } });
    ok('quick-add: text 非字串 → 400', r.status === 400);
    r = await call(env, '/wishlist/quick-add', { method: 'POST', ...auth, raw: true, body: '純文字 | 9 | 其他', headers: { 'Content-Type': 'text/plain' } });
    ok('quick-add: text/plain body 都接受 → 201', r.status === 201 && r.body.count === 1, r.body);
  }

  /* ══ 8. 匯出／匯入（白名單、備份、roundtrip） ═══════════════════════ */
  {
    const env = makeEnv();
    const r2 = env.WISHLIST_DATA;
    const token = (await login(env)).body.token;
    const auth = { token, origin: null };
    let x;

    await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '原有項目', price: 50 }) });
    let ex = await call(env, '/wishlist/export', auth);
    ok('export: 200 + attachment + JSON 檔名', ex.status === 200 && (ex.headers.get('Content-Disposition') || '').includes('attachment; filename="wishlist.json"') && (ex.headers.get('Content-Type') || '').includes('application/json'), ex.status);
    const exported = JSON.parse(ex.text);
    ok('export: 格式 { version:1, updatedAt, items:[13 欄位] }', exported.version === 1 && typeof exported.updatedAt === 'string' && Array.isArray(exported.items) && exported.items.length === 1 && Object.keys(exported.items[0]).sort().join(',') === 'actualPrice,category,createdAt,id,imageUrl,name,note,price,priority,purchasedAt,status,updatedAt,url', Object.keys(exported.items[0]));

    const rawBefore = r2.raw(T.STORE_KEY);

    /* 匯入錯誤：未知欄位 + 一個好項目 → 400 全部唔寫 */
    let r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: { version: 1, items: [{ name: '好', price: 1, category: '遊戲', priority: '想要' }, { name: '壞', price: 1, category: '遊戲', priority: '想要', hack: true }] } });
    ok('import: 未知欄位 → 400 列出第 2 項、唔寫入', r.status === 400 && r.body.details && r.body.details.errors.some((e) => e.includes('第 2 項') && e.includes('hack')), r.body);
    ok('import: 失敗後 wishlist.json 原封不動', r2.raw(T.STORE_KEY) === rawBefore);

    /* 其他錯誤 */
    for (const [label, body, kw] of [
      ['壞 url', { items: [{ name: 'x', price: 1, category: '遊戲', priority: '想要', url: 'http://a.com' }] }, 'https'],
      ['重複 id', { items: [{ id: 'dup', name: 'a', price: 1, category: '遊戲', priority: '想要' }, { id: 'dup', name: 'b', price: 1, category: '遊戲', priority: '想要' }] }, '重複'],
      ['id 格式錯', { items: [{ id: 'bad id!', name: 'a', price: 1, category: '遊戲', priority: '想要' }] }, 'id'],
      ['非已購 actualPrice', { items: [{ name: 'a', price: 1, category: '遊戲', priority: '想要', actualPrice: 2 }] }, 'actualPrice'],
      ['price 字串', { items: [{ name: 'a', price: '1', category: '遊戲', priority: '想要' }] }, 'price'],
      ['未知頂層欄位', { items: [], extra: 1 }, 'extra'],
      ['items 唔係陣列', { items: {} }, 'items'],
      ['version 唔支援', { version: 99, items: [] }, 'version']
    ]) {
      r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body });
      ok('import 拒絕：' + label + ' → 400', r.status === 400 && (r.body.error.includes(kw) || (r.body.details && JSON.stringify(r.body.details).includes(kw))), { s: r.status, b: r.body });
    }
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: '"text"', raw: true, headers: { 'Content-Type': 'application/json' } });
    ok('import: 非物件／陣列 → 400', r.status === 400);
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: { items: new Array(1001).fill(0).map((_, i) => ({ name: 'x' + i, price: 1, category: '其他', priority: '想要' })) } });
    ok('import: 超過 1000 項 → 413', r.status === 413);

    /* 成功匯入：取代 + 備份舊檔 + 自動補 id／時間／已購入預設 */
    const importBody = {
      version: 1,
      updatedAt: '2026-12-20T00:00:00.000Z',
      items: [
        { id: 'imp-1', name: '匯入一', price: 120, category: '遊戲', priority: '必要', status: '想買', url: '', imageUrl: '', note: '匯入備註', createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z', purchasedAt: null, actualPrice: null },
        { name: '匯入二（最小欄位）', price: 30, category: '其他', priority: '純收藏' },
        { name: '匯入三（已購入）', price: 800, category: '3C數碼', priority: '必要', status: '已購入', createdAt: '2026-12-01T00:00:00.000Z', actualPrice: 750, purchasedAt: '2026-12-02T00:00:00.000Z' }
      ]
    };
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: importBody });
    ok('import: 合法 → 200 count 3 + backupCreated', r.status === 200 && r.body.count === 3 && r.body.backupCreated === true, r.body);
    ok('import: 舊檔已備份到 wishlist.backup.json', r2.raw(T.BACKUP_KEY) === rawBefore, { backup: (r2.raw(T.BACKUP_KEY) || '').slice(0, 60) });
    let list = await call(env, '/wishlist', auth);
    ok('import: 取代後總數 3、原有項目已唔喺度', list.body.total === 3 && !list.body.items.some((x) => x.name === '原有項目'));
    let imp1 = list.body.items.find((x) => x.id === 'imp-1');
    let imp2 = list.body.items.find((x) => x.name === '匯入二（最小欄位）');
    let imp3 = list.body.items.find((x) => x.name === '匯入三（已購入）');
    ok('import: 保留原 id／createdAt／note，計算冷靜期', imp1 && imp1.price === 120 && imp1.note === '匯入備註' && imp1.isCooling === false && imp1.daysSinceAdded >= 7, imp1);
    ok('import: 最小欄位自動補 id、status 想買、url/note 空、createdAt≈now', imp2 && /^wl_[a-z0-9]+$/.test(imp2.id) && imp2.status === '想買' && imp2.url === '' && imp2.note === '' && Math.abs(Date.now() - Date.parse(imp2.createdAt)) < 5000 && imp2.isCooling, imp2);
    ok('import: 已購入保留實付 750 + 購買時間，唔冷靜', imp3 && imp3.status === '已購入' && imp3.actualPrice === 750 && imp3.purchasedAt === '2026-12-02T00:00:00.000Z' && imp3.isCooling === false && imp3.coolingText === '已購入', imp3);
    ok('import 後 summary：未購 150、必要 120', list.body.summary.unpurchasedTotal === 150 && list.body.summary.necessaryTotal === 120 && list.body.summary.purchasedCount === 1, list.body.summary);

    /* 匯出 → 匯入 roundtrip */
    ex = await call(env, '/wishlist/export', auth);
    const backup = JSON.parse(ex.text);
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: backup });
    ok('roundtrip: 匯出備份再匯入 → 200 count 3', r.status === 200 && r.body.count === 3, r.body);
    const after = await call(env, '/wishlist', auth);
    const rowOf = (y) => [y.id, y.name, y.price, y.status, y.note, y.createdAt, y.purchasedAt, y.actualPrice];
    const A = JSON.stringify(after.body.items.map(rowOf).sort((p, qq) => String(p[0]).localeCompare(String(qq[0]))));
    const B = JSON.stringify(backup.items.map(rowOf).sort((p, qq) => String(p[0]).localeCompare(String(qq[0]))));
    ok('roundtrip: 項目資料一致', A === B, { A, B });

    /* 裸陣列匯入 */
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: [{ name: '裸陣列', price: 1, category: '其他', priority: '想要' }] });
    ok('import: 裸陣列格式 → 200 count 1', r.status === 200 && r.body.count === 1);
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: { version: 1, items: [] } });
    ok('import: 空清單 [] → 200 count 0', r.status === 200 && r.body.count === 0);

    /* 已購入但 actualPrice 空 + purchasedAt 空 → 預設 */
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: { items: [{ name: '已購無實付', price: 99, category: '其他', priority: '想要', status: '已購入', createdAt: '2026-12-05T00:00:00.000Z' }] } });
    list = await call(env, '/wishlist', auth);
    x = list.body.items[0];
    ok('import: 已購入冇實付／購買時間 → 實付＝price、購買時間＝createdAt', r.status === 200 && x.actualPrice === 99 && x.purchasedAt === '2026-12-05T00:00:00.000Z', x);
  }

  /* ══ 9. ETag／If-Match 樂觀鎖、重試、併發、損壞檔案 ══════════════════ */
  {
    const r2 = new MockR2();
    const env = makeEnv(r2);
    const token = (await login(env)).body.token;
    const auth = { token, origin: null };

    let r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '第一項' }) });
    ok('樂觀鎖: 首次建立用 onlyIf.etagDoesNotMatch="*"', r.status === 201 && r2.putCalls[0].opts.onlyIf && r2.putCalls[0].opts.onlyIf.etagDoesNotMatch === '*', r2.putCalls[0] && r2.putCalls[0].opts);

    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '第二項' }) });
    const lastCall = r2.putCalls[r2.putCalls.length - 1];
    ok('樂觀鎖: 第二次寫入帶 onlyIf.etagMatches＝現有 ETag', r.status === 201 && lastCall.opts.onlyIf && typeof lastCall.opts.onlyIf.etagMatches === 'string' && lastCall.opts.onlyIf.etagMatches.length > 0, lastCall.opts);

    /* 前 2 次條件寫入失敗（模擬衝突）→ 自動重讀重試成功 */
    r2.putCalls = [];
    r2.failNextPuts = 2;
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '重試成功' }) });
    ok('樂觀鎖: 條件寫入失敗 2 次 → 自動重試第 3 次成功（201）', r.status === 201 && r2.putCalls.filter((c) => c.key === T.STORE_KEY).length === 3, { s: r.status, calls: r2.putCalls.length });

    /* 一直失敗 → 409，唔會寫入 */
    r2.putCalls = [];
    r2.alwaysFailPut = true;
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '衝突失敗' }) });
    r2.alwaysFailPut = false;
    ok('樂觀鎖: 連續 5 次衝突 → 409（唔覆蓋）', r.status === 409 && r2.putCalls.length === 5, { s: r.status, calls: r2.putCalls.length, b: r.body });
    let list = await call(env, '/wishlist', auth);
    ok('樂觀鎖: 409 後清單仍然係 3 項（冇「衝突失敗」）', list.body.total === 3 && !list.body.items.some((x) => x.name === '衝突失敗'), list.body.items.map((x) => x.name));

    /* R2 寫入丟錯 → 重試後 502 */
    r2.putCalls = [];
    r2.failPutError = new Error('boom');
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '寫入錯誤' }) });
    r2.failPutError = null;
    ok('樂觀鎖: R2 put 拋錯 → 重試後 502', r.status === 502 && r.body.error.includes('R2'), { s: r.status, b: r.body });

    /* 併發 5 個新增：全部成功，最終 8 項（3 + 5），靠樂觀鎖重試 */
    r2.putDelay = 8;
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '併發 ' + n }) })));
    r2.putDelay = 0;
    ok('併發：5 個同時 POST 全部 201', results.every((x) => x.status === 201), results.map((x) => x.status));
    list = await call(env, '/wishlist', auth);
    ok('併發：最終 8 項、5 個併發項目全部保留（冇互相覆蓋）', list.body.total === 8 && [1, 2, 3, 4, 5].every((n) => list.body.items.some((x) => x.name === '併發 ' + n)), list.body.items.map((x) => x.name));

    /* 併發 PATCH 不同項目 */
    r2.putDelay = 6;
    const ids = list.body.items.filter((x) => x.name.startsWith('併發')).map((x) => x.id);
    const patches = await Promise.all(ids.map((id, i) => call(env, '/wishlist/items/' + id, { method: 'PATCH', ...auth, body: { note: 'p' + i } })));
    r2.putDelay = 0;
    list = await call(env, '/wishlist', auth);
    ok('併發：5 個同時 PATCH 不同項目全部 200 且全部生效', patches.every((x) => x.status === 200) && ids.every((id, i) => list.body.items.find((x) => x.id === id).note === 'p' + i), patches.map((x) => x.status));

    /* 損壞檔案：唔可以覆蓋 */
    const broken = '{ "version": 1, "items": [ BAD JSON';
    r2.seed(T.STORE_KEY, broken);
    r = await call(env, '/wishlist', auth);
    ok('損壞存檔: GET /wishlist → 500 明確講損壞', r.status === 500 && r.body.error.includes('損壞'), { s: r.status, b: r.body });
    r = await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '唔應該寫入' }) });
    ok('損壞存檔: POST → 500 且檔案原封不動', r.status === 500 && r2.raw(T.STORE_KEY) === broken, { s: r.status });
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: { items: [] } });
    ok('損壞存檔: import → 500 唔會靜靜覆蓋', r.status === 500 && r2.raw(T.STORE_KEY) === broken);

    r2.seed(T.STORE_KEY, JSON.stringify({ version: 1, items: 'not-array' }));
    r = await call(env, '/wishlist', auth);
    ok('格式錯誤存檔（items 唔係陣列）→ 500', r.status === 500 && r.body.error.includes('格式錯誤'));

    /* 備份失敗 → 中止匯入，唔改主檔 */
    r2.seed(T.STORE_KEY, JSON.stringify({ version: 1, updatedAt: null, items: [] }, null, 2));
    r2.failPutError = new Error('backup fail');
    r = await call(env, '/wishlist/import', { method: 'POST', ...auth, body: { items: [{ name: 'x', price: 1, category: '其他', priority: '想要' }] } });
    r2.failPutError = null;
    ok('匯入: 備份失敗 → 502 中止（未改動 wishlist.json）', r.status === 502 && r.body.error.includes('備份'), { s: r.status, b: r.body });

    /* 空主檔 + 首次匯入：backupCreated false */
    const r2b = new MockR2();
    const envB = makeEnv(r2b);
    const tokB = (await login(envB, PW, '10.0.0.77')).body.token;
    r = await call(envB, '/wishlist/import', { method: 'POST', token: tokB, origin: null, body: { items: [{ name: 'x', price: 1, category: '其他', priority: '想要' }] } });
    ok('匯入: 未有舊檔時 backupCreated=false、唔會建立備份', r.status === 200 && r.body.backupCreated === false && r2b.raw(T.BACKUP_KEY) === null, r.body);
  }

  /* ══ 10. SSR 管理頁：內容、篩選、XSS 轉義、內嵌 JS 語法 ══════════════ */
  {
    const env = makeEnv();
    const token = (await login(env)).body.token;
    const auth = { token, origin: null };
    const xssName = '<script>alert("x")</script>';
    const xssNote = '<img src=x onerror=alert(1)>';
    await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: xssName, price: 1234.5, priority: '必要', note: xssNote }) });
    await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: '已購項目', price: 999, status: '已購入', actualPrice: 888.8 }) });

    /* 表單登入拎 cookie */
    const form = 'password=' + encodeURIComponent(PW);
    const lr = await call(env, '/wishlist/admin/login', { method: 'POST', body: form, raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '10.0.0.88' }, origin: null });
    const cookie = (lr.headers.get('Set-Cookie') || '').split(';')[0];

    let p = await call(env, '/wishlist/admin', { cookie, headers: { Accept: 'text/html' }, origin: null });
    ok('admin SSR: 200 + 統計數字由後端計', p.status === 200 && p.text.includes('HK$1,234.50') && p.text.includes('HK$1,234.50') && /id="wa-total-unpurchased">HK\$1,234\.50</.test(p.text) && /id="wa-total-necessary">HK\$1,234\.50</.test(p.text) && /id="wa-cooling-count">1 件</.test(p.text) && /id="wa-total-count">2 件</.test(p.text), { s: p.status });
    ok('admin SSR: 已購入卡片顯示實付輸入（888.8）同購買時間', p.text.includes('name="actualPrice"') && p.text.includes('value="888.8"') && p.text.includes('購買時間：'));
    ok('admin SSR: XSS 名稱／備註已轉義（冇原始 <script>alert)', !p.text.includes(xssName) && p.text.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;') && p.text.includes('&lt;img src=x onerror=alert(1)&gt;'));
    const bootMatch = p.text.match(/<script type="application\/json" id="wa-bootstrap">([\s\S]*?)<\/script>/);
    let bootInfo = { has: !!bootMatch };
    if (bootMatch) {
      bootInfo.hasLt = bootMatch[1].includes('<');
      try { const b = JSON.parse(bootMatch[1]); bootInfo.items = Array.isArray(b.items) ? b.items.length : -1; bootInfo.csrfOk = /^[A-Za-z0-9_-]{32}$/.test(b.csrf); } catch (e) { bootInfo.err = String(e.message); bootInfo.sample = bootMatch[1].slice(0, 200); }
    }
    ok('admin SSR: bootstrap JSON 可解析、冇原始 < 字符', !!bootMatch && !bootInfo.hasLt && bootInfo.items === 2 && bootInfo.csrfOk, bootInfo);
    ok('admin SSR: 頁首有「睇公開頁」連結去 #sec-buywish', p.text.includes('/#sec-buywish'));
    ok('admin SSR: CSP 禁止外部 script／frame', (p.headers.get('Content-Security-Policy') || '').includes("script-src 'unsafe-inline'") && (p.headers.get('Content-Security-Policy') || '').includes("frame-ancestors 'none'") && p.headers.get('X-Frame-Options') === 'DENY');

    /* 內嵌管理 JS 語法檢查 */
    const jsMatch = p.text.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
    let jsOk = false, jsErr = '';
    try { new vm.Script(jsMatch ? jsMatch[1] : ''); jsOk = true; } catch (e) { jsErr = String(e && e.message); }
    ok('admin SSR: 內嵌管理 JS 語法正確', jsOk && !!jsMatch && jsMatch[1].includes('wa-bootstrap'), jsErr);
    ok('admin SSR: 頁面有快速新增／匯入／匯出／排版切換控制項', p.text.includes('id="wa-quick-form"') && p.text.includes('id="wa-import-form"') && p.text.includes('href="/wishlist/export"') && p.text.includes('data-view-btn="list"') && p.text.includes('data-open-add') && p.text.includes('data-open-import'));

    /* SSR 篩選（後端篩選）：status=已購入 只顯示 1 張卡 */
    p = await call(env, '/wishlist/admin?status=' + encodeURIComponent('已購入'), { cookie, headers: { Accept: 'text/html' }, origin: null });
    const cardCount1 = (p.text.match(/<article class="wa-card"/g) || []).length;
    ok('admin SSR: ?status=已購入 → 只渲染 1 張卡、統計仍係全局', p.status === 200 && cardCount1 === 1 && p.text.includes('已購項目') && !p.text.includes('wa-card__name">' + '&lt;script&gt;'), { cardCount1 });
    p = await call(env, '/wishlist/admin?sort=price:asc', { cookie, headers: { Accept: 'text/html' }, origin: null });
    ok('admin SSR: ?sort=price:asc → 卡片順序由後端排（HK$999 先過 HK$1,234.50）', p.status === 200 && p.text.indexOf('已購項目') < p.text.indexOf('&lt;script&gt;alert'), p.text.indexOf('已購項目') + ' vs ' + p.text.indexOf('&lt;script&gt;'));
    p = await call(env, '/wishlist/admin?status=bogus', { cookie, headers: { Accept: 'text/html' }, origin: null });
    ok('admin SSR: 無效篩選參數 → 回退全部（唔會 500）', p.status === 200 && (p.text.match(/<article class="wa-card"/g) || []).length === 2);

    /* 無 cookie 直接 GET → 401 登入頁 */
    p = await call(env, '/wishlist/admin', { headers: { Accept: 'text/html' }, origin: null });
    ok('admin SSR: 冇 cookie → 401 登入頁', p.status === 401 && p.text.includes('name="password"'));

    /* 登入頁 CSS 有卡片／列表排版同暗色系 */
    const lp = await call(env, '/wishlist/admin/login', { origin: null });
    ok('login page: 深色高對比 CSS + 表單', lp.status === 200 && lp.text.includes('--bg:#080e16') && lp.text.includes('.wa-list[data-view="list"]') && lp.text.includes('type="password"'));
  }

  /* ══ 11. 邊界：金額格式、精確小數加總 ════════════════════════════════ */
  {
    ok('fmtHKD: 0 → HK$0', T.fmtHKD(0) === 'HK$0');
    ok('fmtHKD: 1234.5 → HK$1,234.50', T.fmtHKD(1234.5) === 'HK$1,234.50');
    ok('fmtHKD: 1234567 → HK$1,234,567', T.fmtHKD(1234567) === 'HK$1,234,567');
    ok('fmtHKD: 0.1+0.2 類浮點誤差唔會出現', T.fmtHKD(0.1 + 0.2) === 'HK$0.30' && T.fmtHKD(19.99) === 'HK$19.99');

    const r2 = new MockR2();
    const env = makeEnv(r2);
    const token = (await login(env, PW, '10.0.0.42')).body.token;
    const auth = { token, origin: null };
    /* 0.1 + 0.2 浮點誤差測試（用分為單位加總） */
    await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: 'a', price: 0.1 }) });
    await call(env, '/wishlist/items', { method: 'POST', ...auth, body: validItem({ name: 'b', price: 0.2 }) });
    const l = await call(env, '/wishlist', auth);
    ok('summary: 0.1 + 0.2 = 0.3（整數分加總，冇 0.30000000000000004）', l.body.summary.unpurchasedTotal === 0.3 && l.body.summary.unpurchasedTotalText === 'HK$0.30', l.body.summary);
  }

  /* ══ 12. 請求大小限制 ════════════════════════════════════════════════ */
  {
    const env = makeEnv();
    const token = (await login(env, PW, '10.0.0.43')).body.token;
    const big = '{"name":"' + 'a'.repeat(1100000) + '","price":1,"category":"其他","priority":"想要"}';
    const res = await worker.fetch(new Request(BASE + '/wishlist/items', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: big }), env);
    ok('請求過大（>1MB）→ 413', res.status === 413, res.status);
  }

  console.log('\n' + '─'.repeat(50));
  console.log('通過 ' + pass + ' 項，失敗 ' + fails.length + ' 項');
  if (fails.length) {
    console.log('失敗清單：\n - ' + fails.join('\n - '));
    process.exit(1);
  }
  console.log('SELFTEST_OK ' + pass + '/' + pass);
}

run().catch((e) => { console.error('SELFTEST CRASH:', e); process.exit(1); });

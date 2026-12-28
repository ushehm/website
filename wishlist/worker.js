/* ============================================================================
 *  wishlist/worker.js — 個人「願望購買清單」後端（Cloudflare Worker + R2）
 * ----------------------------------------------------------------------------
 *  設計原則：
 *    - 後端主導：所有資料儲存、欄位驗證、金額加總、冷靜期計算、篩選排序
 *      全部喺呢個 Worker 入面做；前端（主頁願望清單／管理頁）只負責顯示
 *      同送出請求，唔會自己計任何核心金額或狀態。
 *    - 主儲存：R2 binding WISHLIST_DATA → wishlist.json
 *      （匯入前備份舊檔到 wishlist.backup.json；ETag／If-Match 樂觀鎖）
 *    - 認證：Authorization: Bearer <session token> 或 HttpOnly Session Cookie
 *      （POST /wishlist/auth/login 用管理員密碼換 token；管理頁表單登入設 cookie）
 *      除咗公開唯讀嘅 /wishlist/public、/wishlist/health、登入頁之外，
 *      所有 API／管理路由未授權一律 401；Origin 唔喺白名單一律 403。
 *    - 公開首頁用：GET /wishlist/public（只回公開欄位＋後端計算結果；
 *      唔回 note／actualPrice 等私人欄位）
 *
 *  路由一覽：
 *    GET    /                                   → 302 /wishlist/admin
 *    GET    /wishlist/health                    → 健康檢查（公開，只回布林／數量）
 *    GET    /wishlist/public                    → 公開唯讀清單（後端計算＋篩選＋排序）
 *    POST   /wishlist/auth/login                → JSON { password } → { token, expiresAt }
 *    POST   /wishlist/auth/logout               → 清除 session cookie
 *    GET    /wishlist/auth/session              → 檢查登入狀態（需認證）
 *    GET    /wishlist/admin/login               → 登入頁（SSR）
 *    POST   /wishlist/admin/login               → 表單登入 → 設 HttpOnly cookie → 303
 *    POST   /wishlist/admin/logout              → 表單登出（需 CSRF）
 *    GET    /wishlist/admin                     → SSR 管理頁（未登入 → 401＋登入表單）
 *    GET    /wishlist                           → 完整清單（需認證；篩選／排序／後端計算）
 *    POST   /wishlist/items                     → 新增項目（需認證）
 *    PATCH  /wishlist/items/:id                 → 部分更新／切換狀態（需認證）
 *    DELETE /wishlist/items/:id                 → 刪除項目（需認證）
 *    POST   /wishlist/quick-add                 → 快速貼入／一行新增（需認證；後端解析）
 *    GET    /wishlist/export                    → 下載 wishlist.json（需認證）
 *    POST   /wishlist/import                    → 匯入 JSON（需認證；白名單驗證＋備份）
 *
 *  欄位白名單（13 個）：
 *    id, name, price, category, priority, status, url, imageUrl, note,
 *    createdAt, updatedAt, purchasedAt, actualPrice
 * ========================================================================== */

import { ADMIN_CSS, ADMIN_JS } from './admin-ui.js';

const WORKER_VERSION = '1.0.0';
const STORE_KEY = 'wishlist.json';
const BACKUP_KEY = 'wishlist.backup.json';
const STORE_VERSION = 1;

const CATEGORIES = ['3C數碼', '遊戲', '書籍', '服飾', '其他'];
const PRIORITIES = ['必要', '想要', '純收藏'];
const STATUSES = ['想買', '觀望中', '等特價', '已購入', '已放棄'];
const UNPURCHASED = ['想買', '觀望中', '等特價'];
const STATUS_TONE = { '想買': 'want', '觀望中': 'watch', '等特價': 'deal', '已購入': 'bought', '已放棄': 'drop' };
const STORED_KEYS = ['id', 'name', 'price', 'category', 'priority', 'status', 'url', 'imageUrl', 'note', 'createdAt', 'updatedAt', 'purchasedAt', 'actualPrice'];
const CREATE_KEYS = ['name', 'price', 'category', 'priority', 'status', 'url', 'imageUrl', 'note', 'actualPrice', 'purchasedAt'];
const PATCH_KEYS = ['name', 'price', 'category', 'priority', 'status', 'url', 'imageUrl', 'note', 'actualPrice', 'purchasedAt'];
const IMPORT_TOP_KEYS = ['version', 'updatedAt', 'items'];
const SORT_FIELDS = ['createdAt', 'updatedAt', 'price', 'name', 'actualPrice', 'days', 'cooling'];

const COOLING_DAYS = 7;
const DAY_MS = 86400000;
const COOLING_MS = COOLING_DAYS * DAY_MS;
const MAX_ITEMS = 1000;
const MAX_BODY_BYTES = 1000000;
const MAX_QUICK_LINES = 100;
const LIMITS = { name: 100, note: 500, url: 2048, imageUrl: 2048, price: 10000000 };
const SESSION_COOKIE = 'wl_session';
const DEFAULT_SITE_URL = 'https://website.ciall0.workers.dev';

/* ── 錯誤與回應 ─────────────────────────────────────────────────────────── */
class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details === undefined ? null : details;
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function json(data, status, headers) {
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {});
  return new Response(JSON.stringify(data), { status: status || 200, headers: h });
}

function jsonError(status, message, details, headers) {
  const body = { ok: false, error: message };
  if (details !== undefined && details !== null) body.details = details;
  return json(body, status, headers);
}

function htmlResponse(body, status, extraHeaders) {
  return new Response(body, {
    status: status || 200,
    headers: Object.assign({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      /* same-origin（唔係 no-referrer）：同源表單 POST 先會帶正確 Origin；
         no-referrer 會令 Chromium 送 Origin: null，被自己嘅 Origin 白名單擋 403 */
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src https: data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
    }, extraHeaders || {})
  });
}

function redirect(location, status, extraHeaders) {
  return new Response(null, { status: status || 303, headers: Object.assign({ 'Location': location, 'Cache-Control': 'no-store' }, extraHeaders || {}) });
}

function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function firstChar(s) {
  const arr = Array.from(String(s || '').trim());
  return arr.length ? arr[0] : '♡';
}

/* ── 編碼／密碼學工具 ───────────────────────────────────────────────────── */
function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, '0');
  return s;
}

function bytesToB64url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function strToB64url(s) { return bytesToB64url(enc.encode(s)); }

function b64urlToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacB64(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(message)));
  return bytesToB64url(new Uint8Array(sig));
}

/** 固定長度常數時間比較（先 SHA-256 再逐 byte XOR，避免長度／前綴時序洩漏） */
async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a == null ? '' : a))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b == null ? '' : b)))
  ]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/* ── Session（Bearer token 同 HttpOnly Cookie 共用） ────────────────────── */
function sessionTtlSec(env) {
  const n = parseInt(env.SESSION_TTL_SEC || '604800', 10);
  if (!Number.isFinite(n)) return 604800;
  return Math.min(2592000, Math.max(300, n));
}

async function createSession(env, now) {
  const secret = env.WISHLIST_SESSION_SECRET;
  const ttl = sessionTtlSec(env);
  const payload = { sub: 'admin', iat: now, exp: now + ttl * 1000, jti: randomHex(8) };
  const p = strToB64url(JSON.stringify(payload));
  const sig = await hmacB64(secret, p);
  return { token: p + '.' + sig, exp: payload.exp, maxAge: ttl };
}

async function verifySession(env, token) {
  const secret = env.WISHLIST_SESSION_SECRET;
  if (!secret || !token || typeof token !== 'string') return null;
  const i = token.indexOf('.');
  if (i <= 0 || i === token.length - 1) return null;
  const p = token.slice(0, i), sig = token.slice(i + 1);
  const expect = await hmacB64(secret, p);
  if (!(await safeEqual(sig, expect))) return null;
  let payload;
  try { payload = JSON.parse(dec.decode(b64urlToBytes(p))); } catch (e) { return null; }
  if (!isPlainObject(payload) || payload.sub !== 'admin') return null;
  if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
  return payload;
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  const parts = header.split(';');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const eq = p.indexOf('=');
    if (eq < 0) continue;
    if (p.slice(0, eq).trim() === name) return p.slice(eq + 1).trim();
  }
  return '';
}

function isHttps(url) { return url.protocol === 'https:'; }

function sessionCookieHeader(token, maxAge, url) {
  let c = SESSION_COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge;
  if (isHttps(url)) c += '; Secure';
  return c;
}

function clearCookieHeader(url) {
  let c = SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
  if (isHttps(url)) c += '; Secure';
  return c;
}

async function authenticate(request, env) {
  if (!env.WISHLIST_SESSION_SECRET) return null;
  const auth = request.headers.get('Authorization') || '';
  let token = '', source = '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (m) { token = m[1].trim(); source = 'bearer'; }
  if (!token) {
    const c = getCookie(request, SESSION_COOKIE);
    if (c) { token = c; source = 'cookie'; }
  }
  const session = await verifySession(env, token);
  if (!session) return null;
  return { token: token, source: source, session: session };
}

async function csrfFor(env, token) {
  const sig = await hmacB64(env.WISHLIST_SESSION_SECRET, 'csrf:' + token);
  return sig.slice(0, 32);
}

/* ── 登入失敗節流（單一 isolate 記憶體；配合固定延遲，減慢暴力試密碼） ────── */
const LOGIN_FAILS = new Map();
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

function clientIp(request) {
  return (request.headers.get('CF-Connecting-IP') || (request.headers.get('X-Forwarded-For') || '').split(',')[0] || 'local').trim();
}

function loginLockRemaining(ip) {
  const rec = LOGIN_FAILS.get(ip);
  if (!rec) return 0;
  if (rec.until && rec.until > Date.now()) return Math.ceil((rec.until - Date.now()) / 1000);
  if (rec.until && rec.until <= Date.now()) LOGIN_FAILS.delete(ip);
  return 0;
}

function recordLoginFail(ip) {
  const cur = LOGIN_FAILS.get(ip) || { n: 0, until: 0 };
  const n = (cur.until && cur.until <= Date.now()) ? 1 : (cur.n || 0) + 1;
  const until = n >= LOGIN_MAX_FAILS ? Date.now() + LOGIN_LOCK_MS : 0;
  if (LOGIN_FAILS.size > 500) LOGIN_FAILS.clear();
  LOGIN_FAILS.set(ip, { n: n, until: until });
  return until;
}

/* ── CORS ───────────────────────────────────────────────────────────────── */
function corsFor(env, request, url) {
  let origin = request.headers.get('Origin') || '';
  /* 有啲瀏覽器喺某啲情況（例如 referrer policy）會對同源表單送 Origin: null；
     只有 Sec-Fetch-Site: same-origin 嘅請求先當冇 Origin 處理，跨站一律拒絕 */
  if (origin === 'null' && (request.headers.get('Sec-Fetch-Site') || '') === 'same-origin') origin = '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim().replace(/\/+$/, ''); }).filter(Boolean);
  if (allowed.indexOf(url.origin) === -1) allowed.push(url.origin);
  const ok = !!origin && allowed.indexOf(origin) !== -1;
  const headers = { 'Vary': 'Origin' };
  if (ok) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-CSRF-Token';
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return { origin: origin, ok: ok, headers: headers };
}

/* ── 請求 body ──────────────────────────────────────────────────────────── */
async function readBodyText(request, maxBytes) {
  const limit = maxBytes || MAX_BODY_BYTES;
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len && len > limit) throw new HttpError(413, '請求內容過大');
  const text = await request.text();
  if (enc.encode(text).length > limit) throw new HttpError(413, '請求內容過大');
  return text;
}

async function readJson(request, maxBytes) {
  const text = await readBodyText(request, maxBytes);
  if (!text.trim()) throw new HttpError(400, '請求內容唔可以空白');
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new HttpError(400, 'JSON 格式錯誤'); }
  return data;
}

/* ── 欄位驗證（白名單） ─────────────────────────────────────────────────── */
function assertKeys(obj, allowed, label) {
  const bad = Object.keys(obj).filter(function (k) { return allowed.indexOf(k) === -1; });
  if (bad.length) throw new HttpError(400, (label ? label + '：' : '') + '唔支援嘅欄位：' + bad.join(', '));
}

function validateEnum(v, list, field) {
  if (typeof v !== 'string' || list.indexOf(v) === -1) {
    throw new HttpError(400, field + ' 必須係其中一個：' + list.join('、'));
  }
  return v;
}

function validateText(v, field, maxLen, required) {
  if (v === undefined || v === null) {
    if (required) throw new HttpError(400, field + ' 係必填');
    return '';
  }
  if (typeof v !== 'string') throw new HttpError(400, field + ' 必須係文字');
  const s = v.trim();
  if (required && !s) throw new HttpError(400, field + ' 係必填');
  if (Array.from(s).length > maxLen) throw new HttpError(400, field + ' 唔可以超過 ' + maxLen + ' 字');
  return s;
}

function validatePrice(v, field) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new HttpError(400, field + ' 必須係數字（HKD）');
  if (v < 0) throw new HttpError(400, field + ' 唔可以係負數');
  if (v > LIMITS.price) throw new HttpError(400, field + ' 超出上限（HK$' + LIMITS.price.toLocaleString('en-US') + '）');
  const cents = v * 100;
  if (Math.abs(cents - Math.round(cents)) > 1e-6) throw new HttpError(400, field + ' 最多兩位小數');
  return Math.round(cents) / 100;
}

function validateHttpsUrl(v, field, maxLen) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string') throw new HttpError(400, field + ' 必須係文字網址');
  const s = v.trim();
  if (!s) return '';
  if (s.length > maxLen) throw new HttpError(400, field + ' 太長（上限 ' + maxLen + ' 字）');
  if (!/^https:\/\//i.test(s)) throw new HttpError(400, field + ' 只接受 https:// 開頭嘅網址');
  if (/\s/.test(s)) throw new HttpError(400, field + ' 唔可以有空白字元');
  let u;
  try { u = new URL(s); } catch (e) { throw new HttpError(400, field + ' 唔係有效網址'); }
  if (u.protocol !== 'https:' || !u.hostname) throw new HttpError(400, field + ' 只接受 https:// 開頭嘅網址');
  return s;
}

function validateIsoDate(v, field, now) {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, field + ' 必須係 ISO 日期時間字串');
  const t = Date.parse(v);
  if (!Number.isFinite(t)) throw new HttpError(400, field + ' 唔係有效日期時間');
  if (t < Date.UTC(2000, 0, 1)) throw new HttpError(400, field + ' 日期太早（最早 2000-01-01）');
  if (t > now + 2 * DAY_MS) throw new HttpError(400, field + ' 日期唔可以喺未來');
  return new Date(t).toISOString();
}

/* ── 項目建構／更新（全部經白名單＋驗證） ───────────────────────────────── */
function canonicalItem(it) {
  const src = isPlainObject(it) ? it : {};
  return {
    id: String(src.id || ''),
    name: String(src.name == null ? '' : src.name),
    price: Number.isFinite(Number(src.price)) ? round2(Number(src.price)) : 0,
    category: CATEGORIES.indexOf(src.category) !== -1 ? src.category : '其他',
    priority: PRIORITIES.indexOf(src.priority) !== -1 ? src.priority : '想要',
    status: STATUSES.indexOf(src.status) !== -1 ? src.status : '想買',
    url: typeof src.url === 'string' ? src.url : '',
    imageUrl: typeof src.imageUrl === 'string' ? src.imageUrl : '',
    note: typeof src.note === 'string' ? src.note : '',
    createdAt: typeof src.createdAt === 'string' && src.createdAt ? src.createdAt : new Date(0).toISOString(),
    updatedAt: typeof src.updatedAt === 'string' && src.updatedAt ? src.updatedAt : (typeof src.createdAt === 'string' && src.createdAt ? src.createdAt : new Date(0).toISOString()),
    purchasedAt: typeof src.purchasedAt === 'string' && src.purchasedAt ? src.purchasedAt : null,
    actualPrice: (typeof src.actualPrice === 'number' && Number.isFinite(src.actualPrice)) ? round2(src.actualPrice) : null
  };
}

function newItemId(now) {
  return 'wl_' + now.toString(36) + randomHex(3);
}

function buildNewItem(input, now, fixedId) {
  if (!isPlainObject(input)) throw new HttpError(400, '項目資料必須係 JSON 物件');
  assertKeys(input, CREATE_KEYS);
  const name = validateText(input.name, 'name', LIMITS.name, true);
  const price = validatePrice(input.price, 'price');
  const category = validateEnum(input.category, CATEGORIES, 'category');
  const priority = validateEnum(input.priority, PRIORITIES, 'priority');
  const status = (input.status === undefined || input.status === '') ? '想買' : validateEnum(input.status, STATUSES, 'status');
  const url = validateHttpsUrl(input.url, 'url', LIMITS.url);
  const imageUrl = validateHttpsUrl(input.imageUrl, 'imageUrl', LIMITS.imageUrl);
  const note = validateText(input.note, 'note', LIMITS.note, false);
  const iso = new Date(now).toISOString();
  let actualPrice = null, purchasedAt = null;
  if (status === '已購入') {
    actualPrice = (input.actualPrice === undefined || input.actualPrice === null || input.actualPrice === '')
      ? price : validatePrice(input.actualPrice, 'actualPrice');
    purchasedAt = (input.purchasedAt === undefined || input.purchasedAt === null || input.purchasedAt === '')
      ? iso : validateIsoDate(input.purchasedAt, 'purchasedAt', now);
  } else {
    if (input.actualPrice !== undefined && input.actualPrice !== null && input.actualPrice !== '') {
      throw new HttpError(400, 'actualPrice 只適用於「已購入」項目');
    }
    if (input.purchasedAt !== undefined && input.purchasedAt !== null && input.purchasedAt !== '') {
      throw new HttpError(400, 'purchasedAt 只適用於「已購入」項目');
    }
  }
  return canonicalItem({
    id: fixedId || newItemId(now),
    name: name, price: price, category: category, priority: priority, status: status,
    url: url, imageUrl: imageUrl, note: note,
    createdAt: iso, updatedAt: iso, purchasedAt: purchasedAt, actualPrice: actualPrice
  });
}

function applyPatchToItem(existing, patch, now) {
  if (!isPlainObject(patch)) throw new HttpError(400, '更新資料必須係 JSON 物件');
  assertKeys(patch, PATCH_KEYS);
  if (Object.keys(patch).length === 0) throw new HttpError(400, '冇任何可更新嘅欄位');

  const out = canonicalItem(existing);
  const oldStatus = out.status;

  if (patch.name !== undefined) out.name = validateText(patch.name, 'name', LIMITS.name, true);
  if (patch.price !== undefined) out.price = validatePrice(patch.price, 'price');
  if (patch.category !== undefined) out.category = validateEnum(patch.category, CATEGORIES, 'category');
  if (patch.priority !== undefined) out.priority = validateEnum(patch.priority, PRIORITIES, 'priority');
  if (patch.url !== undefined) out.url = validateHttpsUrl(patch.url, 'url', LIMITS.url);
  if (patch.imageUrl !== undefined) out.imageUrl = validateHttpsUrl(patch.imageUrl, 'imageUrl', LIMITS.imageUrl);
  if (patch.note !== undefined) out.note = validateText(patch.note, 'note', LIMITS.note, false);
  const newStatus = patch.status !== undefined ? validateEnum(patch.status, STATUSES, 'status') : oldStatus;

  if (newStatus === '已購入') {
    const hasActual = patch.actualPrice !== undefined && patch.actualPrice !== null && patch.actualPrice !== '';
    if (hasActual) {
      out.actualPrice = validatePrice(patch.actualPrice, 'actualPrice');
    } else if (oldStatus !== '已購入') {
      /* 由其他狀態轉做已購入：實際成交價留空 → 自動填原本嘅 price */
      out.actualPrice = out.price;
    } else if (out.actualPrice === null) {
      out.actualPrice = out.price;
    }
    if (patch.purchasedAt !== undefined) {
      out.purchasedAt = (patch.purchasedAt === null || patch.purchasedAt === '')
        ? (oldStatus === '已購入' && out.purchasedAt ? out.purchasedAt : new Date(now).toISOString())
        : validateIsoDate(patch.purchasedAt, 'purchasedAt', now);
    } else if (oldStatus !== '已購入' || !out.purchasedAt) {
      out.purchasedAt = new Date(now).toISOString();
    }
  } else {
    if (patch.actualPrice !== undefined && patch.actualPrice !== null && patch.actualPrice !== '') {
      throw new HttpError(400, 'actualPrice 只適用於「已購入」項目');
    }
    if (patch.purchasedAt !== undefined && patch.purchasedAt !== null && patch.purchasedAt !== '') {
      throw new HttpError(400, 'purchasedAt 只適用於「已購入」項目');
    }
    /* 切返其他狀態：清空 purchasedAt／actualPrice */
    out.actualPrice = null;
    out.purchasedAt = null;
  }
  out.status = newStatus;
  out.updatedAt = new Date(now).toISOString();
  return canonicalItem(out);
}

/* ── 快速貼入／一行新增：後端解析 ───────────────────────────────────────── */
function parseQuickLine(line, now) {
  const parts = line.split(/\s*[|｜\t]\s*/);
  if (parts.length > 6) throw new HttpError(400, '欄位太多（最多 6 項：名稱｜價格｜分類｜優先級｜連結｜備註）');
  const name = (parts[0] || '').trim();
  const priceRaw = (parts[1] || '').trim();
  if (!name) throw new HttpError(400, '缺少名稱');
  if (!priceRaw) throw new HttpError(400, '缺少價格（格式：名稱 | 價格 | 分類 | 優先級 | 連結 | 備註）');
  const cleaned = priceRaw.replace(/^(?:HK\$|HKD|\$)\s*/i, '').replace(/,/g, '').replace(/\s+/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    throw new HttpError(400, '價格「' + priceRaw + '」無效（只接受 0 或以上數字，最多兩位小數）');
  }
  const price = Number(cleaned);
  const category = (parts[2] || '').trim() || '其他';
  const priority = (parts[3] || '').trim() || '想要';
  const url = (parts[4] || '').trim();
  const note = (parts[5] || '').trim();
  return buildNewItem({ name: name, price: price, category: category, priority: priority, url: url, note: note }, now);
}

function parseQuickText(text, now) {
  if (typeof text !== 'string') throw new HttpError(400, 'text 必須係文字');
  const lines = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  if (!lines.length) throw new HttpError(400, '請輸入至少一行內容');
  if (lines.length > MAX_QUICK_LINES) throw new HttpError(400, '一次最多新增 ' + MAX_QUICK_LINES + ' 行');
  const errors = [];
  const items = [];
  lines.forEach(function (line, idx) {
    try {
      items.push(parseQuickLine(line, now));
    } catch (e) {
      if (e instanceof HttpError) errors.push('第 ' + (idx + 1) + ' 行：「' + line.slice(0, 40) + '」— ' + e.message);
      else throw e;
    }
  });
  if (errors.length) throw new HttpError(400, '快速新增驗證失敗，未新增任何項目。', { errors: errors.slice(0, 20) });
  return items;
}

/* ── 匯入驗證（Schema＋白名單；全有或全無） ─────────────────────────────── */
function validateImport(body, now) {
  let rawItems;
  if (Array.isArray(body)) {
    rawItems = body;
  } else if (isPlainObject(body)) {
    assertKeys(body, IMPORT_TOP_KEYS, '匯入檔案');
    if (!Array.isArray(body.items)) throw new HttpError(400, '匯入檔案缺少 items 陣列');
    if (body.version !== undefined && body.version !== STORE_VERSION) {
      throw new HttpError(400, '唔支援嘅 version：' + String(body.version) + '（只支援 ' + STORE_VERSION + '）');
    }
    rawItems = body.items;
  } else {
    throw new HttpError(400, '匯入檔案要係項目陣列，或者 { items: [...] } 物件');
  }
  if (rawItems.length > MAX_ITEMS) throw new HttpError(413, '匯入項目超過上限（' + MAX_ITEMS + ' 項）');

  const errors = [];
  const items = [];
  const seen = {};
  rawItems.forEach(function (raw, idx) {
    try {
      if (!isPlainObject(raw)) throw new HttpError(400, '項目必須係 JSON 物件');
      assertKeys(raw, STORED_KEYS, '項目');
      let id = raw.id;
      if (id === undefined || id === null || id === '') {
        id = 'wl_' + now.toString(36) + randomHex(4);
      } else {
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
          throw new HttpError(400, 'id 格式無效（只准英文字母、數字、_、-，最長 64 字）');
        }
        if (seen[id]) throw new HttpError(400, 'id 重複：' + id);
      }
      seen[id] = true;
      const status = (raw.status === undefined || raw.status === '') ? '想買' : validateEnum(raw.status, STATUSES, 'status');
      const createdAt = (raw.createdAt === undefined || raw.createdAt === null || raw.createdAt === '')
        ? new Date(now).toISOString() : validateIsoDate(raw.createdAt, 'createdAt', now);
      const updatedAt = (raw.updatedAt === undefined || raw.updatedAt === null || raw.updatedAt === '')
        ? createdAt : validateIsoDate(raw.updatedAt, 'updatedAt', now);
      const price = validatePrice(raw.price, 'price');
      let actualPrice = null, purchasedAt = null;
      if (status === '已購入') {
        actualPrice = (raw.actualPrice === undefined || raw.actualPrice === null || raw.actualPrice === '')
          ? price : validatePrice(raw.actualPrice, 'actualPrice');
        purchasedAt = (raw.purchasedAt === undefined || raw.purchasedAt === null || raw.purchasedAt === '')
          ? createdAt : validateIsoDate(raw.purchasedAt, 'purchasedAt', now);
      } else {
        if (raw.actualPrice !== undefined && raw.actualPrice !== null && raw.actualPrice !== '') {
          throw new HttpError(400, 'actualPrice 只適用於「已購入」項目');
        }
        if (raw.purchasedAt !== undefined && raw.purchasedAt !== null && raw.purchasedAt !== '') {
          throw new HttpError(400, 'purchasedAt 只適用於「已購入」項目');
        }
      }
      items.push(canonicalItem({
        id: id,
        name: validateText(raw.name, 'name', LIMITS.name, true),
        price: price,
        category: validateEnum(raw.category, CATEGORIES, 'category'),
        priority: validateEnum(raw.priority, PRIORITIES, 'priority'),
        status: status,
        url: validateHttpsUrl(raw.url, 'url', LIMITS.url),
        imageUrl: validateHttpsUrl(raw.imageUrl, 'imageUrl', LIMITS.imageUrl),
        note: validateText(raw.note, 'note', LIMITS.note, false),
        createdAt: createdAt, updatedAt: updatedAt, purchasedAt: purchasedAt, actualPrice: actualPrice
      }));
    } catch (e) {
      if (e instanceof HttpError) errors.push('第 ' + (idx + 1) + ' 項：' + e.message);
      else throw e;
    }
  });
  if (errors.length) {
    throw new HttpError(400, '匯入資料驗證失敗，未寫入任何資料。', { errors: errors.slice(0, 30), totalErrors: errors.length });
  }
  return items;
}

/* ── R2 儲存（ETag 樂觀鎖） ─────────────────────────────────────────────── */
async function readStore(env) {
  if (!env.WISHLIST_DATA) throw new HttpError(500, 'Worker 未綁定 R2（WISHLIST_DATA）');
  const obj = await env.WISHLIST_DATA.get(STORE_KEY);
  if (!obj) {
    return { exists: false, etag: null, text: null, store: { version: STORE_VERSION, updatedAt: null, items: [] } };
  }
  const text = await obj.text();
  let data;
  try { data = JSON.parse(text); } catch (e) {
    throw new HttpError(500, '儲存檔案 wishlist.json 損壞（JSON 無法解析），已停止操作以免覆蓋。');
  }
  if (!isPlainObject(data) || !Array.isArray(data.items)) {
    throw new HttpError(500, '儲存檔案 wishlist.json 格式錯誤（缺少 items 陣列），已停止操作。');
  }
  return {
    exists: true,
    etag: obj.etag || null,
    text: text,
    store: { version: data.version || STORE_VERSION, updatedAt: data.updatedAt || null, items: data.items.filter(isPlainObject) }
  };
}

/**
 * 樂觀鎖寫入：每次先讀最新版本＋ETag，再用 If-Match（etagMatches）條件寫入；
 * 如果同時間有另一個寫入成功（put 回傳 null），自動重讀再試，最多 5 次，最後回 409。
 */
async function withStoreMutation(env, mutator, opts) {
  opts = opts || {};
  const attempts = opts.attempts || 5;
  if (!env.WISHLIST_DATA) throw new HttpError(500, 'Worker 未綁定 R2（WISHLIST_DATA）');
  for (let i = 0; i < attempts; i++) {
    const cur = await readStore(env);
    const working = {
      version: STORE_VERSION,
      updatedAt: cur.store.updatedAt,
      items: JSON.parse(JSON.stringify(cur.store.items))
    };
    const now = Date.now();
    const res = mutator(working, now, cur);
    working.version = STORE_VERSION;
    working.updatedAt = new Date(now).toISOString();
    working.items = working.items.map(canonicalItem);
    const body = JSON.stringify(working, null, 2) + '\n';

    if (opts.backup && cur.exists && cur.text) {
      try {
        await env.WISHLIST_DATA.put(BACKUP_KEY, cur.text, {
          httpMetadata: { contentType: 'application/json; charset=utf-8' },
          customMetadata: { backedUpAt: new Date(now).toISOString(), from: STORE_KEY }
        });
      } catch (e) {
        throw new HttpError(502, '備份舊清單失敗，已中止操作（未改動 wishlist.json）');
      }
    }

    const putOpts = {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
      customMetadata: { updatedAt: working.updatedAt }
    };
    if (cur.exists) {
      if (!cur.etag) throw new HttpError(500, 'R2 物件缺少 ETag，無法安全寫入');
      putOpts.onlyIf = { etagMatches: cur.etag };
    } else {
      /* 檔案未存在：只有喺仍然唔存在嘅情況下先建立（避免同另一請求互相覆蓋） */
      putOpts.onlyIf = { etagDoesNotMatch: '*' };
    }
    let written = null, lastErr = null;
    try {
      written = await env.WISHLIST_DATA.put(STORE_KEY, body, putOpts);
    } catch (e) {
      lastErr = e;
    }
    if (written) {
      return { result: res, store: working, etag: written.etag || null, attempts: i + 1 };
    }
    if (lastErr && i === attempts - 1) throw new HttpError(502, '寫入 R2 失敗，請稍後再試。');
    await sleep(6 + Math.floor(Math.random() * 12) * (i + 1));
  }
  throw new HttpError(409, '同時有其他修改進行中，請重新整理後再試。');
}

/* ── 後端計算：天數、冷靜期、金額、顯示文字 ─────────────────────────────── */
function fmtHKD(n) {
  const cents = Math.round((Number(n) || 0) * 100);
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = abs % 100;
  return (neg ? '-' : '') + 'HK$' + whole + (frac ? '.' + String(frac).padStart(2, '0') : '');
}

const HK_FMT = new Intl.DateTimeFormat('zh-HK', {
  timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function hkParts(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return null;
  const p = {};
  HK_FMT.formatToParts(new Date(t)).forEach(function (part) { p[part.type] = part.value; });
  return p;
}

function fmtHK(iso) {
  const p = hkParts(iso);
  if (!p) return '';
  return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
}

function hkInput(iso) {
  const p = hkParts(iso);
  if (!p) return '';
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
}

function computeItem(raw, now) {
  const it = canonicalItem(raw);
  const createdMs = Date.parse(it.createdAt);
  const ageMs = Number.isFinite(createdMs) ? Math.max(0, now - createdMs) : 0;
  const daysSinceAdded = Math.floor(ageMs / DAY_MS);
  const active = UNPURCHASED.indexOf(it.status) !== -1;
  const isCooling = active && ageMs < COOLING_MS;
  const coolingDaysLeft = isCooling ? Math.ceil((COOLING_MS - ageMs) / DAY_MS) : 0;
  let coolingText;
  if (isCooling) coolingText = '冷靜中 · 剩餘 ' + coolingDaysLeft + ' 天';
  else if (active) coolingText = '冷靜期已過';
  else coolingText = it.status === '已購入' ? '已購入' : '已放棄';
  return Object.assign(it, {
    daysSinceAdded: daysSinceAdded,
    addedText: '已加入 ' + daysSinceAdded + ' 天',
    isCooling: isCooling,
    coolingDaysLeft: coolingDaysLeft,
    coolingText: coolingText,
    statusTone: STATUS_TONE[it.status] || 'want',
    priceText: fmtHKD(it.price),
    actualPriceText: it.actualPrice == null ? null : fmtHKD(it.actualPrice),
    createdAtText: fmtHK(it.createdAt),
    updatedAtText: fmtHK(it.updatedAt),
    purchasedAtText: it.purchasedAt ? fmtHK(it.purchasedAt) : null,
    purchasedInputValue: it.purchasedAt ? hkInput(it.purchasedAt) : ''
  });
}

/* 總額口徑（已同用戶確認）：
 *   未購 = 想買／觀望中／等特價（排除已購入、已放棄）
 *   全部未購總金額 = 所有未購項目 price 總和
 *   必要項目總金額 = 未購項目之中 priority＝必要 嘅 price 總和
 *   冷靜中 = 未購 且 加入未滿 7 日（剩餘天數 = ceil((7 日 - 已過時間) / 1 日)） */
function summaryOf(computed) {
  let unpurchasedCents = 0, necessaryCents = 0, spentCents = 0;
  let unpurchasedCount = 0, purchasedCount = 0, abandonedCount = 0, coolingCount = 0;
  computed.forEach(function (it) {
    if (UNPURCHASED.indexOf(it.status) !== -1) {
      unpurchasedCount++;
      const cents = Math.round((Number(it.price) || 0) * 100);
      unpurchasedCents += cents;
      if (it.priority === '必要') necessaryCents += cents;
      if (it.isCooling) coolingCount++;
    } else if (it.status === '已購入') {
      purchasedCount++;
      spentCents += Math.round((it.actualPrice != null ? Number(it.actualPrice) : Number(it.price) || 0) * 100);
    } else if (it.status === '已放棄') {
      abandonedCount++;
    }
  });
  return {
    totalItems: computed.length,
    unpurchasedCount: unpurchasedCount,
    purchasedCount: purchasedCount,
    abandonedCount: abandonedCount,
    coolingCount: coolingCount,
    unpurchasedTotal: round2(unpurchasedCents / 100),
    necessaryTotal: round2(necessaryCents / 100),
    spentTotal: round2(spentCents / 100),
    unpurchasedTotalText: fmtHKD(unpurchasedCents / 100),
    necessaryTotalText: fmtHKD(necessaryCents / 100),
    spentTotalText: fmtHKD(spentCents / 100),
    totalItemsText: computed.length + ' 件',
    unpurchasedCountText: unpurchasedCount + ' 件',
    purchasedCountText: purchasedCount + ' 件',
    abandonedCountText: abandonedCount + ' 件',
    coolingCountText: coolingCount + ' 件'
  };
}

function parseSortParam(params) {
  let sort = (params.get('sort') || 'createdAt').trim();
  let order = (params.get('order') || '').trim().toLowerCase();
  const ci = sort.indexOf(':');
  if (ci > 0) {
    if (!order) order = sort.slice(ci + 1).toLowerCase();
    sort = sort.slice(0, ci);
  }
  if (SORT_FIELDS.indexOf(sort) === -1) {
    throw new HttpError(400, '無效嘅 sort 參數（可用：' + SORT_FIELDS.join('、') + '）');
  }
  if (!order) order = (sort === 'name' || sort === 'cooling') ? 'asc' : 'desc';
  if (order !== 'asc' && order !== 'desc') throw new HttpError(400, 'order 只可以係 asc 或 desc');
  return { sort: sort, order: order };
}

function queryItems(computed, params, now) {
  /* 篩選 */
  const statusRaw = (params.get('status') || '').trim();
  let statusSet = null;
  if (statusRaw) {
    statusSet = {};
    statusRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (p) {
      if (p === 'unpurchased' || p === '未購') UNPURCHASED.forEach(function (s) { statusSet[s] = true; });
      else if (STATUSES.indexOf(p) !== -1) statusSet[p] = true;
      else throw new HttpError(400, '無效嘅 status 篩選：' + p);
    });
  }
  const category = (params.get('category') || '').trim();
  if (category && CATEGORIES.indexOf(category) === -1) throw new HttpError(400, '無效嘅 category 篩選：' + category);
  const priority = (params.get('priority') || '').trim();
  if (priority && PRIORITIES.indexOf(priority) === -1) throw new HttpError(400, '無效嘅 priority 篩選：' + priority);
  const coolingRaw = (params.get('cooling') || '').trim().toLowerCase();
  let coolingOnly = false;
  if (coolingRaw === '1' || coolingRaw === 'true') coolingOnly = true;
  else if (coolingRaw && coolingRaw !== '0' && coolingRaw !== 'false') throw new HttpError(400, 'cooling 只可以係 1 或 0');
  const q = (params.get('q') || '').trim().toLowerCase().slice(0, 100);
  const sortInfo = parseSortParam(params);

  let out = computed.filter(function (it) {
    if (statusSet && !statusSet[it.status]) return false;
    if (category && it.category !== category) return false;
    if (priority && it.priority !== priority) return false;
    if (coolingOnly && !it.isCooling) return false;
    if (q && (String(it.name) + '\n' + String(it.note)).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });

  const dir = sortInfo.order === 'asc' ? 1 : -1;
  const cmp = {
    createdAt: function (a, b) { return (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0); },
    updatedAt: function (a, b) { return (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0); },
    price: function (a, b) { return a.price - b.price; },
    name: function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh-Hant'); },
    actualPrice: function (a, b) { return (a.actualPrice == null ? -1 : a.actualPrice) - (b.actualPrice == null ? -1 : b.actualPrice); },
    days: function (a, b) { return a.daysSinceAdded - b.daysSinceAdded; }
  };
  out = out.slice().sort(function (a, b) {
    let d = 0;
    if (sortInfo.sort === 'cooling') {
      /* 冷靜中優先；asc = 剩餘天數少（最緊急）排先 */
      const ca = a.isCooling ? 0 : 1, cb = b.isCooling ? 0 : 1;
      if (ca !== cb) return ca - cb;
      if (a.isCooling && b.isCooling) {
        d = (a.coolingDaysLeft - b.coolingDaysLeft) * dir;
        if (d) return d;
      }
      return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    }
    d = cmp[sortInfo.sort](a, b) * dir;
    if (d) return d;
    d = (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    if (d) return d;
    return String(a.id).localeCompare(String(b.id));
  });

  return {
    items: out,
    query: {
      status: statusRaw || null,
      category: category || null,
      priority: priority || null,
      cooling: coolingOnly ? '1' : null,
      q: q || null,
      sort: sortInfo.sort,
      order: sortInfo.order,
      sortParam: sortInfo.sort + ':' + sortInfo.order
    }
  };
}

/* 公開摘要：只保留公開統計（唔對外披露由 actualPrice 計出嘅 spentTotal） */
function publicSummary(s) {
  return {
    totalItems: s.totalItems,
    unpurchasedCount: s.unpurchasedCount,
    purchasedCount: s.purchasedCount,
    abandonedCount: s.abandonedCount,
    coolingCount: s.coolingCount,
    unpurchasedTotal: s.unpurchasedTotal,
    necessaryTotal: s.necessaryTotal,
    unpurchasedTotalText: s.unpurchasedTotalText,
    necessaryTotalText: s.necessaryTotalText,
    totalItemsText: s.totalItemsText,
    unpurchasedCountText: s.unpurchasedCountText,
    purchasedCountText: s.purchasedCountText,
    abandonedCountText: s.abandonedCountText,
    coolingCountText: s.coolingCountText
  };
}

function publicItem(it) {
  return {
    id: it.id,
    name: it.name,
    price: it.price,
    priceText: it.priceText,
    category: it.category,
    priority: it.priority,
    status: it.status,
    statusTone: it.statusTone,
    isCooling: it.isCooling,
    coolingDaysLeft: it.coolingDaysLeft,
    coolingText: it.coolingText,
    daysSinceAdded: it.daysSinceAdded,
    addedText: it.addedText,
    createdAt: it.createdAt,
    url: it.url,
    imageUrl: it.imageUrl
  };
}

/* ── SSR：登入頁 ────────────────────────────────────────────────────────── */
function siteUrl(env) { return String(env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, ''); }

function renderLoginPage(env, opts) {
  opts = opts || {};
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>登入 · 願望購買清單管理</title>
<style>${ADMIN_CSS}</style>
</head>
<body class="wa-login-body">
<main class="wa-login">
  <div class="wa-login__card">
    <div class="wa-login__logo" aria-hidden="true">♡</div>
    <h1>願望購買清單</h1>
    <p class="wa-login__sub">管理後台 · 請輸入管理員密碼</p>
    ${opts.notice ? `<p class="wa-login__notice">${esc(opts.notice)}</p>` : ''}
    ${opts.error ? `<p class="wa-login__err" role="alert">${esc(opts.error)}</p>` : ''}
    <form method="post" action="/wishlist/admin/login" autocomplete="off">
      <label for="wa-pw">管理員密碼</label>
      <input id="wa-pw" name="password" type="password" required autofocus maxlength="200" autocomplete="current-password">
      <button type="submit" class="wa-btn wa-btn--primary wa-btn--block">登入</button>
    </form>
    <p class="wa-login__foot">密碼由 Cloudflare secret <code>WISHLIST_PASSWORD</code> 設定。<br>登入後會設定 HttpOnly Session Cookie，有效期 7 日。</p>
    <p class="wa-login__foot"><a href="${esc(siteUrl(env))}/#sec-buywish" target="_blank" rel="noopener noreferrer">← 返回網站主頁</a></p>
  </div>
</main>
</body>
</html>`;
}

/* ── SSR：管理頁 ────────────────────────────────────────────────────────── */
const ADMIN_SORT_OPTIONS = [
  ['createdAt:desc', '最新加入'],
  ['createdAt:asc', '最早加入'],
  ['price:desc', '價格：高 → 低'],
  ['price:asc', '價格：低 → 高'],
  ['cooling:asc', '冷靜期剩餘（最緊急先）'],
  ['name:asc', '名稱（A → Z）']
];

function adminHref(status, sortParam) {
  const params = [];
  if (status) params.push('status=' + encodeURIComponent(status));
  if (sortParam) params.push('sort=' + encodeURIComponent(sortParam));
  return '/wishlist/admin' + (params.length ? '?' + params.join('&') : '');
}

function renderAdminCard(it) {
  const cover = it.imageUrl
    ? `<img class="wa-card__img" src="${esc(it.imageUrl)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : `<span class="wa-card__ph" aria-hidden="true">${esc(firstChar(it.name))}</span>`;
  const note = it.note ? `<p class="wa-card__note">${esc(it.note)}</p>` : '';
  const link = it.url
    ? `<a class="wa-btn wa-btn--sm" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">連結 ↗</a>` : '';
  const bought = it.status === '已購入'
    ? `<div class="wa-card__bought">
        <form class="wa-actual" data-id="${esc(it.id)}">
          <label for="wa-ap-${esc(it.id)}">實付 HK$</label>
          <input id="wa-ap-${esc(it.id)}" name="actualPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${it.actualPrice != null ? esc(String(it.actualPrice)) : ''}">
          <button type="submit" class="wa-btn wa-btn--sm">儲存</button>
        </form>
        <p class="wa-card__meta">購買時間：${esc(it.purchasedAtText || '—')}</p>
      </div>` : '';
  const statusOptions = STATUSES.map(function (s) {
    return `<option value="${esc(s)}"${s === it.status ? ' selected' : ''}>${esc(s)}</option>`;
  }).join('');
  const prioClass = it.priority === '必要' ? 'wa-prio--need' : (it.priority === '想要' ? 'wa-prio--want' : 'wa-prio--collect');
  return `<article class="wa-card" data-id="${esc(it.id)}" data-status="${esc(it.status)}">
    <div class="wa-card__cover">${cover}</div>
    <div class="wa-card__body">
      <div class="wa-card__top">
        <h3 class="wa-card__name">${esc(it.name)}</h3>
        <span class="wa-badge wa-badge--${esc(it.statusTone)}">${esc(it.status)}</span>
      </div>
      <div class="wa-card__price">
        <strong>${esc(it.priceText)}</strong>
        <span class="wa-prio ${prioClass}">${esc(it.priority)}</span>
        <span class="wa-cat">${esc(it.category)}</span>
      </div>
      <p class="wa-card__cool${it.isCooling ? ' is-cooling' : ''}">${esc(it.coolingText)}</p>
      <p class="wa-card__meta">${esc(it.addedText)} · 加入時間 ${esc(it.createdAtText)}</p>
      ${note}
      ${bought}
      <div class="wa-card__actions">
        <label class="wa-sr" for="wa-st-${esc(it.id)}">切換狀態</label>
        <select class="wa-status" id="wa-st-${esc(it.id)}" data-id="${esc(it.id)}">${statusOptions}</select>
        <button type="button" class="wa-btn wa-btn--sm" data-edit="${esc(it.id)}">編輯</button>
        <button type="button" class="wa-btn wa-btn--sm wa-btn--danger" data-del="${esc(it.id)}">刪除</button>
        ${link}
      </div>
    </div>
  </article>`;
}

const CHIP_DEFS = [
  ['', '全部'],
  ['unpurchased', '未購'],
  ['想買', '想買'],
  ['觀望中', '觀望中'],
  ['等特價', '等特價'],
  ['已購入', '已購入'],
  ['已放棄', '已放棄']
];

function renderAdminPage(env, ctx) {
  const summary = ctx.summary;
  const items = ctx.items;
  const query = ctx.query;
  const total = ctx.total;
  const sortParam = query.sortParam;
  const curStatus = query.status || '';

  const chips = CHIP_DEFS.map(function (d) {
    const active = d[0] === '' ? curStatus === '' : curStatus === d[0];
    return `<a class="wa-chip${active ? ' is-active' : ''}" href="${esc(adminHref(d[0], sortParam))}"${active ? ' aria-current="true"' : ''}>${esc(d[1])}</a>`;
  }).join('');

  const sortOptions = ADMIN_SORT_OPTIONS.map(function (o) {
    return `<option value="${esc(o[0])}"${o[0] === sortParam ? ' selected' : ''}>${esc(o[1])}</option>`;
  }).join('');

  const cards = items.length
    ? items.map(renderAdminCard).join('')
    : `<div class="wa-empty">
        <div class="wa-empty__icon" aria-hidden="true">♡</div>
        <p>${total ? '冇符合篩選條件嘅項目。' : '清單仲係空嘅。'}</p>
        ${total
          ? `<a class="wa-btn" href="/wishlist/admin">清除篩選</a>`
          : `<button type="button" class="wa-btn wa-btn--primary" data-open-add>＋ 新增第一項</button>`}
      </div>`;

  const filterDesc = [];
  if (query.status) filterDesc.push('狀態：' + (query.status === 'unpurchased' ? '未購' : query.status));
  if (query.category) filterDesc.push('分類：' + query.category);
  if (query.priority) filterDesc.push('優先級：' + query.priority);
  if (query.cooling) filterDesc.push('只睇冷靜中');
  if (query.q) filterDesc.push('搜尋：「' + query.q + '」');
  const filterNote = filterDesc.length ? ' · 篩選：' + filterDesc.join('／') : '';

  const bootstrap = {
    csrf: ctx.csrf,
    items: items.map(canonicalItem)
  };

  const statusHidden = query.status ? `<input type="hidden" name="status" value="${esc(query.status)}">` : '';

  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>願望購買清單 · 管理</title>
<style>${ADMIN_CSS}</style>
</head>
<body>
<header class="wa-top">
  <div class="wa-top__title">
    <span class="wa-top__logo" aria-hidden="true">♡</span>
    <h1>願望購買清單</h1>
    <span class="wa-top__sub">管理後台</span>
  </div>
  <div class="wa-top__actions">
    <a class="wa-btn wa-btn--sm" href="${esc(siteUrl(env))}/#sec-buywish" target="_blank" rel="noopener noreferrer">睇公開頁 ↗</a>
    <form method="post" action="/wishlist/admin/logout">
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <button type="submit" class="wa-btn wa-btn--sm">登出</button>
    </form>
  </div>
</header>

<main class="wa-wrap">
  <section class="wa-summary" aria-label="清單統計（由後端計算）">
    <div class="wa-stat wa-stat--accent">
      <span class="wa-stat__label">全部未購總金額</span>
      <strong class="wa-stat__value" id="wa-total-unpurchased">${esc(summary.unpurchasedTotalText)}</strong>
      <span class="wa-stat__sub">未購 ${esc(summary.unpurchasedCountText)}（想買／觀望中／等特價）</span>
    </div>
    <div class="wa-stat wa-stat--gold">
      <span class="wa-stat__label">必要項目總金額</span>
      <strong class="wa-stat__value" id="wa-total-necessary">${esc(summary.necessaryTotalText)}</strong>
      <span class="wa-stat__sub">未購且優先級＝必要</span>
    </div>
    <div class="wa-stat wa-stat--violet">
      <span class="wa-stat__label">冷靜中</span>
      <strong class="wa-stat__value" id="wa-cooling-count">${esc(summary.coolingCountText)}</strong>
      <span class="wa-stat__sub">未購且加入未滿 ${COOLING_DAYS} 日</span>
    </div>
    <div class="wa-stat">
      <span class="wa-stat__label">項目總數</span>
      <strong class="wa-stat__value" id="wa-total-count">${esc(summary.totalItemsText)}</strong>
      <span class="wa-stat__sub">已購入 ${esc(summary.purchasedCountText)} · 已放棄 ${esc(summary.abandonedCountText)}</span>
    </div>
  </section>

  <section class="wa-bar" aria-label="篩選與排序">
    <div class="wa-chips" role="group" aria-label="狀態篩選">${chips}</div>
    <div class="wa-bar__right">
      <form class="wa-sort" method="get" action="/wishlist/admin">
        ${statusHidden}
        <label for="wa-sort-select">排序</label>
        <select id="wa-sort-select" name="sort">${sortOptions}</select>
        <noscript><button type="submit" class="wa-btn wa-btn--sm">套用</button></noscript>
      </form>
      <div class="wa-views" role="group" aria-label="排版切換（只改顯示方式）">
        <button type="button" class="wa-view-btn" data-view-btn="cards" aria-pressed="true">▦ 卡片</button>
        <button type="button" class="wa-view-btn" data-view-btn="list" aria-pressed="false">☰ 精簡列表</button>
      </div>
    </div>
  </section>

  <section class="wa-actions" aria-label="操作">
    <button type="button" class="wa-btn wa-btn--primary" data-open-add>＋ 新增項目</button>
    <button type="button" class="wa-btn" data-toggle-quick>⌨ 快速貼入／一行新增</button>
    <a class="wa-btn" href="/wishlist/export" download="wishlist.json">⬇ 匯出 wishlist.json</a>
    <button type="button" class="wa-btn" data-open-import>⬆ 匯入 JSON</button>
    <span class="wa-count" id="wa-count">顯示 ${items.length} / 共 ${total} 項${esc(filterNote)}</span>
  </section>

  <form id="wa-quick-form" class="wa-panel" hidden>
    <label for="wa-quick-text">快速貼入（每行一項，全部由後端解析同驗證）</label>
    <textarea id="wa-quick-text" rows="3" placeholder="薩爾達傳說 王國之淚 | 428 | 遊戲 | 想要 | https://www.nintendo.com.hk/ | 等特價再買"></textarea>
    <p class="wa-hint">格式：<code>名稱 | 價格(HKD) | 分類 | 優先級 | 連結 | 備註</code>。名稱同價格必填；分類＝3C數碼／遊戲／書籍／服飾／其他（預設其他）；優先級＝必要／想要／純收藏（預設想要）；連結只接受 <code>https://</code>；備註可省略。價格可寫 <code>HK$1,280.50</code>。</p>
    <p class="wa-err" id="wa-quick-err" role="alert" hidden></p>
    <div class="wa-panel__foot">
      <button type="submit" class="wa-btn wa-btn--primary">新增</button>
      <button type="button" class="wa-btn" data-toggle-quick>收起</button>
    </div>
  </form>

  <section id="wa-list" class="wa-list" data-view="cards" aria-live="polite">${cards}</section>
</main>

<dialog id="wa-modal" class="wa-modal" aria-labelledby="wa-modal-title">
  <form id="wa-form" class="wa-form" method="dialog" novalidate>
    <div class="wa-form__head">
      <h2 id="wa-modal-title">新增項目</h2>
      <button type="button" class="wa-x" data-close-modal aria-label="關閉">×</button>
    </div>
    <div class="wa-field">
      <label for="wa-f-name">名稱 *</label>
      <input id="wa-f-name" name="name" type="text" maxlength="${LIMITS.name}" required>
    </div>
    <div class="wa-grid2">
      <div class="wa-field">
        <label for="wa-f-price">價格（HKD）*</label>
        <input id="wa-f-price" name="price" type="number" min="0" step="0.01" inputmode="decimal" required>
      </div>
      <div class="wa-field">
        <label for="wa-f-status">狀態 *</label>
        <select id="wa-f-status" name="status">${STATUSES.map(function (s) { return `<option value="${esc(s)}">${esc(s)}</option>`; }).join('')}</select>
      </div>
      <div class="wa-field">
        <label for="wa-f-category">分類 *</label>
        <select id="wa-f-category" name="category">${CATEGORIES.map(function (s) { return `<option value="${esc(s)}">${esc(s)}</option>`; }).join('')}</select>
      </div>
      <div class="wa-field">
        <label for="wa-f-priority">優先級 *</label>
        <select id="wa-f-priority" name="priority">${PRIORITIES.map(function (s) { return `<option value="${esc(s)}">${esc(s)}</option>`; }).join('')}</select>
      </div>
    </div>
    <div class="wa-field">
      <label for="wa-f-url">連結（只接受 https://，可選）</label>
      <input id="wa-f-url" name="url" type="url" maxlength="${LIMITS.url}" placeholder="https://...">
    </div>
    <div class="wa-field">
      <label for="wa-f-image">圖片網址（只接受 https://，可選）</label>
      <input id="wa-f-image" name="imageUrl" type="url" maxlength="${LIMITS.imageUrl}" placeholder="https://...">
    </div>
    <div class="wa-field">
      <label for="wa-f-note">備註（可選，最多 ${LIMITS.note} 字）</label>
      <textarea id="wa-f-note" name="note" maxlength="${LIMITS.note}"></textarea>
    </div>
    <div id="wa-purchased-fields" hidden>
      <div class="wa-grid2">
        <div class="wa-field">
          <label for="wa-f-actual">實際成交價（HKD，留空＝用原價）</label>
          <input id="wa-f-actual" name="actualPrice" type="number" min="0" step="0.01" inputmode="decimal">
        </div>
        <div class="wa-field">
          <label for="wa-f-purchased">購買時間（留空＝現在）</label>
          <input id="wa-f-purchased" name="purchasedAt" type="datetime-local">
        </div>
      </div>
    </div>
    <p class="wa-err" id="wa-form-err" role="alert" hidden></p>
    <div class="wa-form__foot">
      <button type="button" class="wa-btn" data-close-modal>取消</button>
      <button type="submit" class="wa-btn wa-btn--primary">儲存</button>
    </div>
  </form>
</dialog>

<dialog id="wa-import-modal" class="wa-modal" aria-labelledby="wa-import-title">
  <form id="wa-import-form" class="wa-form wa-import" novalidate>
    <div class="wa-form__head">
      <h2 id="wa-import-title">匯入 JSON（取代現有清單）</h2>
      <button type="button" class="wa-x" data-close-import aria-label="關閉">×</button>
    </div>
    <p class="wa-import__warn">⚠ 匯入會<b>取代</b>現有全部 ${total} 項。後端會先做完整 Schema＋白名單驗證，任何一項唔合格就唔會寫入；寫入前亦會自動備份舊檔到 <code>wishlist.backup.json</code>。</p>
    <div class="wa-field">
      <label for="wa-import-file">揀選 JSON 檔案（wishlist.json 匯出備份）</label>
      <input id="wa-import-file" type="file" accept=".json,application/json">
    </div>
    <div class="wa-field">
      <label for="wa-import-text">或者直接貼上 JSON</label>
      <textarea id="wa-import-text" placeholder='{"version":1,"items":[...]}'></textarea>
    </div>
    <p class="wa-err" id="wa-import-err" role="alert" hidden></p>
    <div class="wa-form__foot">
      <button type="button" class="wa-btn" data-close-import>取消</button>
      <button type="submit" class="wa-btn wa-btn--primary">驗證並匯入</button>
    </div>
  </form>
</dialog>

<div id="wa-toast" class="wa-toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="wa-bootstrap">${safeJsonForScript(bootstrap)}</script>
<script>${ADMIN_JS}</script>
</body>
</html>`;
}

/* ── 處理器：健康檢查／公開清單 ─────────────────────────────────────────── */
async function handleHealth(env) {
  const missing = [];
  if (!env.WISHLIST_DATA) missing.push('WISHLIST_DATA');
  if (!env.WISHLIST_PASSWORD) missing.push('WISHLIST_PASSWORD');
  if (!env.WISHLIST_SESSION_SECRET) missing.push('WISHLIST_SESSION_SECRET');
  let storeOk = null, count = null, updatedAt = null;
  if (env.WISHLIST_DATA) {
    try {
      const cur = await readStore(env);
      storeOk = true;
      count = cur.store.items.length;
      updatedAt = cur.store.updatedAt;
    } catch (e) {
      storeOk = false;
    }
  }
  const ok = missing.length === 0 && storeOk !== false;
  return json({
    ok: ok,
    service: 'wishlist',
    version: WORKER_VERSION,
    time: new Date().toISOString(),
    configured: {
      r2: !!env.WISHLIST_DATA,
      password: !!env.WISHLIST_PASSWORD,
      sessionSecret: !!env.WISHLIST_SESSION_SECRET
    },
    missing: missing,
    store: { readable: storeOk, count: count, updatedAt: updatedAt }
  }, ok ? 200 : 503);
}

async function handlePublic(env, url, cors) {
  const cur = await readStore(env);
  const now = Date.now();
  const computed = cur.store.items.map(function (it) { return computeItem(it, now); });
  const summary = summaryOf(computed);
  const q = queryItems(computed, url.searchParams, now);
  return json({
    ok: true,
    updatedAt: cur.store.updatedAt,
    count: q.items.length,
    total: computed.length,
    summary: publicSummary(summary),
    query: q.query,
    items: q.items.map(publicItem)
  }, 200, cors.headers);
}

/* ── 處理器：認證 API ───────────────────────────────────────────────────── */
async function handleJsonLogin(request, env, url, cors) {
  if (!env.WISHLIST_PASSWORD || !env.WISHLIST_SESSION_SECRET) {
    return jsonError(503, '伺服器未設定管理員密碼或 Session 金鑰', null, cors.headers);
  }
  const ip = clientIp(request);
  const lock = loginLockRemaining(ip);
  if (lock > 0) {
    return jsonError(429, '試太多次，請 ' + lock + ' 秒後再試', null, Object.assign({ 'Retry-After': String(lock) }, cors.headers));
  }
  const body = await readJson(request, 4096);
  if (!isPlainObject(body) || typeof body.password !== 'string') throw new HttpError(400, '請提供 {"password":"..."}');
  if (!(await safeEqual(body.password, env.WISHLIST_PASSWORD))) {
    const until = recordLoginFail(ip);
    await sleep(250);
    if (until) return jsonError(429, '試太多次，15 分鐘後再試', null, Object.assign({ 'Retry-After': String(LOGIN_LOCK_MS / 1000) }, cors.headers));
    return jsonError(401, '密碼不正確', null, cors.headers);
  }
  LOGIN_FAILS.delete(ip);
  const s = await createSession(env, Date.now());
  return json({
    ok: true,
    token: s.token,
    tokenType: 'Bearer',
    expiresAt: new Date(s.exp).toISOString(),
    expiresInSec: Math.max(0, Math.floor((s.exp - Date.now()) / 1000))
  }, 200, cors.headers);
}

async function handleFormLogin(request, env, url, cors) {
  if (!env.WISHLIST_PASSWORD || !env.WISHLIST_SESSION_SECRET) {
    return htmlResponse(renderLoginPage(env, { error: '伺服器未設定管理員密碼（WISHLIST_PASSWORD）或 Session 金鑰（WISHLIST_SESSION_SECRET）。' }), 503);
  }
  const ip = clientIp(request);
  const lock = loginLockRemaining(ip);
  if (lock > 0) {
    return htmlResponse(renderLoginPage(env, { error: '試太多次，請 ' + lock + ' 秒後再試。' }), 429, { 'Retry-After': String(lock) });
  }
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (ct.indexOf('application/x-www-form-urlencoded') === -1) {
    return htmlResponse(renderLoginPage(env, { error: '登入表單格式錯誤。' }), 400);
  }
  const text = await readBodyText(request, 4096);
  const params = new URLSearchParams(text);
  const password = params.get('password') || '';
  if (!(await safeEqual(password, env.WISHLIST_PASSWORD))) {
    const until = recordLoginFail(ip);
    await sleep(250);
    if (until) return htmlResponse(renderLoginPage(env, { error: '試太多次，15 分鐘後再試。' }), 429, { 'Retry-After': String(LOGIN_LOCK_MS / 1000) });
    return htmlResponse(renderLoginPage(env, { error: '密碼不正確，請再試。' }), 401);
  }
  LOGIN_FAILS.delete(ip);
  const s = await createSession(env, Date.now());
  return redirect('/wishlist/admin', 303, {
    'Set-Cookie': sessionCookieHeader(s.token, s.maxAge, url),
    'Cache-Control': 'no-store'
  });
}

async function handleList(env, url, cors) {
  const cur = await readStore(env);
  const now = Date.now();
  const computed = cur.store.items.map(function (it) { return computeItem(it, now); });
  const summary = summaryOf(computed);
  const q = queryItems(computed, url.searchParams, now);
  return json({
    ok: true,
    version: cur.store.version,
    updatedAt: cur.store.updatedAt,
    count: q.items.length,
    total: computed.length,
    summary: summary,
    query: q.query,
    items: q.items
  }, 200, cors.headers);
}

async function handleCreate(request, env, cors) {
  const body = await readJson(request);
  const out = await withStoreMutation(env, function (working, now) {
    if (working.items.length >= MAX_ITEMS) throw new HttpError(413, '清單已達上限（' + MAX_ITEMS + ' 項）');
    let item = buildNewItem(body, now);
    while (working.items.some(function (x) { return x.id === item.id; })) item = buildNewItem(body, now);
    working.items.push(item);
    return { item: item, count: working.items.length };
  });
  const now = Date.now();
  return json({
    ok: true,
    item: computeItem(out.result.item, now),
    count: out.result.count
  }, 201, cors.headers);
}

async function handlePatch(request, env, id, cors) {
  const body = await readJson(request);
  const out = await withStoreMutation(env, function (working, now) {
    const idx = working.items.findIndex(function (x) { return x.id === id; });
    if (idx === -1) throw new HttpError(404, '搵唔到呢個項目：' + id);
    const updated = applyPatchToItem(working.items[idx], body, now);
    updated.id = id;
    working.items[idx] = updated;
    return { item: updated };
  });
  return json({ ok: true, item: computeItem(out.result.item, Date.now()) }, 200, cors.headers);
}

async function handleDelete(env, id, cors) {
  const out = await withStoreMutation(env, function (working) {
    const idx = working.items.findIndex(function (x) { return x.id === id; });
    if (idx === -1) throw new HttpError(404, '搵唔到呢個項目：' + id);
    working.items.splice(idx, 1);
    return { deleted: id, count: working.items.length };
  });
  return json({ ok: true, deleted: out.result.deleted, count: out.result.count }, 200, cors.headers);
}

async function handleQuickAdd(request, env, cors) {
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  let text;
  if (ct.indexOf('application/json') !== -1) {
    const body = await readJson(request, 200000);
    if (!isPlainObject(body) || typeof body.text !== 'string') throw new HttpError(400, '請提供 {"text":"..."}');
    text = body.text;
  } else {
    text = await readBodyText(request, 200000);
  }
  const out = await withStoreMutation(env, function (working, now) {
    const fresh = parseQuickText(text, now);
    if (working.items.length + fresh.length > MAX_ITEMS) {
      throw new HttpError(413, '新增後會超過上限（' + MAX_ITEMS + ' 項）');
    }
    fresh.forEach(function (it) {
      let item = it;
      while (working.items.some(function (x) { return x.id === item.id; })) item = buildNewItem({
        name: it.name, price: it.price, category: it.category, priority: it.priority,
        status: it.status, url: it.url, imageUrl: it.imageUrl, note: it.note
      }, now);
      working.items.push(item);
    });
    return { count: fresh.length, ids: working.items.slice(-fresh.length).map(function (x) { return x.id; }) };
  });
  const now = Date.now();
  return json({
    ok: true,
    count: out.result.count,
    ids: out.result.ids,
    total: out.store.items.length,
    summary: summaryOf(out.store.items.map(function (it) { return computeItem(it, now); }))
  }, 201, cors.headers);
}

async function handleExport(env, cors) {
  const cur = await readStore(env);
  const body = JSON.stringify({
    version: STORE_VERSION,
    updatedAt: cur.store.updatedAt,
    items: cur.store.items.map(canonicalItem)
  }, null, 2) + '\n';
  return new Response(body, {
    status: 200,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="wishlist.json"',
      'Cache-Control': 'no-store'
    }, cors.headers)
  });
}

async function handleImport(request, env, cors) {
  const body = await readJson(request);
  const now = Date.now();
  const imported = validateImport(body, now);
  const out = await withStoreMutation(env, function (working, now, cur) {
    working.items = imported.map(function (it) { return canonicalItem(it); });
    return { count: working.items.length, backupCreated: !!cur.exists };
  }, { backup: true });
  return json({
    ok: true,
    count: out.result.count,
    updatedAt: out.store.updatedAt,
    backupCreated: out.result.backupCreated
  }, 200, cors.headers);
}

async function handleAdminPage(env, url, auth, cors) {
  const csrf = await csrfFor(env, auth.token);
  const cur = await readStore(env);
  const now = Date.now();
  const computed = cur.store.items.map(function (it) { return computeItem(it, now); });
  const summary = summaryOf(computed);
  let q;
  try {
    q = queryItems(computed, url.searchParams, now);
  } catch (e) {
    if (e instanceof HttpError) q = queryItems(computed, new URLSearchParams(), now);
    else throw e;
  }
  const html = renderAdminPage(env, {
    csrf: csrf,
    items: q.items,
    total: computed.length,
    summary: summary,
    query: q.query
  });
  return htmlResponse(html, 200, cors.headers);
}

/* ── 路由 ───────────────────────────────────────────────────────────────── */
async function handleRequest(request, env) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (path.length > 1 && path.endsWith('/')) path = path.replace(/\/+$/, '');
  const method = (request.method || 'GET').toUpperCase();
  const cors = corsFor(env, request, url);

  if (method === 'OPTIONS') {
    if (cors.origin && !cors.ok) return jsonError(403, 'Origin not allowed', null, cors.headers);
    return new Response(null, { status: 204, headers: cors.headers });
  }
  if (cors.origin && !cors.ok) return jsonError(403, 'Origin not allowed', null, cors.headers);

  if (path === '/') {
    if (method === 'GET') return redirect('/wishlist/admin', 302);
    return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
  }
  if (path === '/wishlist/health') {
    if (method !== 'GET') return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
    return handleHealth(env);
  }
  if (path === '/wishlist/public') {
    if (method !== 'GET') return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
    return handlePublic(env, url, cors);
  }
  if (path === '/wishlist/auth/login') {
    if (method !== 'POST') return jsonError(405, 'Method not allowed', { allow: ['POST'] }, Object.assign({ Allow: 'POST' }, cors.headers));
    return handleJsonLogin(request, env, url, cors);
  }
  if (path === '/wishlist/auth/logout') {
    if (method !== 'POST') return jsonError(405, 'Method not allowed', { allow: ['POST'] }, Object.assign({ Allow: 'POST' }, cors.headers));
    return json({ ok: true }, 200, Object.assign({ 'Set-Cookie': clearCookieHeader(url) }, cors.headers));
  }
  if (path === '/wishlist/auth/session') {
    if (method !== 'GET') return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
    const auth = await authenticate(request, env);
    if (!auth) return json({ ok: false, authenticated: false, error: '未授權或登入已過期' }, 401, cors.headers);
    return json({ ok: true, authenticated: true, mode: auth.source, expiresAt: new Date(auth.session.exp).toISOString() }, 200, cors.headers);
  }

  /* 管理頁登入／登出（HTML） */
  if (path === '/wishlist/admin/login') {
    const auth = await authenticate(request, env);
    if (method === 'GET') {
      if (auth) return redirect('/wishlist/admin', 302);
      return htmlResponse(renderLoginPage(env, {}), 200, cors.headers);
    }
    if (method === 'POST') return handleFormLogin(request, env, url, cors);
    return jsonError(405, 'Method not allowed', { allow: ['GET', 'POST'] }, Object.assign({ Allow: 'GET, POST' }, cors.headers));
  }
  if (path === '/wishlist/admin/logout') {
    if (method !== 'POST') return jsonError(405, 'Method not allowed', { allow: ['POST'] }, Object.assign({ Allow: 'POST' }, cors.headers));
    const auth = await authenticate(request, env);
    if (!auth) return redirect('/wishlist/admin/login', 303, { 'Set-Cookie': clearCookieHeader(url) });
    const ct = (request.headers.get('Content-Type') || '').toLowerCase();
    if (ct.indexOf('application/x-www-form-urlencoded') === -1) return jsonError(400, '登出表單格式錯誤', null, cors.headers);
    const form = new URLSearchParams(await readBodyText(request, 4096));
    const token = form.get('_csrf') || '';
    const expect = await csrfFor(env, auth.token);
    if (!(await safeEqual(token, expect))) return jsonError(403, 'CSRF 驗證失敗', null, cors.headers);
    return redirect('/wishlist/admin/login', 303, { 'Set-Cookie': clearCookieHeader(url) });
  }
  if (path === '/wishlist/admin') {
    if (method !== 'GET') return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
    const auth = await authenticate(request, env);
    if (!auth) {
      return htmlResponse(renderLoginPage(env, { notice: '請先輸入管理員密碼登入。' }), 401, Object.assign({
        'WWW-Authenticate': 'Bearer realm="wishlist-admin"'
      }, cors.headers));
    }
    return handleAdminPage(env, url, auth, cors);
  }

  /* 以下全部要認證（Bearer token 或 HttpOnly Session Cookie） */
  const wantAuth = path === '/wishlist' || path === '/wishlist/items' || path.indexOf('/wishlist/items/') === 0 ||
    path === '/wishlist/quick-add' || path === '/wishlist/export' || path === '/wishlist/import';
  if (!wantAuth) return jsonError(404, 'Not found', null, cors.headers);

  const auth = await authenticate(request, env);
  if (!auth) {
    return jsonError(401, '未授權或登入已過期', null, Object.assign({
      'WWW-Authenticate': 'Bearer realm="wishlist"'
    }, cors.headers));
  }
  /* Cookie 認證嘅寫入操作要 CSRF token（Bearer 唔使，因為瀏覽器唔會自動帶 Bearer） */
  if (auth.source === 'cookie' && method !== 'GET' && method !== 'HEAD') {
    const token = request.headers.get('X-CSRF-Token') || '';
    const expect = await csrfFor(env, auth.token);
    if (!token || !(await safeEqual(token, expect))) {
      return jsonError(403, 'CSRF 驗證失敗', null, cors.headers);
    }
  }

  if (path === '/wishlist') {
    if (method !== 'GET') return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
    return handleList(env, url, cors);
  }
  if (path === '/wishlist/items') {
    if (method !== 'POST') return jsonError(405, 'Method not allowed', { allow: ['POST'] }, Object.assign({ Allow: 'POST' }, cors.headers));
    return handleCreate(request, env, cors);
  }
  if (path.indexOf('/wishlist/items/') === 0) {
    const rawId = path.slice('/wishlist/items/'.length);
    if (!rawId || rawId.indexOf('/') !== -1) return jsonError(404, 'Not found', null, cors.headers);
    let id;
    try { id = decodeURIComponent(rawId); } catch (e) { return jsonError(400, '項目 id 無效', null, cors.headers); }
    if (method === 'PATCH') return handlePatch(request, env, id, cors);
    if (method === 'DELETE') return handleDelete(env, id, cors);
    return jsonError(405, 'Method not allowed', { allow: ['PATCH', 'DELETE'] }, Object.assign({ Allow: 'PATCH, DELETE' }, cors.headers));
  }
  if (path === '/wishlist/quick-add') {
    if (method !== 'POST') return jsonError(405, 'Method not allowed', { allow: ['POST'] }, Object.assign({ Allow: 'POST' }, cors.headers));
    return handleQuickAdd(request, env, cors);
  }
  if (path === '/wishlist/export') {
    if (method !== 'GET') return jsonError(405, 'Method not allowed', { allow: ['GET'] }, Object.assign({ Allow: 'GET' }, cors.headers));
    return handleExport(env, cors);
  }
  if (path === '/wishlist/import') {
    if (method !== 'POST') return jsonError(405, 'Method not allowed', { allow: ['POST'] }, Object.assign({ Allow: 'POST' }, cors.headers));
    return handleImport(request, env, cors);
  }
  return jsonError(404, 'Not found', null, cors.headers);
}

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (err) {
      if (err instanceof HttpError) {
        const url = new URL(request.url);
        const cors = corsFor(env, request, url);
        const wantsHtml = (url.pathname === '/wishlist/admin' || url.pathname === '/wishlist/admin/login') &&
          (request.headers.get('Accept') || '').indexOf('text/html') !== -1;
        if (wantsHtml) {
          return htmlResponse(renderLoginPage(env, { error: err.message }), err.status, cors.headers);
        }
        return jsonError(err.status, err.message, err.details, cors.headers);
      }
      console.error('wishlist worker error:', err && err.stack ? err.stack : err);
      return jsonError(500, '伺服器內部錯誤');
    }
  }
};

/* 匯出內部函數畀 selftest.mjs 直接測試 */
export const __test = {
  STORE_KEY, BACKUP_KEY, STORE_VERSION, CATEGORIES, PRIORITIES, STATUSES, UNPURCHASED,
  handleRequest, computeItem, summaryOf, queryItems, fmtHKD, parseSortParam,
  buildNewItem, applyPatchToItem, parseQuickText, validateImport, readStore,
  withStoreMutation, canonicalItem, publicItem, createSession, verifySession, csrfFor, renderAdminPage, renderLoginPage
};

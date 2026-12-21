/* ============================================================================
 *  study-room-sync Worker
 * ----------------------------------------------------------------------------
 *  提供三個端點：
 *    POST /login  { password }        → 成功回傳 token（有效期 30 日）
 *    GET  /data   Authorization: Bearer <token>  → 回傳 { logs: [...] }
 *    PUT  /data   Authorization: Bearer <token>, body { logs: [...] }
 *                                     → 寫入 R2
 *
 *  保安：
 *    - 密碼同 token  signing key 用 wrangler secret 存，唔入 repo
 *    - token 用 HMAC-SHA256 簽署，含到期日，validate 時比對
 *    - CORS 只允許你自己嘅 domain
 *    - 常數時間比對密碼同簽名（避免 timing attack）
 * ========================================================================== */

const TOKEN_DAYS = 30;
const R2_KEY = 'study-room/logs.json';

/* 暴力破解防護：同一 IP 連續錯 5 次 → 鎖 15 分鐘 */
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const FAIL_PREFIX = 'study-room/_fails/';

/* 常數時間字串比對 */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function b64url(bytes) {
  const s = String.fromCharCode.apply(null, new Uint8Array(bytes));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(key, text) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}

/* token = base64url(expiryMs).signature */
async function makeToken(secret) {
  const exp = Date.now() + TOKEN_DAYS * 86400000;
  const payload = b64url(new TextEncoder().encode(String(exp)));
  const sig = await hmac(secret, payload);
  return payload + '.' + sig;
}

async function verifyToken(secret, token) {
  if (!token || typeof token !== 'string') return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = await hmac(secret, payload);
  if (!safeEqual(sig, expected)) return false;
  let exp;
  try {
    const raw = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')),
      c => c.charCodeAt(0));
    exp = Number(new TextDecoder().decode(raw));
  } catch (e) { return false; }
  return Number.isFinite(exp) && exp > Date.now();
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers || {})
  });
}

/* 用 CF-Connecting-IP（真實客戶端 IP），hash 後做 key，唔存明文 IP */
async function ipKey(request) {
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return FAIL_PREFIX + b64url(digest);
}

async function readFails(env, key) {
  const obj = await env.STUDY_DATA.get(key);
  if (!obj) return { n: 0, until: 0 };
  try { return JSON.parse(await obj.text()); } catch (e) { return { n: 0, until: 0 }; }
}

async function writeFails(env, key, data) {
  await env.STUDY_DATA.put(key, JSON.stringify(data));
}

/* ────────────────────────────────────────────────────────────────────────────
 *  公開媒體：/media/<album>/<file>  ← R2 key: music/<album>/<file>
 *  只讀、公開、支援 HTTP Range（206）—— <audio> 拖進度條跳秒必須有 206，
 *  否則瀏覽器會將 seekable 夾成 [0,0]，拖完會彈返去開頭。
 *  只准讀 music/ 前綴，其他 key（Study 紀錄等）永遠唔會經呢條路徑露出。
 * ────────────────────────────────────────────────────────────────────────── */
const MEDIA_PREFIX = 'music/';

function mediaContentType(key) {
  if (/\.mp3$/i.test(key)) return 'audio/mpeg';
  if (/\.flac$/i.test(key)) return 'audio/flac';
  if (/\.ogg$/i.test(key)) return 'audio/ogg';
  if (/\.m4a$/i.test(key)) return 'audio/mp4';
  if (/\.wav$/i.test(key)) return 'audio/wav';
  if (/\.lrc$/i.test(key)) return 'text/plain; charset=utf-8';
  if (/\.(jpe?g)$/i.test(key)) return 'image/jpeg';
  if (/\.png$/i.test(key)) return 'image/png';
  return 'application/octet-stream';
}

function mediaHeaders(extra) {
  return Object.assign({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, ETag',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400'
  }, extra || {});
}

async function serveMedia(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: mediaHeaders() });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: mediaHeaders({ Allow: 'GET, HEAD, OPTIONS' }) });
  }

  let rel;
  try { rel = decodeURIComponent(url.pathname.slice('/media/'.length)); }
  catch (e) { return new Response('Bad path', { status: 400, headers: mediaHeaders() }); }
  // 唔准 .. 或反斜線爬出前綴
  if (!rel || rel.indexOf('..') !== -1 || rel.indexOf('\\') !== -1 || rel.charAt(0) === '/') {
    return new Response('Not found', { status: 404, headers: mediaHeaders() });
  }

  const key = MEDIA_PREFIX + rel;
  const head = await env.STUDY_DATA.head(key);
  if (!head) return new Response('Not found', { status: 404, headers: mediaHeaders() });

  const size = head.size;
  const type = mediaContentType(key);
  const etag = head.etag || ('"' + size.toString(16) + '"');

  // 條件請求：未改過就 304
  const inm = request.headers.get('If-None-Match');
  if (inm && inm === etag) {
    return new Response(null, { status: 304, headers: mediaHeaders({ ETag: etag, 'Cache-Control': 'public, max-age=86400' }) });
  }

  let start = 0;
  let end = size - 1;
  let status = 200;

  const rangeHeader = request.headers.get('Range');
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (m && (m[1] !== '' || m[2] !== '')) {
      if (m[1] === '') {
        // bytes=-N：最後 N 個 byte
        const n = parseInt(m[2], 10);
        start = Math.max(0, size - n);
      } else {
        start = parseInt(m[1], 10);
        if (m[2] !== '') end = Math.min(size - 1, parseInt(m[2], 10));
      }
      if (isNaN(start) || isNaN(end) || start > end || start >= size) {
        return new Response(null, {
          status: 416,
          headers: mediaHeaders({ 'Content-Range': 'bytes */' + size })
        });
      }
      status = 206;
    }
    // 解析唔到嘅 Range（例如多重範圍）就照常回 200 全檔，瀏覽器可接受
  }

  const headers = mediaHeaders({
    'Content-Type': type,
    'Content-Length': String(end - start + 1),
    ETag: etag
  });
  if (status === 206) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;

  if (request.method === 'HEAD') return new Response(null, { status, headers });

  const obj = status === 206
    ? await env.STUDY_DATA.get(key, { range: { offset: start, length: end - start + 1 } })
    : await env.STUDY_DATA.get(key);
  if (!obj || !obj.body) return new Response('Not found', { status: 404, headers: mediaHeaders() });
  return new Response(obj.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    /* 公開媒體（音樂／歌詞）：唔使 token、唔受 ALLOWED_ORIGINS 限制，自己處理 CORS + Range */
    if (url.pathname.startsWith('/media/')) return serveMedia(request, env, url);

    /* CORS：只允許設定嘅 origin（逗號分隔）；未設定就全部拒絕 */
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const allowOrigin = allowed.indexOf(origin) !== -1 ? origin : '';
    const cors = {
      'Access-Control-Allow-Origin': allowOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (allowOrigin === '' && allowed.length > 0) {
      return json({ error: 'Origin not allowed' }, 403, cors);
    }

    /* POST /login */
    if (url.pathname === '/login' && request.method === 'POST') {
      const fkey = await ipKey(request);
      const fails = await readFails(env, fkey);

      /* 鎖定中？ */
      if (fails.until && fails.until > Date.now()) {
        const sec = Math.ceil((fails.until - Date.now()) / 1000);
        return json({ error: '試太多次，請 ' + sec + ' 秒後再試' }, 429,
          Object.assign({}, cors, { 'Retry-After': String(sec) }));
      }

      let body;
      try { body = await request.json(); } catch (e) { return json({ error: 'Bad request' }, 400, cors); }
      if (!env.STUDY_PASSWORD) return json({ error: 'Server not configured' }, 500, cors);

      if (!safeEqual(String(body.password || ''), env.STUDY_PASSWORD)) {
        const n = (fails.until && fails.until <= Date.now()) ? 1 : (fails.n || 0) + 1;
        const until = n >= MAX_FAILS ? Date.now() + LOCK_MS : 0;
        await writeFails(env, fkey, { n: n, until: until });
        if (until) return json({ error: '試太多次，15 分鐘後再試' }, 429,
          Object.assign({}, cors, { 'Retry-After': String(LOCK_MS / 1000) }));
        return json({ error: '密碼不正確' }, 401, cors);
      }

      /* 成功：清除失敗紀錄 */
      await writeFails(env, fkey, { n: 0, until: 0 });
      const secret = env.TOKEN_SECRET || env.STUDY_PASSWORD;
      return json({ token: await makeToken(secret), expiresInDays: TOKEN_DAYS }, 200, cors);
    }

    /* 以下都要 token */
    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const secret = env.TOKEN_SECRET || env.STUDY_PASSWORD;
    if (!(await verifyToken(secret, token))) {
      return json({ error: '未授權或登入已過期' }, 401, cors);
    }

    /* GET /data */
    if (url.pathname === '/data' && request.method === 'GET') {
      const obj = await env.STUDY_DATA.get(R2_KEY);
      if (!obj) return json({ logs: [], updatedAt: null }, 200, cors);
      let logs = [];
      try { logs = JSON.parse(await obj.text()); } catch (e) { logs = []; }
      return json({ logs: Array.isArray(logs) ? logs : [], updatedAt: obj.uploaded?.toISOString() || null }, 200, cors);
    }

    /* PUT /data */
    if (url.pathname === '/data' && request.method === 'PUT') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ error: 'Bad request' }, 400, cors); }
      if (!Array.isArray(body.logs)) return json({ error: 'logs must be an array' }, 400, cors);
      if (body.logs.length > 10000) return json({ error: 'Too many records' }, 413, cors);
      await env.STUDY_DATA.put(R2_KEY, JSON.stringify(body.logs), {
        httpMetadata: { contentType: 'application/json' }
      });
      return json({ ok: true, count: body.logs.length }, 200, cors);
    }

    /* 通用 /store：只允許白名單 key（比英文專區存進度）*/
    const ALLOWED_KEYS = ['english/progress.json'];
    if (url.pathname === '/store') {
      const key = url.searchParams.get('key') || '';
      if (ALLOWED_KEYS.indexOf(key) === -1) {
        return json({ error: 'Invalid key' }, 400, cors);
      }
      if (request.method === 'GET') {
        const obj = await env.STUDY_DATA.get(key);
        if (!obj) return json({ ok: true, data: null }, 200, cors);
        let data = null;
        try { data = JSON.parse(await obj.text()); } catch (e) { data = null; }
        return json({ ok: true, data: data }, 200, cors);
      }
      if (request.method === 'PUT') {
        let body;
        try { body = await request.json(); } catch (e) { return json({ error: 'Bad request' }, 400, cors); }
        const text = JSON.stringify(body);
        if (text.length > 1000000) return json({ error: 'Too large' }, 413, cors);
        await env.STUDY_DATA.put(key, text, { httpMetadata: { contentType: 'application/json' } });
        return json({ ok: true }, 200, cors);
      }
    }

    return json({ error: 'Not found' }, 404, cors);
  }
};

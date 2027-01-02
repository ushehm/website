/* ============================================================================
 *  study-room-sync Worker
 * ----------------------------------------------------------------------------
 *  提供以下端點：
 *    POST /login  { password }        → 成功回傳 token（有效期 30 日）
 *    GET  /data   Authorization: Bearer <token>  → 回傳 { logs: [...] }
 *    PUT  /data   Authorization: Bearer <token>, body { logs: [...] }
 *                                     → 寫入 R2
 *    GET/PUT /store?key=<白名單 key>   → 英文進度、任務 store、時間表 timetable.json 等
 *    GET  /media/<album>/<file>        → 公開音樂／歌詞（支援 Range）
 *  自訂任務（相片憑證 + AI 文字紀錄）＋ 時間表（影相改日程）：
 *    POST   /proofs/upload    raw JPEG body        → 存入 temp-proofs/（≤2MB）
 *           可選 header：X-Proof-Note（打字說明）、X-Proof-Study-Minutes（學習時間，分鐘）
 *           X-Proof-Source（來源：custom 自訂任務／manual-timer 手動計時／timetable 時間表；預設 custom）
 *    GET    /proofs/pending                        → 未辨識相片清單
 *    GET    /proofs/image?key=temp-proofs/...      → 取相片 bytes
 *    POST   /proofs/recognize { proofKey, text, tags?, activity?, confidence?, model?, proposal? }
 *                                     → 寫 records/ 永久文字 + 即刻刪除相片
 *                                     proposal 只限 source=timetable（建議改動 JSON，≤120KB）
 *    GET    /records?limit=&date=                  → 文字紀錄（新至舊）
 *    DELETE /records?id=<recordId>                 → 刪除一條紀錄
 *    認證：X-Agent-Token（掃描 Agent）或 Bearer token（已登入網頁）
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

/* ────────────────────────────────────────────────────────────────────────────
 *  自訂任務（相片憑證 + AI 文字紀錄）
 * ----------------------------------------------------------------------------
 *  相片（暫存）：temp-proofs/YYYY-MM-DD/<HHmmss>-<proofId>.jpg
 *    - 上傳前前端已壓縮（Worker 只收 JPEG，最多 2 MB）
 *    - R2 lifecycle 規則「temp-proofs-expire」：15 日自動到期（後備）
 *    - 辨識成功後 Worker 即刻刪除
 *  紀錄（永久）：records/YYYY/MM/DD/<HHmmss>-<proofId>.json（純文字 JSON）
 *  認證：X-Agent-Token（掃描 Agent）或原有 Bearer token（已登入網頁）
 * ────────────────────────────────────────────────────────────────────────── */
const PROOF_PREFIX = 'temp-proofs/';
const RECORD_PREFIX = 'records/';
const MAX_PROOF_BYTES = 2 * 1024 * 1024;
const MAX_PROOF_NOTE = 200; /* 可選打字說明（header X-Proof-Note，URL-encoded） */
const MAX_PROOF_STUDY_MINUTES = 600; /* 可選學習時間（header X-Proof-Study-Minutes，1–600 分鐘） */

/* 來源：custom（自訂任務，預設）／manual-timer（Study Room 手動計時相片憑證）
   ／timetable（時間表：影相改日程）。舊有相片冇呢個 metadata，一律當 custom。 */
function parseProofSource(v) {
  const s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
  if (s === 'manual-timer' || s === 'timetable') return s;
  return 'custom';
}

/* 學習時間：只接受 1–600 整數（字串或 number 都得）；唔合格當冇填，唔會令上傳失敗 */
function parseStudyMinutes(v) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (!/^\d{1,4}$/.test(s)) return 0;
  const n = parseInt(s, 10);
  return (n >= 1 && n <= MAX_PROOF_STUDY_MINUTES) ? n : 0;
}

/* 香港時間拆件（只用日期／時間字串，唔受伺服器時區影響） */
function hkParts(ts) {
  const iso = new Date(ts + 8 * 3600000).toISOString();
  return {
    date: iso.slice(0, 10),
    time: iso.slice(11, 19),
    hm: iso.slice(11, 19).replace(/:/g, '')
  };
}

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, '0');
  return s;
}

function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function validProofKey(key) {
  if (typeof key !== 'string' || !key.startsWith(PROOF_PREFIX)) return false;
  if (key.indexOf('..') !== -1 || key.indexOf('\\') !== -1) return false;
  return /^temp-proofs\/\d{4}-\d{2}-\d{2}\/[0-9]{6}-[A-Za-z0-9]+\.jpg$/.test(key);
}

async function listAllKeys(env, prefix, includeMeta) {
  const out = [];
  let cursor;
  do {
    const opts = { prefix: prefix, limit: 1000 };
    if (includeMeta) opts.include = ['customMetadata'];
    if (cursor) opts.cursor = cursor;
    const res = await env.STUDY_DATA.list(opts);
    out.push.apply(out, res.objects || []);
    cursor = res.truncated ? res.cursor : undefined;
  } while (cursor);
  return out;
}

async function proofIdFromKey(env, key) {
  const file = key.slice(PROOF_PREFIX.length).split('/').pop() || '';
  const m = /^[0-9]{6}-([A-Za-z0-9]+)\.jpg$/.exec(file);
  if (m) return m[1];
  const head = await env.STUDY_DATA.head(key);
  return (head && head.customMetadata && head.customMetadata.proofId) || file.replace(/\.jpg$/i, '');
}

async function findRecordKeyByProofId(env, proofId) {
  const suffix = '-' + proofId + '.json';
  const objs = await listAllKeys(env, RECORD_PREFIX, false);
  const hit = objs.find(function (o) { return o.key.endsWith(suffix); });
  return hit ? hit.key : null;
}

async function handleProofUpload(request, env, cors) {
  const ct = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (ct !== 'image/jpeg') {
    return json({ error: '只接受壓縮後嘅 JPEG（Content-Type: image/jpeg）' }, 415, cors);
  }
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len && len > MAX_PROOF_BYTES) {
    return json({ error: '相片太大（上限 ' + MAX_PROOF_BYTES + ' bytes）' }, 413, cors);
  }
  let buf;
  try { buf = await request.arrayBuffer(); } catch (e) { return json({ error: '讀取失敗' }, 400, cors); }
  if (!buf || buf.byteLength === 0) return json({ error: '空白相片' }, 400, cors);
  if (buf.byteLength > MAX_PROOF_BYTES) {
    return json({ error: '相片太大（上限 ' + MAX_PROOF_BYTES + ' bytes）' }, 413, cors);
  }
  const b = new Uint8Array(buf, 0, Math.min(3, buf.byteLength));
  if (!(b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF)) {
    return json({ error: '檔案唔係有效 JPEG' }, 415, cors);
  }

  /* 可選打字說明：header X-Proof-Note 傳 URL-encoded UTF-8，最多 200 字 */
  let note = '';
  const rawNote = request.headers.get('X-Proof-Note') || '';
  if (rawNote) {
    try { note = cleanText(decodeURIComponent(rawNote), MAX_PROOF_NOTE); }
    catch (e) { note = cleanText(rawNote, MAX_PROOF_NOTE); }
  }

  /* 可選學習時間：header X-Proof-Study-Minutes 傳 1–600 分鐘整數；唔合格當冇填 */
  const studyMinutes = parseStudyMinutes(request.headers.get('X-Proof-Study-Minutes'));

  /* 可選來源：header X-Proof-Source；只接受 manual-timer，其餘當 custom */
  const source = parseProofSource(request.headers.get('X-Proof-Source'));

  const now = Date.now();
  const hk = hkParts(now);
  const proofId = 'p' + now.toString(36) + randomHex(3);
  const key = PROOF_PREFIX + hk.date + '/' + hk.hm + '-' + proofId + '.jpg';
  const meta = { proofId: proofId, uploadedAt: new Date(now).toISOString(), date: hk.date };
  if (note) meta.note = note;
  if (studyMinutes) meta.studyMinutes = String(studyMinutes);
  if (source !== 'custom') meta.source = source;
  await env.STUDY_DATA.put(key, buf, {
    httpMetadata: { contentType: 'image/jpeg', cacheControl: 'no-store' },
    customMetadata: meta
  });
  return json({
    ok: true, id: proofId, key: key, date: hk.date, at: new Date(now).toISOString(), size: buf.byteLength,
    note: note || null, studyMinutes: studyMinutes || null, source: source
  }, 201, cors);
}

async function handleProofPending(env, cors, url) {
  const limit = Math.max(1, Math.min(500, parseInt(url.searchParams.get('limit') || '200', 10) || 200));
  const objs = await listAllKeys(env, PROOF_PREFIX, true);
  const items = objs.slice(0, limit).map(function (o) {
    const meta = o.customMetadata || {};
    const file = o.key.slice(PROOF_PREFIX.length).split('/').pop() || '';
    const m = /^[0-9]{6}-([A-Za-z0-9]+)\.jpg$/.exec(file);
    return {
      id: meta.proofId || (m ? m[1] : file.replace(/\.jpg$/i, '')),
      key: o.key,
      size: o.size,
      uploaded: o.uploaded ? o.uploaded.toISOString() : null,
      uploadedAt: meta.uploadedAt || null,
      date: meta.date || null,
      note: meta.note || '',
      studyMinutes: parseStudyMinutes(meta.studyMinutes) || 0,
      source: parseProofSource(meta.source)
    };
  });
  return json({ ok: true, count: items.length, total: objs.length, items: items }, 200, cors);
}

async function handleProofImage(request, env, cors, url) {
  const key = url.searchParams.get('key') || '';
  if (!validProofKey(key)) return json({ error: 'Invalid key' }, 400, cors);
  const head = await env.STUDY_DATA.head(key);
  if (!head) return json({ error: 'Not found' }, 404, cors);
  const headers = Object.assign({}, cors, {
    'Content-Type': (head.httpMetadata && head.httpMetadata.contentType) || 'image/jpeg',
    'Content-Length': String(head.size),
    'Cache-Control': 'no-store'
  });
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers: headers });
  const obj = await env.STUDY_DATA.get(key);
  if (!obj || !obj.body) return json({ error: 'Not found' }, 404, cors);
  return new Response(obj.body, { status: 200, headers: headers });
}

async function handleProofRecognize(request, env, cors) {
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Bad request' }, 400, cors); }
  if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400, cors);

  const proofKey = typeof body.proofKey === 'string' ? body.proofKey.trim() : '';
  if (!validProofKey(proofKey)) return json({ error: 'proofKey 無效' }, 400, cors);

  const text = cleanText(body.text, 4000);
  if (!text) return json({ error: 'text 必填（AI 辨識出嘅文字紀錄）' }, 400, cors);

  const tags = [];
  if (Array.isArray(body.tags)) {
    for (let i = 0; i < body.tags.length && tags.length < 10; i++) {
      const t = cleanText(body.tags[i], 24);
      if (t && tags.indexOf(t) === -1) tags.push(t);
    }
  }
  const activity = cleanText(body.activity, 40) || null;
  let confidence = null;
  if (typeof body.confidence === 'number' && Number.isFinite(body.confidence)) {
    confidence = Math.max(0, Math.min(1, body.confidence));
  }
  const model = cleanText(body.model, 60) || null;

  const proofId = await proofIdFromKey(env, proofKey);
  const head = await env.STUDY_DATA.head(proofKey);

  /* 重試冪等：相片已處理過（已被刪）但紀錄存在 → 直接回傳舊紀錄 */
  if (!head) {
    const oldKey = await findRecordKeyByProofId(env, proofId);
    if (oldKey) {
      const oldObj = await env.STUDY_DATA.get(oldKey);
      let oldRec = null;
      try { oldRec = oldObj ? JSON.parse(await oldObj.text()) : null; } catch (e) { oldRec = null; }
      if (oldRec) return json({ ok: true, duplicate: true, record: oldRec, imageDeleted: true }, 200, cors);
    }
    return json({ error: '搵唔到相片（可能已辨識或已到期）' }, 404, cors);
  }

  const now = Date.now();
  const hk = hkParts(now);
  const recKey = RECORD_PREFIX + hk.date.replace(/-/g, '/') + '/' + hk.hm + '-' + proofId + '.json';
  const meta = head.customMetadata || {};
  const source = parseProofSource(meta.source);
  /* 時間表建議改動：只限 source=timetable；object JSON，最多 120KB，太大／壞咗當冇 */
  let proposal = null;
  if (source === 'timetable' && body.proposal && typeof body.proposal === 'object' && !Array.isArray(body.proposal)) {
    let raw = '';
    try { raw = JSON.stringify(body.proposal); } catch (e) { raw = ''; }
    if (raw && raw.length <= 120000) {
      try { proposal = JSON.parse(raw); } catch (e) { proposal = null; }
    }
  }
  const record = {
    id: proofId,
    at: new Date(now).toISOString(),
    date: hk.date,
    time: hk.time,
    text: text,
    tags: tags,
    activity: activity,
    confidence: confidence,
    model: model,
    source: source,
    userNote: cleanText(meta.note, MAX_PROOF_NOTE) || null,
    studyMinutes: parseStudyMinutes(meta.studyMinutes) || null,
    proofKey: proofKey,
    proof: {
      size: head.size,
      uploadedAt: meta.uploadedAt || (head.uploaded ? head.uploaded.toISOString() : null),
      date: meta.date || null
    },
    imageDeletedAt: null
  };
  if (proposal) record.proposal = proposal;

  await env.STUDY_DATA.put(recKey, JSON.stringify(record), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' }
  });

  await env.STUDY_DATA.delete(proofKey);
  const stillThere = await env.STUDY_DATA.head(proofKey);
  const gone = !stillThere;
  if (gone) {
    record.imageDeletedAt = new Date(now).toISOString();
    try {
      await env.STUDY_DATA.put(recKey, JSON.stringify(record), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' }
      });
    } catch (e) { /* 紀錄已寫入，只係少咗刪除時間，唔影響 */ }
  }

  return json({ ok: true, record: record, imageDeleted: gone }, 201, cors);
}

async function handleRecordsList(env, cors, url) {
  const limit = Math.max(1, Math.min(500, parseInt(url.searchParams.get('limit') || '100', 10) || 100));
  const date = url.searchParams.get('date') || '';
  let prefix = RECORD_PREFIX;
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'date 格式要 YYYY-MM-DD' }, 400, cors);
    prefix = RECORD_PREFIX + date.replace(/-/g, '/') + '/';
  }
  const objs = await listAllKeys(env, prefix, false);
  const picked = objs.slice(-limit).reverse();
  const records = [];
  for (let i = 0; i < picked.length; i++) {
    const obj = await env.STUDY_DATA.get(picked[i].key);
    if (!obj) continue;
    try {
      const rec = JSON.parse(await obj.text());
      if (rec && typeof rec === 'object') {
        rec.key = picked[i].key;
        records.push(rec);
      }
    } catch (e) { /* 跳過壞檔 */ }
  }
  records.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
  return json({ ok: true, count: records.length, records: records }, 200, cors);
}

async function handleRecordDelete(env, cors, url) {
  const id = (url.searchParams.get('id') || '').trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) return json({ error: 'id 無效' }, 400, cors);
  const key = await findRecordKeyByProofId(env, id);
  if (!key) return json({ error: '搵唔到紀錄' }, 404, cors);
  await env.STUDY_DATA.delete(key);
  return json({ ok: true, id: id, deleted: true }, 200, cors);
}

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
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token, X-Proof-Note, X-Proof-Study-Minutes, X-Proof-Source',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    /* 有 Origin（瀏覽器）先檢查白名單；冇 Origin（伺服器對伺服器，例如掃描 Agent）
       可以過，但下面所有端點仍然要 token／密碼 */
    if (origin && allowOrigin === '' && allowed.length > 0) {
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

    /* 以下要認證：原有 StudySync Bearer token（已登入網頁），
       或者自訂任務 Agent token（header X-Agent-Token，只俾掃描程式用）*/
    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const secret = env.TOKEN_SECRET || env.STUDY_PASSWORD;
    const userOk = await verifyToken(secret, token);
    const agentHeader = request.headers.get('X-Agent-Token') || '';
    const agentOk = !!(env.AGENT_TOKEN && agentHeader && safeEqual(agentHeader, env.AGENT_TOKEN));

    /* ── 自訂任務（相片憑證 + 文字紀錄）端點：Agent token 或登入 token 都得 ── */
    const PROOF_PATHS = ['/proofs/upload', '/proofs/pending', '/proofs/image', '/proofs/recognize', '/records'];
    if (PROOF_PATHS.indexOf(url.pathname) !== -1) {
      if (!userOk && !agentOk) return json({ error: '未授權或登入已過期' }, 401, cors);
      if (url.pathname === '/proofs/upload' && request.method === 'POST') return handleProofUpload(request, env, cors);
      if (url.pathname === '/proofs/pending' && request.method === 'GET') return handleProofPending(env, cors, url);
      if (url.pathname === '/proofs/image' && (request.method === 'GET' || request.method === 'HEAD')) return handleProofImage(request, env, cors, url);
      if (url.pathname === '/proofs/recognize' && request.method === 'POST') return handleProofRecognize(request, env, cors);
      if (url.pathname === '/records' && request.method === 'GET') return handleRecordsList(env, cors, url);
      if (url.pathname === '/records' && request.method === 'DELETE') return handleRecordDelete(env, cors, url);
      return json({ error: 'Method not allowed' }, 405, cors);
    }

    /* 以下原有端點只接受登入 token（Agent token 唔可以讀寫同步資料）*/
    if (!userOk) {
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

    /* 通用 /store：只允許白名單 key（比英文專區存進度、任務 store、時間表）*/
    const ALLOWED_KEYS = ['english/progress.json', 'study/tasks.json', 'study/timetable.json'];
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
        const maxLen = key === 'study/tasks.json' ? 5000000 : (key === 'study/timetable.json' ? 2000000 : 1000000);
        if (text.length > maxLen) return json({ error: 'Too large' }, 413, cors);
        await env.STUDY_DATA.put(key, text, { httpMetadata: { contentType: 'application/json' } });
        return json({ ok: true }, 200, cors);
      }
    }

    return json({ error: 'Not found' }, 404, cors);
  }
};

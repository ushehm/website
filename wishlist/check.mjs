#!/usr/bin/env node
/* ============================================================================
 *  wishlist/check.mjs — 部署後線上自檢（唔使 wrangler、唔使密碼）
 * ----------------------------------------------------------------------------
 *  用法：
 *    node check.mjs                          # 全部設定好之後（預期全過）
 *    node check.mjs --pending-secrets        # 未設定 WISHLIST_PASSWORD 時用
 *    node check.mjs https://wishlist.<你的子網域>.workers.dev https://website.ciall0.workers.dev
 *
 *  檢查：
 *    1. /wishlist/health → 200 ok:true、configured 全 true、store 可讀、冇洩漏機密欄位
 *       （--pending-secrets：接受 503，只准 missing === ['WISHLIST_PASSWORD']）
 *    2. GET /wishlist/public 帶網站 Origin → 200 + CORS；陌生 Origin → 403
 *    3. OPTIONS /wishlist/public 預檢 → 204 + CORS；陌生 Origin → 403
 *    4. public 只回公開欄位（冇 note／actualPrice／purchasedAt）、summary 數字一致
 *    5. 所有受保護 API 冇認證 → 401；假 Bearer token → 401
 *    6. GET /wishlist/admin 冇登入 → 401 + 登入表單 + CSP
 *    7. 登入頁 200；錯密碼 JSON 登入 → 401（只試一次，唔會觸發節流）
 *    8. 首頁有願望清單區塊（#sec-buywish、wishlist.js、wishlist.css）；
 *       Worker 源碼唔會經靜態網站公開
 *    9. GET / → 302 /wishlist/admin
 *
 *  全程唯讀，唔會新增／修改／刪除任何資料。
 *  全部通過印 LIVE_CHECK_OK；任何一項失敗 exit 1。
 * ========================================================================== */
const args = process.argv.slice(2);
const PENDING = args.includes('--pending-secrets');
const positional = args.filter((a) => !a.startsWith('--'));
const API = (positional[0] || 'https://wishlist.ciall0.workers.dev').replace(/\/+$/, '');
const SITE = (positional[1] || 'https://website.ciall0.workers.dev').replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

let pass = 0;
const fails = [];
function t(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail !== undefined ? '  →  ' + JSON.stringify(detail).slice(0, 500) : '')); }
}
async function req(url, opts) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, Object.assign({ signal: ctrl.signal, redirect: 'manual' }, opts || {}));
  } finally { clearTimeout(timer); }
}
async function asJson(res) {
  const txt = await res.text();
  try { return JSON.parse(txt); } catch (e) { return null; }
}
const PUBLIC_KEYS = ['addedText', 'category', 'coolingDaysLeft', 'coolingText', 'createdAt', 'daysSinceAdded', 'id', 'imageUrl', 'isCooling', 'name', 'price', 'priceText', 'priority', 'status', 'statusTone', 'url'];

async function main() {
  /* 1. health */
  let res = await req(API + '/wishlist/health');
  let h = await asJson(res);
  t('health: 回應 JSON + service=wishlist', !!h && h.service === 'wishlist' && typeof h.version === 'string', h);
  if (PENDING) {
    t('health（--pending-secrets）：503，僅缺 WISHLIST_PASSWORD',
      res.status === 503 && h && h.ok === false && Array.isArray(h.missing) && h.missing.length === 1 && h.missing[0] === 'WISHLIST_PASSWORD' && h.configured.r2 === true && h.configured.sessionSecret === true,
      { status: res.status, missing: h && h.missing, configured: h && h.configured });
  } else {
    t('health: 200 ok:true、configured 全 true、missing 空',
      res.status === 200 && h && h.ok === true && h.configured && h.configured.r2 && h.configured.password && h.configured.sessionSecret && Array.isArray(h.missing) && h.missing.length === 0,
      { status: res.status, ok: h && h.ok, missing: h && h.missing, configured: h && h.configured });
  }
  t('health: store 可讀（wishlist.json 存在或未有，皆可讀）', !!h && h.store && h.store.readable === true && (h.store.count === null || typeof h.store.count === 'number'), h && h.store);
  const hText = JSON.stringify(h || {});
  t('health: 冇洩漏任何 secret 值（只回布林 configured／missing 名稱）', !/password"\s*:\s*"/i.test(hText) && !/sessionSecret"\s*:\s*"/i.test(hText) && !hText.includes('WISHLIST_PASSWORD='), null);

  /* 2. public + CORS */
  res = await req(API + '/wishlist/public', { headers: { Origin: SITE } });
  let pub = await asJson(res);
  t('public: 帶網站 Origin → 200 + CORS 回傳網站 Origin + credentials', res.status === 200 && res.headers.get('access-control-allow-origin') === SITE && res.headers.get('access-control-allow-credentials') === 'true' && res.headers.get('vary') === 'Origin', { status: res.status, acao: res.headers.get('access-control-allow-origin') });
  t('public: summary 結構完整（未購總額／必要／冷靜期／總數）', !!pub && pub.ok === true && pub.summary && typeof pub.summary.unpurchasedTotalText === 'string' && typeof pub.summary.necessaryTotalText === 'string' && typeof pub.summary.coolingCount === 'number' && typeof pub.summary.totalItems === 'number' && Array.isArray(pub.items) && pub.count === pub.items.length, pub && pub.summary);
  if (pub && pub.items && pub.items.length) {
    const item = pub.items[0];
    const keys = Object.keys(item).sort().join(',');
    t('public: 項目只回公開欄位欄位白名單（冇 note／actualPrice／purchasedAt）', keys === PUBLIC_KEYS.join(','), keys);
    /* 抽樣核對後端計算：unpurchased 總額／必要總額／冷靜數 同 items 一致 */
    let un = 0, ne = 0, cool = 0;
    pub.items.forEach((it) => {
      if (['想買', '觀望中', '等特價'].indexOf(it.status) !== -1) { un += Math.round(it.price * 100); if (it.priority === '必要') ne += Math.round(it.price * 100); if (it.isCooling) cool++; }
    });
    t('public: summary 同 items 抽樣核對一致（未購／必要／冷靜中）', Math.round(un) === Math.round(pub.summary.unpurchasedTotal * 100) && Math.round(ne) === Math.round(pub.summary.necessaryTotal * 100) && cool === pub.summary.coolingCount, { un: un / 100, ne: ne / 100, cool, summary: pub.summary });
  } else {
    t('public: 目前清單係空（total 0、summary 全 0）', !!pub && pub.total === 0 && pub.summary && pub.summary.totalItems === 0 && pub.summary.unpurchasedTotal === 0, pub && pub.summary);
  }

  res = await req(API + '/wishlist/public', { headers: { Origin: 'https://evil.example' } });
  t('public: 陌生 Origin → 403', res.status === 403);
  res = await req(API + '/wishlist/public', { method: 'OPTIONS', headers: { Origin: SITE } });
  t('OPTIONS: 204 + CORS 方法／headers', res.status === 204 && (res.headers.get('access-control-allow-methods') || '').includes('PATCH') && (res.headers.get('access-control-allow-headers') || '').includes('X-CSRF-Token'));
  res = await req(API + '/wishlist/public', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  t('OPTIONS: 陌生 Origin → 403', res.status === 403);

  /* 3. 未授權保護 */
  const protectedChecks = [
    ['GET', '/wishlist', null],
    ['POST', '/wishlist/items', { name: 'x', price: 1, category: '其他', priority: '想要' }],
    ['PATCH', '/wishlist/items/nonexistent', { name: 'x' }],
    ['DELETE', '/wishlist/items/nonexistent', null],
    ['POST', '/wishlist/quick-add', { text: 'x | 1' }],
    ['GET', '/wishlist/export', null],
    ['POST', '/wishlist/import', { items: [] }],
    ['GET', '/wishlist/auth/session', null]
  ];
  for (const [method, path, body] of protectedChecks) {
    const opts = { method, headers: {} };
    if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    res = await req(API + path, opts);
    t('401 未授權：' + method + ' ' + path, res.status === 401, { status: res.status });
  }
  res = await req(API + '/wishlist', { headers: { Authorization: 'Bearer fake.token.value' } });
  t('401 假 Bearer token：GET /wishlist', res.status === 401);

  /* 4. 管理頁未登入 */
  res = await req(API + '/wishlist/admin', { headers: { Accept: 'text/html' } });
  let html = await res.text();
  t('admin 未登入：401 + 登入表單 + CSP + 冇 cache', res.status === 401 && html.includes('name="password"') && html.includes('/wishlist/admin/login') && (res.headers.get('content-security-policy') || '').includes("default-src 'none'") && (res.headers.get('cache-control') || '').includes('no-store'), { status: res.status });

  /* 5. 登入頁 + 錯密碼一次 */
  res = await req(API + '/wishlist/admin/login');
  html = await res.text();
  t('登入頁：200、有密碼欄、Referrer-Policy=same-origin', res.status === 200 && html.includes('type="password"') && (res.headers.get('referrer-policy') || '') === 'same-origin', { status: res.status, rp: res.headers.get('referrer-policy') });
  res = await req(API + '/wishlist/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: '__wrong_once_' + Date.now() }) });
  if (PENDING) t('JSON 登入：未設 WISHLIST_PASSWORD → 503（唔計錯密碼）', res.status === 503, { status: res.status });
  else t('JSON 登入：錯密碼 → 401（只試一次，唔會觸發 5 次節流）', res.status === 401, { status: res.status });

  /* 6. root 導向 */
  res = await req(API + '/');
  t('GET / → 302 /wishlist/admin', res.status === 302 && res.headers.get('location') === '/wishlist/admin', { status: res.status, loc: res.headers.get('location') });

  /* 7. 靜態網站整合 + Worker 源碼唔對外 */
  res = await req(SITE + '/');
  const indexHtml = await res.text();
  t('首頁：有 #sec-buywish 骨架、wishlist.js、wishlist.css', res.status === 200 && indexHtml.includes('id="sec-buywish"') && indexHtml.includes('src="wishlist.js"') && indexHtml.includes('href="wishlist.css"'), { status: res.status });
  t('首頁：購買願望清單區塊喺留言板之後、隨機漫畫之前', indexHtml.indexOf('id="sec-guestbook"') !== -1 && indexHtml.indexOf('id="sec-buywish"') > indexHtml.indexOf('id="sec-guestbook"') && indexHtml.indexOf('id="sec-buywish"') < indexHtml.indexOf('id="sec-comic"'));
  res = await req(SITE + '/wishlist.js');
  const wlJs = await res.text();
  t('靜態 wishlist.js：200 且指向 wishlist Worker /wishlist/public', res.status === 200 && wlJs.includes('/wishlist/public') && wlJs.includes('wishlist.ciall0.workers.dev'), { status: res.status });
  res = await req(SITE + '/wishlist/worker.js');
  const leaked = await res.text();
  t('Worker 源碼冇經靜態網站公開（/wishlist/worker.js 唔會回源碼）', !leaked.includes('WISHLIST_SESSION_SECRET') && !leaked.includes('STORE_KEY') && !leaked.includes('wishlist.backup.json'), { status: res.status, type: res.headers.get('content-type') });

  console.log('\n' + '─'.repeat(50));
  console.log('通過 ' + pass + ' 項，失敗 ' + fails.length + ' 項');
  if (fails.length) {
    console.log('失敗清單：\n - ' + fails.join('\n - '));
    process.exit(1);
  }
  if (PENDING) console.log('LIVE_CHECK_OK ' + pass + '/' + pass + '（--pending-secrets：請設定 WISHLIST_PASSWORD 後再跑一次完整檢查）');
  else console.log('LIVE_CHECK_OK ' + pass + '/' + pass);
}

main().catch((e) => { console.error('CHECK CRASH:', e); process.exit(1); });

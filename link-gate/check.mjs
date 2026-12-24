#!/usr/bin/env node
/* ============================================================================
 *  link-gate/check.mjs — 部署後線上自檢（唔使 wrangler、唔使任何金鑰）
 * ----------------------------------------------------------------------------
 *  用法：
 *    node check.mjs
 *    node check.mjs https://link-gate.<你的子網域>.workers.dev https://website.ciall0.workers.dev
 *
 *  檢查：
 *    1. /api/health → 200 ok:true、checks 全 true、冇任何機密欄位
 *    2. /api/health 帶網站 Origin → 200 + CORS；陌生 Origin → 403
 *    3. /api/quiz 帶網站 Origin → 200 + CORS、只回 id/q/type/options
 *    4. OPTIONS /api/apply 預檢 → 204 + CORS
 *    5. POST /api/apply 陌生 Origin → 403（唔會通知 Telegram）
 *    6. 假 requestId → expired；假 token → 400/410 冇 Location
 *    7. 首頁 → 200、有靜態 title／og:title／canonical（v13 骨架）
 *
 *  全程唔會提交申請、唔會通知 Telegram、唔會改任何資料。
 *  全部通過印 SELF_CHECK_OK；任何一項失敗 exit 1。
 * ========================================================================== */
const API = (process.argv[2] || 'https://link-gate.ciall0.workers.dev').replace(/\/+$/, '');
const SITE = (process.argv[3] || 'https://website.ciall0.workers.dev').replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

let pass = 0;
const fails = [];
function t(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail !== undefined ? '  →  ' + JSON.stringify(detail) : '')); }
}
async function req(url, opts) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, Object.assign({ signal: ctrl.signal }, opts || {}));
  } finally {
    clearTimeout(timer);
  }
}
async function asJson(res) {
  try { return await res.json(); } catch (e) { return null; }
}

(async () => {
  console.log('API : ' + API);
  console.log('SITE: ' + SITE);

  /* 1. /api/health（無 Origin，等於 curl） */
  {
    const res = await req(API + '/api/health');
    const b = await asJson(res);
    const raw = JSON.stringify(b);
    const allowed = ['ok', 'service', 'version', 'time', 'checks', 'missing', 'quiz', 'origins', 'limits'];
    t('/api/health → 200、ok:true、全部 checks:true、missing 空',
      res.status === 200 && b && b.ok === true && b.service === 'link-gate' &&
      b.checks && ['kv', 'target', 'signing', 'telegram', 'quiz', 'origins'].every((k) => b.checks[k] === true) &&
      Array.isArray(b.missing) && b.missing.length === 0,
      b ? { status: res.status, ok: b.ok, checks: b.checks, missing: b.missing } : res.status);
    t('/api/health 只有白名單欄位、冇任何 URL／機密欄位',
      !!b && Object.keys(b).every((k) => allowed.includes(k)) && !/https?:\/\//i.test(raw) &&
      !/PIXIV_URL|SIGN_SECRET|TG_BOT_TOKEN|TG_CHAT_ID|QUIZ_CONFIG/.test(raw), b && Object.keys(b));
    t('/api/health quiz 數量正常（≥1 題）＋ origins ≥ 1＋ no-store',
      !!b && b.quiz && Number.isInteger(b.quiz.questions) && b.quiz.questions >= 1 && b.origins >= 1 &&
      res.headers.get('Cache-Control') === 'no-store', b && { quiz: b.quiz, origins: b.origins });

    const resO = await req(API + '/api/health', { headers: { Origin: SITE } });
    t('/api/health（網站 Origin）→ 200 + ACAO=網站 + Vary: Origin',
      resO.status === 200 && resO.headers.get('Access-Control-Allow-Origin') === SITE &&
      (resO.headers.get('Vary') || '').includes('Origin'), resO.status);
    const resBad = await req(API + '/api/health', { headers: { Origin: 'https://evil.example' } });
    t('/api/health（陌生 Origin）→ 403、冇 ACAO',
      resBad.status === 403 && !resBad.headers.get('Access-Control-Allow-Origin'), resBad.status);
  }

  /* 2. /api/quiz 只回題目／選項 */
  {
    const res = await req(API + '/api/quiz', { headers: { Origin: SITE } });
    const b = await asJson(res);
    const raw = JSON.stringify(b);
    const qs = (b && Array.isArray(b.questions)) ? b.questions : [];
    const keysOk = qs.length > 0 && qs.every((q) => q && typeof q.id === 'string' && typeof q.q === 'string' &&
      ['text', 'choice'].includes(q.type) && Object.keys(q).every((k) => ['id', 'q', 'type', 'options'].includes(k)) &&
      (q.type !== 'choice' || (Array.isArray(q.options) && q.options.length >= 2)));
    t('/api/quiz（網站 Origin）→ 200 + ACAO=網站', res.status === 200 && res.headers.get('Access-Control-Allow-Origin') === SITE, res.status);
    t('/api/quiz 只回 id/q/type/options（有 ' + qs.length + ' 題），冇 accept／answer／veto',
      keysOk && !/"(accept|answer|veto)"/.test(raw), raw.slice(0, 200));
  }

  /* 3. CORS 預檢 + 陌生 Origin 阻擋 */
  {
    const pre = await req(API + '/api/apply', {
      method: 'OPTIONS',
      headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' }
    });
    const acao = pre.headers.get('Access-Control-Allow-Origin');
    const methods = pre.headers.get('Access-Control-Allow-Methods') || '';
    const headers = pre.headers.get('Access-Control-Allow-Headers') || '';
    t('OPTIONS /api/apply 預檢 → 204 + ACAO=網站 + 允許 POST + Content-Type',
      pre.status === 204 && acao === SITE && methods.includes('POST') && headers.includes('Content-Type'),
      { status: pre.status, acao: acao, methods: methods, headers: headers });
    const bad = await req(API + '/api/apply', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{}'
    });
    t('POST /api/apply（陌生 Origin）→ 403、冇 ACAO（唔會通知 Telegram）',
      bad.status === 403 && !bad.headers.get('Access-Control-Allow-Origin'), bad.status);
  }

  /* 4. 未授權／假資料唔會洩露任何嘢 */
  {
    const st = await req(API + '/api/status?id=00000000-0000-4000-8000-000000000000', { headers: { Origin: SITE } });
    const sb = await asJson(st);
    t('/api/status（假 requestId）→ 200 {status:"expired"}、冇 token 欄位',
      st.status === 200 && sb && sb.status === 'expired' && !('token' in sb), sb);
    const gm = await req(API + '/api/go?token=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', { redirect: 'manual' });
    const gt = await gm.text();
    t('/api/go（假 token）→ 400/410、冇 Location、唔會 302',
      (gm.status === 400 || gm.status === 410) && !gm.headers.get('Location') && gt.length < 4000,
      { status: gm.status, location: gm.headers.get('Location') });
  }

  /* 5. 首頁靜態 meta（v13） */
  {
    const res = await req(SITE + '/');
    const html = await res.text();
    t('首頁可連線 → 200', res.status === 200, res.status);
    t('首頁有靜態 title（唔係「載入中」）/ og:title / canonical / summary_large_image',
      !html.includes('<title>載入中') &&
      /<title>[^<]*ciallo[^<]*<\/title>/.test(html) &&
      /property="og:title"/.test(html) &&
      /rel="canonical"/.test(html) &&
      /content="summary_large_image"/.test(html),
      { titleLoading: html.includes('<title>載入中'), bytes: html.length });
  }

  console.log('\n===== check: ' + pass + ' / ' + (pass + fails.length) + ' 通過 =====');
  if (fails.length) {
    console.log('FAILED: ' + fails.join(' | '));
    process.exitCode = 1;
  } else {
    console.log('SELF_CHECK_OK');
  }
})().catch((e) => {
  console.error('CHECK ERROR:', e && e.message ? e.message : e);
  process.exitCode = 1;
});

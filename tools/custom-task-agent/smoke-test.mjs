/* ============================================================================
 * smoke-test.mjs — 自訂任務（相片憑證）API 端到端測試
 * ----------------------------------------------------------------------------
 * 用 api/.dev.vars 嘅 AGENT_TOKEN 打生產 Worker：
 *   上傳 JPEG → pending 見到 → 取相片 bytes → 交 AI 文字紀錄 → 相片即刻刪除
 *   → GET /records 見到 → 重試冪等 → DELETE 清走測試紀錄
 *
 * 用法： node tools/custom-task-agent/smoke-test.mjs
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

function readDevVars(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const vars = Object.assign({}, readDevVars(path.join(ROOT, 'api', '.dev.vars')), readDevVars(path.join(HERE, '.env')));
const API = (process.env.SYNC_API_BASE || vars.SYNC_API_BASE || 'https://study-room-sync.ciall0.workers.dev').replace(/\/$/, '');
const AGENT_TOKEN = process.env.AGENT_TOKEN || vars.AGENT_TOKEN || '';
if (!AGENT_TOKEN) {
  console.error('缺少 AGENT_TOKEN（請睇 api/.dev.vars）');
  process.exit(2);
}

/* 241 bytes 真實 JPEG（64×48 藍色），ffmpeg 產生 */
const TEST_JPEG_B64 = '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYzLjI0LjEwMAD/2wBDAAgQEBMQExYWFhYWFhoYGhsbGxoaGhobGxsdHR0iIiIdHR0bGx0dICAiIiUmJSMjIiMmJigoKDAwLi44ODpFRVP/xABMAAEBAAAAAAAAAAAAAAAAAAAABQEBAQAAAAAAAAAAAAAAAAAAAAYQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAwAEADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCWAtEOAAAAAAAAAAAAAAAAAAAAAA//2Q==';
const JPEG = Buffer.from(TEST_JPEG_B64, 'base64');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { failed++; console.log('  FAIL  ' + name + (detail ? '  → ' + detail : '')); }
}

async function call(method, p, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (opts.auth !== false) headers['X-Agent-Token'] = AGENT_TOKEN;
  const res = await fetch(API + p, { method, headers, body: opts.body });
  const ct = res.headers.get('Content-Type') || '';
  let data = null;
  let buf = null;
  if (opts.raw) buf = Buffer.from(await res.arrayBuffer());
  else if (ct.includes('json')) { try { data = await res.json(); } catch (e) { data = null; } }
  return { status: res.status, data, buf, headers: res.headers };
}

(async () => {
  console.log('API:', API);
  let proofKey = null;
  let proofId = null;
  let recordId = null;

  try {
    /* 0. 未認證 → 401 */
    let r = await call('GET', '/records', { auth: false });
    check('未帶 token 被拒 401', r.status === 401, 'status=' + r.status);

    /* 1. 錯 Content-Type → 415 */
    r = await call('POST', '/proofs/upload', { headers: { 'Content-Type': 'text/plain' }, body: 'hi' });
    check('非 JPEG 被拒 415', r.status === 415, 'status=' + r.status);

    /* 2. 上傳真 JPEG */
    r = await call('POST', '/proofs/upload', { headers: { 'Content-Type': 'image/jpeg' }, body: JPEG });
    check('上傳 JPEG 201', r.status === 201 && r.data && r.data.ok, 'status=' + r.status + ' ' + JSON.stringify(r.data));
    if (!r.data || !r.data.ok) throw new Error('上傳失敗，中止');
    proofKey = r.data.key; proofId = r.data.id;
    console.log('         key=' + proofKey + ' size=' + r.data.size);
    check('key 喺 temp-proofs/ 前綴', proofKey.startsWith('temp-proofs/'));

    /* 3. pending 見到 */
    r = await call('GET', '/proofs/pending');
    const pend = (r.data && r.data.items) || [];
    check('pending 列出新相片', r.status === 200 && pend.some(x => x.key === proofKey), 'count=' + pend.length);

    /* 4. 取相片 bytes */
    r = await call('GET', '/proofs/image?key=' + encodeURIComponent(proofKey), { raw: true });
    check('取回相片 bytes 一致', r.status === 200 && r.buf && r.buf.equals(JPEG), 'status=' + r.status + ' len=' + (r.buf && r.buf.length));
    check('相片 Content-Type image/jpeg', (r.headers.get('Content-Type') || '').startsWith('image/jpeg'));

    /* 5. 提交辨識文字（模擬 AI 輸出） */
    const text = '【系統測試】用藍色背景做咗一次 64×48 嘅圖像測試，確保上傳、辨識同紀錄流程正常。';
    r = await call('POST', '/proofs/recognize', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proofKey, text, tags: ['測試', '系統'], activity: 'test', confidence: 0.5, model: 'smoke-test' })
    });
    check('提交紀錄 201', r.status === 201 && r.data && r.data.ok, 'status=' + r.status + ' ' + JSON.stringify(r.data));
    if (!r.data || !r.data.ok) throw new Error('提交紀錄失敗');
    recordId = r.data.record.id;
    check('record.id = proofId', recordId === proofId);
    check('record 已保存文字', r.data.record.text === text);
    check('相片即時刪除 imageDeleted=true', r.data.imageDeleted === true && !!r.data.record.imageDeletedAt);

    /* 6. 相片已唔存在 */
    r = await call('GET', '/proofs/image?key=' + encodeURIComponent(proofKey), { raw: true });
    check('舊相片 key 404', r.status === 404, 'status=' + r.status);
    r = await call('GET', '/proofs/pending');
    const pend2 = (r.data && r.data.items) || [];
    check('pending 冇咗已處理相片', !pend2.some(x => x.key === proofKey));

    /* 7. 紀錄可讀 */
    r = await call('GET', '/records?limit=5');
    const recs = (r.data && r.data.records) || [];
    check('GET /records 見到新紀錄', r.status === 200 && recs.some(x => x.id === recordId && x.text === text));
    check('紀錄 key 喺 records/ 永久夾', recs.some(x => x.id === recordId && typeof x.key === 'string' && x.key.startsWith('records/')));

    /* 8. 重試同一 proofKey → 200 duplicate */
    r = await call('POST', '/proofs/recognize', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proofKey, text })
    });
    check('重試冪等 duplicate=true', r.status === 200 && r.data && r.data.duplicate === true, 'status=' + r.status);

    /* 9. 清走測試紀錄 */
    r = await call('DELETE', '/records?id=' + encodeURIComponent(recordId));
    check('DELETE /records 成功', r.status === 200 && r.data && r.data.ok, 'status=' + r.status);
    r = await call('GET', '/records?limit=20');
    const recs2 = (r.data && r.data.records) || [];
    check('測試紀錄已唔存在', !recs2.some(x => x.id === recordId));

    /* 10. 原有同步端點唔受影響：agent token 唔可以讀 /data */
    r = await call('GET', '/data');
    check('Agent token 唔可以讀同步 /data（401）', r.status === 401, 'status=' + r.status);
  } catch (e) {
    failed++;
    console.error('  ERROR ' + e.message);
  }

  console.log(failed ? `\n✗ ${failed} 項失敗` : '\n✓ 全部測試通過');
  process.exit(failed ? 1 : 0);
})();

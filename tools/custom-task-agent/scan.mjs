/* ============================================================================
 * scan.mjs — 自訂任務「相片憑證」掃描器（WorkBuddy 定時任務用）
 * ----------------------------------------------------------------------------
 * 流程（每張未辨識相片）：
 *   1. GET  /proofs/pending              攞 temp-proofs/ 清單
 *   2. GET  /proofs/image?key=...        攞壓縮 JPEG bytes
 *   3. POST <VISION_API_BASE>/chat/completions（OpenAI 兼容，支援看圖，例如 Hy4）
 *   4. POST /proofs/recognize            寫 records/ 永久文字 + Worker 即刻刪除相片
 *
 * 設定（優先次序：環境變數 > tools/custom-task-agent/.env > api/.dev.vars）：
 *   SYNC_API_BASE   預設 https://study-room-sync.ciall0.workers.dev
 *   AGENT_TOKEN     自動由 api/.dev.vars 讀
 *   VISION_API_KEY  騰訊雲 TokenHub（Hy4）或任何 OpenAI 兼容看圖模型 API key
 *   VISION_API_BASE 預設 https://api.hunyuan.cloud.tencent.com/v1
 *   VISION_MODEL    預設 hy4
 *   SCAN_LIMIT      每次最多處理幾張（預設 5，控制積分／成本）
 *   VISION_TIMEOUT_MS 預設 60000
 *
 * 用法：
 *   node tools/custom-task-agent/scan.mjs
 *   node tools/custom-task-agent/scan.mjs --limit 3
 *   node tools/custom-task-agent/scan.mjs --dry-run   # 只辨識，唔寫紀錄唔刪相
 *   node tools/custom-task-agent/scan.mjs --mock      # 唔叫 AI，用假文字測試 pipeline
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const CFG = Object.assign(
  {},
  parseEnvFile(path.join(ROOT, 'api', '.dev.vars')),
  parseEnvFile(path.join(HERE, '.env')),
  process.env
);
const API = (CFG.SYNC_API_BASE || 'https://study-room-sync.ciall0.workers.dev').replace(/\/$/, '');
const AGENT_TOKEN = CFG.AGENT_TOKEN || '';
const VISION_BASE = (CFG.VISION_API_BASE || 'https://api.hunyuan.cloud.tencent.com/v1').replace(/\/$/, '');
const VISION_KEY = CFG.VISION_API_KEY || CFG.HY4_API_KEY || '';
const VISION_MODEL = CFG.VISION_MODEL || 'hy4';
const TIMEOUT_MS = parseInt(CFG.VISION_TIMEOUT_MS || '60000', 10) || 60000;

const args = process.argv.slice(2);
function flag(name) { return args.includes(name); }
function opt(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}
const LIMIT = Math.max(1, parseInt(opt('--limit', CFG.SCAN_LIMIT || '5'), 10) || 5);
const MOCK = flag('--mock');
const DRY = flag('--dry-run');

if (!AGENT_TOKEN) {
  console.error('錯誤：缺少 AGENT_TOKEN（api/.dev.vars）');
  process.exit(2);
}
if (!MOCK && !VISION_KEY) {
  console.error('錯誤：缺少 VISION_API_KEY。請喺 tools/custom-task-agent/.env 設定（參考 .env.example）');
  process.exit(2);
}

const SYSTEM_PROMPT = `你係一個「自訂任務」相片紀錄員。用戶會上傳相片，並可能附上一段可選嘅打字說明（note）同可選嘅學習時間（studyMinutes，分鐘）；兩樣都可以冇。
請睇相片，判斷用戶喺呢張相入面實際做咗咩工作／行為（例如：溫習、做練習、寫程式、做運動、煮飯、打機、整理、閱讀、繪畫、外出等）。
規則：
- 如果用戶有提供說明，要一併參考（說明係用戶自己講嘅，但相片先係主要證據；兩者有出入就照相片講）。
- 只根據相片同說明睇到嘅證據描述，唔好作故仔；睇唔清就照實講「相片顯示…（細節未能確定）」。
- 用繁體中文，以第一身視角寫成簡潔紀錄，1 至 3 句（約 30–120 字）。
- 加入具體可見線索（科目、題目、軟件、器材、食物、地點類型等），但唔好抄錄敏感個人資料（姓名、電話、地址、身份證號碼、完整電郵）。
- 只輸出一個 JSON 物件，唔好加 markdown code fence 或任何前後文字：
{"text":"紀錄文字","tags":["短標籤"],"activity":"短分類","confidence":0.0}
  * tags：最多 5 個短標籤（例如：學習、程式、運動）
  * activity：2–6 字分類（例如：學習、運動、創作、家務、娛樂、其他）
  * confidence：0 至 1 之間嘅辨識信心`;

async function api(method, p, opts = {}) {
  const headers = Object.assign({ 'X-Agent-Token': AGENT_TOKEN }, opts.headers || {});
  const res = await fetch(API + p, { method, headers, body: opts.body });
  const ct = res.headers.get('Content-Type') || '';
  if (opts.raw) return { status: res.status, buf: Buffer.from(await res.arrayBuffer()) };
  let data = null;
  if (ct.includes('json')) { try { data = await res.json(); } catch (e) { data = null; } }
  return { status: res.status, data };
}

function extractJson(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a !== -1 && b > a) {
    try {
      const obj = JSON.parse(s.slice(a, b + 1));
      if (obj && typeof obj === 'object') return obj;
    } catch (e) { /* fall through */ }
  }
  return { text: s };
}

function normalize(result) {
  const rawText = typeof result.text === 'string' ? result.text.replace(/\s+/g, ' ').trim() : '';
  const text = rawText.slice(0, 1500);
  const tags = [];
  if (Array.isArray(result.tags)) {
    for (const t of result.tags) {
      const s = String(t || '').trim().slice(0, 20);
      if (s && !tags.includes(s) && tags.length < 5) tags.push(s);
    }
  }
  const activity = typeof result.activity === 'string' ? result.activity.trim().slice(0, 20) : '';
  let confidence = typeof result.confidence === 'number' && Number.isFinite(result.confidence) ? result.confidence : null;
  if (confidence !== null) confidence = Math.max(0, Math.min(1, confidence));
  return { text, tags, activity: activity || null, confidence };
}

async function callVision(jpegBuf, note, studyMinutes) {
  const dataUrl = 'data:image/jpeg;base64,' + jpegBuf.toString('base64');
  const userText = '請睇呢張相，判斷我今次做咗咩，並按指定 JSON 格式輸出紀錄。' +
    (note ? '\n用戶附上嘅可選說明：' + note : '') +
    (studyMinutes > 0 ? '\n用戶填嘅可選學習時間：' + studyMinutes + ' 分鐘（只作參考，唔使寫入 text）' : '');
  const body = {
    model: VISION_MODEL,
    temperature: 0.2,
    max_tokens: 500,
    stream: false,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }
    ]
  };
  if (CFG.VISION_EXTRA_BODY) {
    try { Object.assign(body, JSON.parse(CFG.VISION_EXTRA_BODY)); } catch (e) { /* 忽略無效 JSON */ }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(VISION_BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + VISION_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } catch (e) {
    clearTimeout(timer);
    throw new Error(e.name === 'AbortError' ? '模型呼叫逾時' : ('模型連線失敗：' + e.message));
  }
  clearTimeout(timer);
  const raw = await res.text();
  if (!res.ok) throw new Error('模型 HTTP ' + res.status + '：' + raw.slice(0, 300));
  let json;
  try { json = JSON.parse(raw); } catch (e) { throw new Error('模型回應唔係 JSON：' + raw.slice(0, 200)); }
  let content = json && json.choices && json.choices[0] && json.choices[0].message
    ? json.choices[0].message.content : '';
  if (Array.isArray(content)) {
    content = content.map(p => (p && (p.text || p.content)) || '').join('');
  }
  if (!content) throw new Error('模型回應冇內容：' + raw.slice(0, 200));
  return { parsed: normalize(extractJson(content)), rawContent: String(content) };
}

async function main() {
  console.log(`[scan] API=${API} model=${MOCK ? 'mock' : VISION_MODEL} limit=${LIMIT} dryRun=${DRY}`);
  const pend = await api('GET', '/proofs/pending?limit=' + LIMIT);
  if (pend.status !== 200 || !pend.data || !pend.data.ok) {
    throw new Error('拎 pending 失敗：HTTP ' + pend.status + ' ' + JSON.stringify(pend.data));
  }
  const items = (pend.data.items || []).slice(0, LIMIT);
  if (!items.length) {
    console.log('[scan] 冇待辨識相片');
    console.log('SCAN_DONE ' + JSON.stringify({ pending: 0, processed: 0, failed: 0 }));
    return 0;
  }

  let processed = 0, failed = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const tag = `[${i + 1}/${items.length}] ${it.key}`;
    try {
      const img = await api('GET', '/proofs/image?key=' + encodeURIComponent(it.key), { raw: true });
      if (img.status === 404) { console.log(tag + ' → 已唔存在（可能已被其他掃描處理），跳過'); continue; }
      if (img.status !== 200 || !img.buf || !img.buf.length) throw new Error('取相片失敗 HTTP ' + img.status);

      let result, rawContent = '';
      if (MOCK) {
        result = { text: '【Mock 掃描測試】相片顯示一個純色測試畫面，用嚟驗證上傳、辨識同紀錄流程。', tags: ['測試'], activity: '測試', confidence: 0.1 };
        rawContent = JSON.stringify(result);
      } else {
        const v = await callVision(img.buf, it.note || '', Number(it.studyMinutes) || 0);
        result = v.parsed; rawContent = v.rawContent;
      }
      if (!result.text) throw new Error('模型輸出冇文字');

      if (DRY) {
        console.log(tag + ' → [dry-run] ' + JSON.stringify(result));
        processed++;
        continue;
      }
      const rec = await api('POST', '/proofs/recognize', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proofKey: it.key,
          text: result.text,
          tags: result.tags,
          activity: result.activity || undefined,
          confidence: result.confidence === null ? undefined : result.confidence,
          model: MOCK ? 'mock-test' : VISION_MODEL
        })
      });
      if (rec.status !== 201 && rec.status !== 200) {
        throw new Error('提交紀錄失敗 HTTP ' + rec.status + ' ' + JSON.stringify(rec.data));
      }
      const r = rec.data.record;
      console.log(tag + ` → ✓ ${r.text}  [id=${r.id}${rec.data.imageDeleted ? ' · 相片已刪' : ' · 相片未確認刪除'}]`);
      processed++;
    } catch (e) {
      failed++;
      console.error(tag + ' → ✗ ' + e.message);
    }
  }
  console.log('SCAN_DONE ' + JSON.stringify({ pending: items.length, processed, failed }));
  return failed ? 1 : 0;
}

main().then(code => process.exit(code)).catch(e => {
  console.error('[scan] 嚴重錯誤：' + (e && e.message ? e.message : e));
  process.exit(1);
});

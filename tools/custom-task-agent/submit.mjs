/* ============================================================================
 * submit.mjs — 模式 A（WorkBuddy 定時 Agent 看圖）第二步：提交 AI 文字紀錄
 * ----------------------------------------------------------------------------
 * WorkBuddy Agent 睇完 pull.mjs 下載嘅相片，寫好文字紀錄之後用呢個交返 Worker：
 *   POST /proofs/recognize → 寫入永久 records/，Worker 即刻刪除 temp-proofs/ 相片
 *
 * 用法一（單張）：
 *   node tools/custom-task-agent/submit.mjs --id <proofId> --text "..." \
 *        [--tags 學習,程式] [--activity 學習] [--confidence 0.8] [--model workbuddy-hy4]
 *
 * 用法二（批量，建議俾 Agent 用）：
 *   node tools/custom-task-agent/submit.mjs --file tools/custom-task-agent/.work/results.json
 *   results.json 格式：
 *   [
 *     { "id": "p...", "text": "第一身紀錄文字…", "tags": ["學習"], "activity": "學習", "confidence": 0.8 },
 *     { "proofKey": "temp-proofs/...", "text": "..." }
 *   source=timetable 嘅項目可以多個 "proposal"（時間表建議改動 JSON，格式見 README）。
 *   ]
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

const CFG = Object.assign({}, parseEnvFile(path.join(ROOT, 'api', '.dev.vars')), parseEnvFile(path.join(HERE, '.env')), process.env);
const API = (CFG.SYNC_API_BASE || 'https://study-room-sync.ciall0.workers.dev').replace(/\/$/, '');
const TOKEN = CFG.AGENT_TOKEN || '';
if (!TOKEN) { console.error('錯誤：缺少 AGENT_TOKEN（api/.dev.vars）'); process.exit(2); }

const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] !== undefined ? args[i + 1] : def;
}
function flag(name) { return args.includes(name); }

const MANIFEST = path.join(HERE, '.work', 'manifest.json');
let manifest = { items: [] };
try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch (e) { /* 可能冇 */ }
const byId = new Map((manifest.items || []).map(it => [it.id, it]));

function splitTags(v) {
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean);
  if (typeof v === 'string') return v.split(/[,，、]/).map(x => x.trim()).filter(Boolean);
  return [];
}

let jobs = [];
if (opt('--file')) {
  const f = path.resolve(process.cwd(), opt('--file'));
  let arr;
  try { arr = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.error('讀唔到 results 檔：' + e.message); process.exit(2); }
  if (!Array.isArray(arr)) { console.error('results 檔要係 JSON 陣列'); process.exit(2); }
  jobs = arr;
} else {
  const id = opt('--id');
  const text = opt('--text');
  if (!id && !opt('--key')) { console.error('要提供 --file，或者 --id + --text（或 --key + --text）'); process.exit(2); }
  jobs = [{
    id: id || undefined,
    proofKey: opt('--key') || undefined,
    text: text || '',
    tags: splitTags(opt('--tags', '')),
    activity: opt('--activity') || undefined,
    confidence: opt('--confidence') !== undefined ? Number(opt('--confidence')) : undefined,
    model: opt('--model') || undefined
  }];
}

async function submit(job) {
  const m = job.id ? byId.get(job.id) : (manifest.items || []).find(it => it.key === job.proofKey);
  const proofKey = job.proofKey || (m && m.key);
  if (!proofKey) throw new Error('搵唔到 proofKey（id 唔喺 manifest？請先跑 pull.mjs 或直接傳 proofKey）');
  const text = String(job.text || '').trim();
  if (!text) throw new Error('text 空白');
  const body = {
    proofKey,
    text,
    tags: splitTags(job.tags),
    activity: job.activity || undefined,
    confidence: typeof job.confidence === 'number' && Number.isFinite(job.confidence) ? job.confidence : undefined,
    model: job.model || 'workbuddy-agent'
  };
  /* 時間表建議改動（只限 source=timetable；Worker 會自己檢查來源） */
  if (job.proposal && typeof job.proposal === 'object' && !Array.isArray(job.proposal)) {
    body.proposal = job.proposal;
  }
  const res = await fetch(`${API}/proofs/recognize`, {
    method: 'POST',
    headers: { 'X-Agent-Token': TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  if ((res.status !== 201 && res.status !== 200) || !data || !data.ok) {
    throw new Error('HTTP ' + res.status + ' ' + JSON.stringify(data));
  }
  /* 成功就刪本機暫存相片 */
  if (m && m.absPath) { try { fs.unlinkSync(m.absPath); } catch (e) { /* 忽略 */ } }
  return data;
}

async function main() {
  let ok = 0, failed = 0;
  for (const job of jobs) {
    try {
      const data = await submit(job);
      ok++;
      const r = data.record;
      console.log(`[SUBMIT] ✓ ${r.id} → ${r.text}  (${data.imageDeleted ? '相片已刪' : '相片未確認刪除'}${data.duplicate ? ' · 重複' : ''})`);
    } catch (e) {
      failed++;
      console.error(`[SUBMIT] ✗ ${job.id || job.proofKey || '?'} → ${e.message}`);
    }
  }
  console.log('SUBMIT_DONE ' + JSON.stringify({ total: jobs.length, submitted: ok, failed }));
  return failed ? 1 : 0;
}

main().then(c => process.exit(c)).catch(e => { console.error('[SUBMIT] 嚴重錯誤：' + e.message); process.exit(1); });

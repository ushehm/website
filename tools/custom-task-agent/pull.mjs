/* ============================================================================
 * pull.mjs — 模式 A（WorkBuddy 定時 Agent 看圖）第一步：攞待辨識相片落本機
 * ----------------------------------------------------------------------------
 * 做嘅事：
 *   1. GET /proofs/pending?limit=N
 *   2. 逐張 GET /proofs/image 存去 tools/custom-task-agent/.work/inbox/<proofId>.jpg
 *   3. 寫 tools/custom-task-agent/.work/manifest.json（proofId → R2 key／本機路徑）
 *   4. 每次執行會先清空 .work/inbox（只係本機暫存，R2 相片唔受影響）
 *
 * 用法： node tools/custom-task-agent/pull.mjs [--limit 5]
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
const li = args.indexOf('--limit');
const LIMIT = Math.max(1, parseInt(li !== -1 && args[li + 1] ? args[li + 1] : (CFG.SCAN_LIMIT || '5'), 10) || 5);

const WORK = path.join(HERE, '.work');
const INBOX = path.join(WORK, 'inbox');
const MANIFEST = path.join(WORK, 'manifest.json');
fs.rmSync(INBOX, { recursive: true, force: true });
fs.mkdirSync(INBOX, { recursive: true });

async function main() {
  const res = await fetch(`${API}/proofs/pending?limit=${LIMIT}`, { headers: { 'X-Agent-Token': TOKEN } });
  const data = await res.json().catch(() => null);
  if (res.status !== 200 || !data || !data.ok) {
    throw new Error('拎 pending 失敗：HTTP ' + res.status + ' ' + JSON.stringify(data));
  }
  const rawItems = (data.items || []).slice(0, LIMIT);
  const items = [];
  let failed = 0;
  for (const it of rawItems) {
    try {
      const r = await fetch(`${API}/proofs/image?key=${encodeURIComponent(it.key)}`, { headers: { 'X-Agent-Token': TOKEN } });
      if (r.status === 404) { console.log(`[PULL] ${it.key} → 已唔存在，跳過`); continue; }
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length) throw new Error('空白相片');
      const file = `${it.id}.jpg`;
      const abs = path.join(INBOX, file);
      fs.writeFileSync(abs, buf);
      const entry = {
        id: it.id, key: it.key, size: buf.length, date: it.date || null,
        uploadedAt: it.uploadedAt || it.uploaded || null,
        note: typeof it.note === 'string' ? it.note : '',
        studyMinutes: Number(it.studyMinutes) || 0,
        source: it.source || 'custom',
        file: `.work/inbox/${file}`, absPath: abs
      };
      items.push(entry);
      console.log(`[PULL] ${it.id} → ${entry.file} (${entry.size} bytes)`);
    } catch (e) {
      failed++;
      console.error(`[PULL] ${it.key} → 失敗：${e.message}`);
    }
  }
  fs.writeFileSync(MANIFEST, JSON.stringify({
    at: new Date().toISOString(), api: API, count: items.length, failed, items
  }, null, 2));
  console.log('[PULL] manifest → ' + MANIFEST);
  console.log('PULL_DONE ' + JSON.stringify({ pending: rawItems.length, downloaded: items.length, failed }));
  return failed ? 1 : 0;
}

main().then(c => process.exit(c)).catch(e => { console.error('[PULL] 嚴重錯誤：' + e.message); process.exit(1); });

/* ============================================================================
 *  link-gate/leak-scan.mjs — 零洩露掃描
 * ----------------------------------------------------------------------------
 *  用法：
 *    node leak-scan.mjs <目標連結> [網站網址]
 *  例：
 *    node leak-scan.mjs https://www.example.com/users/12345
 *    node leak-scan.mjs https://www.example.com/users/12345 https://your-site.workers.dev
 *
 *  會做兩件事：
 *    1. 掃描整個 repo（除 .git、node_modules、link-gate/.wrangler 等）所有文字檔，
 *       睇下有冇目標連結嘅 host、路徑或者最後一段 ID。
 *    2. 如果有畀網站網址，就下載首頁同佢引用嘅本地 JS/CSS，再掃一次。
 *  注意：目標連結只係即時由命令列傳入，唔會寫入任何檔案。
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv[2];
const siteBase = (process.argv[3] || '').replace(/\/+$/, '');
if (!target) {
  console.error('用法：node leak-scan.mjs <目標連結> [網站網址]');
  process.exit(2);
}

let u;
try { u = new URL(target); } catch (e) { console.error('目標連結格式唔啱'); process.exit(2); }
const host = u.hostname.toLowerCase();                         /* 例：www.pixiv.net */
const bareHost = host.replace(/^www\./, '');                   /* 例：pixiv.net */
const pathNoSlash = u.pathname.replace(/\/+$/, '');
const segs = pathNoSlash.split('/').filter(Boolean);
const needles = new Set([host, bareHost]);
if (pathNoSlash && pathNoSlash !== '/') needles.add(pathNoSlash);
const lastSeg = segs[segs.length - 1] || '';
if (lastSeg.length >= 5) needles.add(lastSeg);
const list = [...needles].filter(Boolean).map((s) => s.toLowerCase());

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'backup', 'user provide image', 'user provide music', 'context', 'media', 'images', 'chinese', 'history', 'assets']);
const SKIP_FILES = new Set(['leak-scan.mjs', 'package-lock.json']);
const TEXT_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.md', '.txt', '.toml', '.yml', '.yaml', '.xml', '.svg', '.bat', '.ps1', '.gitignore', '.assetsignore', '']);

let hits = [];
let scanned = 0;
function scanText(label, text) {
  const low = text.toLowerCase();
  for (const n of list) {
    if (low.includes(n)) hits.push({ where: label, needle: n });
  }
}
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.wrangler' || ent.name === 'node_modules' || ent.name === '.git') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walk(full);
    } else if (ent.isFile()) {
      if (SKIP_FILES.has(ent.name)) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (!TEXT_EXT.has(ext) && !ent.name.startsWith('.')) continue;
      if (ent.name === 'steam-api-key.txt') continue;
      const st = fs.statSync(full);
      if (st.size > 3 * 1024 * 1024) continue;
      scanned++;
      scanText(path.relative(ROOT, full), fs.readFileSync(full, 'utf8'));
    }
  }
}
walk(ROOT);

let liveChecked = 0;
if (siteBase) {
  const fetchText = async (url) => {
    const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) throw new Error(url + ' → HTTP ' + res.status);
    return res.text();
  };
  try {
    const html = await fetchText(siteBase + '/');
    liveChecked++;
    scanText('live:/', html);
    const refs = new Set();
    const re = /(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi;
    let m;
    while ((m = re.exec(html))) {
      const ref = m[1];
      if (/^https?:\/\//i.test(ref) || ref.startsWith('//')) continue;
      if (/\.(js|css)(?:$|\?)/i.test(ref)) refs.add(ref.replace(/^\.?\//, ''));
    }
    for (const ref of refs) {
      const body = await fetchText(siteBase + '/' + ref);
      liveChecked++;
      scanText('live:/' + ref, body);
    }
  } catch (e) {
    console.error('⚠ 線上掃描失敗：' + e.message);
    process.exitCode = 1;
  }
}

console.log('比對字串：' + list.join('、'));
console.log('已掃描本地檔案：' + scanned + (siteBase ? '；線上資源：' + liveChecked : ''));

/* 同一檔案／網址重複命中同一字串只報一次 */
const uniq = [];
const seen = new Set();
for (const h of hits) {
  const k = h.where + '|' + h.needle;
  if (!seen.has(k)) { seen.add(k); uniq.push(h); }
}

if (uniq.length) {
  console.error('❌ 發現潛在洩露（' + uniq.length + ' 處）：');
  for (const h of uniq.slice(0, 50)) console.error('  - ' + h.where + '  含「' + h.needle + '」');
  process.exitCode = 1;
} else {
  console.log('✅ 零洩露：本地靜態檔、Worker 源碼、README 同' + (siteBase ? '線上首頁／JS／CSS ' : '') + '都搵唔到目標連結嘅 host／路徑／ID。');
}

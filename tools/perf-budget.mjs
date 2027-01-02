#!/usr/bin/env node
/* ============================================================================
 *  tools/perf-budget.mjs — 靜態頁面「首屏 JS＋CSS」重量預算檢查（唔使開瀏覽器）
 * ----------------------------------------------------------------------------
 *  用法：
 *    node tools/perf-budget.mjs              # 檢查全部頁面＋關鍵圖片
 *    node tools/perf-budget.mjs --verbose    # 同時列出每頁每個檔案嘅 gzip 大小
 *
 *  計法：
 *    - 掃 HTML 入面 <script src="..."> 同 <link rel="stylesheet" href="..."> 指向嘅本地
 *      JS／CSS（去重複），用 zlib level 9 壓縮後加總（KB，1KB = 1024 bytes）。
 *    - 動態 lazy 載入嘅檔案（novels.js／lrc.js／lyrics-panel.js／erosion.js）
 *      唔喺 HTML 標籤入面，所以唔計入首屏預算 —— 呢個正正係 v15 想鎖住嘅成果。
 *    - 任何一頁超支或者關鍵圖片超重，會列明並以 exit code 1 結束（可以放 CI）。
 *
 *  改完效能相關嘢（加 script、加大 CSS、換圖）之後跑一次，確保冇反彈。
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERBOSE = process.argv.includes('--verbose');

/* 每頁首屏 JS＋CSS 預算（gzip KB）。數值係最近一次實測 + 約 5–8% 緩衝。
 * v30：重新校準——首頁／study 改版（paper.css／study-paper.css）同
 * study-core.js 加暖紙頁尾後一直冇更新預算；history 改暖紙版面後實測 85.0 KB。 */
const PAGE_BUDGETS_KB = {
  'index.html': 132, /* v30 實測 125.5（paper.css 首頁改版） */
  'study.html': 98, /* v30 實測 92.8（study-paper.css 溫習中轉頁改版） */
  'study-room.html': 160, /* v30 暖紙版面：+study-paper.css／zone-paper.css／study-room-paper.css；實測 151.0 */
  'custom-task.html': 96, /* v30 暖紙版面：+study-paper.css／zone-paper.css／custom-task-paper.css；實測 88.2 */
  'rest.html': 98, /* v30 暖紙版面：+study-paper.css／zone-paper.css／rest-paper.css；實測 90.4 */
  'workspace.html': 104, /* v30 暖紙版面：+study-paper.css／zone-paper.css／workspace-paper.css；實測 96.7 */
  'english.html': 90, /* v30 暖紙版面：+study-paper.css／english-paper.css；實測 83.3 */
  'dse.html': 88, /* v30 暖紙版面：+study-paper.css／zone-paper.css／zone-paper.js；實測 83.9 */
  'chinese.html': 88, /* v30 實測 83.9 */
  'history.html': 90, /* v30 暖紙版面：+study-paper.css／zone-paper.css／zone-paper.js；實測 78.2 */
  'history/music/index.html': 70, /* v31 暖紙版面：+style.css／study-paper.css／zone-paper.css＋本頁 3 個檔；實測 61.3 */
  'timetable.html': 84 /* v31 時間表 app：study-paper.css＋zone-paper.css＋sync-client.js＋timetable-paper.css／data.js／js；實測 76.7 */
};

/* 關鍵圖片預算（KB，原檔大小）。
 * banner.jpg 只係 og:image／twitter:image 用（分享抓取器唔一定支援 WebP），
 * 頁面本身載入 banner.webp。 */
const IMAGE_BUDGETS_KB = {
  'images/banner.webp': 60,
  'images/banner.jpg': 120,
  'images/thanks-preview.webp': 65,
  'images/timetable.webp': 140,
  /* v20 本地遊戲封面（3 款 Steam 新素材格式冇舊 CDN 封面可以用） */
  'images/games/3357650.webp': 40,
  'images/games/3280350.webp': 40,
  'images/games/3751230.webp': 80,
  /* v25 音樂專輯封面（原本 4 張 PNG 共 2.94 MB → 512px WebP 共約 168 KB） */
  'media/music/covers/startrip.webp': 60,
  'media/music/covers/atri.webp': 60,
  'media/music/covers/aokana.webp': 60,
  'media/music/covers/yuzusoft.webp': 60
};

function gzipKB(file) {
  const buf = fs.readFileSync(file);
  return { raw: buf.length, gz: zlib.gzipSync(buf, { level: 9 }).length };
}

function refsOf(html) {
  const set = new Set();
  const re = /(?:src|href)="([^"#?]+\.(?:js|css))(?:\?[^"]*)?"/g;
  let m;
  while ((m = re.exec(html))) {
    const r = m[1];
    if (/^https?:|^\/\//.test(r)) continue;
    set.add(r);
  }
  return [...set];
}

let failed = 0;
const pad = (s, n) => String(s).padEnd(n);
const padS = (s, n) => String(s).padStart(n);

console.log('頁面'.padEnd(18) + padS('JS+CSS raw', 12) + padS('gzip', 9) + padS('預算', 9) + '  結果');
console.log('-'.repeat(58));

for (const [page, budget] of Object.entries(PAGE_BUDGETS_KB)) {
  const file = path.join(ROOT, page);
  if (!fs.existsSync(file)) {
    console.log(pad(page, 18) + ' 檔案不存在');
    failed++;
    continue;
  }
  const refs = refsOf(fs.readFileSync(file, 'utf8'));
  let raw = 0, gz = 0;
  const parts = [];
  for (const r of refs) {
    const f = path.resolve(path.dirname(file), r);
    if (!fs.existsSync(f)) {
      console.log(pad(page, 18) + '  缺少檔案：' + r);
      failed++;
      continue;
    }
    const s = gzipKB(f);
    raw += s.raw;
    gz += s.gz;
    parts.push({ r, raw: s.raw, gz: s.gz });
  }
  const gzKB = gz / 1024;
  const over = gzKB > budget;
  if (over) failed++;
  console.log(
    pad(page, 18) +
    padS((raw / 1024).toFixed(1) + ' KB', 12) +
    padS(gzKB.toFixed(1) + ' KB', 9) +
    padS('≤ ' + budget, 9) +
    (over ? '  ❌ 超支 ' + (gzKB - budget).toFixed(1) + ' KB' : '  ✅')
  );
  if (VERBOSE) {
    parts.sort((a, b) => b.gz - a.gz).forEach((p) => {
      console.log('    ' + pad(p.r, 26) + padS((p.raw / 1024).toFixed(1) + ' KB raw', 13) + padS((p.gz / 1024).toFixed(1) + ' KB gz', 12));
    });
  }
}

console.log('\n關鍵圖片');
console.log('-'.repeat(58));
for (const [img, budget] of Object.entries(IMAGE_BUDGETS_KB)) {
  const f = path.join(ROOT, img);
  if (!fs.existsSync(f)) {
    console.log(pad(img, 30) + ' 檔案不存在');
    failed++;
    continue;
  }
  const kb = fs.statSync(f).size / 1024;
  const over = kb > budget;
  if (over) failed++;
  console.log(
    pad(img, 30) +
    padS(kb.toFixed(1) + ' KB', 10) +
    padS('≤ ' + budget + ' KB', 11) +
    (over ? '  ❌ 超支 ' + (kb - budget).toFixed(1) + ' KB' : '  ✅')
  );
}

console.log('');
if (failed) {
  console.log('❌ 效能預算未通過：' + failed + ' 項超支／缺失');
  process.exitCode = 1;
} else {
  console.log('PERF_BUDGET_OK — 全部頁面同關鍵圖片都在預算內');
}

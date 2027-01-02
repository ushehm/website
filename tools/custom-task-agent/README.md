# 自訂任務（相片憑證 + AI 文字紀錄）— 環境交接文件

> 呢份文件對應 `2026-12-22` 已搭好嘅**雲端環境 + Agent 工具**，方便其他 Agent 接手做
> 上傳頁、紀錄頁同 WorkBuddy 定時掃描任務。所有後端已經部署並實測通過。

---

## 1. 已完成嘅環境（唔使再搞）

| 項目 | 狀態 |
| :-- | :-- |
| R2 bucket | 沿用 `study-room-sync`（已有 binding `STUDY_DATA`，APAC，唔使開新 bucket） |
| 暫存相片夾 | `temp-proofs/YYYY-MM-DD/<HHmmss>-<proofId>.jpg` |
| 永久文字夾 | `records/YYYY/MM/DD/<HHmmss>-<proofId>.json`（JSON，入面 `text` 係純文字紀錄） |
| 自動到期 | R2 lifecycle 規則 `temp-proofs-expire`：prefix `temp-proofs/`，**15 日後自動刪除**（後備；正常辨識完即刪） |
| Worker | `study-room-sync`（`api/worker.js`）已加 6 個自訂任務端點並部署 |
| 網址 | `https://study-room-sync.ciall0.workers.dev`（同 Study Room 同步用緊嘅係同一個） |
| Agent 認證 | 已設定 Worker secret `AGENT_TOKEN`（header `X-Agent-Token`），本機副本喺 `api/.dev.vars`（已 gitignore） |
| 瀏覽器認證 | 沿用 StudySync 登入 token：`Authorization: Bearer <token>`（`localStorage['ciallo:studySync:token']`，30 日有效） |
| 工具腳本 | `smoke-test.mjs`（端到端測試）、`scan.mjs`（模式 B 全自動掃描）、`pull.mjs` + `submit.mjs`（模式 A WorkBuddy Agent 看圖） |
| 設定檔 | `api/.dev.vars` 已放 `AGENT_TOKEN`；`tools/custom-task-agent/.env` 預留 `VISION_API_KEY` 等（已 gitignore；`.env.example` 入 git） |

### 唔好做嘅事
- **唔好** 將 `api/.dev.vars`、`tools/custom-task-agent/.env`、`.work/` commit 入 git（已加入 `.gitignore`）。
- **唔好** 喺 log／README／回覆印出 `AGENT_TOKEN` 或 API key。
- **唔好** 將相片永久保存；`temp-proofs/` 以外唔應該有圖片。文字紀錄只存 `records/`。
- **唔好** 改現有 `/data`、`/store`、`/login`、`/media/*` 行為（自訂任務行另一條 auth 分支；Agent token 唔可以讀同步資料）。

---

## 2. 架構

```
[上傳頁 custom-task.html]  極簡：揀／影相（可選打字說明 X-Proof-Note、可選學習時間 X-Proof-Study-Minutes）→ 前端 canvas 壓縮 JPEG → POST /proofs/upload
        │  Authorization: Bearer <StudySync token>
        ▼
study-room-sync Worker ← api/worker.js（已部署）
        │  R2 binding STUDY_DATA
        ├─ temp-proofs/YYYY-MM-DD/<time>-<id>.jpg   ← 相片（即時辨識後刪 / 15 日 lifecycle）
        └─ records/YYYY/MM/DD/<time>-<id>.json       ← 永久文字紀錄
        ▲
        │  X-Agent-Token
        ├─ 模式 A（建議，用 WorkBuddy 国内版積分 + Hy4 看圖）：
        │     pull.mjs 下載 pending 相片到本機 .work/inbox/
        │     → WorkBuddy Agent 用看圖能力辨識、寫文字
        │     → submit.mjs 提交 → Worker 寫紀錄 + 刪 R2 相片
        │     （由 WorkBuddy 定時任務／Automation 跑）
        └─ 模式 B（全自動，另購 TokenHub API key）：
              scan.mjs 自己 call OpenAI 兼容看圖模型（Hy4）→ 提交 → 刪相
```

---

## 3. Worker API（生產環境）

Base URL：`https://study-room-sync.ciall0.workers.dev`

認證（自訂任務端點兩者揀一）：
- 瀏覽器：`Authorization: Bearer <StudySync token>`（先喺 Study Room 登入同步）
- Agent 腳本：`X-Agent-Token: <AGENT_TOKEN>`（值喺 `api/.dev.vars`）

| Method | Path | Auth | 說明 |
| :-- | :-- | :-- | :-- |
| POST | `/proofs/upload` | 兩者皆可 | Body 係 raw 壓縮 JPEG（`Content-Type: image/jpeg`，≤ 2 MB，一定要真 JPEG magic `FF D8 FF`）。可選 header `X-Proof-Note`（URL-encoded UTF-8 打字說明 ≤200 字，存入 `customMetadata.note`）、`X-Proof-Study-Minutes`（可選學習時間，1–600 分鐘整數，存入 `customMetadata.studyMinutes`；唔合格／超出範圍當冇填，唔會令上傳失敗）、`X-Proof-Source`（`manual-timer`＝Study Room 手動計時相片憑證；`timetable`＝時間表影相改日程；其餘一律當 `custom` 自訂任務，存 `customMetadata.source`）。回傳 `201 { ok, id, key, date, at, size, note, studyMinutes, source }`（冇填就 `null`） |
| GET | `/proofs/pending?limit=200` | 兩者皆可 | 未辨識相片清單（按 key 舊至新）。`{ ok, count, total, items:[{ id, key, size, uploaded, uploadedAt, date, note, studyMinutes, source }] }`（`note` 係用戶可選打字說明，冇就 `''`；`studyMinutes` 冇就 `0`；`source` 係 `custom`、`manual-timer` 或 `timetable`）。Agent 掃描三者都要照樣辨識；`timetable` 另要交 `proposal`（見下）；`custom-task.html` 只顯示 `custom` |
| GET | `/proofs/image?key=<temp-proofs/...>` | 兩者皆可 | 取相片 bytes（`image/jpeg`，`Cache-Control: no-store`） |
| POST | `/proofs/recognize` | 兩者皆可 | Body JSON `{ proofKey, text, tags?, activity?, confidence?, model?, proposal? }`。驗證 proofKey 存在 → 寫 `records/`（把 photo metadata 嘅 note 寫成 `userNote`、studyMinutes 寫成 `studyMinutes`（冇就 null）、source 寫成 `source`：`custom`／`manual-timer`／`timetable`）→ **即刻刪除 temp 相片**。可選 `proposal`（時間表建議改動，只限 `source=timetable`，JSON ≤120,000 字元；其他來源、過大或壞掉一律丟棄）寫入 `record.proposal`。回傳 `201 { ok, record, imageDeleted }`；同一 proofKey 重試會回 `200 { ok, duplicate:true, record }`（冪等） |
| GET | `/records?limit=100&date=YYYY-MM-DD` | 兩者皆可 | 文字紀錄，新至舊。`{ ok, count, records:[{...,"key":"records/..."}] }`（最多 500 條） |
| DELETE | `/records?id=<recordId>` | 兩者皆可 | 刪除一條紀錄（recordId = record.id = proofId） |

### curl 例子（PowerShell / bash 都啱，token 自己由檔案讀）

```bash
cd "D:\My website\api"
TOKEN=$(node -e "process.stdout.write(require('fs').readFileSync('.dev.vars','utf8').match(/^AGENT_TOKEN=(.*)$/m)[1].trim())")

# 上傳一張 JPEG（前端會先壓縮；呢度係測試用）
curl -X POST "https://study-room-sync.ciall0.workers.dev/proofs/upload" \
  -H "X-Agent-Token: $TOKEN" -H "Content-Type: image/jpeg" --data-binary "@test.jpg"

# 睇 pending
curl -H "X-Agent-Token: $TOKEN" "https://study-room-sync.ciall0.workers.dev/proofs/pending"

# 提交 AI 文字（Worker 會即刻刪相）
curl -X POST "https://study-room-sync.ciall0.workers.dev/proofs/recognize" \
  -H "X-Agent-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"proofKey":"temp-proofs/2026-12-22/221708-xxxx.jpg","text":"今日用 Python 完成咗一份資料清洗練習…","tags":["程式","學習"],"activity":"學習","confidence":0.85,"model":"hy4"}'

# 讀紀錄 / 刪紀錄
curl -H "X-Agent-Token: $TOKEN" "https://study-room-sync.ciall0.workers.dev/records?limit=20"
curl -X DELETE -H "X-Agent-Token: $TOKEN" "https://study-room-sync.ciall0.workers.dev/records?id=<recordId>"
```

### 紀錄 JSON 格式（`records/` 入面）

```json
{
  "id": "pmxysfgw2ecb837",
  "at": "2026-12-22T14:17:08.162Z",
  "date": "2026-12-22",
  "time": "22:17:08",
  "text": "第一身紀錄文字…",
  "tags": ["學習"],
  "activity": "學習",
  "confidence": 0.85,
  "model": "hy4",
  "source": "custom",
  "userNote": "今日做咗數學練習第 3 課（可選打字說明；冇就 null）",
  "studyMinutes": 30,
  "proofKey": "temp-proofs/2026-12-22/221708-pmxysfgw2ecb837.jpg",
  "proof": { "size": 241, "uploadedAt": "2026-12-22T14:17:08.162Z", "date": "2026-12-22" },
  "imageDeletedAt": "2026-12-22T14:17:30.000Z"
}
```

- `text` 上限 4000 字（前端／Agent 應寫 30–120 字）。
- `tags` 最多 10 個（每個 ≤ 24 字）；`activity` ≤ 40 字；`confidence` 0–1。
- `studyMinutes` 係用戶上傳時可選填嘅學習時間（1–600 分鐘；冇填就 `null`）。上傳頁會喺成功上傳後即時將佢寫入 Study Room 打卡紀錄（`subject: "自訂任務"`、`source: "custom"`、`refId: "ct:<proofId>"`），AI／Agent 唔使處理。
- `source`：`custom`＝自訂任務上傳頁；`manual-timer`＝Study Room 手動計時完成後嘅相片憑證（細項作 `X-Proof-Note`／`userNote`，唔會傳 `X-Proof-Study-Minutes`，時數由計時器本身計）；`timetable`＝時間表「影相改日程」（可帶 `proposal`）。舊紀錄冇 `source` 一律當 `custom`。Agent 辨識規則一樣，`userNote` 會自動帶落紀錄，唔使寫入 `text`。
- `proposal`（只限 `source=timetable`）：時間表頁面會顯示確認清單，用戶確認先寫入。格式：
  ```json
  {
    "summary": "一句總結相片講咩改動",
    "warnings": ["唔肯定嘅地方，例如『年份睇唔清』"],
    "confidence": 0.9,
    "actions": [
      { "type": "add_event", "title": "中六升學講座", "start": "2027-01-15", "end": "2027-01-15", "kind": "event", "time": "14:25–15:45", "note": "禮堂" },
      { "type": "delete_event", "title": "家長日", "date": "2027-03-06" },
      { "type": "override_day", "date": "2027-01-12", "start": 3, "end": 4, "action": "replace", "title": "英文科口試測驗", "room": "RM301", "note": "原中文堂改為口試" },
      { "type": "replace_courses", "courses": [ { "day": 1, "start": 1, "end": 1, "entries": [ { "subject": "數學", "room": "RM401" } ] } ] }
    ]
  }
  ```
  - `add_event`：`kind` 係 `event`（活動）／`holiday`（假期，暫停 Day 循環）／`exam`（考試，暫停 Day 循環）；`start`／`end` 係 `YYYY-MM-DD`，只一日就 `end = start`。
  - `delete_event`：用 `id`（`cal-...`）或者 `title`（＋可選 `date`）配對現有校曆事件。
  - `override_day`：`action` 係 `replace`（改為另一科）／`cancel`（取消該幾節）／`add`（加一堂）；`start`／`end` 係第 1–8 節；`cancel` 唔使 `title`。
  - `replace_courses`：用相片入面嘅成張時間表重寫 Day 1–6 全部課堂；每項 `entries` 只寫 `subject`＋`room`，**唔好寫老師名**。
  - 唔肯定嘅改動寧願唔寫落 `actions`，喺 `warnings` 講明；相片唔係時間表相關就 `actions: []`（或唔傳 `proposal`），照交普通文字紀錄。

---

## 4. 工具腳本（全部喺 `tools/custom-task-agent/`）

| 檔案 | 用途 |
| :-- | :-- |
| `smoke-test.mjs` | 端到端驗證 API：上傳 → pending → 取圖 → 提交 → 相片刪除 → 讀紀錄 → 重試冪等 → 刪紀錄 → 確認 Agent token 唔可以讀 `/data`。**已跑過全 PASS** |
| `scan.mjs` | 模式 B：一次過掃 pending、call OpenAI 兼容看圖模型、寫紀錄、刪相（會把 `pending[].note` 可選說明加入 prompt；`pending[].studyMinutes` 只作參考提示，唔使寫入 text）。支援 `--limit N`、`--dry-run`（只辨識唔提交）、`--mock`（假文字測試 pipeline） |
| `pull.mjs` | 模式 A 第一步：清空 `.work/inbox/`，下載 pending 相片，寫 `.work/manifest.json`（`id`、`key`、`note` 可選說明、`studyMinutes` 可選學習分鐘、`source`、本機路徑） |
| `submit.mjs` | 模式 A 第二步：用 `--file results.json` 批量提交，或 `--id ... --text ...` 單張提交；results JSON 每項可帶 `proposal`（`source=timetable` 用）；成功後刪本機暫存相 |
| `.env.example` | 設定範本（`VISION_API_KEY`、`VISION_API_BASE`、`VISION_MODEL=hy4`、`SCAN_LIMIT` 等） |
| `.env` | 本機實際設定（已 gitignore；`VISION_API_KEY` 留空，等用家填） |

設定讀取次序：環境變數 > `tools/custom-task-agent/.env` > `api/.dev.vars`（`AGENT_TOKEN` 同 `SYNC_API_BASE` 自動讀）。

### 已驗證嘅測試指令

```bash
cd "D:\My website"
node tools/custom-task-agent/smoke-test.mjs          # 全部 PASS（會自動清走測試紀錄）
node tools/custom-task-agent/scan.mjs --mock         # 需要先有 pending 相片；會寫一條 mock 紀錄
node tools/custom-task-agent/pull.mjs --limit 3      # 下載 pending 到 .work/inbox/
node tools/custom-task-agent/submit.mjs --file tools/custom-task-agent/.work/results.json
```

> 測試完記得刪走測試紀錄（`DELETE /records?id=...`），保持 R2 乾淨。

### WorkBuddy 国内版定時任務（模式 A，建議）

1. 用家只需喺 WorkBuddy 設定一個**定時任務（Automation）**，項目目錄用 `D:\My website`，
   模型揀支援看圖嘅 **Hy4**（每日簽到 100 積分）。
2. 建議頻率：**每 2 小時一次**或**每日 3–4 次**，每次 `SCAN_LIMIT=3~5` 張，控制積分。
3. 定時任務 prompt 可直接用：

```
你係「自訂任務」相片掃描 Agent。請喺 D:\My website 依次執行，唔好問問題：
1. 執行 `node tools/custom-task-agent/pull.mjs --limit 5`，睇輸出同 tools/custom-task-agent/.work/manifest.json。
2. 如果下載到 0 張相，回覆「冇新相片」就完。
3. 逐張用你嘅看圖能力查看 manifest 入面嘅 absPath 圖片，判斷用家今次實際做咗咩工作／行為：
   - 用繁體中文、第一身角度寫 1–3 句紀錄（約 30–120 字），只根據相片睇到嘅證據，唔好作故仔；
   - 唔好抄錄敏感個人資料（姓名、電話、地址、身份證、完整電郵）；睇唔清就照實講；
   - 每張俾最多 5 個短標籤 tags 同一個 2–6 字 activity 分類，同 0–1 嘅 confidence。
4. 將結果寫入 `tools/custom-task-agent/.work/results.json`，格式係 JSON 陣列：
   [{"id":"<manifest 入面嘅 id>","text":"...","tags":["..."],"activity":"...","confidence":0.85}, ...]
5. 執行 `node tools/custom-task-agent/submit.mjs --file tools/custom-task-agent/.work/results.json`。
   確認每張都 ✓ 同「相片已刪」；如果失敗，照實報告錯誤同未處理嘅 id。
6. 簡短回報：處理咗幾多張、每張一句摘要（文字紀錄）、有冇錯誤。唔好印出任何 token 或 API key。
```

> 模式 A 完全用 WorkBuddy 嘅積分同 Hy4 看圖，**唔使** `VISION_API_KEY`。

### 模式 B（全自動、無 Agent 看圖）

- 用家去騰訊雲 TokenHub 開 API Key（係 TokenHub key，唔係 CAM SecretId/SecretKey），
  填入 `tools/custom-task-agent/.env` 嘅 `VISION_API_KEY`，模型預設 `hy4`、
  base URL 預設 `https://api.hunyuan.cloud.tencent.com/v1`。
- 之後定時任務只需執行：`node tools/custom-task-agent/scan.mjs --limit 5`
- 已用 `--mock` 驗證整個掃描／提交／刪相 pipeline；真實模型呼叫要等有 key 先試。
- 如模型需要關思考／加參數，可用 `VISION_EXTRA_BODY`（JSON 字串）。

---

## 5. 待其他 Agent 接手嘅工作

### A. 極簡上傳頁（已完成：custom-task.html，可選打字說明）

> 2026-12-22 已上線：`custom-task.html` + `custom-task.js`；有可選「打字說明」textarea（留空 OK），
> 上傳時有寫就加 header `X-Proof-Note`。以下保留原本規劃作參考。

- 新增獨立頁（建議 `custom-task.html` + `custom-task.js`），入口放喺 `study-room.html` 或
  `study.html` 嘅卡片區（跟現有 `workspace.html` / `rest.html` 風格）。
- **頁面上唔可以有任何文字輸入框**（冇任務名、冇復盤、冇標題欄）。唯一互動係：
  揀相／影相按鈕、拖放區（桌面）、上傳進度／結果提示。
- 認證：讀 `localStorage['ciallo:studySync:token']`；如果冇 token，顯示「請先喺 Study Room 登入同步」加連結（唔好喺呢頁加密碼輸入框），或用現有登入流程。
- 前端壓縮（上傳前必做）：
  1. `<input type="file" accept="image/*" capture="environment">`（隱藏，由大按鈕／拖放觸發）；
  2. 用 `createImageBitmap(file, { imageOrientation: 'from-image' })` 或 `<img>` 載入；
  3. canvas 縮到最長邊 ≤ 1600px；
  4. `canvas.toBlob(cb, 'image/jpeg', 0.72)`；如果大過 ~600 KB 就試 0.6／0.5 或再縮細；
     最終一定要 < 2 MB（Worker 硬上限 2,097,152 bytes）；
  5. 預覽縮圖（可選）＋ 上傳狀態；`fetch(API + '/proofs/upload', { method:'POST', headers:{ 'Content-Type':'image/jpeg', 'Authorization':'Bearer '+token }, body: blob })`；
  6. 成功後顯示「已上傳，AI 會自動辨識」並自動清空，可以連續再傳第二張；
     失敗要顯示原因（401 請重新登入／413 太大／415 非 JPEG／網絡）。
- API base 由 `SITE_DATA.studyRoom.syncApiUrl` 讀（`data.js`），唔好硬編碼。
- 手機（390px）要正常；跟現有深色風格；`prefers-reduced-motion` 友好；0 console errors。
- 完成後更新 `README.md`、commit + push（跟 repo 慣例），並用 Electron + CDP 實測。

### B. 文字紀錄頁（可同 A 同一頁下面，或另開分頁）

- 讀 `GET /records?limit=100`（Bearer token）；新至舊顯示時間線／卡片：
  `text`、日期時間（香港時間）、`tags` chip、`activity`、`confidence`（可選）。
- 空狀態、載入中、錯誤（401 → 提示重新登入）都要有。
- 每條有刪除掣（確認後 `DELETE /records?id=`，成功即時移除）。
- 唔會有相片顯示（相片已自動刪除）；可加一句「相片只作辨識用，已自動刪除」。
- 重新聚焦頁面／按鈕可刷新；390px 無橫向溢出。

### C. 定時掃描任務（WorkBuddy 国内版）

- 用家自己喺 WorkBuddy 国内版設定定時任務（模式 A，prompt 見上）；或
- 如選模式 B：用家填 `VISION_API_KEY` 後，先跑 `node tools/custom-task-agent/scan.mjs --limit 1`
  驗證真實模型回傳，再設定時任務執行 `node tools/custom-task-agent/scan.mjs --limit 5`。
- 定時任務要處理：pending=0 時直接結束；API 失敗時如實報告；唔好重複提交已刪相片（會回 duplicate／404）。

---

## 6. 已知限制／備註

- Worker 目前只收 JPEG（前端壓縮後輸出 JPEG）；HEIC／PNG 由前端 canvas 轉 JPEG。
- 紀錄列表每次最多回 500 條；將來多可以用 `date=YYYY-MM-DD` 篩選或加分頁。
- 相片 15 日 lifecycle 係「最後防線」；正常流程 `recognize` 會即時刪除。如果相片一直未辨識
  （例如 Agent 冇跑），15 日後 R2 會自動清走，唔會爆 storage。
- 若用家想提早清走未辨識相片，可直接刪 R2 `temp-proofs/` object（或等 lifecycle）。
- Worker 改動要 `cd "D:\My website\api" && npx wrangler deploy`；`AGENT_TOKEN` 要改就用
  `npx wrangler secret put AGENT_TOKEN` 並同步更新 `api/.dev.vars`。

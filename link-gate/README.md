# link-gate — 零知識前端 + 人工授權閘道

用嚟喺公開靜態網站（`#sec-links`）放一條**受保護嘅個人連結**（例如 Pixiv）。
前端 HTML / JS / CSS **完全唔會出現目標連結、路徑、用戶 ID、加密密鑰**；真正連結只存喺
Cloudflare Worker 機密 `PIXIV_URL`，要同時過兩把鎖先會被 302 跳轉出去：

```
訪客                         Cloudflare Worker（link-gate）                 你（Telegram）
 │  GET /api/quiz            │                                              │
 │──────────────────────────▶│ 回題目／選項（冇答案）                         │
 │  POST /api/apply          │                                              │
 │  {answers, note}          │ 1) 按 CF-Connecting-IP 速率限制                │
 │──────────────────────────▶│ 2) 核對答案（普通題錯→403；否決題錯→照 pending）│
 │                           │ 3) KV 寫 req:<id> = pending                    │
 │                           │ 4) Bot API sendMessage（身分備註＋批准/拒絕按鈕）│
 │◀── {requestId}（只有 ID）─│─────────────────────────────────────────────▶│
 │                           │                                              │
 │ 每 3 秒 GET /api/status   │◀── 你撳「✅ 批准」/「❌ 拒絕」（HMAC 簽名＋exp）─│
 │──────────────────────────▶│ 驗簽＋驗過期 → 改狀態；批准先簽發 60 秒 token   │
 │◀── approved + token ──────│                                              │
 │  GET /api/go?token=...    │ 先 delete tok:<token>（用完即刪）再 302        │
 │──────────────────────────▶│ ──────────────────────▶ env.PIXIV_URL        │
```

## 目錄

```
link-gate/
├─ worker.js      ← 單一 Worker（全部 API、HMAC、Telegram、CORS）
├─ wrangler.toml  ← KV binding「GATE_KV」＋非機密 vars（機密用 secret put）
├─ selftest.mjs   ← 本機自動測試（70 項檢查；Mock KV + Mock Telegram，唔使 Cloudflare 帳號）
├─ check.mjs      ← 部署後線上自檢（/api/health、CORS、題目介面、首頁 meta；唔使金鑰）
├─ leak-scan.mjs  ← 零洩露掃描（掃 repo 同線上首頁/JS/CSS）
└─ README.md      ← 呢份文件
```

前端喺網站根目錄：`link-gate.js`（入口卡＋問答表單＋3 秒輪詢）、`data.js` 嘅 `linkGate`
（Worker 網址同顯示文字）、`style.css` 嘅 `.linkgate*` 樣式、`index.html` 載入 `link-gate.js`。
Worker 原始碼同文件已加入 `.assetsignore`，唔會被當靜態資源公開。

---

## 1. API 一覽

| 方法 | 路徑 | 認證 | 用途 |
| :-- | :-- | :-- | :-- |
| GET | `/api/quiz` | CORS | 回題目（`id/q/type/options`），**永遠唔回答案、`accept`、`veto`** |
| POST | `/api/apply` | CORS＋速率限制 | body `{answers:{qid:value}, note}`；答啱只寫 `pending` 並回 `{requestId}`（UUID）；同時 Telegram 通知 |
| GET | `/api/status?id=<UUID>` | CORS | `pending`／`approved`（＋一次性 `token`）／`rejected`／`expired` |
| GET | `/api/approve?rid=&exp=&sig=` | HMAC-SHA256＋過期時間 | Telegram 按鈕；批准後簽發 `TOKEN_TTL_SEC`（預設 60 秒）一次性 token |
| GET | `/api/reject?rid=&exp=&sig=` | HMAC-SHA256＋過期時間 | Telegram 按鈕；拒絕（如果之前已批准，會即刻撤銷未用 token） |
| GET | `/api/go?token=` | 一次性 token | 先由 KV 刪除 token（防重放）再 `302` 去 `env.PIXIV_URL`；無效／用過／過期回 `410` |
| GET | `/api/health` | CORS（或 curl 冇 Origin） | 部署自檢：`{ok, checks, missing, quiz:{questions,choice,veto}, origins, limits}`；設定齊回 `200`，否則 `503`；**唔回任何機密值、題目內容或目標連結** |

- 簽名訊息：`v1|<action>|<rid>|<exp>`（`action` = `approve` 或 `reject`），HMAC-SHA256、base64url（43 字元）。
  `exp` 係 Unix 秒；批准／拒絕連結有效期由 `APPROVAL_TTL_SEC` 控制（預設 3600 秒）。
- 批准連結**只可以批准一次**：重複撳會回「已批准，唔會重複簽發」；已拒絕後批准回 409；
  已批准後撳拒絕會撤銷未用 token。
- **否決題（`veto: true`）**：答錯唔會即時 403，照樣開 `pending`（「答錯仍然可以答下一題」）；
  但申請會標記 `vetoed`，Telegram 通知寫明「否決題答錯」，只提供「拒絕」按鈕；
  即使有人用有效簽名去撳批准，Worker 都係回 `403 不能批准` —— 最終一定唔會批准，
  `REQUEST_TTL_SEC` 後自動過期。
- 普通題（冇 `veto`）答錯 → 一律 `403 {"error":"答案不正確，請再試一次"}`，唔開申請、唔通知 Telegram、唔講邊題錯。
- 所有 API 回應 `Cache-Control: no-store`；HTML 頁有 CSP、`Referrer-Policy: no-referrer`、`X-Frame-Options: DENY`。
- 速率限制：`/api/apply` 以 `CF-Connecting-IP` 計，KV 固定窗口，預設每 IP 每 10 分鐘最多 5 次
  （**答錯都計**）；超過回 `429`＋`Retry-After`。KV 只存 IP 嘅 HMAC 雜湊，唔存原 IP。

### `/api/health` 部署自檢

`GET /api/health` 只回「設定齊唔齊」同數量，**唔會**回任何機密值、題目文字、答案或者目標連結：

| 欄位 | 內容 |
| :-- | :-- |
| `ok` | 六個 checks 全部 true 先係 `true`；否則 HTTP `503` |
| `checks` | `kv`（`GATE_KV` binding）／`target`（`PIXIV_URL` 存在且 `https://`）／`signing`（`SIGN_SECRET` ≥ 16 字元）／`telegram`（`TG_BOT_TOKEN`＋`TG_CHAT_ID` 都有）／`quiz`（`QUIZ_CONFIG` 可解析）／`origins`（`ALLOWED_ORIGINS` 非空） |
| `missing` | 未通過嘅 check 名（例如漏設 `ALLOWED_ORIGINS` → `["origins"]`） |
| `quiz` | `{questions, choice, veto}` 數量；`QUIZ_CONFIG` 壞咗會係 `null` |
| `origins` | 白名單 origin 數量 |
| `limits` | token／申請／批准 TTL、申請限流數字 |

- 由瀏覽器帶 `Origin` 呼叫都要喺 `ALLOWED_ORIGINS` 白名單（陌生 Origin `403`）；`curl` 冇 Origin 可以直接睇。
- 健康檢查只保證**設定齊**；「Telegram 真係送到」「KV 真係寫到」要真係提交一次申請先驗到。

### 前端錯誤文案（v14）

以前乜錯都寫「請檢查網絡」，但最常見嘅其實係 Worker 漏設 `ALLOWED_ORIGINS`
（403 `{"error":"Origin not allowed"}`）。而家 `link-gate.js` 按原因分開講：

| 情境 | 顯示文案 |
| :-- | :-- |
| 載入問題 403 `Origin not allowed` | 受保護連結服務暫時拒絕咗呢個網站嘅請求（設定問題），請通知站長。 |
| 載入問題 404 | 搵唔到受保護連結服務（可能未部署或網址有誤），請通知站長。 |
| 載入問題 5xx | 伺服器暫時出錯，請稍後再試。 |
| 載入問題回應唔係題目 JSON | 伺服器回應異常，請稍後再試。 |
| 網絡斷（fetch 失敗） | 連唔到伺服器，請檢查網絡後再試。 |
| 提交時 403 `Origin not allowed` | 同「設定問題」提示（唔會再誤導成「答案不正確」） |
| 提交時 403 其他 | 答案不正確，請再試一次。 |
| 提交時 429 | 提交太頻繁，請 N 分鐘／秒後再試。 |
| 提交時 400 | 顯示 Worker 回嘅中文錯誤（例如「提交內容過大」） |
| 提交時 500 `系統未設定完成` | 受保護連結服務未設定完成，暫時未能處理申請，請通知站長。 |
| 提交時 502 | 通知本人失敗，請稍後再試。 |
| 提交時其他 5xx | 伺服器暫時出錯，請稍後再試。 |
| 輪詢時 403／404／5xx／斷網 | 輪詢列顯示原因：「服務暫時拒絕咗本站請求（設定問題），請通知站長。」／「搵唔到服務端點，請通知站長。」／「伺服器暫時出錯，重試中…」／「網絡唔穩定，重試中…」 |

載入錯誤有「重試」掣；提交錯誤保留已填答案，按鈕恢復做「提交申請」，直接再撳即可。

### KV 資料（binding：`GATE_KV`）

| Key | Value | TTL | 說明 |
| :-- | :-- | :-- | :-- |
| `req:<requestId>` | `{v,status,vetoed,note,ipHash,createdAt,expiresAt,tokenId?,approvedAt?}` | `REQUEST_TTL_SEC`（預設 3600） | 申請狀態；批准後改為 `approved`＋`tokenId`（TTL 收窄到 token 過期後 5 分鐘） |
| `tok:<token>` | `{rid,exp}` | `TOKEN_TTL_SEC`（60，KV 下限 60） | 一次性 token；`/api/go` 讀完即 `delete` |
| `rl:apply:<ipHash>:<window>` | 次數 | `RATE_WINDOW_APPLY_SEC` | `/api/apply` 速率限制計數器 |

> ⚠️ **KV 一致性限制（要知）**：Workers KV 係 eventually consistent，冇compare-and-swap。
> 我哋用「短 TTL（60 秒）＋ `/api/go` 先 `delete` 再 `302`」將重放窗口收窄到極細；
> 單一用戶正常使用已經足夠，但喺極端情況下（兩個 data center 同一瞬間各拎到舊快取）
> 理論上仍可能有一次重放。若要**嚴格數學上嘅單次**，應改用 Durable Object 做 token store。
> 另外批准連結本身喺有效期內被複製都撳得（簽名＋過期時間＋Telegram 私聊保護）。

---

## 2. 設定（`wrangler.toml`）

| 名稱 | 類型 | 說明 |
| :-- | :-- | :-- |
| `GATE_KV` | KV binding | 必填；喺 `[[kv_namespaces]]` 設定 `binding = "GATE_KV"` 同 `id` |
| `ALLOWED_ORIGINS` | var | 允許呼叫 `/api/*` 嘅網站 origin，逗號分隔（預設 `https://website.ciall0.workers.dev`） |
| `REQUEST_TTL_SEC` | var | 申請 `pending` 有效期，預設 `3600`（300–86400） |
| `APPROVAL_TTL_SEC` | var | Telegram 批准／拒絕連結有效期，預設 `3600` |
| `TOKEN_TTL_SEC` | var | 一次性 token 有效期，預設 `60`（60–600；KV TTL 下限係 60） |
| `RATE_LIMIT_APPLY` | var | 每個 IP 每窗口最多申請次數，預設 `5` |
| `RATE_WINDOW_APPLY_SEC` | var | 速率限制窗口秒數，預設 `600` |

### 需要用 `wrangler secret put` 設定嘅機密（5 個）

| Secret | 內容 |
| :-- | :-- |
| `PIXIV_URL` | **真正目標連結**（只存在 Cloudflare；唔好入 repo／前端／`wrangler.toml`） |
| `SIGN_SECRET` | HMAC-SHA256 簽名金鑰（隨機 32+ bytes，例如 `openssl rand -hex 32`）。用嚟簽批准／拒絕連結同雜湊 IP；轉咗之後所有舊連結即時失效 |
| `TG_BOT_TOKEN` | Telegram BotFather 發嘅 bot token（格式 `123456:ABC...`） |
| `TG_CHAT_ID` | 你本人嘅 Telegram chat id（同 bot 開始對話後用 `getUpdates` 或 @userinfobot 拎） |
| `QUIZ_CONFIG` | 問答設定 JSON（題目、選項、可接受答案、`veto`）；答案只留喺呢個加密 secret |

### `QUIZ_CONFIG` 格式

```json
{
  "questions": [
    { "id": "q1", "q": "題目一？", "type": "text", "accept": ["答案A", "答案B"], "veto": true },
    { "id": "q2", "q": "題目二（單選）？", "type": "choice", "options": ["選項甲", "選項乙", "選項丙"], "accept": "選項乙" },
    { "id": "q3", "q": "題目三？", "type": "text", "accept": "答案" }
  ]
}
```

- `id`：英數／`_`／`-`，1–24 字，唔可以重複。
- `type`：`text`（文字輸入）或 `choice`（單選；要 `options` 2–10 個）。`choice` 嘅 `accept` 要係其中一個選項。
- `accept`：字串或字串陣列；比對前會做 NFKC、去除首尾空白、壓縮中間空白、轉細寫（即大小寫／全半形／多餘空格都寬容）。
- `veto: true`（可選）：否決題；答錯照開 `pending`，但永遠唔可以批准（見上面）。
- 最多 12 題；題目 ≤200 字、選項 ≤80 字、答案 ≤200 字。

**示例（部署前請自行改）**：

```json
{
  "questions": [
    { "id": "fav_num", "q": "我最喜歡什麼數字？", "type": "text", "accept": ["114514", "67"], "veto": true },
    { "id": "fav_char", "q": "誰是我最喜愛的遊戲角色？", "type": "choice", "options": ["有坂真白", "綾地寧寧", "亞托莉", "可莉"], "accept": "有坂真白" },
    { "id": "fav_color", "q": "示例題：我最喜歡的顏色是？（部署前請替換）", "type": "text", "accept": ["藍色", "blue"] }
  ]
}
```

---

## 3. 部署步驟

以下全部喺 `D:\My website\link-gate` 執行（本機已經 `npx wrangler login` 過）。

### 3.1 開 Telegram bot（一次）

1. Telegram 搵 **@BotFather** → `/newbot` → 拎到 `TG_BOT_TOKEN`。
2. 用你本人帳號向新 bot 撳 **Start / 發任何一句訊息**（唔係 bot 唔可以主動搵你）。
3. 拎 `TG_CHAT_ID`：瀏覽器開 `https://api.telegram.org/bot<TOKEN>/getUpdates`，
   搵 `"chat":{"id":123456789,...}` 嗰個數字；或者向 @userinfobot 發訊息。

### 3.2 建 KV namespace

```powershell
cd "D:\My website\link-gate"
npx wrangler kv namespace create GATE_KV
```

輸出會有一行 `id = "xxxxxxxx..."`（對應 binding `GATE_KV`）。複製個 `id`，貼落
`wrangler.toml` 嘅 `id = "REPLACE_WITH_YOUR_KV_NAMESPACE_ID"`。

### 3.3 設 5 個 secrets

```powershell
npx wrangler secret put PIXIV_URL      # 貼上真正目標連結，Enter
npx wrangler secret put SIGN_SECRET    # 貼上 openssl rand -hex 32 出嘅隨機字串
npx wrangler secret put TG_BOT_TOKEN   # 貼上 BotFather 嘅 token
npx wrangler secret put TG_CHAT_ID     # 貼上你嘅 chat id
npx wrangler secret put QUIZ_CONFIG    # 貼上單行 QUIZ_CONFIG JSON，Enter（再按 Ctrl+Z + Enter 結束輸入）
```

> `QUIZ_CONFIG` 要係**單行有效 JSON**（可以先用 `node -e "console.log(JSON.stringify(require('./quiz.json')))"` 壓成一行）。

### 3.4 部署

```powershell
npx wrangler deploy
```

成功後會顯示 `https://link-gate.<你嘅子網域>.workers.dev`。如果唔係
`https://link-gate.ciall0.workers.dev`，改 `data.js` 嘅 `linkGate.apiUrl`；如果網站唔係
`https://website.ciall0.workers.dev`，改 `wrangler.toml` 嘅 `ALLOWED_ORIGINS` 再 `deploy` 一次。

### 3.4b 部署後自檢（每次 deploy 完即做）

```powershell
cd "D:\My website\link-gate"
node check.mjs
# 預設檢查 https://link-gate.ciall0.workers.dev ＋ https://website.ciall0.workers.dev
# 可自訂：node check.mjs https://<worker> https://<site>
# → 13 / 13 通過、SELF_CHECK_OK
```

`check.mjs` 會驗：`/api/health`（200 `ok:true`、白名單欄位唔洩露機密）、網站 Origin 嘅 CORS、
`/api/quiz` 只回題目、`OPTIONS` 預檢 204、陌生 Origin 403、假 requestId／假 token 唔會跳轉，
同首頁靜態 title／`og:title`／`canonical`。佢**唔會**提交申請、唔會通知 Telegram、唔使任何金鑰。

### 3.5 部署前端

改咗 `data.js`／`link-gate.js`／`style.css`／`index.html`，commit＋push 上 GitHub 就會自動部署靜態站。
（`link-gate/` 已喺 `.assetsignore` 排除，唔會被當靜態資產公開。）

### 3.6 本機驗證（唔使雲端）

```powershell
cd "D:\My website\link-gate"
node selftest.mjs
# → 70 / 70 通過、SELFTEST_OK

node leak-scan.mjs "https://<你嘅目標連結>" "https://website.ciall0.workers.dev"
# → ✅ 零洩露（本地 repo ＋線上首頁／JS／CSS 都搵唔到目標 host／路徑／ID）

node check.mjs   # 線上自檢（要已部署 Worker＋前端）→ 13 / 13 通過、SELF_CHECK_OK
```

---

## 4. 安全驗證清單（部署後照做）

以下 `<GATE>` 代表 `https://link-gate.<子網域>.workers.dev`。

### 4.0 一鍵自檢

```powershell
node check.mjs        # 全部通過會印 SELF_CHECK_OK；有 FAIL 會列明邊項同 HTTP 狀態
```

如果 `/api/health` 回 `503 {"ok":false,"missing":["origins"],...}`，即係
`wrangler.toml` `[vars]` 漏咗 `ALLOWED_ORIGINS = "https://website.ciall0.workers.dev"`，
補返再 `npx wrangler deploy`（改 var 唔會影響已設定嘅 secret）。

### 4.1 前端零洩露

```powershell
# 1) 本地 repo ＋線上靜態檔自動掃描（會同時檢查 index.html 引用嘅 JS/CSS）
cd "D:\My website\link-gate"
node leak-scan.mjs "https://<你嘅目標連結>" "https://website.ciall0.workers.dev"

# 2) 人手再核對（應該全部冇輸出）
curl -s https://website.ciall0.workers.dev/ | Select-String -Pattern "<目標網域>","<目標ID>"
curl -s https://website.ciall0.workers.dev/link-gate.js | Select-String -Pattern "<目標網域>","<目標ID>","PIXIV_URL"
curl -s https://website.ciall0.workers.dev/data.js | Select-String -Pattern "<目標網域>","<目標ID>"
```

- DevTools → Sources：搵 `link-gate.js`、`data.js`、`index.html`，應該只有 Worker 網址同題目表單，
  **冇**目標連結、`PIXIV_URL`、`SIGN_SECRET`、答案。
- DevTools → Application → Session Storage：只有 `ciallo:linkgate:pending`（`{id, at}`），冇 token／連結。
- 網絡請求：批准前只會有 `/api/quiz`、`/api/apply`、`/api/status`；**唔會**有 `/api/go` 或者目標網域請求。
- `curl -s -o /dev/null -w "%{http_code}" https://website.ciall0.workers.dev/link-gate/worker.js`
  → 應該 `404`（Worker 原始碼冇被當靜態資源公開）。

### 4.2 未授權阻斷

```powershell
# 亂打／過期 requestId：只會係 expired，唔會洩露任何嘢
curl -i "$GATE/api/status?id=00000000-0000-4000-8000-000000000000"
# HTTP 200，{"status":"expired"}

# 假 token／已用 token：410，冇 Location header
curl -i "$GATE/api/go?token=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

# 外來 Origin（瀏覽器情境）：403 / 冇 CORS header
curl -i -X POST "$GATE/api/apply" -H "Origin: https://evil.example" -H "Content-Type: application/json" -d "{}"

# 答錯普通題：403 通用錯誤（唔講邊題錯、唔會通知 Telegram）
curl -i -X POST "$GATE/api/apply" -H "Origin: https://website.ciall0.workers.dev" -H "CF-Connecting-IP: 203.0.113.99" -H "Content-Type: application/json" -d "{\"answers\":{...},\"note\":\"測試\"}"
```

### 4.3 完整流程＋Token 重放失效

1. 喺網站撳「🔒 Pixiv 受保護」，填啱答案＋身分備註 → Telegram 收到通知（有身分備註、IP、申請編號）。
   `curl -s "$GATE/api/status?id=<requestId>"` → `{"status":"pending"}`。
2. Telegram 撳「✅ 批准」→ 瀏覽器見到「已批准…60 秒內有效」。
3. 訪客頁面 3 秒內自動跳去 `/api/go?token=...` → 第一次 `302 Location: <目標連結>`；
   **即刻再撳一次瀏覽器 Back／Refresh 或者 `curl -i` 同一個 token → `410`、冇 Location**（重放失效）。
4. 60 秒後先批准都唔得：批准連結過期 → `410`；批准後 60 秒內唔用 token → `/api/status` 回 `expired`、`/api/go` 回 `410`。
5. 篡改批准連結任何一個參數（`rid`／`exp`／`sig`／改用 reject 簽名）→ `403`。
6. Telegram 撳「❌ 拒絕」→ 訪客頁面 3 秒內顯示「本人已拒絕」；再撳批准連結 → `409`。

```powershell
# 重放示範（<TOKEN> 由批准後 /api/status 或 DevTools 拎）
curl -i "$GATE/api/go?token=<TOKEN>"   # 第一次：HTTP/1.1 302 + Location: <目標>
curl -i "$GATE/api/go?token=<TOKEN>"   # 第二次：HTTP/1.1 410 + 冇 Location
curl -s "$GATE/api/status?id=<requestId>"   # → {"status":"expired"}
```

### 4.4 防刷／防爆破

```powershell
# 同一個 IP 連續 6 次 POST /api/apply（答錯都計）→ 第 6 次 429 + Retry-After
1..6 | ForEach-Object {
  curl -s -o NUL -w "%{http_code}`n" -X POST "$GATE/api/apply" `
    -H "Origin: https://website.ciall0.workers.dev" -H "CF-Connecting-IP: 203.0.113.77" `
    -H "Content-Type: application/json" -d "{`"answers`":{`"fav_num`":`"1`",`"fav_char`":`"有坂真白`",`"fav_color`":`"x`"},`"note`":`"test`"}"
}
```

> 用 curl 本機試速率限制時，記得自己加 `CF-Connecting-IP`（Cloudflare 邊緣會覆寫真實請求嘅呢個 header）。

### 4.5 否決題

- 第一題（`veto: true`）故意答錯、其餘答啱 → 照樣收到 `requestId`、`pending`；
  Telegram 通知寫明「⚠️ 否決題答錯 — 唔可以批准」且**只有拒絕掣**；
  就算有人自己砌一條簽名正確嘅 `/api/approve` 都係 `403`；最終只可以拒絕或者等過期。

---

## 5. 注意事項

- **Telegram bot 私隱**：批准／拒絕連結有 HMAC 簽名同過期時間，任何人拎到都撳得；所以 bot 對話要自己keep 好，唔好轉發。
- **改答案／加題**：`wrangler secret put QUIZ_CONFIG` 再 `deploy` 唔使改，前端會即時用新題目（前端冇快取）。
- **輪換金鑰**：重新 `wrangler secret put SIGN_SECRET` 後，所有未撳嘅批准連結即時失效。
- **網站換 domain**：記住更新 `wrangler.toml` 嘅 `ALLOWED_ORIGINS`（例如加 GitHub Pages `https://<user>.github.io`）再 `deploy`。
- **前端顯示「暫時未能載入問題」**：先 `cd link-gate && node check.mjs`；如果 `/api/health` 回 `503 {"ok":false,"missing":["origins"]}` 或 `error:"Origin not allowed"`，即係 Worker 嘅 `ALLOWED_ORIGINS` 未包含網站 origin — 確認 `wrangler.toml` `[vars]` 有 `ALLOWED_ORIGINS = "https://website.ciall0.workers.dev"`，再 `npx wrangler deploy`（改 var 唔會影響已設定嘅 secret）。
- **前端錯誤提示點睇**：v14 起會分清「設定問題（403 Origin not allowed）」「答案錯」「太頻繁」「伺服器錯」「網絡斷」；見上面「前端錯誤文案」表。如果見到「拒絕咗呢個網站嘅請求（設定問題）」＝ Worker 白名單／健康檢查問題，唔係訪客網絡問題。
- **健康檢查唔會幫你試 Telegram／KV**：`/api/health` 只查設定存在同格式；實際 sendMessage 或 KV 寫入失敗要睇 `wrangler tail` 或者真係提交一次申請。
- **本機 `wrangler dev`**（可選）：喺 `link-gate/` 開 `.dev.vars`（已 gitignore）填 `PIXIV_URL=...`、`SIGN_SECRET=...`、`TG_BOT_TOKEN=...`、`TG_CHAT_ID=...`、`QUIZ_CONFIG=...`，再 `npx wrangler dev`（本機 KV 自動模擬；`.dev.vars` 絕對唔好 commit）。
- **目標連結一旦外洩**（例如你自己喺公開場合貼過），閘道都幫唔到；呢個系統係「唔批准就唔會由呢個網站拎到」。

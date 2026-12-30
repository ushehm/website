# 購買願望清單（wishlist Worker）

> 個人專用「後端主導、免改 `data.js`」願望購買清單。資料存喺 Cloudflare R2 `wishlist-data`
> 入面嘅 `wishlist.json`；所有欄位驗證、金額加總、冷靜期計算、篩選排序全部喺 Worker 做完，
> 前端（主頁公開區塊／SSR 管理頁）只負責顯示同送出請求，唔會自己計任何核心金額或狀態。

---

## 1. 架構總覽

```
                    ┌──────────────────────────────────────────────────────┐
  訪客（首頁）       │  Cloudflare Worker：wishlist                          │
  index.html         │  https://wishlist.ciall0.workers.dev                  │
  wishlist.js  ──────▶  GET /wishlist/public（公開唯讀；後端計算＋篩選排序）   │
  （#sec-buywish）   │              │                                       │
                    │              ▼                                       │
  管理員（瀏覽器）    │  R2 bucket：wishlist-data                             │
  /wishlist/admin ◀──▶  ├─ wishlist.json          （主儲存檔）               │
  HttpOnly Cookie    │  └─ wishlist.backup.json   （匯入前自動備份）          │
  / API Bearer       │                                                       │
                    └──────────────────────────────────────────────────────┘
```

- **獨立 Worker**：`wishlist/`（同 `study-room-sync`、`link-gate` 完全分開；唔影響現有功能）。
- **R2 binding**：`WISHLIST_DATA` → bucket `wishlist-data`。
- **主頁位置**：`index.html` 嘅 `#sec-buywish`，放喺留言板（`#sec-guestbook`）正下方、隨機漫畫上面；
  由 `wishlist.js`（公開顯示）＋`wishlist.css`（首頁專用樣式）負責，**唔需要改 `data.js`**。
- **管理介面**：由 Worker SSR 渲染（`GET /wishlist/admin`），登入用 HttpOnly Session Cookie。

### 檔案

| 檔案 | 作用 |
| --- | --- |
| `worker.js` | Worker 入口：路由、認證、R2 讀寫（ETag 樂觀鎖）、驗證、計算、SSR 管理頁／登入頁 |
| `admin-ui.js` | 管理頁用嘅 CSS（`ADMIN_CSS`）同瀏覽器端 JS（`ADMIN_JS`），由 `worker.js` 嵌入 SSR HTML |
| `wrangler.toml` | R2 binding `WISHLIST_DATA`、`[vars]`（`ALLOWED_ORIGINS`／`SITE_URL`／`SESSION_TTL_SEC`） |
| `selftest.mjs` | 本機單元＋整合測試（Mock R2，模擬 ETag／onlyIf；206 項） |
| `check.mjs` | 部署後線上自檢（唯讀，唔使密碼；--pending-secrets 模式） |
| `README.md` | 呢份文件 |

---

## 2. 資料模型

### 2.1 儲存檔 `wishlist.json`

```json
{
  "version": 1,
  "updatedAt": "2026-12-28T13:00:00.000Z",
  "items": [
    {
      "id": "wl_m9x0abc12def",
      "name": "薩爾達傳說 王國之淚",
      "price": 428,
      "category": "遊戲",
      "priority": "必要",
      "status": "想買",
      "url": "https://www.nintendo.com.hk/",
      "imageUrl": "",
      "note": "等特價再買",
      "createdAt": "2026-12-28T12:00:00.000Z",
      "updatedAt": "2026-12-28T12:00:00.000Z",
      "purchasedAt": null,
      "actualPrice": null
    }
  ]
}
```

- `version` 固定 `1`；`updatedAt` 係最後寫入時間（ISO 8601 UTC）。
- `items` 最多 **1000** 項。
- 匯出嘅 `wishlist.json` 就係呢個格式（pretty JSON，結尾換行）；匯入亦接受純項目陣列 `[ {...}, ... ]`。

### 2.2 項目欄位白名單（13 個）

| 欄位 | 類型 | 規則 |
| --- | --- | --- |
| `id` | string | 新增時由後端產生 `wl_<時間36進位><6位hex>`；匯入可自帶（`^[A-Za-z0-9_-]{1,64}$`，不可重複） |
| `name` | string | 必填，去除首尾空白後 1–100 字 |
| `price` | number | 必填，HKD，`0`–`10,000,000`，最多兩位小數（唔接受字串） |
| `category` | string | 必填：`3C數碼`／`遊戲`／`書籍`／`服飾`／`其他` |
| `priority` | string | 必填：`必要`／`想要`／`純收藏` |
| `status` | string | `想買`／`觀望中`／`等特價`／`已購入`／`已放棄`；新增預設 `想買` |
| `url` | string | 可選；只接受 `https://`（拒絕 `http://`、`javascript:`、`ftp:`、含空白），最長 2048 字；冇就 `""` |
| `imageUrl` | string | 可選；同 `url` 一樣只接受 `https://`，最長 2048 字；冇就 `""` |
| `note` | string | 可選，最多 500 字；冇就 `""` |
| `createdAt` | string | ISO 8601；新增時由後端填現在時間；匯入可自帶（2000-01-01 至現在＋2 日） |
| `updatedAt` | string | ISO 8601；每次成功修改由後端更新 |
| `purchasedAt` | string \| null | 只適用於 `已購入`；其他狀態強制 `null` |
| `actualPrice` | number \| null | 只適用於 `已購入`（HKD，同 `price` 規則）；其他狀態強制 `null` |

- **白名單**：任何唔喺上面清單嘅欄位（包括 `id` 以外嘅系統欄位）一律 `400`，唔會被靜默忽略。
- 新增／修改時，所有欄位都會先驗證，任何一項唔合格 → 整次請求 `400`，唔會寫入。

### 2.3 狀態轉換（`已購入` 規則，已同用戶確認）

- 由其他狀態 **切換去 `已購入`**：
  - `actualPrice` 留空 → **自動填入 `price`**（用合併後嘅 `price`）；有提供就驗證後採用。
  - `purchasedAt` 留空 → **自動填入現在時間**；有提供（ISO）就驗證後採用。
- **保持 `已購入`**：只改其他欄位時，`actualPrice`／`purchasedAt` 不變；`actualPrice` 留空都保留舊值；可再手動改。
- **由 `已購入` 切返其他狀態**：`actualPrice` 同 `purchasedAt` **自動清空為 `null`**。
- 非 `已購入` 狀態帶 `actualPrice`／`purchasedAt`（非空）→ `400`。

---

## 3. 後端計算規則

| 計算 | 規則 |
| --- | --- |
| `daysSinceAdded`（加入至今過了幾天） | `floor((now − createdAt) / 1 日)`，最少 0；同時回傳 `addedText`（`已加入 N 天`） |
| `isCooling`（冷靜中） | 狀態屬 `想買／觀望中／等特價` **而且** 加入未滿 **7 日** |
| `coolingDaysLeft`（剩餘 X 天） | `ceil((7 日 − 已過時間) / 1 日)`；剛加入係 7、第 6.5 日係 1、滿 7 日後為 0 |
| `coolingText` | 冷靜中 → `冷靜中 · 剩餘 X 天`；未購但滿 7 日 → `冷靜期已過`；已購入 → `已購入`；已放棄 → `已放棄` |
| `summary.unpurchasedTotal`（全部未購總金額） | 狀態屬 `想買／觀望中／等特價` 嘅 `price` 總和（**排除已購入、已放棄**） |
| `summary.necessaryTotal`（必要項目總金額） | 上述未購項目之中 `priority === '必要'` 嘅 `price` 總和 |
| `summary.coolingCount` | 冷靜中項目數 |
| `summary.totalItems` | 全部項目數（不管狀態） |
| `summary.purchasedCount` / `abandonedCount` | 已購入／已放棄項目數 |
| `summary.spentTotal` | 已購入項目 `actualPrice`（冇就 `price`）總和；**只喺需認證嘅 `GET /wishlist` 回傳，公開端點唔回** |
| 金額精度 | 所有加總以「整數分」累加再除 100，避免浮點誤差（例：0.1 + 0.2 = 0.30） |
| 顯示文字 | `priceText`／`actualPriceText`、`createdAtText` 等（香港時間 `YYYY-MM-DD HH:mm`）全部由後端提供 |

> 篩選（`status`／`category`／`priority`／`cooling`／`q`）同排序只影響回傳嘅 `items` 同 `count`；
> `summary` 永遠係**整個清單**嘅全局統計。`total` 係全部項目數。

---

## 4. 認證與安全

### 4.1 兩種憑證（同一個 HMAC-SHA256 session token）

1. **Bearer Token**（API／curl）
   ```bash
   curl -s -X POST https://wishlist.ciall0.workers.dev/wishlist/auth/login \
     -H 'Content-Type: application/json' \
     -d '{"password":"<WISHLIST_PASSWORD>"}'
   # → { "ok": true, "token": "<payload>.<signature>", "expiresAt": "...", "expiresInSec": 604800 }
   curl -s https://wishlist.ciall0.workers.dev/wishlist -H "Authorization: Bearer <token>"
   ```
2. **HttpOnly Session Cookie**（管理頁）
   - `POST /wishlist/admin/login`（`application/x-www-form-urlencoded`，`password=...`）
     → `303 /wishlist/admin` ＋ `Set-Cookie: wl_session=...; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure`（HTTPS 時）。
   - Cookie 認證嘅**寫入操作**（POST／PATCH／DELETE）另外要 header `X-CSRF-Token`（管理頁 JS 由 SSR bootstrap 取得；值 = `HMAC(secret, 'csrf:' + token)` 頭 32 字）。Bearer 認證唔使 CSRF。
   - 登出：`POST /wishlist/admin/logout`（表單帶 `_csrf`）或 `POST /wishlist/auth/logout`（清 cookie）。

### 4.2 保護範圍

- **公開（免認證）**：`GET /wishlist/health`、`GET /wishlist/public`、`GET /wishlist/admin/login`、`POST /wishlist/admin/login`、`POST /wishlist/auth/login`、`POST /wishlist/auth/logout`、`OPTIONS` 預檢、`GET /`（302 去管理頁）。
- **需要認證（未授權 → `401`；Origin 唔啱 → `403`）**：
  `GET /wishlist`、`POST /wishlist/items`、`PATCH /wishlist/items/:id`、`DELETE /wishlist/items/:id`、`POST /wishlist/quick-add`、`GET /wishlist/export`、`POST /wishlist/import`、`GET /wishlist/auth/session`、`GET /wishlist/admin`（未登入回 `401` 登入表單 HTML）。
- 管理頁未登入：`GET /wishlist/admin` → `401`（HTML 登入表單，順便符合「未授權回傳 401」）。
- 公開 `GET /wishlist/public` 只回公開欄位：`id / name / price / priceText / category / priority / status / statusTone / isCooling / coolingDaysLeft / coolingText / daysSinceAdded / addedText / createdAt / url / imageUrl`
  — **唔會回 `note`、`actualPrice`、`purchasedAt`、`spentTotal`**。

### 4.3 其他防護

- Session token：`base64url(payload).base64url(HMAC-SHA256(payload))`；payload 有 `sub/iat/exp/jti`；有效期 `SESSION_TTL_SEC`（預設 604800 秒＝7 日，範圍 300–2592000）。改 `WISHLIST_SESSION_SECRET` 可即時令全部舊 token 失效。
- 密碼／簽名比較用固定長度常數時間比較（先 SHA-256 再逐 byte XOR），唔會洩漏長度／前綴。
- 登入節流：同一 IP 連續錯 5 次 → 鎖 15 分鐘（`429` + `Retry-After`）；每次錯密碼固定延遲 250ms。節流狀態存喺單一 isolate 記憶體（重啟清零；Cloudflare 多 isolate 時屬盡力而為）。
- **Origin 白名單**：有 `Origin` header 嘅請求一定要喺 `ALLOWED_ORIGINS`（Worker 自己嘅 origin 自動加入）之內，否則 `403`。
  例外：`Origin: null` 且 `Sec-Fetch-Site: same-origin`（有啲瀏覽器對同源表單會咁送）當冇 Origin 處理；跨站 `Origin: null` 照樣 `403`。
  管理頁 `Referrer-Policy: same-origin`（唔用 `no-referrer`，否則 Chromium 表單 POST 會送 `Origin: null`）。
- 管理頁 HTML 回應：`Cache-Control: no-store`、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、
  `Referrer-Policy: same-origin`、`Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src https: data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`、`noindex,nofollow`。
- 所有 SSR 輸出用 `esc()` 轉義；管理頁 bootstrap JSON 將 `< > &` 轉成 `\u003c` 等，唔會打爛 `<script>`。
- 請求 body 上限 1 MB（快速新增 200 KB、登入 4 KB）；超過 → `413`。
- Worker 目錄 `wishlist/` 已加入 `.assetsignore`，源碼唔會經靜態網站公開。

---

## 5. 併發與可靠性（ETag／If-Match）

- 讀取 `wishlist.json` 時記低 R2 物件 `etag`。
- 每次寫入都係「讀最新 → 改 → 條件寫入」：
  - 檔案已存在：`put(..., { onlyIf: { etagMatches: etag } })`
  - 檔案未存在：`put(..., { onlyIf: { etagDoesNotMatch: '*' } })`
- 條件唔成立（同時有另一個請求寫入成功）→ R2 `put` 回傳 `null` → Worker 自動重讀重試（最多 **5 次**，短隨機退避）；全部失敗 → `409`「同時有其他修改進行中」。
- 所以同時新增／修改唔會互相覆蓋：兩個併發寫入只有一個成功，另一個會重讀最新版本再套用自己嘅修改。
- **損壞保護**：`wishlist.json` 唔存在 → 當空清單；存在但 JSON 壞／缺 `items` 陣列 → `500` 並拒絕任何寫入（唔會靜靜覆蓋）。
- **匯入**：先做完整 Schema＋白名單驗證（全有或全無）；驗證通過後先將舊檔備份去 `wishlist.backup.json`，備份失敗就中止（`502`，主檔不變）；最後先條件寫入新清單。

---

## 6. API 一覽

所有回應都係 JSON（除咗管理頁 HTML／匯出檔），`Cache-Control: no-store`。錯誤格式：`{ "ok": false, "error": "訊息", "details"?: ... }`。

| 方法 | 路徑 | 認證 | 說明 |
| --- | --- | --- | --- |
| `GET` | `/wishlist/health` | 公開 | `{ ok, service:'wishlist', version, configured:{r2,password,sessionSecret}, missing:[], store:{readable,count,updatedAt} }`；未設定好 → `503` |
| `GET` | `/wishlist/public` | 公開 | 公開唯讀清單；支援同 `GET /wishlist` 一樣嘅查詢參數；只回公開欄位＋公開 summary |
| `POST` | `/wishlist/auth/login` | 公開 | JSON `{ password }` → `{ ok, token, tokenType:'Bearer', expiresAt, expiresInSec }`；錯密碼 `401`、太多 `429` |
| `POST` | `/wishlist/auth/logout` | 公開 | 清 cookie → `{ ok:true }` |
| `GET` | `/wishlist/auth/session` | 需要 | `{ ok:true, authenticated:true, mode:'bearer'\|'cookie', expiresAt }`；否則 `401` |
| `GET` | `/wishlist/admin/login` | 公開 | 登入頁 HTML（已登入 → `302 /wishlist/admin`） |
| `POST` | `/wishlist/admin/login` | 公開 | 表單登入 → `303`＋HttpOnly cookie；錯密碼 `401` HTML |
| `POST` | `/wishlist/admin/logout` | Cookie＋CSRF | 登出 → `303 /wishlist/admin/login`＋清 cookie |
| `GET` | `/wishlist/admin` | 需要 | SSR 管理頁（未登入 `401` 登入表單）。支援 `status`／`sort` 查詢參數由後端篩選排序 |
| `GET` | `/wishlist` | 需要 | 完整清單：`{ ok, version, updatedAt, count, total, summary, query, items }` |
| `POST` | `/wishlist/items` | 需要 | 新增項目（JSON）；`201 { ok, item, count }` |
| `PATCH` | `/wishlist/items/:id` | 需要 | 部分更新（只更新有提供嘅欄位；白名單）；`200 { ok, item }`；唔存在 `404` |
| `DELETE` | `/wishlist/items/:id` | 需要 | 刪除；`200 { ok, deleted, count }`；唔存在 `404` |
| `POST` | `/wishlist/quick-add` | 需要 | 快速貼入（JSON `{ text }` 或 `text/plain`）；解析＋驗證全部喺後端；`201 { ok, count, ids, total, summary }`；任何一行錯 → `400`＋`details.errors`，唔會新增任何項目 |
| `GET` | `/wishlist/export` | 需要 | 下載 `wishlist.json`（`Content-Disposition: attachment; filename="wishlist.json"`） |
| `POST` | `/wishlist/import` | 需要 | 匯入 JSON（物件 `{version,updatedAt?,items}` 或純陣列）；驗證失敗 `400`＋`details.errors`；成功 `200 { ok, count, updatedAt, backupCreated }`（取代全部舊項目，舊檔備份到 `wishlist.backup.json`） |

### 6.1 `GET /wishlist` 同 `GET /wishlist/public` 查詢參數

| 參數 | 值 | 說明 |
| --- | --- | --- |
| `status` | `想買`／`觀望中`／`等特價`／`已購入`／`已放棄`（可用逗號多選）；`unpurchased`（或 `未購`）＝想買＋觀望中＋等特價 | 狀態篩選；無效值 `400` |
| `category` | `3C數碼`／`遊戲`／`書籍`／`服飾`／`其他` | 分類篩選 |
| `priority` | `必要`／`想要`／`純收藏` | 優先級篩選 |
| `cooling` | `1`（或 `true`）＝只睇冷靜中；`0`＝唔篩選 | 冷靜期篩選 |
| `q` | 文字（最多 100 字） | 喺 `name`＋`note` 做不分大小寫子字串搜尋 |
| `sort` | `createdAt`（預設）／`updatedAt`／`price`／`name`／`actualPrice`／`days`／`cooling` | 排序欄位；亦接受 `sort=price:asc` 呢種連 order 寫法 |
| `order` | `asc`／`desc` | 排序方向；預設：`name`、`cooling` 用 `asc`，其餘 `desc`。`sort=cooling&order=asc` ＝冷靜中優先、剩餘天數最少（最緊急）排先 |

範例：

```bash
# 未購、必要、價格由低至高
curl -s "https://wishlist.ciall0.workers.dev/wishlist?status=unpurchased&priority=%E5%BF%85%E8%A6%81&sort=price&order=asc" \
  -H "Authorization: Bearer <token>"
```

### 6.2 新增／修改範例

```bash
# 新增（最簡）
curl -s -X POST https://wishlist.ciall0.workers.dev/wishlist/items \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"name":"機械鍵盤","price":599,"category":"3C數碼","priority":"必要"}'

# 切換狀態做已購入（實際成交價留空會自動用原價 599，purchasedAt 自動填現在）
curl -s -X PATCH https://wishlist.ciall0.workers.dev/wishlist/items/<id> \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"status":"已購入"}'

# 填實際成交價
curl -s -X PATCH https://wishlist.ciall0.workers.dev/wishlist/items/<id> \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"actualPrice":549.5}'

# 快速貼入（每行一項）
curl -s -X POST https://wishlist.ciall0.workers.dev/wishlist/quick-add \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"text":"薩爾達傳說 王國之淚 | HK$428 | 遊戲 | 必要 | https://www.nintendo.com.hk/ | 等特價再買\n絲之歌 | 88"}'
```

---

## 7. 管理頁（`/wishlist/admin`）

- **登入**：`/wishlist/admin` 或 `/wishlist/admin/login`，輸入 `WISHLIST_PASSWORD` → 設 HttpOnly cookie。
- **統計卡**：全部未購總金額／必要項目總金額／冷靜中件數／項目總數（全部由後端計好）。
- **新增項目**：`＋ 新增項目` 彈窗（名稱、HKD 價格、分類、優先級、狀態、連結、圖片網址、備註；狀態＝已購入時先顯示實際成交價／購買時間）。
- **編輯**：每張卡 `編輯` 按鈕開同一個彈窗（預填現有資料）。
- **一鍵切換狀態**：每張卡右邊下拉選單（想買／觀望中／等特價／已購入／已放棄），揀完即打 `PATCH`、後端計完重新 SSR，無需手動儲存。
- **填寫實際成交價**：已購入卡片有「實付 HK$」行內輸入＋`儲存`；亦可以喺編輯彈窗改。
- **刪除**：`刪除` 按鈕，確認後 `DELETE`。
- **快速貼入／一行新增**：每行一項，格式
  `名稱 | 價格(HKD) | 分類 | 優先級 | 連結 | 備註`
  － 名稱同價格必填；分類預設 `其他`、優先級預設 `想要`、連結／備註可省略；價格接受 `428`、`HK$428`、`$1,280.50`；
  － 多行會一次過交去後端解析＋驗證，**任何一行錯就全部唔新增**，並列明第幾行錯乜。
- **匯出**：`⬇ 匯出 wishlist.json` 直接下載備份（同一個 Cookie session）。
- **匯入**：`⬆ 匯入 JSON`，可揀檔或貼上 JSON；確認後交去後端驗證；失敗會列明第幾項邊個欄位錯、現有資料不變；成功會先備份舊檔再取代。
- **篩選／排序**：狀態 chips 同排序下拉都係送 GET 參數畀後端做（SSR 重載），唔係前端自己過濾。
- **排版切換**：`▦ 卡片`／`☰ 精簡列表` 只改 `#wa-list[data-view]` CSS class，記喺 `localStorage['ciallo:wishlist:adminView']`，唔影響資料。
- **手機**：390px 無橫向溢出；`prefers-reduced-motion` 停用過渡。

---

## 8. 主頁公開區塊（`#sec-buywish`）

- `index.html`：喺 `#sec-guestbook` 後面、`#sec-comic` 前面加咗靜態骨架（標題「購買願望清單」＋`#wishlist-content`）；head 加 `<link rel="stylesheet" href="wishlist.css">`，body 尾加 `<script src="wishlist.js"></script>`。
- `wishlist.js`：
  - 向 `https://wishlist.ciall0.workers.dev/wishlist/public` 拎後端計好嘅 summary／items；
  - 狀態 chips（全部／未購／想買／觀望中／等特價／已購入／已放棄）、排序下拉（最新加入／最早加入／價格高→低／價格低→高／冷靜期剩餘／名稱）都會帶 query 去後端重新計；
  - 卡片網格／精簡列表切換（只改 CSS class；記 `localStorage['ciallo:wishlist:publicView']`）；
  - 卡片封面 `.wl-card__cover` 係 1:1 正方形＋`object-fit: contain`（v26：保留 `imageUrl` 原本比例，唔會裁成長方形）；
  - 動態喺 `#section-nav` 插入「購買清單」錨點（喺「留言」之後）；插完派 `ciallo:nav-refresh` 交返 `script.js` 嘅單一 scrollspy 做捲動高亮（v24 起唔再自己開 observer，避免同 script.js 個 observer 爭 `.is-active` 造成兩個分頁同時高亮）；**唔改 `data.js` 項目清單**；
  - 所有使用者文字用 `textContent`／`createElement` 插入，唔用 `innerHTML`；
  - 載入中／空清單／載入失敗（可重試）都有提示。
- `wishlist.css`：只喺 `index.html` 載入（唔加入共用 `style.css`，避免拖累其他頁面首屏預算）；暗色系、高對比、卡片網格＋精簡列表、手機 390px 自適應。

---

## 9. 部署步驟

前置：部機已經 `npx wrangler login`（同 study-room-sync 一樣）。

```powershell
cd "D:\My website\wishlist"

# 1) 建立 R2 bucket（只需一次；已建立過會提示已存在）
npx wrangler r2 bucket create wishlist-data

# 2) 部署 Worker（wrangler.toml 已綁定 WISHLIST_DATA → wishlist-data）
npx wrangler deploy
# → https://wishlist.ciall0.workers.dev

# 3) 設定 secrets（唔好寫入 wrangler.toml）
npx wrangler secret put WISHLIST_PASSWORD
#    輸入同 Study Room 一樣嘅管理員密碼（唔會顯示）
npx wrangler secret put WISHLIST_SESSION_SECRET
#    輸入隨機 32+ bytes 金鑰，例如喺 PowerShell 用：
#    [Convert]::ToHexString((1..32 | ForEach-Object { Get-Random -Max 256 }))

# 4) 線上自檢
node check.mjs
# → LIVE_CHECK_OK（喺未設 WISHLIST_PASSWORD 之前可用：node check.mjs --pending-secrets）
```

> 2026-12-28 部署狀態：Worker `wishlist` 已部署，R2 bucket `wishlist-data` 已建立，
> `WISHLIST_SESSION_SECRET` 已設定；`WISHLIST_PASSWORD` 要由用戶自己用上面指令設定（同 Study Room 密碼一樣）。

設定完 `WISHLIST_PASSWORD` 之後：
1. 開 `https://wishlist.ciall0.workers.dev/wishlist/admin`，用密碼登入。
2. 新增第一項／快速貼入，然後開 `https://website.ciall0.workers.dev/#sec-buywish` 睇公開清單（可能要等幾秒 Cloudflare 靜態部署完成）。
3. 再跑 `node check.mjs` 確認 `LIVE_CHECK_OK`。

### 修改／更新 Worker

```powershell
cd "D:\My website\wishlist"
npx wrangler deploy
```

改 `worker.js` 之後喺 `wishlist/` 目錄跑 `node selftest.mjs`（唔使上網）。

---

## 10. 本機開發與驗證步驟

### 10.1 單元／整合測試（最快）

```powershell
cd "D:\My website\wishlist"
node selftest.mjs
# → SELFTEST_OK 206/206
```

覆蓋：health、Origin／CORS、Bearer／Cookie／CSRF／密碼節流、CRUD、白名單驗證、https 限制、
狀態轉換（已購入自動補預設值／切返清空）、天數／冷靜期／總額口徑、篩選排序、快速貼入、
匯入驗證＋備份＋roundtrip、ETag 樂觀鎖（重試／併發／409／損壞檔案唔覆蓋）、
SSR XSS 轉義＋CSP＋內嵌 JS 語法、浮點精度、請求大小上限。

### 10.2 本機 Worker（`wrangler dev`，用本機模擬 R2）

喺 `wishlist/.dev.vars`（已 gitignore）放本機測試用值：

```ini
WISHLIST_PASSWORD=local-test-pw
WISHLIST_SESSION_SECRET=local-test-secret-0123456789abcdef0123456789abcdef
ALLOWED_ORIGINS=http://127.0.0.1:8766,http://localhost:8766,https://website.ciall0.workers.dev
SITE_URL=http://127.0.0.1:8766
SESSION_TTL_SEC=604800
```

```powershell
cd "D:\My website\wishlist"
npx wrangler dev --port 8799 --ip 127.0.0.1 --local --persist-to <本機臨時目錄>
# 另一個視窗（靜態網站）
node "D:\LyricPlayer\test\static-server.js" "D:\My website" 8766
```

- 首頁：`http://127.0.0.1:8766/index.html`（注意 `wishlist.js` 寫死 production Worker 網址；本機測試要將 `https://wishlist.ciall0.workers.dev/*` 經 CDP／代理轉去 `http://127.0.0.1:8799`）。
- 管理頁：`http://127.0.0.1:8799/wishlist/admin`（本機 http 環境 cookie 唔會加 `Secure`，實際 HTTPS 部署會加；`wrangler dev` 會自動 load `.dev.vars`）。
- 本機整合檢查（已跑過）：`11/11 PASS` — 真 R2 模擬環境下首次建立 `onlyIf.etagDoesNotMatch="*"`、後續 `onlyIf.etagMatches`、併發 5 個 POST 全部 201、匯入備份、public CORS、清理。

### 10.3 Electron + CDP 實測（已跑過）

用 `wrangler dev`（8799）＋靜態伺服器（8766）＋Electron（`D:\LyricPlayer\node_modules\electron\dist\electron.exe`，`--remote-debugging-port=9352`），
經 CDP `Fetch` 將 production API 請求轉發本機 Worker：**56/56 PASS**，包括：

- 首頁：區塊位於留言板同隨機漫畫之間；導覽動態錨點；原 Steam 願望清單仍在；四格統計＝後端 summary；
  卡片文字（價格／優先級／冷靜中剩 X 天／已加入 N 天／冷靜期已過）；唔顯示私人備註／actualPrice；
  篩選（已購入／未購／全部，後端 query）；排序（價格低→高、最新加入）；卡片／精簡列表切換＋重新載入後記住；
  手機 390px 無橫向溢出；0 runtime／console 錯誤。
- 管理頁：未登入 401＋登入表單；錯密碼 401；正確密碼 303＋HttpOnly／SameSite=Lax Cookie；
  SSR 統計；新增彈窗（成功＋http 連結驗證錯誤）；快速貼入兩行成功＋有錯行原子性失敗；
  一鍵切換已購入（實付自動 599、purchasedAt、summary 即時扣除）；行內實付價 549.5；編輯彈窗改價／狀態／備註；
  刪除（確認）；匯出（同源 Cookie 下載、7 項 13 欄位）；匯入壞資料唔覆蓋；匯入合法取代；
  SSR 篩選；管理頁排版切換＋重新載入記住；手機 390px；登出後 401；0 runtime 錯誤。
- 截圖已核對：`home-desktop`、`home-390-cards`、`home-390-list`、`admin-desktop-cards`、`admin-desktop-list`、`admin-modal`、`admin-390`。

### 10.4 線上自檢（`check.mjs`）

```powershell
cd "D:\My website\wishlist"
node check.mjs                  # 全部設定好之後：預期全 PASS
node check.mjs --pending-secrets # 未設 WISHLIST_PASSWORD 時：預期 health 503 且只缺 WISHLIST_PASSWORD
```

`check.mjs` 全程唯讀：health、public＋CORS、OPTIONS、public 欄位白名單＋summary 抽樣核對、
所有受保護端點 401、假 token 401、admin 未登入 401、登入頁、錯密碼一次、`/` 302、
首頁骨架／wishlist.js／Worker 源碼唔對外。

---

## 11. 已知限制／注意

- **單一管理員**：冇多用戶／角色；密碼得一個（`WISHLIST_PASSWORD`）。
- **Token 無 server-side 撤銷**：登出只清 cookie；已簽發嘅 Bearer token 會用到過期為止（最長 7 日）。要即時全部失效，改 `WISHLIST_SESSION_SECRET` 再 `wrangler deploy`。
- **登入節流係 isolate 記憶體**：重啟清零、多 isolate 時唔共享；需要更嚴格可改用 Rate Limiting binding 或 Durable Object。
- **備份只有一份**：每次匯入覆蓋 `wishlist.backup.json`；要保留多份版本請自行下載匯出檔。
- **清單上限 1000 項**：一次過回傳全部（未做分頁）；個人使用足夠。
- **匯入係全量取代**：唔係合併；匯入前確認備份檔。
- **公開頁即時性**：`/wishlist/public` 用 `no-store`，管理頁改完刷新首頁即見；但靜態首頁本身改版要等 Git push 後 Cloudflare 部署完成（約幾十秒）。
- **主頁 `.wl-*` 樣式** 放喺獨立 `wishlist.css`，冇加入共用 `style.css`，其他頁面首屏大小不變；首頁預算由 98 調至 102 KB gz（v23 實測 98.6 KB）。

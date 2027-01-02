# ciallo 的遊戲主頁

Steam 風格的個人遊戲主頁。純靜態網站 —— 沒有框架、沒有建置步驟、沒有後端，
直接用瀏覽器打開 `index.html` 就能看。


## 檔案結構

```
D:\My website\
├─ index.html              ← 主頁骨架＋首屏靜態內容（head meta／導覽／橫幅／連結／關於我／頁尾；內容以 data.js 為準）
├─ study.html              ← ★ 溫習中轉頁（列出有哪些專區）
├─ rest.html               ← ★ 休息區（聽主頁 My Favorite Music）
├─ rest.js                 ← 休息區播放器啟動（記住上次狀態／睡眠定時／觸控提示；核心喺 music-player.js）
├─ music-player.js         ← ★ 音樂播放器共用核心（主頁 #sec-music 同休息區共用：循環／隨機／睡眠定時／記住進度／無障礙）
├─ workspace.html          ← ★ 工作區（獨立分頁：到站預報＋CS2 XP 計算器）
├─ workspace.js            ← 工作區分頁切換（#bus / #cs2 深鏈、記住上次分頁）
├─ chinese.html            ← ★ 中文專區
├─ history.html            ← ★ 歷史專區
├─ data.js                 ← ★ 主頁／全站基本資料（meta、banner、遊戲、音樂、連結、關於我…）
├─ data-study.js           ← ★ 溫習相關資料（每日任務、英文、Study Room、DSE 試卷庫、書單；只溫習頁載入）
├─ data-rest.js            ← 休息區頁首文字（title／subtitle／description／hint；v25 由 data-study.js 抽出）
├─ _headers                ← Cloudflare Static Assets 自訂回應標頭（只畀音樂封面長快取；檔案本身唔會公開）
├─ _redirects              ← Cloudflare Static Assets 重新導向（主站短址 /wishlist-admin、/wishlist → wishlist 管理頁）
├─ script.js               ← 主頁的程式（讀 data.js 生成卡片）
├─ link-gate.js            ← 首頁「受保護連結」入口（問答表單＋輪詢；零知識前端，不含目標連結）
├─ link-gate\              ← link-gate Worker 原始碼、wrangler.toml、測試同部署文件（獨立部署）
├─ wishlist.js             ← 首頁「購買願望清單」公開顯示（向 wishlist Worker 拎後端計好嘅結果；唔改 data.js）
├─ wishlist.css            ← 購買願望清單專用樣式（只 index.html 載入，唔入共用 style.css）
├─ wishlist\               ← wishlist Worker 原始碼、wrangler.toml、selftest／check、README（獨立部署）
├─ study-core.js           ← 溫習頁共用程式（中轉頁／書單／DSE 試卷庫／頁首頁尾；study／study-room／專區頁）
├─ study-header.js         ← 細版頁首頁尾（只有休息區／工作區／自訂任務用，唔使載入成個 study-core.js）
├─ study-tasks.js          ← Study Room 任務欄（每日懸賞／主線／支線／每週；只 study-room.html 載入）
├─ cs2-xp.js               ← CS2 XP 計算器（掛載於工作區 workspace.html）
├─ hkbus-eta.js            ← 香港公共交通到站預報（掛載於工作區 workspace.html）
├─ novels.js               ← 小說內文（首頁按需要懶載入：捲到小說區或撳「閱讀」先下載）
├─ style.css               ← 樣式，顏色集中在最上面的 :root；全部頁面共用
├─ paper.css               ← 首頁暖紙編輯風《遊戲手帖》覆蓋層（只 index.html 載入，排喺 style.css／wishlist.css 之後）
├─ study-paper.css         ← 溫習中轉頁暖紙《溫習手帖》主題（只 study.html 載入，排喺 style.css 之後）
├─ zone-paper.css          ← 專區子頁暖紙版面（歷史／中文／…；排喺 style.css、study-paper.css 之後）
├─ zone-paper.js           ← 專區子頁 hero 細線／目錄註腳（只暖紙專區頁載入，唔加重 study.html）
├─ english-paper.css       ← 英文專區暖紙版面（只 english.html 載入：同步列／主題晶片／拼寫卡／復盤卡）
├─ study-room-paper.css    ← Study Room 暖紙版面（只 study-room.html 載入：計時卡／任務欄／打卡紀錄／彈窗）
├─ rest-paper.css          ← 休息區暖紙版面（只 rest.html 載入：深色紙面板播放器／歌詞面板／暖光背景）
├─ workspace-paper.css     ← 工作區暖紙版面（只 workspace.html 載入：分頁紙卡／CS2 XP 表單／到站預報全部元件）
├─ custom-task-paper.css   ← 自訂任務暖紙版面（只 custom-task.html 載入：三張紙卡 01/02/03／輸入／拖放區／待辨識／紀錄時間線）
├─ chinese\                ← ★ 中文科的 PDF
├─ history\                ← ★ 歷史科的 PDF（12 本，109.1 MB）
│   └─ music\              ← ★ 冷戰時期歷史音樂（獨立分頁，自己帶 4 個檔案）
├─ assets\
│   ├─ map\                ← 冷戰世界地圖 SVG
│   └─ audio\              ← 冷戰各國民謠 MP3（還沒放，見裡面的 README.txt）
├─ images\
│   ├─ avatar.jpg          ← 你的 Steam 頭像
│   ├─ banner.webp         ← 橫幅背景圖（50 KB；頁面用，失敗退回 banner.jpg 再退回漸層）
│   ├─ banner.jpg          ← 同一張橫幅的 JPEG（109 KB；只用於 og:image／twitter:image 分享卡）
│   ├─ thanks-preview.webp ← 特別鳴謝那顆按鈕的預覽圖（58 KB）
│   ├─ timetable.webp      ← 上課時間表全圖（128 KB，1179 × 1761）
│   ├─ favicon.ico / .png  ← 分頁圖示（由你提供的圖轉出來的）
│   ├─ icon-192.png        ← Android 加到主畫面用
│   ├─ apple-touch-icon.png← iOS 加到主畫面用
│   ├─ icons\acfun.png     ← AcFun 的官方 App 圖示（唯一一個不是向量的品牌圖）
│   ├─ egg\                ← 圖片彩蛋用的 10 張圖
│   ├─ novel\              ← 4 本小說的封面
│   ├─ payment\            ← 6 種付款方式的收款碼
│   ├─ comic\              ← 26 張四格漫畫
│   ├─ games\              ← 本地遊戲封面（3357650／3280350／3751230；Steam 新素材路徑冇舊 CDN 封面時用）
│   └─ README.txt          ← 圖片放的規則
├─ media\
│   ├─ deepseek-dance.mp4  ← 特別鳴謝播放的影片
│   └─ music\
│       ├─ covers\         ← 4 張專輯封面
│       ├─ startrip\       ← 各專輯的音訊檔（檔名已改成 ASCII）
│       ├─ atri\
│       ├─ aokana\
│       └─ yuzusoft\
├─ tools\
│   ├─ perf-budget.mjs     ← 效能預算檢查（node tools/perf-budget.mjs；見「效能」章節）
│   ├─ fetch-steam.mjs     ← 從 Steam API 重新抓資料的工具
│   ├─ make-favicon.ps1    ← 從一張方形圖重新產生 favicon
│   └─ steam-data.json     ← 抓下來的原始資料（給你參考，網站本身不讀它）
├─ question-framework\     ← 出題框架 v1.0（README 規格＋JSON Schema＋validate.mjs 驗證器＋example-pack.json；交俾其他 AI 出題用）
├─ context\                ← 小說的原始 .txt（沒有上傳，網站讀的是 novels.js）
├─ .assetsignore           ← ⚠ 部署時要排除哪些檔案，不要刪（見下面說明）
├─ update-website.bat      ← 雙擊就把變更推上 GitHub
└─ steam-api-key.txt       ← ⚠ 你的 Steam Web API 金鑰，不要上傳到公開網站
```

**內容與版面是分離的**：`data.js`／`data-study.js` 只管資料，`script.js`／`study-*.js` 只管產生 DOM，
`style.css` 只管外觀。幾邊互不干擾。

> **資料放在哪個檔？**（v15 起拆分）
> - 主頁／全站（banner、遊戲、音樂、連結、關於我、novels 清單…）→ **`data.js`**
> - 溫習相關（dseCountdown、dailyTasks、english、study、studyRoom、workspace、customTask、dse、chinese、history）→ **`data-study.js`**
> - 休息區頁首 4 個字串（`rest`）→ **`data-rest.js`**（v25 由 `data-study.js` 抽出；`rest.html` 唔再載入成個 `data-study.js`）
> - 小說內文 → `novels.js`；樣式 → `style.css`。

> 例外：為了「沒有 JS 也看到內容、分享連結有預覽、搜尋引擎收錄」，`index.html`
> 現在有一段**首屏靜態骨架**（見下面「首屏靜態骨架、SEO 與分享卡片」）。
> 有 JS 時 `script.js` 仍會用 `data.js` 重建，所以改內容照樣改 `data.js`；
> 想連冇 JS／抓取器都同步，就順手更新 `index.html` 對應的靜態文字。
>
> 首頁首屏只下載 `data.js`（唔再下載溫習資料）；`novels.js`、`lrc.js`、`lyrics-panel.js`
> 改為按需要才載入 —— 詳見下面「效能：按頁分包、懶載入、WebP 與效能預算（v15）」。


## 怎麼改內容

打開 `data.js`（主頁／全站）或者 `data-study.js`（溫習相關），裡面的註解分成兩種標記：

- **✅ 已填真實資料** —— 我從你的 Steam 帳號抓的，可以直接用
- **✏️ 需要你自己填** —— 我留的空位

改完存檔，重新整理瀏覽器就生效，不用重啟任何東西。
（改完 JS/CSS/圖之後，順手跑 `node tools/perf-budget.mjs` 睇下有冇超出效能預算。）


## 目前還需要你填的東西

| 位置 | 內容 | 說明 |
| :-- | :-- | :-- |
| `links[]` | Discord / X / IG / YouTube / Twitch / Bilibili / GitHub / Email | 除了 Steam，其餘都是我填的範例網址。不想顯示某項就整行刪掉，或加 `enabled: false` |
| `games.favorites[].rating` | 個人評分 0～5 | 全部是 `null`，所以卡片上沒顯示星星。填數字就會出現 |
| `games.favorites[].why` | 一句「為什麼喜歡」 | 全部是空字串，所以卡片上沒有那行引文。填了才會顯示 |
| `games.favorites[].tags` | 標籤 | 我先按遊戲類型填了，請改成你自己的說法 |
| `games.favorites` 的選擇與順序 | 哪幾款算最愛 | 目前是我按時數排的前 9 名，陣列順序就是顯示順序 |
| `about.intro / habits` | 自我介紹、遊玩習慣 | 還是 `✏️` 範例文字（設備已填好） |
| `guestbook.mode` | 留言板模式 | 目前是 `'static'`，見下方說明 |

**關於評分與「為什麼喜歡」**：這兩個是主觀內容，我不會替你編，
所以全部留空。填 `rating: 4.5` 會出現 4.5 顆星；填 `why: '...'` 會出現引文框。


## 首屏靜態骨架、SEO 與分享卡片（v13）

以前 `index.html` 是一個個空容器，全部靠 `script.js` 讀 `data.js` 生成，所以：
`<title>` 一開始是「載入中…」、分享連結沒有預覽卡、沒有 JS 或抓取器只見到空白。
現在首屏骨架直接寫進 `index.html`：

- **`<head>` 靜態 meta**：真實 `<title>`、`description`、`author`、`theme-color`、
  `canonical`、Open Graph（`og:type/site_name/title/description/url/image` 連 800×450 尺寸同 alt）、
  Twitter `summary_large_image` 卡片；另加 `<link rel="preload" as="image" href="images/banner.webp" fetchpriority="high">`（v15 起轉 WebP）。
  分享圖用 `images/banner.jpg`（800×450，16:9 剛好；JPEG 保證分享抓取器讀到）。
- **靜態內容**：分區導覽列（12 區＋溫習）、橫幅（頭像、名字、標語、狀態、國家、加入日期、
  Steam 按鈕）、其他連結 8 張社交卡（含品牌 SVG）、關於我（簡介／Steam 原文 `<details>`／
  類型／設備／習慣）、頁尾（免責聲明／版權／私隱／信箱／最後更新）同各區標題與描述。
- **有 JS 時**：`script.js` 照舊讀 `data.js` 重建（`renderNav()` 會先清空再建，唔會重複；
  其他 render 函式本身已清空容器），所以 runtime 資料仍然以 `data.js` 為準；
  `init()` 亦會把 `og:title`、`og:site_name`、`og:description`、`twitter:title/description`、
  `description` 同 `data.js` `meta` 對齊。頁尾的「捐款」掣、彩蛋提示、會員註冊掣、
  遊戲卡、音樂、留言板、漫畫、小說、AI、鳴謝仍然由 JS 生成。
- **受保護連結卡（🔒 Pixiv）**：由 `link-gate.js` 動態加，**唔會**出現在靜態 HTML。
- **冇 JS 時**：仍然見到 banner、導覽、8 張連結卡、關於我、頁尾；主內容頂會顯示
  `<noscript>` 提示 `.noscript-note`（需要開啟 JavaScript 才有遊戲卡／音樂／留言板等）。
  橫幅背景保持動態漸層（背景圖由 JS 載入）；`details`（Steam 原文）預設收起。
- **要改嘅時候**：
  - 換內容 → 改 `data.js`（有 JS 時即時生效）；想冇 JS／分享抓取同步，順手改 `index.html` 對應文字。
  - 換網域 → `index.html` 的 `canonical`、`og:url`、`og:image`、`twitter:image` 四處；
    換分享圖 → 改 `og:image`／`twitter:image` 並保持 1200×630 或 800×450 左右。
  - 改完可用 `curl -s https://<網站>/ | grep -E 'og:|canonical|twitter:'` 核對；
    Discord／Telegram 會快取舊預覽，需要等一陣或用佢哋嘅 debug 工具刷新。

**v13 實測**（Electron＋CDP 真實瀏覽器，24/24 PASS）：
- 禁用 JS：title／description／canonical／OG／Twitter 正確；橫幅頭像已載入（184×184）、
  名字／標語／Steam 按鈕可見；導覽 13 項可點；8 張連結卡 label＋href 正確且無 Pixiv 卡；
  關於我（簡介、5 個標籤、4 行設備、1 條習慣）同頁尾全部可見；`.noscript-note` 可見；
  桌面／手機 390px 無橫向溢出、0 重複 id。
- 啟用 JS：標題／meta 不變；導覽清空重建仍 13 項無重複；連結卡 8＋1（受保護卡）；
  橫幅／關於我／頁尾文字同靜態骨架逐項一致；頁尾加回捐款掣同彩蛋提示；noscript 提示隱藏；
  遊戲卡與音樂區正常渲染；只有 1 個 `h1`、0 重複 id、0 runtime 錯誤、手機 390px 無溢出。


## 效能：按頁分包、懶載入、WebP 與效能預算（v15）

原則：**首屏只載入當前頁真正需要的嘢**；首屏以下嘅內容／特效／歌詞／小說內文一律延後。

### 做了什麼

1. **`data.js` 按用途拆兩份**
   - `data.js`（主頁／全站基本資料，gzip 29.1 → 13.4 KB）：meta、banner、profile、links、linkGate、
     games、about、guestbook、footer、easterEgg、thanks、music、member、galleryEgg、donate、comic、ai、novels。
   - `data-study.js`（溫習頁專用，gzip 16.9 KB）：dseCountdown、dailyTasks（連 DSE 每週 180 份）、
     english、study、studyRoom、workspace、customTask、dse、chinese、history。
   - 冇 `data.js` 嘅頁（study-room／custom-task／workspace／english／dse／chinese／history）由
     `data-study.js` 自己掛 `window.SITE_DATA`；`study.html` 兩份都載入（study 要 `music` 曲目數），
     `data-study.js` 會 `Object.assign` 合併入 `SITE_DATA`。
   - v25：`rest.html` 唔再載入 `data-study.js`（只為 `rest` 4 個字串就要 20.9 KB gz）；
     改為載入細檔 `data-rest.js`（約 0.5 KB gz），休息區首屏 96.9 → 78.1 KB gz。
2. **`study.js` 拆成兩份**
   - `study-core.js`（gzip 8.4 KB）：閱讀器、中轉頁、專區書單、DSE 倒計時／試卷庫、頁首頁尾。
   - `study-header.js`（gzip 1.6 KB，v28）：只畫頁首／頁尾，畀 rest／workspace／custom-task 用；
     呢三頁唔再載入 27.8 KB 嘅 study-core.js（custom-task 首屏 −6.7 KB gz、workspace −6.7 KB gz、rest 而家 77.8 KB gz）。
   - `study-tasks.js`（gzip 41.8 KB）：Study Room 任務欄（每日懸賞槽位 v10、主線里程碑、支線、
     每週目錄、交付視窗、XP／金幣、雲端同步、打卡時數）。只有 `study-room.html` 載入。
   - `study.html`／`dse`／`chinese`／`history`／`rest`／`workspace`／`custom-task` 唔使再下載
     165 KB 原始碼（gzip 41.8 KB）。
   - v28：`music-player.js`（gzip 12.6 KB）取代主頁 `script.js` 同 `rest.js` 各自一份嘅播放器；
     休息區因為同時換走 `study-core.js`（−7.1 KB gz），首屏反而細咗（78.4 → 77.8 KB gz）。
3. **首頁懶載入**
   - `novels.js`（gzip 12.5 KB）：捲到小說區附近或撳「閱讀」先載入；載完自動重畫卡片補回簡介／字數
     （`data.js` 的 `novels.books[].title` 令未載入前都顯示正確書名，唔會閃 key）。
   - `lrc.js`＋`lyrics-panel.js`（gzip 6.3 KB）：捲到音樂區或撳歌先載入，載完自動 mount 歌詞面板。
4. **~~`erosion.js` 延後載入~~（已於 2026-12-31 整套移除）**
   - 貪饕侵蝕特效（`erosion.js`、`erosion-boot.js`、`data.js` 嘅 `erosion` 設定、`style.css` 嘅 `.erosion*` 樣式）已經冇任何頁面載入，已全部刪除。
5. **圖片轉 WebP（ffmpeg libwebp）**
   - `images/banner.webp`：109 KB → 50 KB（−54%）；head `<link rel="preload">` 改指 .webp；
     `script.js` 載入失敗時退回 `banner.jpg`，再失敗保持漸層。
   - `images/banner.jpg` 保留（109 KB）：只作 `og:image`／`twitter:image`（分享抓取器一定支援 JPEG）。
   - `images/thanks-preview.webp`：105 → 58 KB；`images/timetable.webp`：254 → 128 KB
     （`timetable.html` 3 個連結＋1 張 img 全部改 .webp，舊 jpg 已移除）。
   - v25 音樂專輯封面：4 張 PNG（共 2.94 MB，578–1200px）→ 512×512 WebP q80 共約 158 KB（−94%）：
     startrip 575→43 KB、atri 654→46 KB、aokana 620→48 KB、yuzusoft 1092→22 KB
     （ffmpeg 先按原比例放大再中心裁成 512×512，唔會拉扁變形）；
     `data.js` `cover` 改 `.webp`，舊 PNG 已刪；`_headers` 畀 `/media/music/covers/*` 30 日快取
     （其餘 CSS／JS／HTML 照舊 `max-age=0, must-revalidate`，改完即時生效）。
6. **CSS 未拆**：`style.css`（gzip 39.4 KB）仍然全站共用；下一步可再拆 `study.css`
   （估計每頁再省 ~8–10 KB gz），今次未做。

### 首屏 JS+CSS（gzip）前後對比

| 頁面 | 改前 | 改後 | 省 |
| :-- | --: | --: | --: |
| index.html | 132.2 KB | 90.6 KB | −31.5% |
| study.html | 125.9 KB | 78.9 KB | −37.3% |
| study-room.html | 141.7 KB | 123.2 KB | −13.1% |
| custom-task.html | 135.5 KB | 75.2 KB | −44.5% |
| rest.html | 131.0 KB | 92.2 KB | −29.6% |
| workspace.html | 146.0 KB | 85.6 KB | −41.4% |
| english.html | 86.2 KB | 66.0 KB | −23.4% |
| dse.html／chinese.html／history.html | 125.9 KB | 65.5 KB | −48.0% |
| timetable.html | 48.3 KB | 40.1 KB | −17.0% |

（gzip level 9；只計 HTML 標籤直接載入嘅本地 JS/CSS，lazy 檔案唔計首屏。首頁 raw 511.4 → 377.8 KB。）

### 效能預算（`tools/perf-budget.mjs`）

```powershell
cd "D:\My website"
node tools/perf-budget.mjs            # 檢查全部頁面＋關鍵圖片
node tools/perf-budget.mjs --verbose  # 同時列出每頁每個檔案的 gzip 大小
# → PERF_BUDGET_OK — 全部頁面同關鍵圖片都在預算內
```

- 預算寫在 `tools/perf-budget.mjs` 頂部：index ≤ 112、study ≤ 86、study-room ≤ 132、custom-task ≤ 84、
  rest ≤ 84、workspace ≤ 93、english／dse／chinese／history ≤ 72、timetable ≤ 45 KB gz；
  圖片：banner.webp ≤ 60、banner.jpg ≤ 120、thanks-preview.webp ≤ 65、timetable.webp ≤ 140 KB、
  `media/music/covers/*.webp` 各 ≤ 60 KB。
  （custom-task 由 82 調到 84：v21 加可選學習時間 UI＋打卡佇列，實測 82.1 KB；
  study-room 由 130 調到 132：v22 懸賞進度計入已更換任務，實測 130.3 KB；
  index 由 98 調到 102：v23 加購買願望清單 wishlist.js＋wishlist.css，實測 98.6 KB；清單樣式獨立成
  `wishlist.css` 只喺首頁載入，其他頁面首屏大小不變；
  rest 由 100 調到 84：v25 唔再載入 data-study.js（−20.9 KB gz）＋封面轉 WebP，實測 78.1 KB；
  並加 4 張音樂封面 WebP 預算各 ≤ 60 KB；
  index 由 102 調到 112：v28 播放器抽成共用 music-player.js 並加循環／隨機／睡眠定時／無障礙，
  實測 108.2 KB gz（主頁 script.js 由 31.6 降到 26.8，music-player 12.6，淨 +7.5）。）
- 超支會列明邊頁超幾多，並以 exit code 1 結束（可以放 CI）。`tools/` 已喺 `.assetsignore` 排除，唔會公開。
- **改資料留意**：`dailyTasks`／`english`／`studyRoom`／`study`／`workspace`／`customTask`／
  `dse`／`chinese`／`history`／`dseCountdown` 而家喺 **`data-study.js`**；休息區 `rest` 喺 **`data-rest.js`**；
  `study-tasks.js` 只可以喺 `study-room.html` 加減，其他溫習頁唔好加返；
  `data.js` 嘅 `novels.books[].title` 要同 `novels.js` 內文標題一致（懶載入前後顯示同一書名）。

**v15 實測**（Electron＋CDP，20/20 PASS）：
- 首頁：初始唔載入 novels.js／lrc.js／lyrics-panel.js；小說卡用 `data.js` title 顯示正確書名（無 key、無簡介）；
  捲到音樂區自動載 lrc＋lyrics-panel 並掛歌詞面板；捲到小說區自動載 novels.js、4 張卡補回簡介（>15 字）同字數；
  撳閱讀開到《重生之我有無限Token》段落；`erosion-boot.js` 載入後出現 `#erosion-root`；
  導覽 13／連結卡 9／1 個 h1／0 runtime 錯誤。
- 溫習頁：`study.html` 8 張專區卡＋休息區曲目數正確（用 data.js music）＋倒計時；`dse.html` 科目欄＋工具列＋書單；
  `chinese` 1 本／`history` 12 本；`study-room.html` 頁首＋計時器＋打卡紀錄＋四組任務欄，
  真實交付支線「飲水」成功寫入 proof（n=2＋備註）；`custom-task`／`english`／`rest`（歌詞面板）／
  `workspace`（兩個分頁＋CS2／交通預報）／`timetable`（WebP 1179px 載入、3 連結＋1 img 指向 .webp）全部正常；
  每頁 0 runtime 錯誤。
- `node tools/perf-budget.mjs` → `PERF_BUDGET_OK`（11 頁＋4 圖全過）。

## 任務欄 v16：支線免相、自行輸入、進度條紅→黃→綠

1. **支線委託唔使交相**（`side.noPhoto: true`）
   - 支線結算視窗唔再顯示截圖上傳（冇 `.qb-drop`／file input），標籤由「一句話復盤 ／ 截圖上傳」
     改為「**一句話備註（可選）**」，可以完全留空直接右滑交付（數字本身就係紀錄）；
     `proof.shot` 固定 `''`、`proof.note` 可以係 `''`。
   - 其他任務（每日懸賞／每週）維持原本規則：一定要一句話復盤**或**截圖（至少一樣）。
2. **跑步／飲水改為自行輸入**（`data-study.js` → `dailyTasks.side.items`）
   - 跑步：標題由「跑步 10 分鐘」改為「**跑步**」，`metric` 問「今次跑咗幾多分鐘？」，單位 `分鐘`，
     `base 10 / per 1`（例：20 分鐘 → 30 XP），快速填入 10／20／30 分鐘。
   - 飲水：由「幾多杯」改為「**今次飲咗幾多毫升水？**」，單位 `mL`，`base 5 / per 0.02`
     （例：250 mL → 10 XP、500 mL → 15 XP），提示自動換算做「每 50 mL × 1 XP」，
     快速填入 250／500／750／1000 mL。
   - 休息維持原本「今次休息咗幾多分鐘？」（本身已係自行輸入）。
   - `metric.quick` 係可選陣列：結算視窗會將每個值畫成快速填入晶片，撳一下填數字＋更新 XP 預覽
     （晶片有選中狀態、鍵盤可操作）；手動輸入其他數字就自動取消晶片選中。
   - 舊有 proof 紀錄保留原本 `n`／`unit`（例如舊飲水「2 杯」照顯示），唔會被改寫。
3. **進度條跟完成度變色（0% 暖紅 → 50% 琥珀黃 → 100% 翠綠）**
   - `study-tasks.js` 每個進度條容器寫 `style="--hue:<0–120>"`（`progressHue(pct) = round(pct × 1.2)`）；
     `style.css` 用 `hsla(var(--hue) …)` 砌 fill 漸層、外發光同百分比文字顏色，
     所以每日懸賞、支線、每週、終極任務、DSE 里程碑、詳情視窗同主線小進度條全部一齊跟。
   - 進度條 fill 加一道定時掃過嘅柔光（`dailySheen`），完成後 100% 翠綠＋柔和呼吸光
     （`dailyDonePulse`）；`prefers-reduced-motion` 會停用動畫同 transition。

**v16 實測**（Electron＋CDP，真頁面／真 localStorage，34/34 PASS）：
- 初始：支線 3 項（休息／跑步／飲水）、進度 0 / 3、`--hue:0`、fill 紅色、`::after` 動畫 `dailySheen`；
- 飲水視窗：問題「今次飲咗幾多毫升水？」、單位 mL、提示「每 50 mL × 1 XP」、快速晶片 250／500／750／1000 mL、
  **冇截圖上傳**、標籤「一句話備註（可選）」；撳 500 mL → 數字 500、預覽 +15 XP、晶片高亮；
- 留空備註右滑交付：proof `n=500 / unit=mL / xp=15 / note='' / shot=''`、金幣 +5、進度 1 / 3（`--hue:40`、fill 橙紅）；
- 飲水第 2 次自訂 375 mL＋備註：預覽 +13 XP、proof `#2` 保留備註、repeats 2、XP 28、金幣 10、進度仍 1 / 3；
- 跑步視窗：快速 10／20／30 分鐘，撳 20 分鐘 → +30 XP、proof `n=20 / 分鐘 / xp=30`、進度 2 / 3（`--hue:80`、fill 黃綠）；
- 休息 15 分鐘＋備註「閉目養神」→ +20 XP；支線 3 / 3 → `--hue:120`、fill 翠綠、`is-complete`、
  「支線全部試過！」完成盒、完成動畫 `dailyDonePulse`；
- 每日懸賞仍然有 `.qb-drop`、標籤「一句話復盤 ／ 截圖上傳」；只填數字直接滑 → 被擋並提示；
  填備註後交付 → 進度 1 / 9、`--hue:13`、fill 仍偏紅；
- Study Room 每日詳情即時收錄 5 項：飲水 500 mL／飲水 375 mL（第 2 次＋備註）／跑步 20 分鐘／休息 15 分鐘＋備註／懸賞；
- 手機 390px：飲水視窗置中、4 個晶片全部喺畫面內、冇橫向溢出；支線卡單欄排版正常；0 runtime 錯誤。

## 任務欄 v17：支線每日刷新（金幣／XP／歷史永久累積）

問題：v16 之前支線係永久進度，做完一次之後進度條永遠 3 / 3 綠色。
v17 將支線改為**每日香港時間凌晨 5:00 換日**（同每日懸賞一致，`TASK_RESET_HOUR = 5`）：

1. **每日重設嘅嘢**：今日進度 `N / 3`、進度條顏色（新一日 0 / 3 紅色）、每項「🔁 已交付 ×N」、
   掣變返「交付」、完成盒「今日支線全部試過！」。全部按今日 key `side:YYYY-MM-DD` 計算，
   所以過咗 05:00 自動由零開始（04:59 仍屬前一日）。
2. **永久累積嘅嘢**：金幣、XP、所有交付紀錄（`proofs`）。今日每項仍然可以無限次重複交付。
3. **Storage（`ciallo:tasks:v2`）**
   - 今日完成 ids：`side:YYYY-MM-DD`（– 例如 `side:2026-12-24`: `['side-water']`）
   - 今日次數：`repeats['side:YYYY-MM-DD:<id>'] = N`
   - 交付紀錄：`proofs['side:YYYY-MM-DD:<id>']`，第 2 次起 `#2`、`#3`…
   - 舊版永久 key（`side` 陣列、`repeats['side:<id>']`、`proofs['side:<id>']`）**原封不動保留**做歷史；
     v17 起唔會再寫舊 key。
4. **金幣計算（`calcCoins`）**：舊永久紀錄次數 × `reward` ＋ 每日 side proofs 逐條 × `reward`
   ＋ `legacyRewards`（舊下架 id，例如 `side-notes`，按 `side` 陣列成員計一次）。
   因為金幣由 proofs 推導，跨裝置同步 merge union proofs 之後兩邊金幣都唔會少。
5. **舊資料兼容**：舊用家升級後今日進度由 0 / 3 開始（唔會被舊永久進度鎖住綠色），
   舊金幣／XP 全部保留；今日再交付用新 key，新舊並存唔重複計。舊 proof 照樣顯示喺當日每日詳情。
6. **同步**：`side:YYYY-MM-DD` 陣列 union；`repeats` 逐 key 取最大；`proofs` union；
   `xp` 取最大值（含全部 proofs 總和）；金幣即時由 proofs 重算。跨日 key 各自獨立，互不干擾。
7. **可設定**：`data-study.js` → `dailyTasks.side.dailyReset`（預設 `true`）；
   改 `false` 會變返 v16 永久模式（用 `side:<id>` 舊 key）。

**v17 實測**（Electron＋CDP，真頁面＋真 localStorage＋mock Worker 同步，29/29 PASS）：
- 新鮮一日：0 / 3、`--hue:0` 紅色、按鈕「交付」、金幣 0；文案／提示標明每日 05:00 刷新、金幣永久、`data-cycle=daily`；
- 飲水 #1（500 mL）→ proof `side:YYYY-MM-DD:side-water`、`store['side:日期']=['side-water']`、
  `repeats['side:日期:side-water']=1`、`store.side` 冇被寫入；金幣 5、XP 15、1 / 3（`--hue:40`）、按鈕「再交付」；
- 飲水 #2（375 mL＋備註）→ `#2`、repeats 2、金幣 10、XP 28、進度仍 1 / 3；詳情有兩項飲水；
- 跑步 20 分鐘 → 2 / 3（`--hue:80` 黃綠）、金幣 20；休息 15 分鐘 → 3 / 3 翠綠、完成盒「今日支線全部試過！」、
  金幣 25、XP 78、詳情 4 項；
- 模擬跨日（將今日所有 `side:日期*` key 改名為前一日、`proof.at` − 24h → 重載）：
  支線返 0 / 3 紅色、按鈕「交付」、冇完成盒；**金幣仍 25、XP 仍 78**；前一日 4 項詳情全部照顯示；
- 舊資料兼容（`side:['side-water','side-notes']`、`repeats['side:side-water']=2`、舊 proofs `#1/#2`、XP 27）：
  今日 0 / 3 紅色；金幣 = 2×5＋legacy 20＝30；舊詳情兩項「杯」紀錄照顯示（1 杯 +7 XP、2 杯 +9 XP 第 2 次）；
  今日再交付飲水 500 mL → 金幣 35、1 / 3、XP 42、舊 `side` 陣列保持不變；
- 跨裝置同步（mock Worker）：A 交水、雲端混入 B 交跑步 → 合併後今日陣列 union、進度 2 / 3、金幣 15、XP 45；
  本機再交休息 → 3 / 3、金幣 20、XP 65、雲端 3 條 proof；雲端再混入前一日飲水 proof → 金幣 25、
  今日進度仍 3 / 3（跨日互不干擾）；0 runtime 錯誤；截圖核對完成日與跨日重置畫面。

## 任務欄 v18：中文終極任務補回《青玉案・元夕》

問題：中文懸賞池係「文言文查字詞（`zh-classical-5`）＋16 篇範文」共 17 項，
但終極任務 `main-zh-16` 用 `auto.cat = 'chinese'`、`target = 16` 直接攞頭 16 項再去 slice，
結果**文言文查字詞佔咗一個名額、排最後嘅《青玉案・元夕》被切走**，
詳情視窗只列 15 篇範文＋查字詞，甚至做咗查字詞就可以當 16 / 16 完成。

修正：

1. `data-study.js` → `main-zh-16.auto` 加 `exclude: ['zh-classical-5']`
   （同時 `note` 講明文言文查字詞唔計入呢 16 篇）。
2. `study-tasks.js` → `describeMainItem` 嘅 `dailyCat` 分支先過濾 `auto.exclude` 再砌 slots：
   `poolItems = bounty.pool.filter(it => it.cat === auto.cat && excluded.indexOf(it.id) < 0)`，
   之後 target／count／詳情清單只計真正嘅 16 篇範文；查字詞仍然保留喺懸賞池可抽可交付，
   只係唔會再計入中文里程碑。
3. 以後喺 `chinese` 分類加其他練習類項目，記得加埋落 `exclude`（或者加 `target`），
   否則又會佔咗範文名額。

**v18 實測**（Electron＋CDP，真頁面＋真 localStorage，14/14 PASS）：
- 已有 15 篇範文＋文言文查字詞完成紀錄（獨欠《青玉案・元夕》）：終極任務卡中文第一列顯示
  **15 / 16 篇**（修正前會係 16 / 16）、未完成；總進度 15 / 217；
- 打開中文詳情：`15 / 16 篇 · 94%`、剛好 16 項、全部係範文、無「文言文查字詞」、
  順序同懸賞池一致；**第 16 項（最後）就係《青玉案・元夕》（未打勾）**，其餘 15 項已打勾；
  備註寫明「文言文查字詞唔計入呢 16 篇」；
- 經懸賞槽位真實交付《青玉案・元夕》（4 頁＋備註）→ 終極任務即時變 **16 / 16 篇**、
  該列完成、總進度 16 / 217；詳情 `16 / 16 篇 · 100% · 已完成`、16 項全部打勾，
  最後一項顯示「4 頁 · +16 XP · 溫完青玉案上片意象」；懸賞池仍保留文言文查字詞（17 項）；
- 0 runtime 錯誤；截圖核對修正前後詳情清單（青玉案在最後）。

## 英文專區 v19：進度條即時跟答對次數＋出題框架

### 1. 進度條唔郁嘅根因

舊版 `renderFilter()` 嘅進度條只計 **`mastered` 字數**：

```js
const mastered = WORDS.filter(w => pOf(w.id).mastered).length;
const pct = total ? Math.round(mastered / total * 100) : 0;
```

但 `mastered` 要**同一個字連續答啱 `masterStreak`（預設 2）次**先會變 `true`；
而 `pickNext()` 會優先抽未見過／最少嘗試嘅字，所以頭一輪 11 個字逐個答啱，
`mastered` 一直係 0 → 進度條永遠 0 / 11 (0%)，睇落好似「答啱都唔識更新」。
（`doSubmit()` 其實有叫 `renderFilter()`，只係分子冇變。）

### 2. 修正（`english.js`）

- 新增 `calcProgress()` 作為唯一進度來源：
  - `correct` = 所有字 `progress[id].correct` 總和（每答啱一題 +1）
  - `need` = Σ 未掌握字 `max(0, masterStreak − min(masterStreak, streak))`
  - `pct` = 全部掌握 ? 100 : `round(correct / (correct + need) × 100)`（上限 99）
- 答啱：`correct +1`、`need −1`（或該字畢業時 `need` 由 1 → 0）→ `pct` 即時上升；
  答錯：`correct` 不變，若 streak 歸零就 `need +1` → `pct` 可能略跌（合理）。
- 標籤改為 `答對 N 次 · 已掌握 M / T 字 (P%)`；`aria-valuemax=100`、`aria-valuenow=pct`、
  `aria-valuetext="答對 N 次，已掌握 M / T 字"`。CSS 改 `flex-wrap` 令手機唔會擠爆。
- 提交流程維持：`saveCache()` → `renderFilter()` 即時更新（先於非同步上傳）→ `renderReview()`；
  重載後由 localStorage／雲端還原，進度一致。

### 3. 出題框架（`question-framework/`）

- `README.md`：完整規格——pack envelope、題目欄位表、三級難度（foundation / standard / challenge）
  嘅 difficulty／estimatedSeconds／collocations／confusables／wrongTips 數量同揀字標準、
  答案格式（canonical 英式、accept 只放拼法變體、-ise/-ize 互通、防洩露）、解釋格式
  （correct／wrongTips／collocations／upgrade／confusables／memoryHook）、
  進度觸發條件（`spelling-mastery-v1` 觸發表＋進度條公式）、標準化輸出規則、對接 `english.words`、
  可複製嘅 AI 提示詞、錯誤排查表、擴充其他題型方向。
- `question-pack.schema.json`：JSON Schema Draft 2020-12（`additionalProperties: false`）。
- `validate.mjs`：零依賴驗證器——JSON／code fence／BOM、欄位白名單、enum、pattern、長度、
  tier 規則、例句 `___`、答案洩露、collocation 含答案、confusable／upgrade 唔等於答案、去重、
  `--allowed-topics` 主題白名單；`--emit-english` 輸出 `english.words` JSON（stdout 純 JSON）。
- `example-pack.json`：三級難度示例各一（`conserve` / `implement` / `emphasise`）。
- `.assetsignore` 已排除 `question-framework/`，唔會公開文件同 validator。

**v19 實測**（Electron＋CDP，真頁面＋真 localStorage，14/14 PASS）：
- 初始 `答對 0 次 · 已掌握 0 / 11 字 (0%)`、條寬 0%、aria 0；
- 第 1 次答啱 deteriorate → 即時 `答對 1 次 · 已掌握 0 / 11 字 (5%)`、條寬 5%、快取 `correct=1, streak=1, mastered=false`；
- 第 2 次答啱 mitigate → `答對 2 次 · 已掌握 0 / 11 字 (9%)`；答錯 sustainable → 仍 `答對 2 次 · 9%`、
  `wrong=1, streak=0, correct=0`；第 3 次答啱 innovation → `答對 3 次 · 已掌握 0 / 11 字 (14%)`；
- 重新載入 → 保持 `答對 3 次 · 0 / 11 字 · 14%`；
- 種子（10 字已掌握、最後一字 streak 1）→ `答對 21 次 · 已掌握 10 / 11 字 (95%)`；
  答啱最後一字畢業 → 即時 `答對 22 次 · 已掌握 11 / 11 字 (100%)`、條寬 100%、下一題顯示「🎉 已掌握」；
- 手機 390px 進度列無橫向溢出、文字完整；0 runtime 錯誤；截圖核對桌面同手機。
- `validate.mjs example-pack.json --allowed-topics ...` → `PACK_OK`（3 題）；
  負面測試（tier 錯、例句洩露、collocation 唔含答案、confusable 自己、code fence）全部正確報錯 exit 1。

## 主頁遊戲封面修復（v20）

問題：主頁部分遊戲卡只顯示文字名稱，冇封面圖。

**根因**：`script.js` `coverUrl()` 預設砌 Steam 舊 CDN 路徑
`cdn.cloudflare.steamstatic.com/steam/apps/<appid>/library_600x900.jpg`，失敗退回
`header.jpg`。但 Steam 對新遊戲改用 hashed `store_item_assets` 路徑，以下三個 appid
兩個舊路徑都 404（實測）：

| appid | 遊戲 | 位置 | 舊 `library_600x900.jpg` | 舊 `header.jpg` |
| :-- | :-- | :-- | :-- | :-- |
| 3357650 | PRAGMATA | 最近在玩 | 404 | 404 |
| 3280350 | 死亡搁浅2 | 願望清單 | 404 | 404 |
| 3751230 | 超级枪弹辩驳２×２ | 願望清單 | 404 | 404 |

`coverNode()` 兩次都失敗後加 `.cover--missing` 並只顯示遊戲名 → 睇落就係「圖示未能顯示」。

**修正**：

- `data.js`：三款遊戲各加 `cover: 'images/games/<appid>.webp'`（`coverUrl()` 會直接用它）。
- 新增 `images/games/`：
  - `3357650.webp`（PRAGMATA）：官方 `header.jpg` 460×215 → WebP 22 KB（最近在玩係橫卡）。
  - `3280350.webp`（死亡搁浅2，600×900，23 KB）＋ `3751230.webp`（超级枪弹辩驳２×２，600×900，64 KB）：
    官方 `capsule_616x353`／`_schinese` 圖；ffmpeg 整 600×900：原圖放大模糊做底、
    原圖置中、`geq` 羽化上下 70px 邊緣合成，減少上下硬邊。
- `images/README.txt`、`data.js` 註解、本 README 更新；`tools/perf-budget.mjs` 加 3 張本地封面預算。

**v20 實測**（Electron＋CDP，真瀏覽器＋真網絡，11/11 PASS）：
- 首頁 9 最愛＋4 最近＋10 全成就＋5 願望＝**28 張卡全部有封面**、`.cover--missing` 0 個；
- 三款本地封面 src／尺寸正確：PRAGMATA `images/games/3357650.webp` 460×215、死亡搁浅2
  `3280350.webp` 600×900、超级枪弹辩驳２×２ `3751230.webp` 600×900；
- 其餘 19 張 Steam CDN 封面 naturalWidth > 0 照常載入；
- 手機 390px 願望清單 5 張全部載入、無橫向溢出；0 runtime 錯誤；截圖核對最近／願望清單版面。
- `tools/perf-budget.mjs` → `PERF_BUDGET_OK`。

## 遊戲封面怎麼來的

大部分不用自己上傳。`script.js` 會用遊戲的 `appid` 自動組出 Steam 官方封面：

```
https://cdn.cloudflare.steamstatic.com/steam/apps/<appid>/library_600x900.jpg
```

載入失敗會自動退回橫式 `header.jpg`，再失敗才顯示遊戲名稱（不會出現破圖）。
想讓某款遊戲用自己的圖，在該行加 `cover: 'images/我的圖.jpg'` 就會蓋過去。

**v20 起：Steam 新遊戲改咗素材路徑** — 2026 年起部分遊戲改用 hashed
`store_item_assets/steam/apps/<appid>/<hash>/…`，舊嘅 `library_600x900.jpg` 同
`header.jpg` 會直接 404（以前《死亡搁浅2》《超级枪弹辩驳２×２》同 PRAGMATA 就係咁
顯示成文字佔位，舊註解話「未發售冇封面係正常」已經唔啱）。處理方法：

1. 由 Steam `appdetails`／商店頁拎官方 header 或 `capsule_616x353` 圖；
2. 轉成 WebP 放入 `images/games/<appid>.webp`：
   - 橫向卡（最近在玩）用官方 `header.jpg` 460×215 就啱比例（`3357650.webp`，22 KB）；
   - 直向卡（最愛／全成就／願望清單）整 600×900：官方膠囊圖模糊放大做底，
     原圖置中再羽化上下邊緣合成（`3280350.webp` 23 KB、`3751230.webp` 64 KB）；
3. 在 `data.js` 該遊戲加 `cover: 'images/games/<appid>.webp'`。

現時已用本地封面的三款：`PRAGMATA`（最近在玩）、`死亡搁浅2`、`超级枪弹辩驳２×２`
（願望清單）；其餘 19 張卡繼續用 Steam CDN，全部正常載入。
日後加新遊戲如果又 404，照上面三步做即可；`images/games/` 嘅 3 張圖已加入
`tools/perf-budget.mjs` 圖片預算（40／40／80 KB）。


## 更新 Steam 資料

之後想重新抓（例如買了新遊戲、時數變了）：

```powershell
cd "D:\My website"
node tools\fetch-steam.mjs
```

這會重新產生 `tools/steam-data.json`。**它不會動 `data.js`**，
所以你自己改過的內容不會被蓋掉 —— 對照著新資料手動更新即可。

> API key 申請：<https://steamcommunity.com/dev/apikey>


## 留言板的三種模式

改 `data.js` 的 `guestbook.mode`：

| 模式 | 行為 | 需要填 |
| :-- | :-- | :-- |
| `'static'`（目前） | 只有前端，按送出顯示示範訊息，不會真的送出去 | 無 |
| `'discord'` | 真的送出到 Discord Webhook | `discordWebhook` |
| `'google'` | 用 iframe 嵌入 Google 表單 | `googleFormUrl`（要 `?embedded=true` 的網址）|

程式碼不用改，只改這一個值。


## My Favorite Music（音樂區）

左邊是專輯封面與左右切換箭頭，右邊是曲目列表，下方是播放控制列。

### 怎麼操作

| 動作 | 方式 |
| :-- | :-- |
| 播放／暫停某首 | 點曲目那一列；再點同一首會暫停 |
| 一首播完 | 會自動接下一首；到專輯最後一首就停 |
| 切換專輯 | 點封面兩側的 ◀ ▶，或直接按鍵盤 **← →** |
| 跳秒 | 點進度條任何位置，或按住拖曳 |
| 音量 | 右下角滑桿 |

鍵盤左右鍵在這些情況**不會**被攔截：焦點在輸入框（留言板）、任何彈窗開著、
或焦點在進度條／音量滑桿上（那時左右鍵是快進／倒轉 5 秒）。

切換專輯時**不會**中斷正在播的歌 —— 播放器會繼續播，只是畫面換了一張專輯。
只有當顯示中的專輯就是播放中那首所屬的專輯時，曲目才會顯示播放中的標記。

### 音檔放在 R2（必要：拖進度條跳秒）

> ⚠️ Cloudflare Workers Static Assets **唔支援 HTTP Range**（Request 帶 `Range`
> 都只會回 200 全檔）。咁樣 `<audio>` 嘅 `seekable` 會得 `[0,0]`，拖進度條時
> 瀏覽器會將 `currentTime` 夾返 0 —— 表面就好似「進度條拖唔到」。

所以音檔同 `.lrc` 全部放喺 R2（bucket `study-room-sync`，前綴 `music/`），
由 `api/worker.js` 嘅公開端點提供，支援 `Range` / `206 Partial Content`：

```
https://study-room-sync.ciall0.workers.dev/media/<專輯>/<檔名>
       ↕ 對應 R2 key: music/<專輯>/<檔名>
```

- 呢個端點只准讀 `music/` 前綴，其他 R2 key（Study 紀錄、英文進度…）照樣要 token。
- `data.js` 每首歌嘅 `src` 就係上面條 URL；`.lrc` 路徑由 `src` 換副檔名得出，
  所以 `.lrc` 都要放埋上 R2 同一個目錄（`music/<專輯>/<同名>.lrc`）。
- `media/music/` 嘅本機檔案保留作來源，但部署後播放器讀嘅係 R2 版本。

### 歌詞（LRC 同步，可切換日文／中文）

播放器下方多了一個歌詞面板（主頁與休息區都有）：

- 歌詞檔係**同音檔同目錄、同名嘅 `.lrc`**（例：R2 `music/aokana/03-one-small-step.lrc`，
  本機對應 `media/music/aokana/03-one-small-step.lrc`）；
  由 `lyrics-panel.js` 讀取、`lrc.js` 解析（兩頁共用）。
- **中文翻譯**係旁邊同名嘅 `.zh.lrc`（例：`03-one-small-step.zh.lrc`），
  行數、時間軸同原文 `.lrc` 一一對應。面板右上角有「**日文 / 中文**」按鈕自由切換，
  選擇記在 `localStorage`（`music.lyricLang`），主頁同休息區共用；
  切換時會即時重畫歌詞，播放唔會中斷。中文檔缺失時會自動顯示日文原文並提示。
- 時間軸跟住 `audio.currentTime`：**主句到 LRC 時間先切換、放大並滾到中央**；
  下一句只提前 **0.8 秒**以副行亮起作預告（v29：原本下一句提早 2 秒、主句再提早 0.6 秒預亮，
  加埋會覺得字幕快過人聲）。
- 點任何一句歌詞可以直接跳去該句（兩種語言時間軸相同，跳轉位置一致）。
- 冇歌詞檔就顯示「此曲暫無同步歌詞」，唔會影響播放。
- 如果音檔係短版剪輯、歌詞卻係完整版時間軸，面板右上會標明「此檔較短」。

目前 10 首歌都已配好 `.lrc` 同 `.zh.lrc`（原文：網易雲、LRCLIB；中文翻譯：網易雲 tlyric，
兩首網易雲冇收錄嘅由 `D:\LyricPlayer\tools\fetch-translations.js` 以外手動補齊／對齊）。
> ⚠️ 2026-12-31 修正：《星空列车与白的旅行》嘅〈スタートリップ〉之前誤配咗同名
> 偶像大師歌曲（ジュリア／愛美）嘅歌詞；現已換成保科めぐみ主唱嘅正確日文歌詞＋中文翻譯
> （33 句，按實際音檔逐句對時，R2 同本機檔案都已更新）。
要加新歌：把同名 `.lrc` 同 `.zh.lrc` 放喺 mp3 隔籬並上傳 R2 即可，唔使改 JS。

### 怎麼改內容

全部在 `data.js` 的 `music` 區塊：

```js
music: {
  albums: [
    {
      name:   '專輯名稱',
      cover:  'media/music/covers/xxx.webp',  // 封面圖（正方形 WebP，建議約 512×512）
      tags:   ['標籤一', '標籤二'],            // 疊在封面底部
      accent: '#6285C8',                      // 這張專輯的主題色
      tracks: [
        { title: '顯示的曲名', src: 'https://study-room-sync.ciall0.workers.dev/media/xxx/01-song.mp3' }
      ]
    }
  ]
}
```

**`accent` 是這張專輯的主題色。** 封面發光、播放鈕、進度條、音量滑桿、
正在播那首的邊框、區塊頂部的柔光，全部跟著它變色。目前這四個顏色是我
從各張封面取樣算出來的（取飽和像素的色相眾數，再正規化亮度），不是隨便挑；
想換成自己喜歡的顏色，直接改 hex 值就好。

### 加新歌

1. 把音訊檔放進 `media/music/<專輯>/` 底下（本機備份）
2. 上傳 mp3 同同名 `.lrc`（＋如有中文翻譯 `.zh.lrc`）到 R2：
   ```bash
   cd api
   npx wrangler r2 object put "study-room-sync/music/<專輯>/<檔名>.mp3" --file="D:\My website\media\music\<專輯>\<檔名>.mp3" --remote
   npx wrangler r2 object put "study-room-sync/music/<專輯>/<檔名>.lrc" --file="D:\My website\media\music\<專輯>\<檔名>.lrc" --remote
   npx wrangler r2 object put "study-room-sync/music/<專輯>/<檔名>.zh.lrc" --file="D:\My website\media\music\<專輯>\<檔名>.zh.lrc" --remote
   ```
3. 在 `data.js` 對應的 `tracks` 陣列加一行
   `{ title: '曲名', src: 'https://study-room-sync.ciall0.workers.dev/media/<專輯>/<檔名>.mp3' }`

> 如果改咗 `api/worker.js`，記得 `cd api && npx wrangler deploy` 重新部署 Worker；
> 只改 `data.js` / 前端就照舊 commit + push 等網站自動部署。

檔名建議用 ASCII（英文、數字、減號）。中文、空格、全形標點在網址裡需要編碼，
能用但容易出問題，所以複製進來時我把檔名換掉了 —— 你原本的檔案完全沒動。


## 特別鳴謝與影片

頁面最下方有一張卡片：按鈕上放預覽圖，點下去會彈出影片播放器。

影片有兩種來源，改 `data.js` 的 `thanks.video.source` 切換：

| `source` | 播放方式 |
| :-- | :-- |
| `'local'`（目前） | 播放 `media/deepseek-dance.mp4`，**離線也能看** |
| `'youtube'` | 用 YouTube 內嵌播放器播放 `thanks.video.youtube` |

不管選哪個，卡片上都會保留另一個的連結，讓訪客自己挑。

YouTube 網址支援 `youtu.be/xxx`、`watch?v=xxx`、`/embed/xxx`、`/shorts/xxx`
等各種格式，程式會自動取出影片 ID，你直接貼分享連結就行。

要換預覽圖，把圖覆蓋到 `images/thanks-preview.webp`，或改 `thanks.preview`
指到別的檔案。標題與說明文字在 `thanks.heading` / `thanks.description`。

> 用 YouTube 內嵌時走的是 `youtube-nocookie.com`，不會在訪客瀏覽器放追蹤 cookie。
> 關閉彈窗時程式會清空播放器，影片不會在背景繼續播。


## 分頁圖示（favicon）

你的來源圖（原始檔已於 2027-01-01 清理素材時刪除）是「圓角方形圖示放在白色畫布上」。直接縮到 16px 會變成一個白方塊，
所以 `tools\make-favicon.ps1` 先用洪水填充把與外部相連的**精確純白**像素
變透明（只認 255,255,255，所以圖內的女僕頭飾不會被誤刪），再輸出各種尺寸。

要換圖示就重跑：

```powershell
cd "D:\My website"
powershell -ExecutionPolicy Bypass -File tools\make-favicon.ps1 `
    -Source "你的新圖.jpeg"
```

`apple-touch-icon.png` 刻意保留白底 —— iOS 會自己切圓角，透明反而會變黑邊。


## 會員註冊（玩笑）

橫幅右上角有一顆「會員註冊」按鈕，點開是五欄表單：用戶名稱、性別、電話號碼、
密碼、再次確定密碼，最下面是註冊鍵。

**這不是真的註冊功能，是刻意做的梗：**

- **沒有任何後端。** 資料不會被儲存，也不會傳送到任何地方 —— 打開瀏覽器的
  開發者工具、切到 Network 面板再按註冊，不會有任何請求送出。
- **性別那一欄永遠說「性別已被佔用，請選擇其他性別」。** 選男也說被佔用、
  選女也說被佔用，所以這個表單**永遠註冊不成功**。這是 `data.js` 的
  `member.messages.genderTaken` 設定出來的效果，不是 bug。
- 因為什麼都沒蒐集，頁尾的「本站不使用追蹤 cookie、不蒐集個人資料」仍然成立。

其餘四欄的驗證是正常的：名稱 2～20 字、電話 8～15 位數字、密碼至少 6 個字、
兩次密碼要一致。驗證失敗時那一欄會變紅框、顯示訊息並晃動一下，焦點也會移過去。

所有文案都在 `data.js` 的 `member` 區塊，改字不用碰程式。

> 想把那個梗拿掉：改掉 `member.messages.genderTaken` 的內容，並在 `script.js`
> 的 `submitMember()` 裡把 `else fail('gender', m.genderTaken);` 那一行刪掉。


## 彩蛋

**發現方式**：在網頁上任何位置**連續輸入 `ciallo`**（不分大小寫、不需要點輸入框）。
頁尾右下角有一個很不顯眼的小 `?`，滑鼠移上去會給提示。

觸發後會彈出「🎉 你發現彩蛋了！」面板，裡面就是「**廣告位招租**」，外加撒彩帶。

### 可以重複觸發

**每次打滿 `ciallo` 都會再彈一次**，不用重新整理頁面。彈窗開著時不會重複彈
（不會疊在一起），關掉之後再打一次就會再彈。

### 這兩個輸入框也能觸發

| 位置 | 會觸發嗎 |
| :-- | :-- |
| 頁面空白處 | ✅ |
| AI 助手（GPT-6-Astra）的輸入框 | ✅ |
| 留言板 —— 名字欄、留言內容欄 | ✅ |
| 會員註冊的欄位 | ❌ |
| 音樂音量滑桿 | ❌ |

打到第 6 個字母就觸發，不用按送出。留言板仍然可以正常打這六個字母，
只是打到第 6 個字母時彩蛋會彈出來。

判斷邏輯在 `initEasterEgg()`：

```js
const allowedInput = !!tgt && (
  tgt.id === 'ai-input' ||
  (typeof tgt.closest === 'function' && tgt.closest('.guestbook') !== null)
);
if (!allowedInput && (tag === 'INPUT' || tag === 'TEXTAREA' || ...)) return;
```

> 留言板是用 `closest('.guestbook')` 判斷而不是綁 id，所以**以後在留言板表單裡
> 新增欄位也會自動包含進去**，不用改程式。

> **彩帶不會疊加**：重複觸發時會先把上一輪還沒落完的彩帶移除，再撒新的。
> 這是改成可重複觸發之後才需要的處理。

想換觸發字串或文案，改 `data.js` 的 `easterEgg` 區塊即可。


## 圖片彩蛋（第二個）

「特別鳴謝」下面、頁尾上面有一張**很小、半透明的圓形縮圖**（68px）。
它平常幾乎不搶眼，滑鼠移上去才會亮起來。

**發現方式**：連續點它 **3 次**。每點一下底下會亮一個小點，讓你知道「有在算」。

第 3 下會**隨機抽一張**圖片顯示（不是全部）。同一張圖再點一下可以放大。
圖片下面有一行小字「查看全部 9 張 ▸」，點開才會展開全部圖片的網格；
展開後下面還有一行「◂ 再隨機抽一張」可以回到單張模式。

每次重新觸發都會重抽，而且會避開上一次抽到的那張（只有兩張以上時才這樣做）。

| 想改什麼 | 改哪裡 |
| :-- | :-- |
| 要點幾下 | `data.js` → `galleryEgg.clicks` |
| 縮圖換成別的圖 | `galleryEgg.trigger` |
| 隨機抽取的圖片池 | `galleryEgg.images` 陣列 |
| 標題／副標／說明文字 | `galleryEgg.title` / `subtitle` / `caption` |
| 兩行小字的文字 | `galleryEgg.moreLabel` / `backLabel`（`{n}` 會換成圖片總數）|
| 滑過去顯示的提示 | `galleryEgg.tooltip`（設成 `''` 就沒有提示） |

圖片放在 `images/egg/`，總共約 0.8 MB。縮圖載入失敗時整個彩蛋會自動移除，
不會在頁面上留一個破圖。


## 捐款

頁尾那一排的最後面有一個「**💰 捐款**」按鈕，點下去開一個彈窗，
列出所有付款方式。點任一張付款碼可以放大到滿版寬度，方便掃碼。

目前有 6 種：

| 名稱 | 地區 | 檔案 |
| :-- | :-- | :-- |
| 微信支付 | 中國大陸 | `images/payment/wechat-cn.jpeg` |
| WeChat Pay HK | 香港 | `images/payment/wechat-hk.jpeg` |
| 支付寶 | 中國大陸 | `images/payment/alipay-cn.jpeg` |
| AlipayHK | 香港 | `images/payment/alipay-hk.jpeg` |
| PayMe | 香港 | `images/payment/payme.jpeg` |
| BOC Pay+ | 中銀香港 | `images/payment/boc-payplus.jpeg` |

改 `data.js` 的 `donate` 區塊就能增減付款方式：`methods` 陣列裡每一項有
`name`（名稱）、`region`（地區標籤，不想要就刪掉那一行）、`image`（圖路徑）。

`donate.description` 那句話是我寫的（你當初只指定了「💰 捐款」四個字的入口），
想改直接改；設成 `''` 就只會顯示付款方式，不會有那句說明。

> 隱私提醒：付款碼圖片跟網站放在一起，所以**部署到 Cloudflare 之後任何訪客
> 都能看到並下載這些圖**（這是捐款功能的必要條件，不然別人掃不到碼）。
> 如果你不想讓原圖被下載，只能改用第三方收款頁面連結。


## 隨機漫畫

放在**留言板下面**。顯示一張四格漫畫，下面有：

| 控制 | 功能 |
| :-- | :-- |
| ◀ | 上一張（倒序看） |
| 🎲 隨機換一張 | 隨機跳一張 |
| ▶ | 下一張（順序看） |

旁邊會顯示「第 N / 26 張」。**兩邊走到盡頭會繞回另一頭**（第 26 張按 ▶ 會回到
第 1 張，第 1 張按 ◀ 會跳到第 26 張），所以可以一直按下去不用回頭。

隨機連續按不會抽到同一張（程式會比對上一次抽到的，重複就重抽），
不然連按兩次畫面沒變，會讓人以為按鈕壞掉。

漫畫放在 `images/comic/`，檔名 `01.jpeg` ～ `26.jpeg`。想加漫畫：

1. 把圖放進 `images/comic/`（**檔名用英文數字**，中文與空格在網址裡要編碼）
2. 在 `data.js` 的 `comic.images` 陣列補一行路徑

改 `data.js` 的 `comic` 區塊就能改標題與按鈕文字，`{n}` 會換成總張數、
`{i}` 會換成目前張數。

> **外框高度固定在 `min(72vh, 720px)`**（手機是 `min(60vh, 480px)`）。
> 這樣換圖時版面不會跳動、按鈕不會跑掉；但代價是**很直的漫畫會被高度限制住**
> —— 例如 1024×1536 那幾張只能顯示成 414×620，字會偏小。

**所以圖片可以點。** 點一下會開一個全螢幕放大層：

- 預設「符合畫面」（最高 95vh）
- **再點一次圖片切成「原始大小」**（1024×1536 原尺寸，可捲動），字就看得清楚了
- Esc、點空白處、或右上角 ✕ 都可以關閉

圖片也可以用鍵盤操作（Tab 聚焦後按 Enter 或空白鍵）。


## AI 助手「GPT-6-Astra」（玩笑）

放在**漫畫區下面**、特別鳴謝上面。有一個輸入框，問它任何問題，它會假裝思考
一下（0.7～1.6 秒，隨機長度）然後回你一句。

**這不是真的 AI，是刻意做的梗：**

- **不接任何模型、不連網、不傳送任何資料。** 打開開發者工具的 Network 面板
  再問問題，不會有任何請求送出。
- 不管你問什麼，都是從 `data.js` 的 `ai.replies` 裡**隨機抽一句**回你。
- 「GPT-6-Astra」是設定好的角色名字，這個東西不存在。
- 它「宣稱」自己是全能 AI 助手，但六句回覆裡沒有一句在回答問題 —— 這是設計。

對話會累積在框裡（可以一直問下去，超過高度會在框內滾動）。
隨機抽會避開上一句，不會連續兩次回同一句。

| 想改什麼 | 改哪裡 |
| :-- | :-- |
| 六句回覆 | `data.js` → `ai.replies` 陣列 |
| 助手名字 | `ai.assistantName`（同時用在「正在思考」的提示）|
| 標題／說明 | `ai.title` / `subtitle` / `description` |
| 輸入框提示字 | `ai.placeholder` |
| 送出鈕文字 | `ai.sendLabel` |
| 一開始那行字 | `ai.emptyHint`（開頭那句是我寫的，設成 `''` 就沒有）|

> **訊息 5「不如花點時間想想」是刻意斷在「想想」的**，不是漏打，請不要「修正」它。


## 小說

放在**漫畫區下面**、AI 助手上面。四本書的封面排成一列，點封面（或卡片上的
「閱讀」）就會開一個閱讀彈窗，在裡面捲動讀。推薦的那本排在最前面，有金色邊框
和「★ 推薦」徽章。

| 小說 | 字數 | 封面 |
| :-- | --: | :-- |
| 重生之我有無限Token ★推薦 | 2,376 | `images/novel/rebirth-token.jpeg` |
| 以為在訓練AI，其實在養未來老婆 | 1,565 | `images/novel/training-wife.jpeg` |
| 我操作的DeepSeek 正在成為人類之主 | 1,567 | `images/novel/deepseek-lord.jpeg` |
| 雌小鬼deepseek又在對我哈氣 | 1,517 | `images/novel/mesugaki-deepseek.jpeg` |

### 內文放在哪裡（重要）

**小說的正文在 `novels.js`，不在 `data.js`。**
四本加起來一萬多字，塞進 `data.js` 會讓那個檔案很難讀。

- `data.js` 的 `novels` 區塊 → 有哪些小說、封面、標籤、推薦標記
- `novels.js` → 正文（一段一個項目，開頭符合「第N章」的會變成章節標題）
- 兩邊用 `key` 對起來（例如 `rebirth-token`），對不上那本就不會顯示

### 為什麼不用 fetch 讀 .txt

你可能用**雙擊 index.html** 的方式開網站。那種情況（`file://` 協定）下，
瀏覽器會擋掉 `fetch` 讀本機檔案，小說會**全部打不開**。用 `<script>` 標籤載入
就沒有這個問題 —— 直接開、部署後都正常。

### 原始 .txt

`context/` 是你的原稿，**沒有上傳到 GitHub**（`.gitignore` 排除，跟
`user provide image/` 一樣）。網站讀的是 `novels.js`。

> **改了 `context/` 裡的 .txt，網站不會跟著變。** 要重新產生 `novels.js`，
> 跟我說一聲就好。

### 簡繁轉換

你給的原稿裡，**只有《重生之我有無限Token》是簡體**，其他三本本來就是繁體
（但《以為在訓練AI》裡面混了幾個漏改的簡體字）。

我用 OpenCC 逐字處理，並且逐字檢查過每一處改動：

- 《重生之我有無限Token》→ 全文轉繁體（58 種字元改動，全部正確）
- 《以為在訓練AI》→ 只改了漏掉的 `游戏`→`遊戲`、`一边`→`一邊`
- 《我操作的DeepSeek》→ **完全不動**。OpenCC 想把「回音」改成「迴音」（台灣
  偏好，但「回音」本來就正確）、把「不准叫」改成「不準叫」（**這是錯的**），
  所以整本跳過
- 《雌小鬼deepseek》→ 只轉標題那一行（`对我哈气`→`對我哈氣`），
  內文的「不准叫」保持不動

> OpenCC 在 cn→tw 有個已知毛病：會把「不准（不允許）」誤判成
> 「不準（不準確）」。轉換時有針對這個詞做修正。


## 其他連結與品牌圖示

「其他連結」那區的每一張卡片左邊有一個品牌圖示。目前共 8 個：

| 平台 | 圖示來源 |
| :-- | :-- |
| Steam / Discord / X / Instagram / YouTube / Bilibili / GitHub | [Simple Icons](https://simpleicons.org/) 的官方品牌向量 |
| **AcFun** | AcFun 官方 App 圖示（AC 娘）PNG |
| OpenAI | 同 Simple Icons，給 AI 助手的頭像用 |

### 圖示是怎麼放的

圖示定義在 `script.js` 的 `ICONS` 物件裡，有兩種形式：

- **`svg`** —— 向量路徑，套用 `viewBox="0 0 24 24"`，顏色由 `color` 決定
  （透過 CSS 變數 `--brand`）。大部分品牌走這條。
- **`img`** —— 圖片路徑。**只有 AcFun 用這個**，放在 `images/icons/acfun.png`。

要換圖示或加新平台，就是在 `ICONS` 加一項，再到 `data.js` 的 `links` 陣列
加一行 `{ icon: '代號', label: '名稱', url: '網址' }`。

> **顏色沒有用官方色。** Simple Icons 給的官方品牌色裡，Steam、X、GitHub
> 都接近黑色 —— 直接用在深色卡片上會看不見。所以顏色沿用原本配合深色底
> 調過的值，只有形狀換成官方向量。

> **AcFun 為什麼不是向量？** Simple Icons 和 Iconify（整合 24 個圖示庫）
> **都沒有收錄 AcFun**。AcFun 官網 favicon 只有 32×32，footer 字標是 78×24
> 的灰階 PNG，Wikimedia 上的官方字標是 3.14:1 的橫式字（而且授權是
> CC BY 2.5）。所以最後用官方 App 圖示（32×32）。**在高解析度螢幕上會稍微
> 偏軟** —— 如果你找得到更大的官方圖，換掉 `images/icons/acfun.png` 就好。


## 受保護連結：link-gate（零知識前端＋人工授權閘道）

「其他連結」最尾嗰張 **🔒 Pixiv（受保護）** 卡片唔係普通連結 —— 佢係一條要
**答啱問題＋本人喺 Telegram 批准**先會跳轉嘅受保護連結（`#sec-links`）。
前端 HTML / JS / CSS **冇目標連結、路徑、用戶 ID、答案或者任何可以還原連結嘅密鑰**。

- **前端**：`link-gate.js` 只做三件事 —— `GET /api/quiz` 拎題目、`POST /api/apply` 提交答案＋身分備註
  （只收返 `requestId`）、每 3 秒 `GET /api/status` 輪詢；`approved` 時自動去 `/api/go?token=...`。
  `data.js` 嘅 `linkGate` 只放 Worker 網址同顯示文字（`enabled`／`apiUrl`／`label`／`note`）。
- **兩把鎖**：
  1. 問答篩選：題目同可接受答案存喺 Worker 機密 `QUIZ_CONFIG`（支援文字題／單選題、多個可接受答案、
     寬容大小寫／全半形／多餘空格；`veto: true` 嘅否決題答錯照樣開 `pending` 但**永遠唔可以批准**），
     答啱只會喺 KV 寫 `pending`＋回隨機 UUID，**唔會**回連結或者直接跳轉。
  2. 人工授權：Worker 經 Telegram Bot API `sendMessage` 通知本人，附「✅ 批准」／「❌ 拒絕」
     inline URL 按鈕（`/api/approve`、`/api/reject`，帶 `rid`／`exp`／`sig`＝HMAC-SHA256）。
     驗簽＋驗過期＋申請仍然 `pending` 先會批准並簽發 **60 秒一次性 token**。
     重複批准唔會重複簽發；已拒絕後唔可以批准；批准後再拒絕會即刻撤銷未用 token。
  3. 一次性跳轉：`/api/go?token=...` 驗證後**先由 KV 刪除 token**（用完即刪、防重放）再 `302` 去
     Worker 機密 `PIXIV_URL`；用過／過期／亂打回 `410`。
- **防刷**：`/api/apply` 以 `CF-Connecting-IP` 做 KV 固定窗口速率限制（預設每 IP 每 10 分鐘 5 次，答錯都計）；
  通知訊息會顯示訪客填嘅「身分備註」（必填）、申請編號、時間同 IP 畀本人核對。
- **Worker**：`link-gate/worker.js`（單一檔案，KV binding `GATE_KV`）＋ `link-gate/wrangler.toml`；
  機密全部用 `wrangler secret put`：`PIXIV_URL`、`SIGN_SECRET`、`TG_BOT_TOKEN`、`TG_CHAT_ID`、`QUIZ_CONFIG`。
  `link-gate/` 已加入 `.assetsignore`（唔會當靜態資產公開）。
- **本機測試**：`cd link-gate && node selftest.mjs`（70 項 API 檢查，Mock KV＋Mock Telegram，含 `/api/health`）；
  `node leak-scan.mjs "<目標連結>" "https://website.ciall0.workers.dev"`（掃 repo＋線上首頁／JS／CSS 零洩露）；
  部署後 `node check.mjs`（線上自檢 13 項：`/api/health`、CORS、題目介面、首頁 meta，唔使金鑰）。
- **自檢與錯誤文案（v14）**：`GET /api/health` 只回 `{ok, checks:{kv,target,signing,telegram,quiz,origins}, missing, quiz:{questions,choice,veto}}`
  等布林／數量（唔回機密、題目或目標連結）；設定漏咗會 `503` 並喺 `missing` 指名（例如漏 `ALLOWED_ORIGINS` → `["origins"]`）。
  前端 `link-gate.js` 會分清「403 Origin 被拒（設定問題）」「404 未部署」「429 太頻繁」「5xx 伺服器錯」
  「網絡斷」同「答案不正確」，唔會再將設定問題講成網絡問題；輪詢列亦會顯示對應原因。
- **部署步驟、QUIZ_CONFIG 範例、curl／DevTools 安全驗證清單**：見 **`link-gate/README.md`**。
- 前端入口樣式：`style.css` 嘅 `.link-card--gate`／`.linkgate*`；輸入框 focus、選項、等待中 spinner、
  錯誤／成功狀態、手機 390px 版面同 `prefers-reduced-motion` 都跟返網站深色主題。
- **v14 實測**：`node selftest.mjs` 70/70（含 health 白名單／唔洩露機密／漏設定 503）；線上 `node check.mjs` 13/13
  （health 200、CORS、quiz 只回題目、預檢 204、陌生 Origin 403、假 id/token 唔跳轉、首頁靜態 meta）；
  Electron+CDP 23/23（載入 6 種失敗文案＋重試、提交 8 種失敗文案、429 手機 390px 無溢出、輪詢 4 種失敗提示＋pending 清空、
  收起後卡片顯示等待中、線上真 Worker 載入表單）；0 runtime 錯誤；leak-scan 0 命中。


## 購買願望清單：wishlist Worker（後端主導、免改 `data.js`）

主頁**留言板（`#sec-guestbook`）正下方、隨機漫畫之前**新增「◇ 購買願望清單」區塊（`#sec-buywish`）。
資料存喺獨立 Worker `wishlist`（`https://wishlist.ciall0.workers.dev`）＋ R2 bucket `wishlist-data` 嘅
`wishlist.json`；**所有欄位驗證、金額加總、冷靜期、篩選排序全部喺後端計**，主頁 `wishlist.js` 只負責顯示
同送出查詢參數；`data.js` 完全冇改（導覽列「購買清單」錨點由 `wishlist.js` 動態插入；原本 Steam 願望清單
`#sec-wishlist` 同導覽「願望」保留不變；捲動高亮由 `script.js` 單一 scrollspy 統一處理，見下面 v24）。

- **欄位（13 個白名單）**：`id`、`name`、`price`（HKD）、`category`（3C數碼／遊戲／書籍／服飾／其他）、
  `priority`（必要／想要／純收藏）、`status`（想買／觀望中／等特價／已購入／已放棄）、`url`（只准 `https://`）、
  `imageUrl`（只准 `https://`）、`note`、`createdAt`、`updatedAt`、`purchasedAt`、`actualPrice`。
  未知欄位、非 `https://` 連結、超額／負數／三位小數價錢等一律 `400`，唔會寫入。
- **後端計算**（已同用戶確認口徑）：`daysSinceAdded`＝加入至今日數；冷靜中＝未購（想買／觀望中／等特價）且
  加入未滿 7 日，剩餘天數＝`ceil(7 日 − 已過時間)`；`summary.unpurchasedTotal`＝未購項目 `price` 總和
  （**排除已購入同已放棄**）；`summary.necessaryTotal`＝未購且 `priority＝必要` 嘅總和；另外回傳 `coolingCount`、
  `totalItems`、`purchasedCount`、`abandonedCount` 等。加總以整數分計，避免浮點誤差。
- **已購入規則**：切去 `已購入` 時 `actualPrice` 留空自動填 `price`、`purchasedAt` 自動填現在；之後可手動改；
  切返其他狀態自動清空兩者；非已購入帶 `actualPrice`／`purchasedAt` → `400`。
- **認證**：`POST /wishlist/auth/login`（JSON 密碼）→ Bearer token；管理頁表單登入 → HttpOnly + SameSite=Lax
  + Secure Session Cookie（`wl_session`）；Cookie 寫入要 `X-CSRF-Token`（SSR bootstrap 提供），Bearer 免 CSRF。
  公開唯讀只有 `GET /wishlist/public`（只回公開欄位，冇 `note`／`actualPrice`／`spentTotal`）同 `/wishlist/health`；
  其餘 `GET /wishlist`、新增／修改／刪除／快速新增／匯出／匯入／管理頁全部要認證，未授權 `401`、Origin 唔啱 `403`。
  （管理頁 `Referrer-Policy: same-origin`＋容許 `Origin: null` 配 `Sec-Fetch-Site: same-origin`，避免 Chromium
  同源表單 POST 被自己白名單擋 403；跨站 `Origin: null` 照樣 403。）
- **併發**：讀 R2 拎 `etag`，寫入用 `onlyIf.etagMatches`（首次建立用 `etagDoesNotMatch: '*'`）；條件失敗自動
  重讀重試最多 5 次，全敗 `409`；`wishlist.json` 損壞 → `500` 並拒絕覆蓋；匯入前先備份舊檔到
  `wishlist.backup.json`（備份失敗中止匯入）。
- **管理頁**（`GET /wishlist/admin`，SSR；未登入回 `401`＋登入表單）：統計卡、狀態 chips／排序（GET 參數交後端）、
  卡片網格／精簡列表切換（只改顯示，記 localStorage）、新增／編輯彈窗、每張卡狀態下拉一鍵切換、已購入卡行內
  「實付 HK$」輸入、刪除（確認）、快速貼入（每行一項，後端解析，任何一行錯全部唔新增）、匯出 `wishlist.json`、
  匯入 JSON（白名單驗證＋備份）。深色高對比、手機 390px 無橫向溢出。
- **管理入口（2027-01-02 加）**：
  - 主站短址（記呢個就夠）：**`https://website.ciall0.workers.dev/wishlist-admin`**（別名 `/wishlist`，有冇尾斜線都得），
    由根目錄 `_redirects` 302 去 `https://wishlist.ciall0.workers.dev/wishlist/admin`；未登入會先見密碼登入頁，
    登入後 Cookie 7 日內有效。直接打開 `https://wishlist.ciall0.workers.dev/`（本身 302 去 `/wishlist/admin`）都得。
  - 首頁「購買願望清單」區塊標題右邊加咗「**✎ 管理清單**」連結（`.sec-right` 內 `.link-underline`，新分頁開 `/wishlist-admin`）；
    公開頁面仍然只有後端公開欄位，管理頁要密碼。
  - `_redirects` 規則：`/wishlist-admin`、`/wishlist`（同尾斜線版本）→ `https://wishlist.ciall0.workers.dev/wishlist/admin` `302`。
    `_redirects` 由 Cloudflare Workers Static Assets 解析、本身唔會公開；唔好加入 `.assetsignore`。
- **API**：`GET /wishlist`（支援 `status`／`category`／`priority`／`cooling`／`q`／`sort`／`order`）、
  `POST /wishlist/items`、`PATCH /wishlist/items/:id`、`DELETE /wishlist/items/:id`、`POST /wishlist/quick-add`、
  `GET /wishlist/export`、`POST /wishlist/import`、`GET /wishlist/public`、`GET /wishlist/health`、
  `POST /wishlist/auth/login`、`GET /wishlist/auth/session` 等。
- **快速貼入格式**：`名稱 | 價格(HKD) | 分類 | 優先級 | 連結 | 備註`（名稱同價格必填，其餘可省略；價格接受
  `HK$`／`$`／千分位）。
- **部署**：`cd wishlist` → `npx wrangler r2 bucket create wishlist-data` → `npx wrangler deploy` →
  `npx wrangler secret put WISHLIST_PASSWORD`（同 Study Room 一樣密碼）＋`npx wrangler secret put WISHLIST_SESSION_SECRET`
  → `node check.mjs`（未設密碼前用 `node check.mjs --pending-secrets`）。
  **詳細 API、curl 範例、驗證步驟見 `wishlist/README.md`**。
- **v23 實測**：`node selftest.mjs` 206/206（Mock R2）；本機 `wrangler dev` 真 R2 模擬整合 11/11；
  Electron+CDP 主頁＋管理頁全流程 56/56（截圖核對、390px、0 runtime 錯誤）；效能預算全部通過。
- **v24 導覽高亮修正**（2026-12-30）：之前「購買清單」分頁同「漫畫」分頁會同時高亮（狀態殘留）。成因：
  `script.js` 同 `wishlist.js` 各自開咗一個 `IntersectionObserver` 去 toggle `.section-nav__link.is-active`；
  兩者用同一條觀察帶但互不知情——`script.js` 個 observer 嘅 `links` 陣列喺建立時已經 capture 死，唔包含後來
  由 `wishlist.js` 插入嘅「購買清單」，所以佢轉去漫畫時只會清走舊連結、清唔到「購買清單」；而 `wishlist.js`
  個 observer 喺區塊離開觀察帶時（`isIntersecting === false`）直接 `return`，唔會清走高亮 → 兩個一齊亮。
  修法：`script.js` 新增 `refreshNavSpy()`（單一 observer；每次都由**現時導覽列**所有 `#錨點` 動態查目標同
  連結，進入觀察帶時一次過清走其他 `.is-active`，並同步 `aria-current`），`renderNav()` 同
  `ciallo:nav-refresh` 事件都會呼叫佢；`wishlist.js` 插完錨點只派事件，唔再自己開 observer（錨點仍由
  `wishlist.js` 插入，`data.js`／`script.js` 項目清單不變）。
  **v24 實測**：Electron+CDP 14/14（導覽 14 項且購買清單喺留言／漫畫之間；購買清單↔漫畫、購買清單→留言
  雙向切換過程任何一個取樣最多一個高亮；逐項點擊 12 個分區最終只亮該項；手動捲動 0→底部每 180px 最多
  一個高亮；逐區塊捲到觀察帶 13/13 對應正確；手機 390px 無溢出；0 runtime／unhandledrejection 錯誤）；
  效能預算通過（首頁 99.3 KB gz ≤ 102）。


## 溫習專區（獨立子頁面）

主頁的**分區導覽列最右邊**有一項「**溫習 ↗**」（帶箭頭，表示會離開這一頁）。
用途是隨時隨地用手機看筆記，不用帶實體書或 USB。

### 暖紙版面《溫習手帖》（study.html 中轉頁＋專區子頁）

- **study.html**（2026-12-31 改版）：方向 B 暖紙編輯風，只喺呢一頁載入 `study-paper.css`（排喺 `style.css` 之後）。
  **masthead 左上角唔再放連返主頁嘅 logo，亦冇主頁各區導覽**（遊戲／近況／成就／願望／音樂／關於／更多全部已移除；
  手機選單都只係「頁面」組：回到主頁、時間表）；淨返右邊「時間表 ↗」「← 回到主頁」＋選單掣。
  hero 標語＋DSE 倒數剪報卡、
  01 專區 8 格等比例（可篩選學科／工具與休息）、02 考試日程、主頁式 `footer__inner`；
  唔再載入 `erosion-boot.js`。文字全部由 `data-study.js` 計出。
- **專區子頁（`zone-paper.css`＋`zone-paper.js`）**：沿用同一套紙色、襯線標題、墨線框＋錯位陰影、
  等寬字小標籤。子頁 masthead **左上角係「← 回到溫習」快捷連結（`.back-study`，連去 `study.html`，手機都保持可見）**，
  右邊只留「時間表 ↗」等該頁需要嘅專區快捷連結＋選單掣（**冇** logo、**冇**連返主頁嘅圖示／主頁目錄導覽）；
  舊版右邊重複嘅「← 回到溫習」`.member-btn` 已移除（`custom-task` 原本「← 回到 Study Room」統一改為「← 回到溫習」，
  `study-header.js` 嘅 `custom.backHref` 改 `study.html`，手機選單補返「回到溫習」）。
  hero 係全寬 issue 細線＋英文副標＋大標題＋描述＋按鈕（**冇**右邊索引卡）。
  - 筆記卡 `.books`：兩欄格仔卡（珊瑚色襯線編號、標題、等寬字備註／大小、圓形箭咀）；
    份數多（`books--dense`，例如 DSE 試卷庫）自動變三欄密排。
  - 閱讀器 `.reader`：墨線框＋紙色按鈕（主要掣黑底珊瑚陰影、其餘墨線外框）。
  - `study-core.js`：`renderFooter()` 只喺有 `#masthead` 嘅暖紙專區頁用 `footer__inner`，
    未改版子頁維持舊版頁尾；有 `#masthead` 嘅頁面會初始化 masthead 下拉／手機選單（`initHubUi`）。
  - `zone-paper.js`：只喺暖紙專區頁載入，負責計 issue 細線（`Zone 03 — History Notes`）、
    份數、01 目錄說明同右邊註腳（級別數／合共 MB）；刻意唔加入 `study-core.js`，避免 study.html 白下載。
- **已改暖紙版面嘅專區**：歷史（`history.html`）、中文（`chinese.html`）、DSE 試卷庫（`dse.html`）、
  時間表（`timetable.html`）、英文（`english.html`）、Study Room（`study-room.html`）、休息區（`rest.html`）、
  工作區（`workspace.html`）、自訂任務（`custom-task.html`）——全站溫習相關頁面全部已轉暖紙版面。
  - 英文專區：同其他專區共用 `study-paper.css`＋`zone-paper.css`，另加 `english-paper.css`
    （同步列、主題晶片、進度條、拼寫卡、發音／語速按鈕、輸入框與提交掣、逐字母 diff、寫作升級復盤卡）。
    `english.js` 嘅 `renderHeader()` 輸出 issue 細線（`ZONE 02 — ACTIVE RECALL`）／字数／註腳／新頁尾，
    另加 `initMasthead()` 開關手機選單；四大模組邏輯不變，亦唔再載入 `erosion-boot.js`。
  - Study Room：同其他專區共用 `study-paper.css`＋`zone-paper.css`，另加 `study-room-paper.css`
    （計時剪報卡、任務欄全部 `.qb-*`／XP／槽位／每週目錄／里程碑／彈窗、打卡紀錄嘅山峰圖／連續環／每日詳情／每日列表）。
    頁面三個區塊（`#focus-timer`／`#daily-tasks`／`#study-log`）用 CSS counter 顯示大編號 01／02／03；
    hero issue 細線右邊顯示「今日 X・連續 N 日」（`study-room.js` 嘅 `renderLog()` 更新 `#sr-today`）。
    `study-core.js`：`renderFooter()` 對 `PAGE === 'room'` 同樣輸出 `footer__inner`，`init()` 會初始化 masthead 手機選單。
    任務欄同彈窗嘅 DOM／class 全部不變，只係換成暖紙墨線；≤720px 任務欄 grid 改單欄、≤560px masthead 只留「自訂任務」連結＋選單掣（避免窄屏溢出）。
  - 休息區：同其他專區共用 `study-paper.css`＋`zone-paper.css`，另加 `rest-paper.css`
    （沿用首頁 `paper.css` 嘅深色紙面板播放器，加暖紙底柔和暖光；歌詞面板／模式掣／睡眠定時一律沿用原本 `music-player.js` 結構）。
    hero issue 細線顯示「Zone 04 — Rest Area／4 張專輯 · 10 首」（`rest.js` 由 `data.js` 計），
    `rest.js` 保留 `create()` 設定（`sleepTimer`／`spaceKey`／`restoreProgress`／`persistKey: 'ciallo:rest:v1'`）不變；
    `study-header.js` 嘅 `el()` 支援 `html`，有 `#masthead` 嘅頁面自動輸出 `footer__inner`。
  - 工作區：同其他專區共用 `study-paper.css`＋`zone-paper.css`，另加 `workspace-paper.css`
    （分頁紙卡 active 墨底珊瑚影、面板墨線框錯位影；`.cs2xp__*` 表單／統計格／條紋進度條／徽章／隊列；
    `.hkb-*` 搜尋框／收藏車站／結果卡／路線站點／到站卡／營運商標籤全部暖紙色）。
    hero issue 細線「Zone 05 — Workspace／2 個工具」，按鈕「打開工具箱」＋「到站預報」「CS2 XP 計算器」直接跳 `#bus`／`#cs2` 深鏈；
    `workspace.js`／`hkbus-eta.js`／`cs2-xp.js` 邏輯完全不變，DOM 只加新骨架（`#wk-tools`／`#wk-count`／`#wk-note`／`.wk__intro`），
    masthead 手機選單用一小段 inline script 開關；≤560px 只留一個連結＋選單掣，≤420px CS2 欄位單欄、下拉 `min-width:0`（避免 320 溢出）。
  - 自訂任務：同其他專區共用 `study-paper.css`＋`zone-paper.css`，另加 `custom-task-paper.css`
    （登入狀態列紙色條；`#custom-task-app` 內三張 `.ct-card` 用 CSS counter 顯示 01／02／03，標題 emoji 隱藏換成襯線珊瑚大編號；
    打字說明／學習時間輸入、快速晶片、拖放區、相片預覽、按鈕、待辨識列、文字紀錄左墨線紙卡＋說明 highlight＋標籤全部暖紙色）。
    hero issue 細線「Zone 06 — Custom Task／Photo Proof · 相片憑證／AI 辨識後即刪相」，按鈕直跳 `#ct-upload-title`／`#ct-pending-title`／`#ct-records-title`；
    `custom-task.js` **完全冇改**（上載、API、佇列、刪除確認全部照舊，只靠現有 class 換皮），masthead 手機選單同樣用 inline script 開關。
  - DSE 試卷庫：

```css
/* zone-paper.css：左側科目欄變成紙色分頁卡（active 黑底＋珊瑚陰影） */
.dse{grid-template-columns:208px minmax(0,1fr);gap:22px}
.dse-tab{background:var(--paper-3);border:1px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
.dse-tab.is-active{background:var(--ink);color:var(--paper-3);box-shadow:4px 4px 0 var(--coral)}
/* ≤820px：科目欄變橫向分頁（position:static; display:flex; overflow-x:auto） */
```

  - 時間表：`timetable.html` 唔使 `study-core.js`（淨係一小段 inline script 開關手機選單）；
    全圖放喺墨線紙框 `.tt__link`，hero 同頁尾同其他專區一致。
  - `zone-paper.js` 嘅 `renderZoneMeta()` 對 DSE 有獨立文案（`4 科・2012–2026・合共 433.9 MB`）。

### DSE 倒計時（溫習專區最上面）

溫習專區的標題下面、專區卡片上面，有一塊「**⚔️ 2027 HKDSE 終局之戰**」的倒數面板。

- **倒數目標**：`2027-04-08 00:00 +08:00` —— 第一科（中文科）開考當日
- **顯示**：天 / 時 / 分 / 秒，每秒更新
- **右側**：「下一科」自動抓最近一科還沒考的
- **下方**：七個考試日期做成一列晶片，每科顯示還剩幾天；當天會標「今天」、考完變灰「已考」
- **標語**：依剩餘天數自動換（>100 天、30、7、1、0 各有不同一句）
- **螢幕閱讀器**：有 `aria-live` 的一句話，但每分鐘才更新一次（每秒更新會吵）

資料在 `data-study.js` 的 `dseCountdown`。

#### Boss 血條 / 任務進度條

倒數下方有一條紅色血條，顯示「由中六開學到 DSE 開考」已經走了多少：

```
QUEST PROGRESS                              22.7%  TIME REMAINING
████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
已過 49 天 ・ 剩 169 天 ・ 全程 219 天
```

- 進度 = `(現在 - startISO) / (targetISO - startISO)`
- `startISO` 是 **2026-09-01**（中六開學），想改「從哪一天開始算」就改這個
- 填色是警告紅漸層（`#b3121b → #ff4747 → #ff7b6b`）+ 斜紋 + 光暈
- 有 `role="progressbar"` 與 `aria-valuenow`，讀屏讀得到

#### 流光特效（刻意做得很淡）

三組動畫，全部是「慢、淡、不閃」：

| 動畫 | 週期 | 內容 |
| :-- | --: | :-- |
| `questSheen` | 7.5s | 一道白光（alpha **0.15**）慢慢掃過血條，掃完停在右邊不動，等下一輪 |
| `questStripe` | 14s | 斜紋漂移**一個週期 7px**，接回無縫，肉眼看幾乎察覺不到，只是不死板 |
| `questBreath` | 9s | 外圈光暈 opacity 在 0 和 0.32 之間呼吸 |

為什麼這樣調：

- **alpha 只用 0.15** —— 在 18px 高的紅條上剛好是一道柔光，再亮就刺眼
- **掃光後半段停住**（`0%→55%` 掃、`55%→100%` 停），不是一直動，避免視覺疲勞
- **沒有彩虹色、沒有高頻閃爍**，全部單色白光
- 實測三個時間點的畫面差異：**平均 0.54–0.83 / 255**，峰值 30–48 —— 就是「看得到但不會分心」的程度

`prefers-reduced-motion: reduce` 時全域規則會把
`animation-duration` 設成 `.001ms`、`iteration-count: 1`，三組動畫都會停掉。

#### ⚠️ 抓 DOM 元素要用容器找，不能用 document.getElementById

血條是在 `wrap` 還沒插進文件時就建好的，所以：

```js
barFill = document.getElementById('quest-fill');   // ✗ 回傳 null
barFill = wrap.querySelector('#quest-fill');        // ✓
```

用 `document.getElementById` 會拿到 `null`，血條就永遠停在 `--%`、寬度 0 ——
畫面上看起來像「進度條壞了」，其實是抓不到元素。

#### ⚠️ 日期一定要寫時區

```js
targetISO: '2027-04-08T00:00:00+08:00'
```

只寫 `2027-04-08` 的話，瀏覽器會當成「**當地時區**的午夜」——
在外地開網站，倒數會差幾個小時。加上 `+08:00` 才是香港時間。

#### 三個天數要一致

大倒數、晶片、「下一科」三處都算天數，**必須用同一種算法**（這裡都用 `Math.floor`）。
我一開始晶片用 `Math.ceil`，結果大倒數寫 170 天、晶片寫 171 天，看起來像 bug。

「已考」的判定是**整個考試日過完**（`now >= 考試日 + 24 小時`）才變灰，
不是一到午夜就變灰 —— 不然考試當天早上就顯示「已考」了。

### Study Room（`study-room.html`）

溫習中轉頁右上角有「**⏱️ Study Room ↗**」入口。
計時器、任務庫、打卡紀錄都搬咗去呢一頁，`study.html` qing 返淨係 DSE 倒計時同專區卡片。

> **字體放大（2027-01-02）**：用戶反映 Study Room 字太細，`study-room-paper.css` 全頁字級上調
> （原本 8–13.5px 嘅內文／標籤 → 11–16.5px；標題 34→36px；里程碑科目名 13.5→15.5px、
> 階段晶片 8→11px、說明 10.5→13.5px）。窄屏（≤520px）里程碑刻度改用 flex 平均分佈
> （避免「75%」同「100% 全制霸」撞埋），kicker 收細至 10px 免斷行；1440／768／390／320 無溢出、無重叠。

#### 讀書計時

- **Start / Pause / Finish**：開始計時、暫停、完成打卡。計緊時唔會俾你轉科目。
- 計時用「累計毫秒」計（`accumulated + Date.now() - startedAt`），
  唔係每秒 +1，所以背景分頁／電話鎖屏都唔會計錯。
- 完成打卡會存一筆紀錄：日期時間、科目、時長。未滿 1 秒唔可以打卡。
- **可選細項（2027-01-02）**：科目下面新增「細項（可選）」textarea（`#focus-detail`，最多 **200 字**，
  即時字數 `N / 200`）。計時前或完成打卡後都可以填／修改，**一節最多一個、留空照計時**；
  打卡後該節細項會留住（可再補填或改，時間線標籤即時跟住變；失焦／上載相片／開始下一節時儲存），
  **開始下一節計時先清空，唔會帶到下一節**。有填就存喺該節 log 嘅 `label`，每日詳情時間線標籤顯示
  **「手動計時 · 細項」**。
- **可選相片憑證（完成打卡後才出現）**：按完「完成打卡」先顯示「📷 相片憑證（可選）」區塊；
  可揀一張相上載（同自訂任務一樣前端 canvas 壓縮 JPEG、最長邊 ≤1600px、<2MB），
  經 `StudySync.uploadProof()` POST `/proofs/upload`：header **`X-Proof-Source: manual-timer`**、
  有細項就帶 `X-Proof-Note`（URL-encoded ≤200 字）。**唔會送 `X-Proof-Study-Minutes`** ——
  時數已經由計時器計咗，避免重複加時／重複打卡；亦唔會加 XP／金幣。
  未登入按上載會提示先登入同步；上載成功後該節鎖定「✓ 已上載相片」，開始下一節會收起重置。
  相片存 `temp-proofs/`，辨識即刪／未辨識最多 15 日；AI 寫出嚟嘅紀錄 `source: 'manual-timer'`。
- 順手修正：開始計時後 `tick()` 會更新「完成打卡」可用狀態（之前要按暫停再 `paint()` 先啟用）。
- 如果計緊時唔小心㩒重新整理，瀏覽器會問你確認先離開。

#### 打卡紀錄（山峰圖 + 連續環 + 每日詳情 v11）

- **山峰圖**：最近 **30 日**每日總分鐘數，每日一根柱，高低起伏就係你嘅讀書山脈。
  柱頂顯示分鐘數，滑過有詳細提示；空白日係一條細灰線。峰值顯示在右上角。
  **每根柱（連空白日）都係全高按鈕**，撳一下即揀嗰日睇每日詳情；選中嘅柱轉金色。
- **連續環**：顯示連續打卡日數，環形進度以 **30 日為目標**（填滿就達成）。
  今天有記錄就由今天算起，否則由昨天算起 — 誤一日就由零重新計。
- 頂部三格顯示**今日／本週／累計**讀咗幾多時間（本週由香港時間週一計起）。
- **每日詳情（`#day-detail`，v11）**：揀任何一日（撳柱狀圖或者下面每日列表）即刻睇當日全部細節。
  日子一律用**香港自然日**（同打卡 `hkDayKey` 一致；任務每日 5 點換日只影響任務計數）：
  - **摘要四格**：總時長、節數、科目數、學習時段（第一節開始至最後一節結束，香港時間）；
  - **⏱ 計時明細**：科目時間分佈（每科分鐘＋百分比，固定科目配色）＋逐節時間線
    （開始–結束時間、科目、時長、來源標籤：手動計時／`任務 · 任務名`／
    `自訂任務 · 說明`（自訂任務學習時間，`source: 'custom'`，紫色左邊線））。每節右邊 **✕ 可單條刪除**
    （有確認對話，寫明時段／科目／時長；刪除即時更新摘要、列表、統計並 `PUT /data`）；
    任務來源嘅紀錄會額外提示「只會扣返溫習時數，唔會影響任務 XP 或完成狀態」；
    自訂任務來源就提示「刪除只會扣返溫習時數，唔會影響自訂任務文字紀錄」；
  - **📜 當日完成任務**：由任務欄 `localStorage['ciallo:tasks:v2'].proofs` 按 `proof.at`
    嘅香港日期歸類（唔使額外儲存）。每項顯示時間、任務名、類別（每日懸賞 · 分類／支線委託 · 生活習慣／每週任務）、
    第幾次（`#2`…）、上報指標（例如 `20 個`、`600 字`）、XP、支線金幣、一句話復盤備註
    （或「📎 已附截圖證明」）。舊版已下架／未知 id 照顯示原名，冇名稱就顯示 id；日期由 key 補返。
    標題列顯示「N 項 · +X XP」；標題欄嘅「‹ 較舊／較新 ›」會跳去最近有資料嘅日子；
  - **📷 自訂任務文字紀錄**：登入後由 `sync-client.js` 新增嘅 `StudySync.fetchRecords(date)`
    呼叫 Worker `GET /records?limit=500&date=YYYY-MM-DD`，按日列出當日 AI 辨識紀錄：
    時間、活動（activity）、#tags、你嘅說明（userNote）、AI 文字（超過 220 字預設摺 4 行，
    可「展開全文／收起」）；有 `studyMinutes` 嘅紀錄會多個「⏱ N 分鐘」chip。未登入顯示「登入同步後…」提示；載入失敗有錯誤＋「重試」；
    結果按日快取，切返分頁時背景更新（保留舊資料直到有新結果），登出即刻收起。
  - **⏱ 手動計時文字紀錄**（2027-01-02）：同自訂任務分開一個 section（`data-day-manual`）顯示
    `source: 'manual-timer'` 嘅 AI 紀錄：標籤「⏱ 手動計時（· activity）」、珊瑚色左邊線
    `.day-crec--manual`、細項 `userNote` 顯示為「你嘅細項：…」；「📷 自訂任務文字紀錄」section
    只顯示非 manual-timer 嘅紀錄。兩者共用同一次 `/records?date=` 結果喺前端分流。
- **🗂 每日列表**：列出有計時紀錄**或者**任務交付嘅日子（新至舊；最多 30 行，多過就有
  「顯示更多日子」）。每行：日期／星期、今日／昨日／前天標籤、科目 chips（最多 3 個＋`+N`）、
  「任務 N」、節數、總時長；撳一行會揀嗰日、捲返每日詳情並保留鍵盤焦點。
- 預設揀今日（今日冇資料就揀最近有資料嗰日）；完成打卡或者有新任務交付會跳返今日；
  完全冇計時紀錄又冇任務 proofs 時維持原本「還沒有紀錄」空狀態，唔會顯示空白詳情。
- 底部「清除紀錄」照舊（有確認；只清 `logs`，唔會清任務 proofs 同自訂任務紀錄）。
- 想改日數：改 `data-study.js` 的 `studyRoom.chartDays`（山峰圖日數）
  同 `studyRoom.streakGoal`（連續環目標）。
- `prefers-reduced-motion` 時山峰升起動畫同平滑捲動會關掉。
- 本機快取存喺瀏覽器 `localStorage`（key `ciallo:studyRoom:v1`）；有登入同步就以雲端為準（見同步章節）。
- **完成任務自動計入時數**：交付每日懸賞／支線／每週任務成功後，會按 `data-study.js` 嘅
  `studyMin`（分鐘）同 `subject`（科目）自動加一筆打卡紀錄（例如「背單字 15 分鐘」→
  `英文 · 15 分`，`label` 記任務名、`source: 'task'`）。每週任務可以重複交付，
  **每交付一次就再加一筆**（做主線詳情亦逐次計）。`study-tasks.js` 每次寫入任務 store
  （`writeTaskStore`）同雲端合併後會派 `ciallo:tasks-updated`；Study Room 收到即刻重畫
  今日／本週／累計、山峰圖、每日詳情同每日列表（包括 `studyMin: 0` 唔加時數嘅支線，
  「當日完成任務」會即時多一項）；有登入同步會先拉雲端最新紀錄再追加，唔會蓋走其他裝置嘅打卡。
  休息／整理書枱呢類設 `studyMin: 0` 就唔計時數。
- 想加／改科目：改 `data-study.js` 的 `studyRoom.subjects`。
- **v11 每日詳情實測（Electron + CDP，真頁面 + CDP Fetch 攔截 mock Worker）**：
  - 種子 9 筆計時／任務時數（5 個唔同日）＋ 8 個 task proofs（懸賞／支線／每週／舊下架 id）＋ 4 條自訂任務紀錄；
  - 今日／昨日／3 日前／5 日前（只有任務）／8 日前（長文本）／空白日全部核對：摘要四格、
    科目分佈、逐節時間線（開始–結束、任務標籤）、當日完成任務（次數、指標、XP、金幣、備註、截圖提示）、
    自訂任務紀錄（activity／tags／userNote／長文本摺疊展開）；
  - 點柱、點列表列、較新／較舊、鍵盤焦點保留、空白日提示、選中狀態同步；
  - 單條刪除：取消唔刪；確認後 PUT `/data` 少一筆、摘要／列表／統計即時更新；刪任務來源紀錄有額外提示、
    任務清單照舊；重載由雲端 `/data` 還原；清除全部 PUT `[]`、任務 proofs 保留；
  - 登入／登出／重新登入：`/records?date=` 按日拎、登出收起自訂紀錄、焦點刷新；失敗＋重試；
  - 真實交付支線「飲水」（`studyMin: 0`）→ 每日詳情「當日完成任務」即時 2 → 3 項、無需重載；
  - 手機 390px：頁面／詳情／山峰圖／列表無橫向溢出；截圖核對桌面今日／昨日及手機版面；
  - 51 / 51 檢查通過、0 runtime 錯誤。

### 任務欄（Study Room 頁）

「📜 溫習任務欄」模仿遊戲任務欄，分四類：

- **[!] 每日懸賞（Daily Quests）**：懸賞池共 **32 個**（例行 4 個：背單字 15 分鐘、
  翻譯三段英文句子、**跟讀英語 10 分鐘**、**聽一段英文 Podcast**；歷史 11 本書每本一個；
  中文 17 個：16 篇範文＋**閱讀一篇文言文，然後查五個文言字詞**）。
  **每日 3 個槽位**，**每項每日最多完成 3 次**（每次交付獨立計 XP、Study Room 時數同 proof），
  預設用**加權隨機**自動抽 3 個畀你（見下），亦可以切去「✋ 自選」自己長按揀。
  **槽位規則（v10）**：任務未完成（0 次交付）＝ 🔒 鎖定、不可修改；
  完成過至少 1 次＝自動解鎖 🔓 可修改——可以繼續原先任務（再交付），
  或者撳「🔄 更換」自由揀其他任務（舊任務今日嘅 done／repeats／proof／XP 全部保留）。
  DSE 試題已全部搬去每週任務。
- **[★] 終極任務（Ultimate Quests／里程碑）**：長期大目標，**唔可以手動交付**。
  進度自動由每日懸賞／每週任務計算（見下）：
  - 中文 16 篇範文（每日懸賞）、歷史 11 本筆記（每日懸賞）、英文 10 篇 Paper 2 作文（每週任務）。
  - **DSE 五科 2012–2026 歷屆試題（180 份）**：按每科累計首次交付份數獨立分
    **階段一 25%／階段二 50%／階段三 75%／階段四 100% 全制霸**四個里程碑，
    進度條會跟每週任務交付即時更新；**唔限年份順序**，可以自由揀任何年份操練。
    卡片直接顯示五科進度條＋階段，撳科目可以打開詳情視窗睇齊該科每份試卷狀態。
- **[?] 支線委託（Side Quests）**：只保留生活／休息類 3 項 —— **休息 10 分鐘，唔睇螢幕（+5 🪙）、
  跑步（+10 🪙）、飲水（+5 🪙）**；**每項都可以無限次重複完成**（再做再計 XP、再賺金幣；
  金幣永久累積，全部 `studyMin: 0` 唔計溫習時數）。
  **v16**：支線交付**唔使交相**（`side.noPhoto: true`；結算視窗冇截圖上傳、一句話備註改為可選）；
  跑步同飲水嘅數字改由**用戶自行輸入** —— 跑步輸入**實際分鐘**（快速填入 10／20／30 分鐘），
  飲水輸入**實際毫升 mL**（快速填入 250／500／750／1000 mL，XP `base 5 ＋ 每 50 mL × 1 XP`）。
  舊版已下架項目（整理筆記、生字卡、框架溫習紙、重做錯題、整理書枱）唔再顯示，但之前賺落嘅金幣
  會用 `side.legacyRewards` 照計，唔會少咗。
  **v17**：支線改為**每日香港時間凌晨 5:00 刷新**（同每日懸賞一致）——進度條、「已交付 ×N」、
  「今日支線全部試過！」每日重設（新一日返去 0 / 3 紅色）；每項**每日**可無限次重複交付，
  proof key 用 `side:YYYY-MM-DD:<id>`（`#2`…）；**金幣、XP、交付紀錄永久累積**（唔會跟每日清零；
  舊版永久支線紀錄照計），所以進度條唔會再永遠綠色。
- **[🗓] 每週任務（Weekly）**：每週一香港凌晨 5:00 重設計數；全寬目錄，共 **181 項**
  （英文每週作文 1 項＋五科 2012–2026 DSE 共 180 份試卷），**每項都可以重複交付**。
  **預設係收合狀態**，只顯示標題列（總項數、總時數、已交付項數）同「展開 ▾」按鈕，
  唔會一打開溫習區就佔據大半頁；撳一下標題列／「展開」先展開目錄，再撳「收起 ▴」收返。
  展開後按科目分組、可摺疊；點任何一項可以展開細節（年份卷別、所需時間、交付次數、XP、紀錄）。
  **累計交付過一次嘅項目會自動沉到列表最底「已交付」區，並加上綠色邊框**。
  頂部自動加總全部任務所需時間，顯示總學習時數（**299 小時**＝17,940 分鐘）。

#### 任務時間與文案檢查（v5）

- 每項任務有 `estMin`（預計完成所需分鐘，用於顯示／總時數加總）同 `studyMin`
  （交付後計入 Study Room 溫習時數嘅分鐘；`estMin` 唔寫就 fallback `studyMin`）。
- 已修正不合理時數（v5 歷史修正：框架溫習紙由 20 → 7 分鐘、錯題／筆記 15 分鐘、生字卡 10 分鐘、
  書枱 5 分鐘、休息 10 分鐘；每週英文作文 45 → 90 分鐘）：
  - 現時支線只保留：休息 10 分鐘（`estMin: 10`）、跑步（`estMin: 10`；v16 起標題唔再寫死 10 分鐘，
    實際跑咗幾多分鐘由用戶自行輸入）、飲水（`estMin: 1`；v16 起由幾多杯改為自行輸入幾多毫升 mL），
    三項都 `studyMin: 0`（唔計溫習時數，只賺 XP 同金幣）。
  - 每日懸賞：背單字 15、翻譯三段 15、跟讀英語 10、聽 Podcast 20、歷史筆記每本 20、
    中文範文每篇 20、文言文查字詞 20 分鐘。
  - 每週英文作文（Paper 2 Part A＋Part B）90 分鐘；DSE 五科時間表見下。
- 文案統一：支線同歷史書單「歷史科框架温習紙」異體字改返「**溫**習紙」；
  修正「主線全部完成」等文案為「終極任務」、統一「喺 data.js 嘅…」用字；
  可重複交付項目嘅結算視窗底部提示改為「每次交付都會計 XP 同溫習時數；呢項任務之後可以再交付」，
  唔會再同槽位鎖定／解鎖規則矛盾；唔計時數嘅任務會標明「預計需時 N 分鐘」。
- DSE 每年試卷標準時間（分鐘）：

  | 科目 | 卷別（標準完成時間） | 每年合計 | 15 年總時數 |
  | :-- | :-- | --: | --: |
  | 中國語文 | 卷一 閱讀 90、卷二 寫作 135 | 225 分鐘 | 30 份 · 56 小時 15 分鐘 |
  | 英國語文 | Paper 1 Reading 90、Paper 2 Writing 120、Paper 3 Listening & Integrated Skills 120、Paper 4 Speaking 20 | 350 分鐘 | 60 份 · 87 小時 30 分鐘 |
  | 數學（必修部分） | 卷一 傳統題 135、卷二 多項選擇題 75 | 210 分鐘 | 30 份 · 52 小時 30 分鐘 |
  | 歷史 | 卷一 歷史資料題 120、卷二 論述題 90 | 210 分鐘 | 30 份 · 52 小時 30 分鐘 |
  | 旅遊與款待 | 卷一 資料回應題 90、卷二 論述題 105 | 195 分鐘 | 30 份 · 48 小時 45 分鐘 |

  每年 12 份卷共 1,190 分鐘；15 年 180 份共 **17,850 分鐘（297 小時 30 分鐘）**；
  加每週英文作文 90 分鐘 = **17,940 分鐘（299 小時）**。

#### 遊戲式操作規則

- **兩種模式：🎲 隨機（預設）／ ✋ 自選**：頂部模式列可以隨時切換，偏好存
  `localStorage` key `ciallo:tasks:bounty-mode`；當日紀錄入面嘅 `mode` 為準。
  - **🎲 隨機**：每日自動由懸賞池按權重抽出 3 個**不重複**項目放入槽位（你唔使揀，
    直接交付）。旁邊有「🎲 重抽未交付」：保留已完成（🔓 可修改）同**自選必做**，只重抽
    「隨機抽中而未完成（🔒 鎖定）」嗰啲；重載頁面會保持已抽到嘅選項，唔會重新洗牌。
  - **✋ 自選**：唔自動抽，下面顯示懸賞池（32 項，可按分類篩選：例行 4／歷史 11／中文範文 17），
    要**長按 1.5 秒**接取入空槽位。切去自選時已完成同自選必做嘅會保留，隨機抽中而未完成嘅放走；
    自選接取未完成前同一樣係 🔒 鎖定（記喺槽位 `origin: 'manual'`），冇「放棄」掣。
  - 由自選切返隨機：**保留已完成＋自選必做**（唔會唔見），再用隨機補滿空槽；
    未完成自選槽位標示「自選・必做」，重抽只會換走「隨機抽中」嗰啲。
  - **完成後更換（v10）**：槽位一完成（至少 1 次交付）即自動解鎖為 🔓 可修改，
    槽位出現「🔄 更換」掣，打開更換視窗：自選模式可以分類篩選、自由揀任何唔喺槽位且今日未做滿嘅任務；
    隨機模式同樣可以自由揀，另有「🎲 隨機抽一個」。換入嘅新任務未完成前變返 🔒 鎖定；
    如果換入嘅任務今日已做過 1–2 次，換入後即刻係 🔓 可修改。更換唔會刪走舊任務今日嘅
    `done`／`repeats`／`proof`／XP。槽位狀態同操作以每個槽位 `at` 逐格 last-write-wins 合併，
    所以切模式、重抽、並發修改都唔會被舊雲端資料復活或覆蓋。
- **加權隨機（Weighted Random）**：每項權重
  `item.weight × cat.weight × 近況 × 重複懲罰 × 未做過加成`：
  - `item.weight`／`cat.weight`：個別項目同分類基準權重（例行 1.8、歷史 1.15、中文 1）。
  - **近況**：越近完成過越難再抽中。昨日完成過 × `yesterdayFactor`（0.15，最低）；
    每遠一日，未回復部分再 × `decay`（0.72）逐步回升（2 日前 ≈0.39、3 日前 ≈0.56…），
    久到冇再掂就回復到 1。例如昨日做完《第一次世界大戰》，今日抽中佢嘅機會就大減。
  - **重複懲罰**：近 `recentDays`（7）日內每多完成一次再 × `recentPenalty`（0.8）。
  - **未做過加成**：從來未交付過 × `neverBonus`（1.25）。
  - **同批懲罰**：同一次抽 3 個期間，某分類已抽過就再 × `sameBatchPenalty`（0.55）^次數，
    避免一日三格全中同一類。
  - 權重下限 `minWeight`（0.01）。歷史紀錄直接由所有早於今日嘅 `bounty:*` done 紀錄推算，
    唔另存；參數喺 `data-study.js` 的 `bounty.weighting`。
- **長按接取（Hold to Accept，自選模式）**：懸賞唔係點一下就接。要按住按鈕 **1.5 秒**，
  圓形進度環跑完、伴隨低沉機械充能音效，先會鎖入「進行中」佔用槽位。
  中途放手會取消並回彈，唔會接取。接咗就佔住槽位，冇「放棄」掣。
- **交付證明（Proof of Work）**：懸賞／支線／每週都冇 checkbox 一鍵完成（主線唔使交付）。
  按「交付」會彈出結算視窗，要填：
  1. **硬指標數字**（例如今日背咗幾多個生字／溫習咗幾多頁／作文寫咗幾多字／跑咗幾多分鐘／飲咗幾多 mL），
     XP 會跟數字浮動計算：`XP = base + 數字 × per`（由 `metric` 設定，即時預覽）；
     如果 `metric.quick` 有值（例如飲水 `[250, 500, 750, 1000]`），下面會有快速填入晶片，撳一下即填。
  2. **一句話復盤 或 截圖上傳**（至少一樣）。截圖可以拖入去或撳掣揀圖，
     會自動壓縮成細 JPEG 存在交付紀錄；用 `×` 可以移除。
     **支線委託例外（v16）**：唔使交相，冇截圖上傳區，一句話備註改為可選（可以留空直接交付）。
- **交付同時計入溫習時數**：結算視窗會寫明「交付後自動計入溫習時數：科目 · N 分鐘」
  （`studyMin: 0` 嘅項目寫「呢項唔計入溫習時數（預計需時 N 分鐘）」）；成功交付後自動寫入
  Study Room 打卡紀錄。可重複交付項目嘅視窗底部會寫明每次交付計 XP／時數同剩餘次數
  （每日懸賞：「呢項懸賞每日最多完成 3 次（今次係第 N 次，仲有 X 次）」；支線：「並再賺 N 金幣；
  呢項委託可以無限次再交付」），唔會同鎖定規則矛盾。
- **右滑交付（Slide to Complete）**：最後要捉住拉霸由左拉到右（≥90%）再放手，
  先會交付成功；點最右邊或拉一半放手都唔算。放開時會播放清脆結算音效、
  XP 條暴漲＋浮出 `+N XP`（跨 100 XP 會 LEVEL UP）。亦支援鍵盤：
  聚焦滑桿後按右箭頭／`End`。
- **每日懸賞每項可完成 3 次（v9）＋完成後自動解鎖（v10）**：已接取槽位未完成時顯示
  「🔒 鎖定 · 隨機抽中／自選・必做 · 0 / 3」，只有「交付」掣；交付第 1 次後任務狀態變成已完成，
  槽位自動解鎖為「🔓 可修改 · 已交付 1 / 3 · 可繼續」，掣變「再交付」並出現「🔄 更換」；
  第 2 次重複完成仍保持 🔓 可修改（重複解鎖係 idempotent，唔會再鎖）；第 3 次做滿後顯示
  「🔓 可修改 · 已完成 3 / 3」＋「✅ 已完成 3 / 3」，冇再交付但仍有「🔄 更換」可以換其他任務。
  頂部進度條顯示今日已交付次數／目標：目標＝現有槽位（3 格 × 3 次）＋今日已完成後更換走嘅任務
  所賺嘅次數（banked）。未更換過時就係 `N / 9`；例如做完 A 3 次（`3 / 9`）再更換成 B，
  進度保持 `3 / 12`（唔會清零，進度條下面有註明「已更換走嘅任務完成 3 次」）；現有 3 格
  各做滿 3 次先會 `100%` 同「全清」（`今日 3 個懸賞 ×3 全清！`，共 N 次交付包含 banked）。
  每次交付都要重新填數字＋復盤／截圖，獨立 proofKey
  （第 1 次 `bounty:日:id`，第 2／3 次加 `#2`／`#3`），XP 同 Study Room 時數逐次累加；
  `done` 只記 id 一次（連續紀錄、終極任務「每日懸賞」里程碑唔會重複計），更換槽位後都永久保留。
- **懸賞槽位解鎖機制（v10）**：
  - 未完成（當日 0 次交付）＝ `state: 'locked'`（🔒 鎖定、不可修改、冇更換掣）；
    完成過至少 1 次＝ `state: 'editable'`（🔓 可修改、可繼續原任務或更換）。
    每次讀取都由 `done`／`repeats`／`proofs` 即時校正狀態（完成自動解鎖、未完成強制鎖定），
    所以重複完成、重複解鎖、離線舊資料都唔會出現「完成咗但鎖住」或「未完成但改到」。
  - 更換只准換入存在、未喺其他槽位、今日未做滿 `maxCompletions` 嘅任務；每次更換都由
    最新 store 重新驗證（同步／並發修改後舊視窗會拒絕並提示「任務未完成，槽位保持鎖定」）。
  - 更換保留舊任務今日嘅 done／repeats／proof／XP；`accepted`／`manual` 鏡像即時由
    `slots` 重新生成。舊任務已賺嘅交付次數亦會繼續計入每日懸賞進度（見下面 v22）。
- **更換槽位唔會清零進度（v22 修正，2026-12-27）**：以前頂部每日懸賞進度只加總
  「現有槽位」嘅交付次數，做完 3 次再更換其他任務，舊任務嘅 3 次唔再計 → 進度突然跌返 0。
  而家 `totalDone = bankedDone + slotDone`、`totalTarget = bankedDone + slotTarget`：
  `bankedDone` 係今日已唔喺槽位（已更換走）嘅懸賞喺 `repeats`／`done` 嘅交付次數（按各自
  `maxCompletions` 截頂），`slotDone`／`slotTarget` 係現有槽位嘅已交付／上限（3 格 × 3 次）。
  效果：做完 3 次（`3 / 9`）更換後變 `3 / 12`、再交付新任務 1 次 `4 / 12`；現有 3 格做滿
  3 次先會 `13 / 13`（100%）同觸發全清；`bankedDone > 0` 時進度條下面顯示
  「🔄 今日已更換走嘅任務完成 N 次，已照樣計入上面進度（唔會清零）。」；
  `done`／`repeats`／`proofs`／XP 照舊永久保留。
  實測（Electron＋CDP，mock Worker，`ui-test.mjs`，23／23 PASS）：真實交付視窗做滿 A 3 次
  （1/9 → 2/9 → 3/9）→ 更換成 Podcast（`3 / 12`，註明 3 次）→ 交付 1 次（`4 / 12`）→
  再更換（`4 / 13`，註明 4 次）→ 現有 3 格各做滿 3 次 → `13 / 13`（100%、全清、
  「共 13 次交付」、XP 169）；手機 390px 無溢出；0 runtime／console 錯誤；截圖核對。
- **進度條動態變色（v16）**：所有任務進度條（每日懸賞／支線／每週／終極任務／DSE 里程碑／詳情視窗／
  主線小進度條）跟完成度由 **0% 暖紅 → 50% 琥珀黃 → 100% 翠綠**：`progressHue(pct) = round(pct × 1.2)`
  寫入進度條容器 `--hue`，CSS 用 `hsla(var(--hue) …)` 砌 fill 漸層、外發光同百分比文字顏色；
  fill 另有一道定時掃過嘅柔光（`dailySheen`），100% 完成後加柔和呼吸光（`dailyDonePulse`）。
  `prefers-reduced-motion` 會停用動畫同 transition。
- **支線可重複完成（v9）＋每日刷新（v17）**：`side.repeatable: true` + `side.dailyReset: true`，
  每項有「🔁 可重複完成」標籤，交付後變「🔁 已交付 ×N · 可再交付」、掣變「再交付」，
  **每日冇上限**；每次交付獨立 proofKey（`side:YYYY-MM-DD:side-break`、`#2`、`#3`…），
  XP 逐次加，`reward` 金幣亦逐次加（錢包 = 舊永久紀錄次數 × reward ＋ 每日 proofs 逐條 reward
  ＋ `legacyRewards` 舊項目，**永久累積**）。支線進度 `N / 3` 同「今日支線全部試過！」done box
  只計**今日**試過幾多項，每日 05:00 重設；唔會鎖住再交付（`studyMin: 0` 唔計時數）。
  想改返永久唔刷新：`data-study.js` 的 `side.dailyReset: false`（會用返 `side:<id>` 舊 key）。
- **槽位鎖定／解鎖（v10）**：未完成任務嘅槽位保持 🔒 鎖定、不可修改，亦冇「放棄」或「更換」掣；
  完成後自動解鎖為 🔓 可修改，可以繼續原先任務或者更換其他任務（做滿 3 次只代表該任務冇得再交付，
  槽位仍然可修改用嚟換其他任務）。每日懸賞會隨**香港時間凌晨 05:00** 換新一日
  （04:59 仍屬前一日）；每週任務同支線唔受槽位限制，可以重複交付；支線亦每日 05:00 刷新（見下）。
- **XP／等級**：總 XP 存 `xp`，每 100 XP 升一級；頂部有 LV、XP 條、總計 XP。
- **音效**：全部用 Web Audio 即時合成（無外部檔案）——充能低頻、鎖定機械聲、
  結算三連音、XP 掃頻。右上角「🔊 音效／🔇 靜音」可以開關（存 `ciallo:tasks:sound`）。

#### 每週任務目錄與重複交付（v5）

- 每週 group 設 `repeatable: true`、`layout: 'catalog'`，共 **181 項**：英文作文 1 項 +
  五科 2012–2026 DSE 試卷 **180 份**。每項右上角有「🔁 可重複交付」標籤，
  交付後變「🔁 已交付 ×N · 可再交付」，按鈕文字由「交付」變「再交付」，**唔會鎖定**，
  想練幾多次都得（同一個星期內）；第 1 次交付計入里程碑，重複交付唔會重複計份數，
  但每次都計 XP 同 Study Room 時數。
- **預設收合（v5.1）**：整個每週任務卡片預設只顯示標題列（`.qb-weekly__toggle`）：
  標題、`已交付 / 總數`、總項數／總時數／已交付項數摘要，同「展開 ▾」提示；
  內容（`.qb-weekly__body` 設 `hidden`）喺第一次撳標題列之後先顯示，再撳變「收起 ▴」。
  收起狀態喺重新繪畫（例如交付後刷新）時會保留，但重新開頁會回到預設收合。
  鍵盤可以用 Tab 聚焦再按 Enter／Space 切換（`aria-expanded`／`aria-controls`）。
- 展開後目錄頂部有總時數面板（`.qb-hours`）：總時數（`X 小時 Y 分鐘`）、總項數同分鐘、
  三格「已交付（累計項目）／未交付（項目·分鐘）／本週已交付（次數）」。
- 按科目分組（`details.qb-wsec` 可摺疊：溫習任務、中文、英文、數學、歷史、旅遊與款待），
  未交付項目按科目列出。**點擊任何一項可展開細節**（`qb-inline`）：科目、
  年份／卷別或類型、所需時間、累計交付次數、首次交付日期、本週交付次數、累計 XP、
  交付紀錄（每個週期次數）、最近交付證明（數字／復盤）。
- **狀態排序與視覺**：凡「已交付過」嘅項目自動移到列表最底嘅
  `details.qb-wsec--done`（「✅ 已交付（移至最下方）」），每一行加**綠色邊框**
  （`.qb-weekrow.is-delivered`，2px `rgba(164,208,7,.85)`）同漸層綠底，同未交付明顯區分。
  展開狀態（已展開項目、展開分組）喺重新繪畫後會保留。
- 總時數按每項 `estMin` 加總（`estMinutesOf`：`estMin` 優先，冇就 fallback
  `resolveStudy` 推算），`fmtDuration` 格式化；每週全部 181 項 = **17,940 分鐘（299 小時）**。
- 第 1 次交付 `proofKey = weekly:YYYY-MM-DD:item-id`；第 2 次起加後綴
  `#2`、`#3`…（例如 `weekly:2026-12-21:eng-essay#2`、`weekly:2026-12-21:dse-2026-zh-p1#2`），
  每次獨立存 `proofs`（各自嘅數字、XP、復盤、截圖），**每次都計 XP 同 Study Room 時數**。
- 總次數存 `store.repeats['weekly:YYYY-MM-DD:item-id'] = N`；舊紀錄冇 `repeats` 會由
  `proofs` 後備推算出嚟。`collectWeeklyItemStats(items)` 綜合所有 `weekly:*` key
  （陣列 + `repeats` + `proofs`）算出每項 `ever / total / week / xp / periods / firstPeriod /
  lastPeriod`；項目有 `legacy` 舊綜合卷 id（例如 `dse-2025-hist-comp`）時，
  舊紀錄會同時計入對應嘅兩份新卷（P1／P2）。
- 週期完成紀錄 `weekly:YYYY-MM-DD` 仍然係**不重複 id 陣列**；每週連續週數、
  「本週已交付」只計該項嘅本週交付次數；`main` 嘅 `weeklyPeriods`（英文作文）逐次計，
  `dseMilestones` 就只計首次完成。

#### 跨裝置雲端同步（v6）

- 任務進度（`ciallo:tasks:v2` 成個 store：XP、proofs、bounty、side、每週／DSE 進度等）
  會經 StudySync 登入帳戶同步去 Worker `/store?key=study/tasks.json`（R2），
  包裝格式 `{ v: 1, updatedAt, store: <task store> }`。
- 未登入：只寫本機，任務欄頂部顯示「☁ 本機儲存（登入可同步）」；登入後自動同步，
  狀態膠囊顯示「☁ 同步中…／☁ 已同步 HH:mm／☁ 同步失敗（本機已存）」。
- **寫入流程**：每次本機寫入（交付／接取／切模式／重抽）→ 350ms 後先 GET 雲端 →
  合併 → 寫返本機 → PUT 合併結果。頁面載入、`focus`、`visibilitychange`、
  登入／登出事件、`online`、以及頁面可見時每 30 秒都會 pull + merge；
  有遠端改動即時重畫任務欄（`renderDailyTasks()` 每次清空再畫）。
- **合併規則（唔會互相蓋走）**：
  - `side`（舊版永久歷史）、`side:YYYY-MM-DD`（v17 每日支線）、`main`、`daily:*`、`weekly:*`、
    `monthly:*`：id 陣列 union；支線每日 proofs 逐條 union（金幣由 proofs 累加，唔會漏）。
  - `repeats`：逐個 key 取最大次數。
  - `proofs`：按 proofKey union（同一 key 揀較新 `at`，同時間揀較高 XP）。
  - `bounty:YYYY-MM-DD`（v10 slots 模型）：`done` 永久 union；`slots[]` **逐格 LWW**——
    每格比 `at`（大者勝），同 `at` 時 `editable` 優先，再以 id／origin 決定（冇隨機，
    commutative／idempotent）；同一 id 萬一並發出現在兩個槽位，保留較新嗰格、另一格清空。
    所以兩部裝置同時改唔同槽位會兩邊都保留；改同一槽位就較新操作勝出，唔會互相蓋走或復活。
    `accepted`／`manual` 由合併後 slots 重新生成；`mode` 跟紀錄 `at`（同時刻不同模式取 manual）。
    讀取時再由 `done`／`repeats`／`proofs` 校正每格 locked／editable（舊雲端 locked 唔會令
    已解鎖槽位重新鎖定；舊格式冇 slots 會由 accepted／manual 自動遷移）。
  - `xp`：取本機、雲端、全部 `proofs[].xp` 總和三者最大（兩部裝置離線各自交付都唔會少）。
- Worker `/store` 白名單加 `study/tasks.json`，此 key 允許 payload 最多 5,000,000 字元
  （其他 key 仍 1,000,000）；`/store` 只接受登入 token（Agent token 唔可以讀寫）。
- Study Room 打卡紀錄本身已用 `/data` 同步；切返分頁／focus 時 `study-room.js`
  會自動重新拉 `/data` 同重畫打卡紀錄，所以另一部裝置交付嘅任務時數都會即時見到。
- 新增 `sync-client.js` 登入／登出時派 `ciallo:studysync-changed` 事件，任務同步即時跟住切換。
- **實測（Electron + CDP，兩個獨立 profile A／B + mock Worker，v8）**：
  - A 交付支線（XP 12）→ 雲端 `study/tasks.json` 版本包裝同 proof 正確；B 未同步直接交付
    每週作文（XP 60）→ 推送時 GET 合併，保住 A 支線＋B 每週，XP 合計 72、2 個 proof；
    A `focus` 後即時同步顯示（支線 1/6、每週 1/181、XP 72）；A 清除本機重載由雲端還原；
    未登入顯示「本機儲存（登入可同步）」。Study Room 打卡紀錄亦經 `/data` 跨裝置更新。
  - 自選必做：手動長按接取後 `manual` 記低；切返隨機補滿 3 格且自選任務保留、標示
    「自選・必做」；重抽保留自選；切返自選放走隨機未交付但保留自選；雲端合併唔會將
    已放走嘅隨機項目復活。
  - 凌晨 5 點換日：用假時鐘（HK 2026-12-28 週一）測 04:30 → `bounty:2026-12-27`／
    `weekly:2026-12-21`；05:05 → `bounty:2026-12-28`／`weekly:2026-12-28`，
    進度讀返對應日／週；全程 0 runtime 錯誤、手機 390 無溢出。
  - **v9 重複完成跨裝置**：A 接「跟讀英語 10 分鐘」交付 2 次（bounty repeats=2、proof #1/#2、XP 30）
    ＋休息 1 次（side repeats=1、XP 45、金幣 5）→ 雲端 → B focus 拉取見到「已交付 2 / 3」同
    支線「已交付 ×1」→ B 做跟讀第 3 次（即鎖定 `🔒 已完成 3 / 3`）＋休息第 2 次 → 雲端
    bounty repeats=3／side repeats=2、proof #3／#2、XP 75 → A focus 即時同步見到鎖定、金幣 10、
    兩部裝置各有 3 筆任務打卡紀錄；0 runtime 錯誤。
  - **v9 其他實測（單機）**：3 格 × 3 次共 9 次交付 → `9 / 9`、done box、連續紀錄 1 天、
    9 個 proofKey、9 筆 Study Room 時數；自選模式懸賞池 32 項（例行 4／歷史 11／中文 17），
    長按接取 3 個新懸賞、切返隨機保留自選、每項做得 3 次；支線休息 4 次／跑步 1 次／飲水 2 次 →
    金幣 40、proof `#4`／`#2`、可無限再交付；注入舊下架支線 id 後重載金幣由 40 → 130
    （保留舊賺 90）；手機 390px 無橫向溢出。
  - **v10 槽位解鎖實測（Electron + CDP，真頁面）**：
    - 初始 3 格全部 `locked`（🔒 鎖定、0 / 3、只有「交付」、冇「更換」）；交付第 1 次即
      `editable`（🔓 可修改、1 / 3、有「再交付」＋「更換」），其餘格仍 locked；第 2／3 次
      重複完成仍 editable，3 / 3 時顯示「🔓 可修改 · 已完成 3 / 3」＋「✅ 已完成 3 / 3」
      同「更換」，proof `#2`／`#3`、repeats=3、done 只有一個 id；重載保留。
    - 更換視窗：排除已佔用／今日做滿（32 池 → 29 候選；例行 2／歷史 11／中文 16），
      換入新任務即 `locked`、冇更換掣，舊任務 done／repeats=3／proof 完整保留、XP 不變；
      換入今日已做 1 次嘅任務即刻 `editable`（可繼續再交付或再更換）；繼續原任務做到 3 / 3 正常。
    - 隨機模式更換視窗有「🎲 隨機抽一個」；重抽未交付保留已完成槽位（id／at／done 不變）。
    - 舊格式（冇 `slots`、只有 `accepted`）自動遷移：`done` 入面嘅項目自動解鎖 editable，
      再交付由第 2 次開始。
    - **跨裝置並發（A/B 兩個 profile + mock Worker）**：A 解鎖同步 B；A 舊更換視窗開住時
      B 換入新任務 → A 同步後再撳候選被拒（槽位鎖定不可修改、視窗提示、store 唔污染）；
      B 離線重複完成 S1 第 2 次 vs A 並發更換 S1→X1 → 合併逐格 LWW 取 X1、done／repeats=2／
      proof `#2`／XP 全部保留、兩邊收斂一致，重複拉取 4 次 store／cloud 不變且唔再 PUT；
      兩部並發改唔同槽位兩個改動都保留；同一槽位並發更換較新 `at` 勝出；舊雲端 locked
      紀錄唔會將已解鎖槽位重新鎖定；全程 0 runtime 錯誤、手機 390px 無橫向溢出。

#### 終極任務自動進度

「終極任務（里程碑）」每項用 `auto` 設定來源，畫面上冇「交付」掣，卡片進度列同詳情視窗都係
即時由已完成紀錄計出嚟：

| `auto.kind` | 計法 | 目前設定 |
| :-- | :-- | :-- |
| `dailyCat` | 對應 `bounty.cats[].id` 嘅懸賞，逐個不重複項目計（跨日累積）；可用 `auto.exclude: [id…]` 排除同分類但唔計入嘅項目（例：文言文查字詞） | 中文 16 篇（`chinese`，`exclude: ['zh-classical-5']`）、歷史 11 本（`history`） |
| `weeklyPeriods` | 對應每週 group 嘅指定項目；逐次交付計（同一週重複交付會逐篇累加） | 英文 10 篇作文（`weekly` / `eng-essay`） |
| `dseMilestones` | 對應每週目錄入面指定科目嘅全部 DSE 試卷（`calcDseMilestones`），**首次交付**就計 1；唔限年份順序 | 五科 2012–2026 共 180 份（`weekly`） |
| `dailyDays` | 指定懸賞項目每完成一日計 1（舊版用；現已冇項目使用，保留程式相容） | — |

- **DSE 里程碑分階段設計（唔限年份順序）**：終極任務入面「DSE：完成五科
  （中文／英文／數學／歷史／旅遊與款待）2012–2026 歷屆試題」用
  `auto = { kind: 'dseMilestones', group: 'weekly', target: 180, unit: '份', stages: [
  { pct: 25, label: '階段一' }, { pct: 50, label: '階段二' }, { pct: 75, label: '階段三' },
  { pct: 100, label: '階段四', badge: '全制霸' } ] }`。**每科獨立追蹤**，
  完成門檻 `need = ceil(該科總份數 × pct / 100)`：
  中文／數學／歷史／旅款各 30 份 → 8／15／23／30 份；英文 60 份 → 15／30／45／60 份。
  進度條按該科已首次交付份數即時更新，每科下面顯示四個階段 chip
  （已達成「✓ 階段一 25%」、下一階段「仲差 N 份」、之後「需 N 份」、100% 顯示「全制霸」）。
- 里程碑面板顯示總進度（`N / 180 份 · P%`）、五科分科卡（份數、進度條同 25/50/75/100% 刻度、
  已用／總時數、階段 chips、完成時數），撳「睇 N 份試卷詳情 ▸」會開科目詳細視窗
  （`openMilestoneDetail`）：列出該科全部試卷（已交付顯示所需時間、首次日期、做咗幾題、
  +XP、備注）。
- `auto.target` 係目標數量、`auto.unit` 係單位（篇／本／份）；終極任務總目標
  `16 + 11 + 10 + 180 = 217`。
- 每週任務一交付，里程碑同終極任務進度即時重畫（唔使刷新）。
- 舊版本手動交付嘅 `main` id 陣列已唔再使用（保留喺 localStorage 唔影響）。

#### 改任務 / 加新週期

主要改 `data-study.js` 的 `dailyTasks`：

| 位置 | 內容 |
| :-- | :-- |
| `bounty.pool[]` | 懸賞池：`{ id, cat, text, metric?, subject?, studyMin?, estMin?, maxCompletions?, weight? }`；`cat` 對應 `bounty.cats[].id`（`routine` / `history` / `chinese`）；`weight` 選填（預設 1，隨機模式用） |
| `bounty.acceptCount` | 每日槽位數（預設 3，亦係隨機模式每日抽幾個） |
| `bounty.maxCompletions` | 每項懸賞每日最多完成幾多次（預設 **3**；個別 item 可用 `maxCompletions` override） |
| `bounty.weighting` | 加權隨機參數：`{ yesterdayFactor, decay, recentDays, recentPenalty, neverBonus, sameBatchPenalty, minWeight }`（見上） |
| `bounty.cats[].weight` | 分類基準權重（例行 1.8 / 歷史 1.15 / 中文 1） |
| `bounty.cats[].metric` / `item.metric` | 該類／該項交付證明的指標：`{ q, unit, base, per }`（item 優先） |
| `bounty.cats[].studyMin` / `item.studyMin` | 完成後計入溫習時數嘅分鐘數（item > cat；0 = 唔計） |
| `item.estMin` | 預計所需分鐘（結算視窗顯示；每週目錄總時數按佢加總；`estMinutesOf` 優先讀 `estMin`，冇就 fallback `resolveStudy`） |
| `bounty.cats[].subject` / `item.subject` | 打卡紀錄嘅科目（對應 `studyRoom.subjects`） |
| `main.items[]` | 終極任務：`{ id, text, note?, auto: { kind, target, unit, ... } }`（見上表；`auto.cat` / `auto.exclude` / `auto.group`+`auto.item` / `auto.items[]` / `auto.stages[]`） |
| `side.items[]` | 支線委託：`{ id, text, reward, estMin?, metric?, subject?, studyMin?, note? }`（`reward` 係金幣；`metric.quick` 可選，提供快速填入數字）；`side.repeatable: true` 令每項可無限重複完成；`side.noPhoto: true` 令支線免交相、備註可選（v16）；`side.legacyRewards` 係舊下架 id → 金幣對照表（保留舊金幣） |
| `groups[]` | 其他週期任務（每週／每月等），欄位同舊版；可用 `subject` / `studyMin` / `estMin` 統一設定該組；`repeatable: true` 令該組每項可重複交付；`layout: 'catalog'` 用每週目錄版面（分組、展開細節、總時數、已交付沉底綠框） |

- 每個 `id` 只要獨特、定了就不要改（改了舊記錄會失效）；文字隨便改。
- `metric`：`q` 係問題文字、`unit` 係單位、`base` 係基礎 XP、`per` 係每 1 單位加幾多 XP。
  可選 `quick: [250, 500]` 提供快速填入晶片（顯示為「250 mL」等；`per` 太細時提示會自動換算，
  例如 `per: 0.02` → 「每 50 mL × 1 XP」）。
  冇寫就 fallback 去 `cat.metric` / group `metric`，最後預設 `{ q:'今日實際做咗幾多？', unit:'次', base:10, per:1 }`。
- 支線想加新委託：喺 `side.items` 加 `{ id, text, reward }` 就得（可加 `metric` / `quick` / `subject` / `studyMin` / `estMin` / `note`）；`side.repeatable: true` 時自動可以無限再交付（想某項唔准重複就用 `item.repeatable: false` override）。支線預設唔使交相（`side.noPhoto: true`）；想恢復上傳截圖就刪走 `noPhoto`（同時備註會變回必填或截圖二選一）。
- 想改每日懸賞每項可做幾多次：改 `bounty.maxCompletions`（預設 3）；想個別項目唔同就喺 item 加 `maxCompletions`。
  槽位解鎖規則（v10）唔使額外設定：未完成 locked、完成過至少 1 次自動 editable；如要改槽位數改 `bounty.acceptCount`（資料遷移會自動補／截 slots）。
- `studyMin` / `subject` 可直接寫喺 item，或寫喺上層 cat / group 做預設；都冇寫就唔計時數（subject 預設「其他」）。
- 如果想加「一次性」任務，用 `cycle: 'once'` — key 固定不變，永遠不重置。
- 每週 `repeatable: true` 時，交付掣會變「再交付」；想某一項唔准重複就要拆去另一個
  group 或者改程式（現時整個 weekly group 一齊開）。
- DSE 目錄由 `data-study.js` 頂部 `DSE_WEEKLY_SPEC` 生成，唔使逐項手寫：
  - `years: [2026, 2025, …, 2012]`（15 年，由近至遠）；
  - `subjects[]`：`{ id, name, short, subject, papers: [{ id, label, name, minutes }] }`，
    目前五科：`zh` 中文（`p1` 卷一 閱讀 90、`p2` 卷二 寫作 135）、
    `eng` 英文（`p1` Paper 1 Reading 90、`p2` Paper 2 Writing 120、
    `p3` Paper 3 Listening & Integrated Skills 120、`p4` Paper 4 Speaking 20）、
    `math` 數學（`p1` 卷一 傳統題 135、`p2` 卷二 多項選擇題 75）、
    `hist` 歷史（`p1` 卷一 歷史資料題 120、`p2` 卷二 論述題 90）、
    `ths` 旅遊與款待（`p1` 卷一 資料回應題 90、`p2` 卷二 論述題 105）；
  - `legacy`：舊綜合卷 id → 對應新卷 id 陣列（例：`'dse-2025-hist-comp': ['dse-2025-hist-p1', 'dse-2025-hist-p2']`），
    令 v4 之前交付過嘅綜合卷紀錄自動計入兩份新卷；
  - `buildDseWeeklyItems()` 生成每項：`id: 'dse-<年份>-<科目>-<卷別>'`（例 `dse-2026-zh-p1`）、
    `text: 'DSE 2026 中國語文 卷一（閱讀）'`、`metric: { q:'呢份試卷做咗幾多題？', unit:'題', base:20, per:1 }`、
    `subject / subjectId / subjectName / subjectShort / year / paperId / paperLabel / paperName / estMin / studyMin`，
    有 `legacy` 就加 `legacy: [舊綜合卷 id]`。
- 改年份／科目／卷別或時間：改 `DSE_WEEKLY_SPEC` 就得，每週 group 用
  `items: [ 英文作文, ...buildDseWeeklyItems() ]` 自動跟隨；里程碑門檻按總份數百分比
  （`ceil`）自動計算，唔使改 `main-dse-papers`（除非改目標總數 `target`）。
- 里程碑想加新階段：喺 `main.items[].auto.stages` 加 `{ pct, label, badge? }`（`pct` 0–100）。

#### 資料與重置

- 全部存在瀏覽器 `localStorage` 的 `ciallo:tasks:v2`（登入後同步去雲端
  `/store?key=study/tasks.json`，見上「跨裝置雲端同步」）：
  - 每日懸賞：`bounty:YYYY-MM-DD` →
    `{ slots: [{ id: string|null, state: 'locked'|'editable', origin: 'random'|'manual'|'', at }],
       accepted: [id], manual: [id], done: [id], mode: 'random' | 'manual', at }`
    （香港任務日，凌晨 05:00 換日；`slots` 固定 3 格＝`bounty.acceptCount`，權威來源；
    `accepted`／`manual` 係由 slots 即時生成嘅鏡像；`state` 未完成 locked、完成過至少 1 次
    editable，讀取時用 `done`／`repeats`／`proofs` 即時校正；每格 `at` 係該格最後操作時間，
    雲端合併逐格 LWW；紀錄 `at` 係最後操作時間，用於 mode 同舊格式遷移。
    `done` 永久 union（更換槽位都保留，供連續紀錄／里程碑用），每項最多 3 次交付次數存
    `repeats['bounty:YYYY-MM-DD:item-id']`。舊格式（冇 `slots`、只有 `accepted`／`manual`）
    載入時自動遷移；`manual` 缺席時跟舊規則推斷。）
  - 模式偏好：另有 `ciallo:tasks:bounty-mode`（`random` / `manual`），舊紀錄冇 `mode` 會跟偏好推斷
  - 支線（v17 每日）：今日已完成 ids 存 `side:YYYY-MM-DD` 陣列（香港 05:00 換日）；
    重複交付次數存 `repeats['side:YYYY-MM-DD:item-id']`；proofKey = `side:YYYY-MM-DD:<id>`（`#2`…）。
    金幣由「舊永久 `side` 紀錄次數 × `reward`」＋「每條每日 side proof × `reward`」＋
    `legacyRewards` 舊 id 即時計算 → 進度每日清零、金幣永久累積。
    舊版永久 key（`side` 陣列、`repeats['side:<id>']`、`proofs['side:<id>']`）保留做歷史／舊金幣，
    唔會被改寫（亦保留舊下架 id，例如 `side-notes`）；v17 之後唔會再寫舊 key。
    終極任務進度由 `bounty:*` / `weekly:*` 嘅 done 紀錄即時推算，唔另存
  - 其他週期：`weekly:YYYY-MM-DD`（該週週一，不重複 id 陣列）／`daily:YYYY-MM-DD`／`monthly:YYYY-MM`
  - 重複交付次數：`repeats['<period>:<id>'] = N`（該週期總交付次數）；週期 key 包括
    `weekly:YYYY-MM-DD`、每日 `bounty:YYYY-MM-DD`、每日支線 `side:YYYY-MM-DD`（舊版永久 `side`）。
    第 1 次 proofKey 係 `<period>:<id>`，第 2 次起係 `#2`、`#3`…；舊資料冇 `repeats` 會由 `proofs` 後備推算。
    每週目錄各項嘅累計交付／XP／首次日期／各週次數由所有 `weekly:*` key 即時推算
    （`collectWeeklyItemStats`）；DSE 里程碑由 `calcDseMilestones` 按科目首次交付份數推算
  - `xp`：總經驗值（終極任務唔會再加 XP）；`proofs`：以 `proofKey`（例如
    `bounty:2026-12-22:routine-shadow-10`、`bounty:2026-12-22:routine-shadow-10#2`
    （每日第 2 次）、`side:2026-12-25:side-break`、`side:2026-12-25:side-break#2`
    （v17 每日支線再交付；舊版永久 key 係 `side:side-break`，照樣讀得返）、
    `weekly:2026-12-21:eng-essay#2`、`weekly:2026-12-21:dse-2026-zh-p1#2`）存
    `{ n, unit, xp, note, shot, at }`；`shot` 係壓縮後嘅 JPEG dataURL。
    Study Room 每日詳情解析 `side:YYYY-MM-DD:<id>` 同舊版 `side:<id>` 兩種 key（按 `proof.at` 歸日）。
  - 任務交付成功亦會喺 `ciallo:studyRoom:v1` 加一筆
    `{ ts, subject, ms, label, source: 'task' }`（`ms = studyMin × 60000`）。
- 寫入失敗（例如 localStorage 爆滿）而又有截圖時，會自動退回唔存截圖再試；仲失敗先報錯。
- 所有任務日期用**香港時間凌晨 05:00 換日**計算（`TASK_RESET_HOUR = 5`：先減 5 小時再取
  香港日期；每日懸賞、`daily`／`weekly`／`monthly` 週期 key、連續紀錄全部一致）。
  04:59 仍屬前一日／上一週，05:00 先換新。清空瀏覽器資料會重置本機（雲端保留，登入後拉返）。
- 每日懸賞連續紀錄：今日未完成唔打斷之前連續紀錄，由昨日往前數每日 done 入面至少要有
  `bounty.acceptCount`（3）個唔同已完成任務（唔要求做滿 3 次；更換槽位後 done 仍保留，
  唔會打斷紀錄；全清 done box 就要求現有 3 格各做滿 3 次）。
- 舊版（有 checkbox 嘅版本）已完成 id 會照顯示為已交付，但冇 proof／XP 紀錄。
- ⚠️ 卡片嘅部份內容係喺未插進文件前建好，用該卡片自己 `querySelector`，
  唔用 `document.getElementById()`。結算視窗係 `document.body` 下面嘅 fixed overlay。

> 這塊原本放 `study.html`，因為那頁愈來愈迫，已搬到 `study-room.html`。
> 程式在 `study-core.js`（頁首／頁尾）＋`study-tasks.js`（任務欄，`PAGE === 'room'` 分支），
> `study-room.html` 兩個都載入，沒有分叉。

### 時間表（`timetable.html`，影相改日程）

溫習專區右上角「**📅 時間表 ↗**」或 Study Room 標題列「時間表 ↗」入去，係一個**登入後先見到**嘅暖紙 app
（未登入只顯示登入閘；沿用 Study Room 同步嘅登入狀態，正式網域讀寫 Worker `/store?key=study/timetable.json`，R2 白名單 key，上限 2,000,000 字元）。

- 檔案：`timetable.html`、`timetable-paper.css`、`timetable-data.js`（預設課表＋校曆）、`timetable.js`、`sync-client.js`。
- 本機示範：喺 localhost 會自動用示範帳戶登入，資料存 `localStorage['ciallo:timetable:demo:v1']`，唔會打真 API。
- **概覽**：今日假期／Day、下個上課日首節、今日已上完／空檔、考試倒數、今日／明日日程、近期校曆。
- **課表**：一週 7 日 × 8 節（課前集會、小息 ×2、午膳）；Day 1–6 循環按上課日計，假期／考試暫停，學期前唔計；
  可左右滑動。只顯示**科目＋房間**，**唔顯示老師名**（資料同表單都冇老師欄）。
- **手動編輯**：「＋ 新增」可加單次日程、Day 循環課堂、調課／取消；點課堂卡片可睇詳情／編輯／刪除；
  調課只影響指定一日，唔會改原本 Day 循環課堂。
- **影相改日程**：撳「📷 影相改日程」揀相／拖放，前端壓縮 JPEG（最長邊 ≤1600px、≤2MB）→
  `POST /proofs/upload`（`X-Proof-Source: timetable`，可選 `X-Proof-Note` 打字說明 ≤200 字）→
  相片入 `temp-proofs/` 等 AI 辨識（同自訂任務共用佇列；`custom-task`／Study Room 會過濾走 `timetable` 來源）。
- **AI 建議**：掃描 Agent 用 `POST /proofs/recognize` 時多傳 `proposal`（只限 `source=timetable`，≤120KB；
  `custom` 或過大嘅會被丟棄）。`proposal` 係 `{ summary?, warnings?, confidence?, actions: [...] }`，`actions` 支援：
  - `add_event`：`{ type, title, start, end, kind: event|holiday|exam, time?, note? }`
  - `delete_event`：`{ type, id? 或 title + date }`
  - `override_day`：`{ type, date, start, end, action: replace|cancel|add, title?, room?, note? }`
  - `replace_courses`：`{ type, courses: [{ day, start, end, entries: [{ subject, room }], note? }] }`

  頁面開頁／每 20 秒 `GET /records` 搵 `source === 'timetable' && proposal` 而未套用嘅建議，彈「有新建議」橫幅 →
  確認視窗可逐項剔選、改日期／節次／標題／房間／類型；**確認先寫入**，寫入後 `appliedProposals` 記低 id 唔再彈。
  唔啱可以取消，唔會改時間表。
- **預設資料**（`timetable-data.js`）：個人 Day 1–6 課表（數學／公民／中文／英文／旅款／歷史／SBL 英文／SBL 中文／
  SBL 數學／體育／LFED，只留科目＋房間）；eClass 校曆 2027-01 至 2027-03 假期／考試（anchor 2027-01-04 Day 1）。
- **中六模擬考試日程（2027-01-02 加入）**：由用戶提供嘅 eClass 模擬考試時間表截圖整理，只加入佢自己會考嘅科
  （核心四科＋選修 旅遊與款待、世界歷史）共 7 日，`kind: 'exam'`（會顯示喺考試倒數／日程／近期校曆）：
  1/20 英文（閱讀理解＋寫作）、1/21 中文（閱讀理解＋寫作）、1/22 數學（卷一＋卷二）、
  1/27 英文（聆聽＋口試，301室）、1/28 公民與社會發展（502–505室）、
  1/29 旅遊與款待（卷一＋卷二，504室）、2/1 世界歷史（卷一＋卷二，404室）。
  用一次性 migration `mock-exam-2027`（`window.TIMETABLE_SEED_MIGRATIONS`）：舊有雲端／本機 state 冇呢個 flag
  會自動補入 7 個事件並即刻存返（`normalize()`＋`loadState()`／`demoState()`），已存在／用戶之後刪除都唔會重複加。
  `近期校曆` 上限由 6 項加到 14 項（多過先顯示「仲有 N 項未顯示」）。
- 字體已放大（課表卡片 16px、房間 13px、日期 22px、時間 24px）；課表 grid 最小闊 1040px，手機左右滑動。
- 舊時間表圖片 `images/timetable.webp`（1179 × 1761，128 KB；v15 由 254 KB JPEG 轉 WebP）仍保留，
  課表底部「舊時間表原圖」可開。原始檔（`user provide image/WhatsApp Image 2026-10-19 at 4.49.23 PM.jpeg`）已於 2027-01-01 清理。

### 三個頁面

| 頁面 | 功能 |
| :-- | :-- |
| **`study.html`** | 中轉頁。列出目前有哪些專區，點進去各自的頁面 |
| **`chinese.html`** | 中文專區 |
| **`history.html`** | 歷史專區 |

三頁**共用同一份程式 `study-core.js`**，資料在 `data-study.js`，差別只在 `<body>` 上的兩個屬性：

```html
<!-- 中轉頁 -->
<body data-study-page="hub">

<!-- 專區頁 -->
<body data-study-page="subject" data-subject="history">
```

`data-subject` 就是 `data-study.js` 裡的區塊名稱（`chinese` / `history`）。

### 目前有什麼

| 專區 | 份數 | 大小 |
| :-- | --: | --: |
| 中文專區 | 1 | 1.1 MB |
| 歷史專區 | 12 | 109.1 MB |

歷史專區的分組：

| 分組 | 本數 | 內容 |
| :-- | --: | :-- |
| 中四級 | 5 | 第一次世界大戰、第二次世界大戰、冷戰、歐洲經濟統合、社會及文化國際協作 |
| 中五級 | 6 | 中國（早期現代化、毛澤東時代）、日本（1900-1945、1945 後）、香港（國際城市、政治及行政轉變）|
| **其他** | 1 | **歷史科框架温習紙** |

### 怎麼看

點書名 → 頁面下方展開閱讀器（內嵌 `<iframe>`）+ 三個按鈕：

- **在新分頁開啟 ↗** —— 交給瀏覽器／手機內建的 PDF 閱讀器
- **下載 PDF**
- **收起閱讀器**（或按 Esc）

> **手機上如果內嵌的內容一片空白或只有第一頁**，那是手機瀏覽器的限制
> —— 按「在新分頁開啟」用手機內建的閱讀器看就正常了。閱讀器上面有寫這句提示。

### 要加一科（例如英文）

1. 在 `data-study.js` 的 `study.subjects` 陣列補一項（`key` / `name` / `icon` / `page`）
2. 在 `data-study.js` 新增一個**同名的區塊**（照 `chinese` 的格式，裡面放 `books`）
3. 複製 `chinese.html`，把 `data-subject` 改成新的 key，檔名改成新的一頁
4. 把 PDF 放進新的資料夾（**檔名用英文數字**）

### 要加書或改書名

1. 把 PDF 放進對應的資料夾（`history/` 或 `chinese/`，**檔名用英文數字**）
2. 在 `data-study.js` 對應區塊的 `books` 陣列補一筆：

```js
{ level: '其他', title: '顯示的書名', note: '', size: '1.5 MB', file: 'history/xxx.pdf' }
```

`level` 相同的會自動分成同一組 —— 用**新的 level 值就會多出一個分組**
（「其他」就是這樣來的）。`size` 只是顯示用的，換了 PDF 記得順手改。

### 為什麼檔名改成 ASCII

原始檔名（在 `E:\history`、`E:\chinese`）有中文、空格、括號，在網址裡都要編碼，
容易出問題。所以複製進來時改成 `s4-ww1.pdf` 這種名字，
**中文標題保留在 `data-study.js` 裡顯示**。原始檔完全沒動。

### 上傳大小

Cloudflare 對靜態資產的限制是**單檔 25 MiB**、**檔案數 20,000**（免費）。
目前最大的一個是 18.45 MiB，全部合格。整站現在約 184.6 MB。


## 貪饕侵蝕（Voracity Erosion）氛圍特效（已移除）

2026-12-31：呢個特效喺 v30 暖紙版面改版後已經冇任何頁面載入，整套刪除——
`erosion.js`、`erosion-boot.js`、`data.js` 嘅 `erosion` 設定、`style.css` 嘅 `.erosion*` 樣式
同所有頁面嘅註解引用都清走咗（`localStorage` 嘅舊 key `ciallo:erosion:v1` 唔影響運作）。

## DSE 試卷庫（子頁面 `dse.html`）

**`dse.html`** —— 從溫習專區的「**卷 DSE 試卷庫**」卡片進來。

目前有 **132 份 PDF**，分 11 組：

| 組別 | 份數 | 範圍 |
| :-- | --: | :-- |
| English · Marking Scheme | 16 | 2012–2025 + PP + SP |
| English · Reading Passage | 20 | 2012–2018、2020–2023、2025 + **2019 / 2024 各拆成 A、B1、B2** + Practice + Sample |
| Math · P1 | 14 | 2012–2025 |
| Math · P2 | 14 | 2012–2025 |
| History · P1 | 12 | 2012–2023 |
| History · P2 | 12 | 2012–2023 |
| History · 綜合卷 | 2 | 2024、2025（整份，不分卷） |
| THS · 卷一 | 14 | 2012–2024 + 2026 |
| THS · 卷二 | 14 | 2012–2024 + 2026 |
| THS · 綜合卷 | 1 | 2025（C 卷） |
| THS · 參考答案 | 13 | 2012–2024 |

> THS 的參考答案是**每年一個檔**（`{年}參考答案.pdf`），不分卷一／卷二，
> 所以獨立一組「THS · 參考答案」，排在「THS · 綜合卷」之後。
> 2025、2026 目前沒有參考答案。

> 2026 的 `P1`／`P2` 檔名雖然跟其他年份不同，但內容就是卷一／卷二，
> 所以**併進「THS · 卷一」「THS · 卷二」兩組**，沒有另外開格子
> （如果單開一組，陣列順序會讓編號變成 91–103、118 這種不連續的號碼）。

### ⚠️ 每一條網址都是實測過的

清單不是照規則「推」出來的，是**逐條對 R2 發 HTTP HEAD 請求驗證**過的
（119 / 119 都回 200）。因為有幾個檔名不符合規則：

| 位置 | 例外 |
| :-- | :-- |
| `reading ans/MS/2024` | 叫 **`2024 MS+CP.pdf`**（不是 `2024 MS.pdf`） |
| `reading passage/Paper 1/2013` | 叫 **`2013 Reading Passage.pdf`** |
| `reading passage/Paper 1/2019`、`2024` | 各拆成 **`{年} A.pdf`、`{年} B1.pdf`、`{年} B2.pdf`** |
| `reading passage/Paper 1/2025` | 叫 **`2025 P1.pdf`**（其他年份是 `{年}.pdf`） |
| `4. 歷史/2024`、`2025` | 叫 **`2024.pdf`、`2025.pdf`**（整份，不分 P1/P2） |
| `5. 旅遊與款待/2022` | **`2022 卷一.pdf`** 有空格；其他年份 `2022卷一.pdf` 沒有 |

### PDF 放在 Cloudflare R2，不在這個 repo 裡

四個科目各一個 bucket：

| 科目 | Bucket |
| :-- | :-- |
| English | `https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev` |
| Math | `https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev` |
| History | `https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev` |
| THS | `https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev` |

**bucket 根目錄就是那些資料夾**，路徑前面**不要**再加 `eng/`、`math/`、`history/`、`ths/`
—— 加了會 404（實測過）。

### 左側科目欄 + 搜尋（避免一頁塞 132 份）

一頁攤開 132 份會很擠，所以分成四科：

```
┌──────────┬────────────────────────────────────┐
│ 英 English│ [搜尋年份、科目或卷別…] [年份▾] [清除] │
│   36 份   │ English · Marking Scheme     16 份  │
│ 數 Math   │ ...                                │
│   28 份   │ English · Reading Passage     20 份  │
│ 史 History│ ...                                │
│   26 份   │                                    │
│ 旅 THS    │                                    │
│   42 份   │                                    │
└──────────┴────────────────────────────────────┘
```

- **桌機**：左側科目欄（`position: sticky`），點一科只顯示那一科
- **手機**（`≤ 820px`）：左側欄變成上方**可橫向滑動的分頁**，不用滑很久
- 分成 4 科，**沒有「全部」分頁**（一次只看一科，資訊量最舒服）

#### 搜尋與年份篩選

- 輸入關鍵字會比對 **level + title + note**（不分大小寫），
  所以 `2024`、`History`、`參考答案`、`卷一` 都搜得到
- **搜尋時跨科目**，不受目前分頁限制 —— 因為你舉的例子「History」本身就是科目名
- 搜尋時側欄不會有任何分頁被選中，上方會出現提示與份數
- 年份下拉只列出書單裡真的有的年份；搜尋和年份可以同時用（AND）

#### 實作位置

- 科目分組寫在 `data-study.js` 的 **`dse.subjects`**：

```js
{ key: 'ths', name: 'THS', icon: '旅',
  groups: ['THS · 卷一', 'THS · 卷二', 'THS · 綜合卷', 'THS · 參考答案'] }
```

  `groups` 裡的每個字串要**一字不差**對到 `books` 的 `level`，
  加新科目就補一筆，`books` 用新的 `level` 值。

- 畫面由 `study-core.js` 的 `renderDse()` 產生；`renderList()` 改成可以外部傳入清單
  （`renderList(list)`），這樣切科目／搜尋只要重算陣列再重畫。

### 多欄排列

份數超過 24 時，`study-core.js` 會給書單加上 `books--dense` class，
`style.css` 那段會改成 `repeat(auto-fill, minmax(300px, 1fr))` 多欄排列。
不然一份一張往下排，頁面會長到一萬多 px。

### ⚠️ R2 公開網址不支援目錄列表

開 `https://pub-xxx.r2.dev/` 會回 **404**，不會列出檔案。實測四個 bucket 都一樣
（連 `?list-type=2` 也是 404）。

所以**試卷清單只能手寫在 `data-study.js`**，沒有辦法自動抓。加新試卷就在
`dse.books` 加一行：

```js
{ level: 'English', title: 'Paper 1 Reading', note: '2024', size: '', file: 'https://pub-3baf.../2024-p1.pdf' }
```

`level` 相同的會自動分成同一組（用科名當組名）。

### 跨網域的下載按鈕

`study-core.js` 會判斷 `file` 是不是 `http(s)` 開頭：

- **是**（R2 的 PDF）→ 按鈕改成「**開啟 PDF ↗**」並開新分頁。
  因為瀏覽器會忽略跨網域的 `download` 屬性，寫「下載」但做不到會誤導。
- **否**（repo 裡的 PDF，如中文／歷史專區）→ 維持「下載 PDF」。

想讓 R2 的檔案真的能強制下載，要在上傳時設 `Content-Disposition: attachment`，
那是 R2 那邊的設定，不是這裡的程式。


## 冷戰時期・歷史音樂（獨立分頁）

**`history/music/`** —— 從**歷史專區** hero 的「**🎵 歷史音樂 →**」按鈕進來。

頁首用同其他專區一致的暖紙 masthead（左邊「**← 回到溫習**」＋右邊「**歷史專區 ↗**」＋手機選單），
下面接 `zhead` hero：issue 細線「Zone 03 — Cold War Folk Music／Subject · 歷史專區番外／7 個國家 · 33 首」、
標題、描述、按鈕（「打開地圖」錨點 `#sec-map`、「← 回到歷史專區」），再接 `01` 互動地圖區與 `footer__inner` 頁尾。

- 本頁在子目錄，所有連結路徑都要 `../../` 開頭（`index.html` 內的 masthead、hero、頁尾都是手寫）。
- 頁尾保留 `#cw-credit`（Wikimedia Commons 地圖出處，CC BY-SA 4.0），請不要刪。
- 回暖紙主題時已**移除舊麵包屑**（`cw-crumb`），不要再把 `../../history.html` 寫成 `history.html`。

### 這是什麼

一張冷戰世界地圖（暖紙墨框＋錯位影、底圖泛黃濾鏡），上面有七個首都的光點（暖紙色票）。
點光點 → 右邊紙色國家卡（手機是底部抽屜）出現那個國家的介紹與曲目，點曲目就播。
底部固定著**深色紙面板播放器**（同首頁／休息區唱片機同一種面板，珊瑚頂線）。

| 國家 | 首都 | 曲目數 | 備註 |
| :-- | :-- | --: | :-- |
| 英國 | 倫敦 | 1 | I Don't Want to Join the Army（英國軍歌五首） |
| 法國 | 巴黎 | 1 | 馬賽曲 |
| 東德 | 柏林 | 5 | 只有《從廢墟中崛起》真的是東德，其餘是德國民謠與西德的 |
| 敘利亞 | 大馬士革 | 1 | |
| 蘇聯 | 莫斯科 | 5 | |
| 中國 | 北京 | 17 | 含《國際歌（中文）》 |
| 北韓 | 平壤 | 3 | 含《三大紀律八項注意（朝鮮版）》 |
| | **合計** | **33** | |

> 分類修正記錄：一開始我把《國際歌（中文）》歸到蘇聯、把朝鮮版的
> 《三大紀律八項注意》歸到中國，兩者都錯了。是使用者指出來後修正的。
> 北韓的檔案是使用者在來源檔名加上 `north korea` 標記才認出來的。

### 音訊格式是 .m4a（AAC），不是 .mp3

你提供的 32 個檔案全部是 `.m4a`，檔名已改成 ASCII（`china-01.m4a` 這種），
原始中文檔名對照表在 `assets/audio/README.txt`。

`.m4a` 在 Chrome / Edge / Safari / 手機上都正常。已實測 `canPlayType`：

```
audio/mp4; codecs="mp4a.40.2"   →  probably
audio/aac                        →  probably
```

### 檔案

```
history/music/
├─ index.html    頁面
├─ style.css     樣式（暖紙色，排在 zone-paper.css 之後；.cw-* 地圖／光點／國家卡／深色紙面板播放器）
├─ script.js     播放器與互動
└─ data.js       ★ 國家、座標、曲目 —— 要改內容改這個
assets/
├─ map/Cold_War_Map_1959.svg    底圖
└─ audio/*.m4a                  32 首音樂（見裡面的 README.txt）
```

### 地圖縮放

右下角有一組控制項（`−` / `⟲` / `＋` / 目前倍率）。放大範圍 100% – 600%。

操作方式：

| 動作 | 桌面 | 手機 |
| :-- | :-- | :-- |
| 放大／縮小 | 右下角 `＋` `－`、`Ctrl` + 滾輪 | `＋` `－` 按鈕 |
| 平移 | 放大後直接拖曳 | 放大後單指拖曳 |
| 雙指縮放 | 觸控板雙指 | 放大後可用 |
| 快速放大 | 滾輪（已放大時） | 在空白處連點兩下 |

- 沒放大時滾輪**不會**被攔截，頁面照常捲動。
- 光點會**反向縮放**（`--ds` = 1 ÷ 倍率），所以放大 6 倍時光點在螢幕上
  還是原來的大小，不會變成巨大的圓圈。
- 平移有夾住範圍，地圖不會被拖到完全離開畫面。
- 按在光點上不會觸發拖曳，所以放大後仍然點得到光點。

### ⚠️ 底圖 SVG 被改過一行，請不要還原它

`assets/map/Cold_War_Map_1959.svg` 的根標籤被加了 **`preserveAspectRatio="none"`**。

原因：這個檔案原本的 `width`/`height` 是 939.75 × 476.7276（比例 **1.9713**，
等於真正的羅賓森投影比例），但 `viewBox` 卻是 2752.766 × 1537.631
（比例 **1.7900**）—— 兩者不一致。不一致的時候各瀏覽器行為不同：

- **Chrome / Edge**：拉伸填滿整個框
- **iOS Safari**：等比例縮到框內、左右置中留黑邊

結果是**同一組光點座標在手機上會往東偏**（北京的光點看起來像在平壤、
平壤的光點看起來像在日本）。加上 `preserveAspectRatio="none"` 之後，
所有瀏覽器都強制拉伸填滿，行為一致，座標才會到處都對。

### 地圖與光點座標

- 底圖是 [Wikimedia Commons 的 Cold War Map 1959](https://commons.wikimedia.org/wiki/File:Cold_War_Map_1959.svg)，
  作者 Sémhur，授權 **CC BY-SA 4.0**（頁尾有標註出處，請保留）。
- ⚠️ **這張圖不是標準投影，不要用單一投影公式去算。** 實測結果是：
  - **x 大致線性於經度**（等距圓柱式），中央經線約 **10.7°E**，赤道約 3.93 px/度
  - **y 用羅賓森投影**（非線性於緯度）
  - 東亞兩點另外用逐點掃描色塊校正過

#### 校正過程（含我犯過的錯）

| 國別 | 最初 | 我第一次「修正」 | 最終 | 說明 |
| :-- | --: | --: | --: | :-- |
| 英國 倫敦 | 49.97% | 47.47% | **46.99%** | 最初偏東約 40px，落在德國附近 |
| 法國 巴黎 | 50.57% | 48.02% | **47.68%** | |
| 東德 柏林 | 53.17% | 50.69% | **50.75%** | |
| 敘利亞 大馬士革 | 59.56% | 56.79% | **58.00%** | 最初越界到伊拉克（邊界在 x=831，原本算 833.8） |
| 蘇聯 莫斯科 | 58.67% | 56.25% | **57.48%** | |
| 中國 北京 | 79.81% | 77.12% | **80.43%** | 第一次「修正」反而改壞了 |
| 北韓 平壤 | 82.34% | 79.64% | **82.79%** | 第一次「修正」落到中國遼東半島 |

**第一次修正為什麼錯**：我用「地圖中央經線是 10.5°E 的羅賓森投影」重算，但這個圖
的 x 其實是**線性於經度**的，不是羅賓森的壓縮式。結果歐洲稍微修好一點，
東亞卻被推得太西 —— 北京／平壤本來是接近對的，被我改壞。

#### 兩個害我判斷錯的陷阱

1. **用「取樣點是陸地還是海」自動評分不可靠。** 平壤、首爾、東京、雪梨、里約
   都是沿海城市，取樣視窗會把它們判成海。這會讓「把光點推到內陸」的錯誤投影
   拿到高分 —— 我差點因此換成 `geoCraster`。
2. **地圖上中國和北韓是同一種粉紅色**，用顏色分不出來。只能靠**國界線的寬度**判斷：
   國界線只有 1-2px，海洋很寬。另外我一度把**中國的遼東半島＋黃海**誤讀成朝鮮半島。

**換地圖一定要重新校準 `x` / `y`。** `data.js` 裡同時留了每個首都的
`lat` / `lon`，重新校準時用得到。

### 歐洲三顆光點很擠（可用縮放解決）

倫敦、巴黎、柏林在真實世界只差幾百公里，在世界地圖上只有十幾個像素的距離，
三顆光點會互相重疊。用右下角的 `＋` 放大就分得開。

平常靠**不同顏色**與**滑過顯示國名**來分辨。

### 播放行為

- 載入頁面時**不自動播放**任何音樂
- 點光點 → 停止上一首、載入該國第一首並自動播放
- 一首播完自動下一首；到最後一首後在**同一國家內循環**
- 切換國家或曲目時一定先停掉上一首，不會重疊播放
- 全頁只有**一個 `<audio>` 元素**，切歌只換 `src`
- 有 `#國家/track-N` 的網址 hash，可以直接分享某一首（例如 `#ussr/track-2`）
- 音量記在 localStorage

### 無障礙

- 光點是 `<button>`，有 `aria-label`（例如「播放蘇聯莫斯科民俗音樂」），
  可 Tab 聚焦、Enter／Space 觸發
- 播放器按鈕都有 `aria-label`；目前播放的曲目有 `aria-current="true"`
- 鍵盤：空白鍵播放／暫停、左右鍵切換曲目（焦點在進度條上時左右鍵是快進）
- 尊重 `prefers-reduced-motion`：關掉脈衝動畫與所有過場


## Study Room 雲端同步（Worker + R2）

讀書紀錄**以雲端為主**，本機 `localStorage` 只是快取／離線備份。
登入一次（30 日有效），就可以喺電腦同 iPad 之間同步。

### 架構

```
study-room.html
  ├─ data-study.js  溫習資料（dailyTasks／studyRoom／…）
  ├─ study-core.js  頁首、頁尾
  ├─ study-tasks.js 任務欄（每日懸賞／主線／支線／每週）
  ├─ sync-client.js 登入 / 讀取 / 上傳 / 自訂任務紀錄（call API）
  └─ study-room.js  計時器、圖表、打卡、每日詳情
          ↓ HTTPS
study-room-sync Worker   ← api/worker.js
          ↓ R2 binding
study-room-sync bucket → study-room/logs.json
```

### 一次性設定（要喺本機做，唔係上網頁）

1. **裝 wrangler + 登入**（只需一次）：
   ```bash
   cd "D:\My website\api"
   npx wrangler login
   ```
   會開瀏覽器叫你授權 Cloudflare。

2. **開 R2 bucket**（名已經寫喺 `wrangler.toml`）：
   ```bash
   npx wrangler r2 bucket create study-room-sync
   ```

3. **設密碼同 token key**（自己揀兩個唔同嘅隨機字串）：
   ```bash
   npx wrangler secret put STUDY_PASSWORD
   npx wrangler secret put TOKEN_SECRET
   ```
   呢兩個值只存在 Cloudflare，唔會入 git（已經用 secret）。

4. **部署 Worker**：
   ```bash
   npx wrangler deploy
   ```
   完成後會顯示一個網址，例如
   `https://study-room-sync.xxxx.workers.dev` — 複製佢。

5. **貼返網址入 `data-study.js`**：
   改 `studyRoom.syncApiUrl` 做嗰個網址，然後用「更新網站」快捷方式 push 上 GitHub。

6. **如果 domain 唔止一個**：改 `api/wrangler.toml` 嘅 `ALLOWED_ORIGINS`，
   加入其他domain（逗號分隔），再 `npx wrangler deploy`。

### 保安說明

- 密碼唔會存入瀏覽器 — 只存 HMAC 簽署嘅 token（30 日到期）。
- Token 每次 API call 用 `Authorization: Bearer` 帶上。
- Worker 用常數時間比對密碼同簽名。
- CORS 只允許 `ALLOWED_ORIGINS` 列嘅 domain。
- **暴力破解防護**：同一 IP 連續試錯 5 次密碼，鎖 15 分鐘（回 429）。
  失敗紀錄以 IP 的 SHA-256 hash 存喺 R2，唔存明文 IP。
- CORS 未設定 `ALLOWED_ORIGINS` 時會**全部拒絕**，唔會寬鬆放行。
- R2 物件 key 固定 `study-room/logs.json`，每次寫入覆蓋（以最新修改為準）。

### 同步行為

- 開啟頁面：如果已登入，先由雲端拉取；失敗就用本機快取並顯示警告。
- 打卡／單條刪除／清除全部：先更新畫面同快取，再非同步上傳（`PUT /data` 成份 `logs`）；失敗會喺狀態列顯示。
- 每日詳情嘅自訂任務紀錄用 `GET /records?limit=500&date=YYYY-MM-DD` 讀（唯讀、需要登入 token；唔會改動／刪除紀錄）。
- 未登入：完全用本機快取，唔會上傳任何嘢。
- 兩個裝置同時開住：後寫入嘅會覆蓋先寫入嘅（以最新為準）。

### 英文專區（`english.html`）

從溫習中轉頁「**A 英文專區**」卡片進入。四大模組：

### 1. 主動拼寫特訓

- 畫面只顯示**繁體中文解釋、詞性、挖空例題**，你要親手打出英文生字。
- 串錯會用**逐字母紅字**標出問題（漏字、多字、字母調轉都用唔同標記）。
- **提示**按鈕／快捷鍵：先畀首字母＋字數＋詞性，真係唔記得先揭曉。
- **錯詞強制重練**：串錯嘅字標為高危，隔 3 題強制再考，
  直到**連續答啱 2 次**先畢業（唔會再出）。

### 2. 雙語速發音

- Web Speech API，固定 `en-GB`（貼近 HKDSE Paper 3 聽感）。
- 可分開朗讀**單字**同**成條例句**。
- 0.95x（正常）／0.75x（慢速拆音節）切換。
- **快捷鍵**：`Tab` 重播發音、`Enter` 提交答案，唔使郁滑鼠。

### 3. 寫作升級復盤卡

每題提交後（啱定錯都彈）顯示三格：

- **地道配搭**：例如 `rapidly deteriorate`
- **寫作升級**：明確話你知取代邊個平庸字（例如 `get worse`）
- **易混淆字**：例如 `deteriorate` vs `detour`

### 4. 主題篩選 + Steam 進度

- 按 DSE Paper 2 五大議題篩選：環境／科技／社會／教育／經濟。
- 頂部綠色進度條（v19 起）顯示「**答對 N 次 · 已掌握 M / T 字 (P%)**」，色調沿用 Steam 綠。
  **進度跟累計答對次數計**：每答啱一題 `correct +1`，進度條即時上升（唔使等連續答啱 2 次或切主題）；
  答錯唔加、如果令 streak 歸零就會令「仲需要嘅答對次數」回升，百分比可能略跌。
  公式：`pct = 全部字已掌握 ? 100 : round(correct / (correct + need) × 100)`，其中
  `need = Σ 未掌握字 max(0, masterStreak − streak)`；所以只有全部畢業先會 100%。
  修正前進度條只計 `mastered` 字數，而抽題會優先未見過嘅字，所以頭 11 題答啱都唔會郁。

#### 加單字

只改 `data-study.js` 的 `english.words`，格式：

```js
{
  id: 'unique-id', word: 'deteriorate', zh: '惡化', pos: 'v.', topic: '環境',
  example: 'Air quality has ___ rapidly.',
  collocations: ['rapidly deteriorate'], upgrade: '取代 "get worse"',
  confusable: ['detour', 'determine'],
  accept: ['marginalized']   // 選填：其他都當啱嘅拼法
}
```

⚠️ `example` 一定要有 `___`；`topic` 要對應 `english.topics[].name`。
`id` 定了不要改（改咗進度會失效）。

**大量出題／交俾其他 AI 出題**：用 `question-framework/`（出題框架 v1.0）——有齊題目欄位、
三級難度（foundation / standard / challenge）、答案與解釋格式、進度觸發條件（`spelling-mastery-v1`）、
標準化 JSON 輸出規格、可複製提示詞、`validate.mjs` 驗證器同 `--emit-english` 轉接器。詳見
`question-framework/README.md`。快速用法：

```powershell
node question-framework/validate.mjs my-pack.json --allowed-topics "環境,科技,社會,教育,經濟"
node question-framework/validate.mjs my-pack.json --allowed-topics "環境,科技,社會,教育,經濟" --emit-english > english-words.json
```

**英美拼法**：`-ise` / `-ize` 系列系統會自動互通（例如 `marginalised` 打
`marginalized` 都算啱，並會提示你英式寫法）。其他變體（`-our/-or`、`-re/-er` 等）
就在該字加 `accept: ['...']` 陣列。

#### 進度同步

用返 Study Room 嘅登入（同一密碼）。進度存在雲端 R2 嘅
`english/progress.json`，**電腦同 iPad 同步**。Worker 有 `/store` 端點，
用白名單 key 限制，防止路徑遍歷。

## 自訂任務（相片憑證 + AI 文字紀錄）— 環境＋可選打字說明／學習時間上傳頁已完成

目標：一個**極簡上傳頁**——用戶上傳／影一張相做完成憑證；可以揀**打幾句說明（可選，唔打都得）**，
唔使填任務名同長篇復盤；AI 睇圖（＋有寫就參考說明）判斷「今次做咗咩工作／行為」，
自動寫成純文字紀錄永久保存。
相片只係暫存，辨識完即刻刪（R2 lifecycle 15 日後備清除），所以 R2 唔會爆。

> **2027-01-02 延伸**：Study Room 手動計時完成打卡後亦可選填「細項」＋可選上載一張相片憑證
> （`X-Proof-Source: manual-timer`），走同一條 upload → pending → recognize 流程；Agent 照樣掃描，
> 紀錄 `source` 標明 `manual-timer`，每日詳情另列「⏱ 手動計時文字紀錄」區（詳見「讀書計時」）。

**點樣入去**：`study.html` 專區卡「📷 自訂任務」或 `study-room.html` 標題列「📷 自訂任務 ↗」
→ `custom-task.html`（頁首／頁尾由 `study-header.js` `data-study-page="custom"` 產生）。
要先喺 Study Room 登入同步（token 存 `localStorage['ciallo:studySync:token']`）；未登入／
token 過期會顯示提示同「去 Study Room 登入 →」連結，上載掣停用。

### 頁面功能（`custom-task.html` + `custom-task.js`，v6；v21 加可選學習時間）

- **可選打字說明（v7，取代舊零輸入限制）**：上載卡片有「打字說明（可選）」textarea
  （`#ct-note`，`maxlength=200`，右邊即時字數 `N / 200`），**可以完全留空**；
  唯一文字輸入就係呢個，冇其他 input。兩個掣「📷 影相」（`capture="environment"`）同
  「🖼 揀相片」，桌面可以拖放相片落虛線區。
  - 有寫：上傳時加 header `X-Proof-Note: encodeURIComponent(note)`（最多 200 字，前端截斷）；
    成功提示「已上傳（已附上打字說明）！…」；成功後自動清空說明欄同字數，下一張唔會誤帶；
    上傳失敗會保留你打嘅字。
  - 留空：唔送 `X-Proof-Note`，流程同以前一樣（AI 自己睇相）。
- **可選學習時間（v21，2026-12-27）**：上載卡片有「學習時間（可選）」數字輸入
  （`#ct-minutes`，`inputmode="numeric"`，最多 3 位，只收數字；右上角「分鐘 · 1–600」），
  旁邊 5 個快速晶片 `15 / 30 / 45 / 60 / 90 分鐘`（`.ct-quick__chip`，再撳一次取消）；
  下面提示「可選：填咗會計入 Study Room 打卡學習時間（科目『自訂任務』）；留空都得，
  唔會影響上傳。」**完全留空照上傳**，唔會送任何學習時間 header、唔會改打卡紀錄。
  - 有填 1–600 整數：上傳加 header `X-Proof-Study-Minutes: <分鐘>`；成功提示
    「已上傳（…、學習 30 分鐘）！… 已計入今日打卡學習時間 30 分鐘。」；
    成功後同說明欄一齊清空（晶片亦熄埋），下一張唔會誤帶。
  - 填咗 0／>600／非數字：唔會上傳，狀態欄顯示「學習時間要係 1–600 分鐘嘅整數，
    或者留空（可選）。」（輸入時已自動濾走非數字）。
  - 計入打卡：成功上傳後將一條學習紀錄寫入 `localStorage['ciallo:studyRoom:v1']`
    並同步去 Worker `/data`（流程同任務欄交付一樣：GET `/data` → 追加 → PUT `/data`）：
    `{ ts, subject: '自訂任務', ms: 分鐘×60000, label: 說明（≤60 字，冇就 ''）,
    source: 'custom', refId: 'ct:<proofId>' }`；`refId` 去重（重試冪等）。
    連唔到／失敗：入 `localStorage['ciallo:customStudyPending']` 佇列，頁面載入／
    切返分頁（focus／visibilitychange）自動重試；成功提示會講明「學習時間已排隊」。
    打卡紀錄唔見咗會喺 Study Room 每日詳情以「自訂任務」科目標示；刪除該節只扣
    溫習時數，唔影響自訂任務文字紀錄。
- **前端壓縮**：`createImageBitmap`（fallback `<img>`）→ canvas 最長邊 ≤1600px →
  JPEG 品質 0.72 → 0.6 → 0.5 → 0.42（縮到 85%）→ 0.36（縮到 70%），盡量 ≤600KB、
  一定 <2MB；透明 PNG 先填白底。輸出真 JPEG（`image/jpeg`）先 POST `/proofs/upload`。
- **狀態提示**（`#ct-status`，`aria-live`）：壓縮緊／上傳緊／「已上傳！AI 會自動辨識…」／
  各類錯誤（非圖片、>25MB、解碼失敗、壓縮後仍過大、401 登入過期、413、415、網絡）；
  預覽縮圖顯示壓縮後尺寸同大小（有填就多「· 附說明」「· 學習 N 分鐘」），
  成功後約 1.4 秒自動清走（唔會留相喺頁面）。
- **待 AI 辨識**（`GET /proofs/pending`）：顯示張數、時間（香港時間）、大小、狀態；
  有打字說明嘅項目喺該行下面顯示「📝 說明內容」（`pending[].note`）；有學習時間就
  多個「⏱ N 分鐘」（`pending[].studyMinutes`）；
  每次上載成功、切返分頁／focus、或撳「🔄 重新整理」都會更新。
- **文字紀錄**（`GET /records?limit=100`）：新至舊卡片顯示日期時間（香港）、
  `activity`、`model`、信心百分比、`text`、`#tags`；有 `studyMinutes` 嘅紀錄喺
  標題列多個「⏱ N 分鐘」綠色 chip（`.ct-chip--min`）；有 `userNote` 嘅紀錄會多一段
  「📝 你嘅說明：…」（藍色左邊線）；每條有「🗑 刪除」經 `window.confirm` 確認後
  `DELETE /records?id=` 並即時重載；空狀態／載入中／401 過期／失敗都有提示；
  紀錄文字全部用 `textContent` 插入（唔用 innerHTML）。
- token 過期（任何 API 回 401）→ 標題列轉「登入已過期或無效」＋重新登入連結，
  上載掣停用；重新登入後切返分頁／focus 會自動解除並重新載入資料。
- 樣式 `.ct-*`（`style.css` 尾段）：沿用深色面板風格、手機 390px 無橫向溢出、
  `prefers-reduced-motion` 停用過渡；新增 `.ct-note*`、`.ct-min*`（學習時間輸入
  ＋`.ct-quick*` 快速晶片）、`.ct-pendrow__note`、`.ct-pendrow__min`、
  `.ct-chip--min`、`.ct-rec__usernote*`。

### 已部署嘅環境（2026-12-22）

- **R2**（沿用 `study-room-sync` bucket，Worker binding `STUDY_DATA`）：
  - 暫存相片：`temp-proofs/YYYY-MM-DD/<HHmmss>-<proofId>.jpg`
  - 永久文字：`records/YYYY/MM/DD/<HHmmss>-<proofId>.json`（JSON，入面 `text` 係紀錄）
  - R2 lifecycle 規則 `temp-proofs-expire`：prefix `temp-proofs/`，15 日後自動到期刪除。
- **Worker**（`api/worker.js`，`study-room-sync.ciall0.workers.dev`）新增端點：
  - `POST /proofs/upload`（raw 壓縮 JPEG，≤ 2 MB；可選 header `X-Proof-Note` 傳
    URL-encoded 打字說明 ≤200 字，存入 R2 `customMetadata.note`；可選 header
    `X-Proof-Study-Minutes` 傳 1–600 分鐘整數，存入 `customMetadata.studyMinutes`，
    唔合格／超範圍當冇填唔會令上傳失敗）、`GET /proofs/pending`
    （每項回傳 `note`、`studyMinutes`）、`GET /proofs/image?key=...`、
    `POST /proofs/recognize`（寫 `records/` 時把 photo metadata 嘅 note 寫成紀錄
    `userNote`、studyMinutes 寫成 `studyMinutes`（冇就 null）＋即刻刪相；
    同一 key 重試冪等）、`GET /records?limit=&date=`、`DELETE /records?id=`
  - CORS `Access-Control-Allow-Headers` 加 `X-Proof-Note`、`X-Proof-Study-Minutes`。
  - 認證：網頁用返 StudySync `Authorization: Bearer <token>`；
    掃描 Agent 用 `X-Agent-Token`（Worker secret `AGENT_TOKEN`，本機副本喺
    `api/.dev.vars`，已 gitignore）。原有 `/data`、`/store`（除新增白名單 key）、`/media` 行為唔受影響。
  - **來源分流（2027-01-02，v31 擴充）**：`POST /proofs/upload` 可選 header **`X-Proof-Source`**
    （接受 `manual-timer`、`timetable`，其餘當 `custom`）；相片 metadata／`GET /proofs/pending` 每項／
    `POST /proofs/recognize` 生成紀錄都帶 `source`（舊相片／舊紀錄冇 source 一律當 `custom`）。
    Study Room 手動計時相片憑證用 `manual-timer`（唔帶 `X-Proof-Study-Minutes`），
    每日詳情分開「⏱ 手動計時文字紀錄」；時間表影相用 `timetable`；`custom-task.js` 嘅待辨識／文字紀錄清單會過濾走
    `manual-timer` 同 `timetable`（亦計啱 pending 張數），三邊互不混淆。
    `/proofs/recognize` 新增可選 **`proposal`**：只限 `source=timetable`，object JSON ≤120,000 字元先寫入
    `record.proposal`（其他來源／過大／壞掉一律丟棄）。`/store` 白名單加 **`study/timetable.json`**（上限 2,000,000 字元）。
    `pull.mjs` manifest 加 `source`；`submit.mjs` results JSON 可帶 `proposal` 一併提交。
    Worker 已重新 deploy（version `e7b5e4c5-55a7-4db7-a1cb-cd4416679165`，CORS `Access-Control-Allow-Headers` 已有 `X-Proof-Source`）。
    2027-01-02 生產實測：`timetable` 上載 → pending `source=timetable` → recognize 帶 `proposal` 寫入完整物件、`userNote` 保留、即刪相；
    `custom` 帶 `proposal` 被丟棄；過大 `proposal` 被丟棄；`GET /records` 見到 `proposal`；DELETE 清理後 pending 回 0。
  - 冇 Origin 嘅伺服器對伺服器請求而家有 token 就過（瀏覽器 Origin 白名單照舊）。
  - 2026-12-22 生產實測（Worker＋真 R2）：`POST /proofs/upload` 帶 `X-Proof-Note`
    → 201 note 回傳；pending 見到 `note`；`/proofs/recognize` 寫入 `userNote` 並即刪相；
    `DELETE /records` 清理後 pending／records 回復基準 0；CORS preflight 已列出
    `X-Proof-Note`；未登入 `/store?key=study/tasks.json` 回 401。
- **工具**（`tools/custom-task-agent/`）：
  - `smoke-test.mjs`：API 端到端測試（已全部 PASS）
  - `pull.mjs` + `submit.mjs`：模式 A——WorkBuddy 国内版定時 Agent 用 Hy4 看圖
    （下載 pending 相片，manifest 每項帶 `note` → Agent 睇圖＋參考說明寫文字 → 提交）
  - `scan.mjs`：模式 B——全自動呼叫 OpenAI 兼容看圖模型（騰訊雲 TokenHub Hy4；
    喺 `tools/custom-task-agent/.env` 填 `VISION_API_KEY` 後可用，已用 `--mock` 驗證流程；
    prompt 會帶埋 `pending[].note` 可選說明、`pending[].studyMinutes` 只作參考）
  - 詳細 API、格式、WorkBuddy 定時任務 prompt 同待辦清單：
    **`tools/custom-task-agent/README.md`**
- **已完成（v6／v7／v21）**：`custom-task.html` 極簡上傳頁（前端 canvas 壓縮 JPEG；v7 加可選
  打字說明；v21 加可選學習時間＋計入打卡）、文字紀錄時間線同一頁；`data.js` 加 `study.subjects`「自訂任務」卡同
  `customTask` 頁首設定；`study.js` 加 `data-study-page="custom"` 頁首／頁尾分支；
  `study-room.html` 標題列加「自訂任務」入口；`style.css` 加 `.ct-*` 樣式。
- **仍待做**：AI 定時掃描（交 AntiGravity：本機定時跑，模型憑證由佢決定；
  只需呼叫 `/proofs/pending`、`/proofs/image`、`/proofs/recognize`，詳見
  `tools/custom-task-agent/README.md`）。
- **實測（Electron + CDP，mock Worker）**：
  - v6 頁面：未登入／已登入狀態、真實 JPEG 檔案 input 上傳（1071×1600、169KB）、
    12.9MB 2400×1600 噪聲 PNG 壓縮成 1600×1067 JPEG 556KB 上傳、非圖片被拒、
    待辨識清單、模擬 AI 寫紀錄後紀錄卡顯示、刪除紀錄、401 過期提示與 focus 恢復、
    手機 390 無溢出、`study.html` 8 張卡有「自訂任務」、Study Room 標題列入口可見。
  - v7 可選說明：有 1 個可選 textarea（maxlength 200、字數倒數）、留空上傳唔送
    `X-Proof-Note`、有寫就送 URL-encoded header 且成功提示標明、成功後清空說明欄、
    待辨識列顯示說明、模擬 `/proofs/recognize` 寫入 `userNote` 後紀錄顯示
    「📝 你嘅說明」、250 字輸入截到 200 字；0 runtime 錯誤，截圖核對正常。

### 可選學習時間（分鐘）→ 計入打卡（v21，2026-12-27）

- **欄位**：上傳卡片既有可選「打字說明」，下面加「學習時間（可選）」——
  `#ct-minutes`（1–600 分鐘整數，最多 3 位；輸入時自動濾走非數字）＋快速晶片
  15/30/45/60/90 分鐘（`.ct-quick__chip`，再撳取消；數值符合都會自動亮）；
  **留空照上傳**（唔送 header、唔改打卡）。
- **Worker**（`api/worker.js`，已 deploy，version `2cee8128-4506-4424-8045-0dda59af5dbc`）：
  `/proofs/upload` 讀可選 `X-Proof-Study-Minutes`（1–600 整數；唔合格／超範圍當冇填，
  唔會令上傳失敗）→ R2 `customMetadata.studyMinutes`；回應加 `studyMinutes`；
  `/proofs/pending` 每項加 `studyMinutes`（冇就 0）；`/proofs/recognize` 寫入
  `record.studyMinutes`（冇就 null；重試冪等照回）；CORS allow headers 加
  `X-Proof-Study-Minutes`。
- **計入打卡**（`custom-task.js`）：上傳成功且 `studyMinutes > 0` →
  寫入 `localStorage['ciallo:studyRoom:v1']` 並同步 Worker `/data`（同任務交付一樣：
  GET → 追加 → PUT）：`{ ts, subject: '自訂任務', ms: 分鐘×60000, label: 說明（≤60 字）,
  source: 'custom', refId: 'ct:<proofId>' }`；`refId` 去重（重試冪等）；
  `/data` 失敗入 `localStorage['ciallo:customStudyPending']` 佇列，頁面載入／
  focus／visible 時自動重試。成功提示「…已計入今日打卡學習時間 N 分鐘。」／
  排隊時「學習時間已排隊，連線後會自動補記入打卡。」；成功後同說明欄一齊清空。
- **顯示**：待 AI 辨識每行「⏱ N 分鐘」；文字紀錄卡標題列「⏱ N 分鐘」綠 chip
  （`.ct-chip--min`）；Study Room 打卡每日詳情時間線每節顯示科目「自訂任務」＋標籤
  「自訂任務 · 說明」（紫色左邊線 `.day-row.is-custom`／`.day-tag--custom`），刪除確認
  會講明「只會扣返溫習時數，唔會影響自訂任務文字紀錄」；每日詳情「自訂任務文字紀錄」
  每條有 `studyMinutes` 就多「⏱ N 分鐘」chip。`tools/custom-task-agent/pull.mjs`
  manifest 加 `studyMinutes`；`scan.mjs` 將學習時間只作參考提示畀模型。
- **實測（2026-12-27）**：
  - 線上 Worker（`api-live.mjs`，52／52 PASS）：帶 30 分鐘上傳 → pending／recognize／
    records 都見 `studyMinutes: 30`，重試冪等保留；冇填／`abc`／`0`／`601`／`-5`／`12.5`
    都當冇填且照上傳成功；邊界 1／600 接受；OPTIONS preflight 列出
    `X-Proof-Study-Minutes`；清理後 pending／records 回基準（唔碰其他資料）。
  - Electron + CDP（`ui-test.mjs`，51／51 PASS，CDP Fetch 攔截 mock Worker，0 runtime／
    console 錯誤）：欄位／晶片／提示／非必填；晶片切換、輸入濾字；0／601 擋上傳並提示；
    帶 30 分鐘＋說明上傳 → header 正確、成功提示、欄位清空、打卡 logs 1 條
    （subject 自訂任務／ms 1800000／source custom／refId `ct:<proofId>`）、本機快取／
    佇列狀態；留空上傳唔送 header、唔改打卡；PUT `/data` 失敗 → 入佇列＋提示 →
    focus 自動補記、再 focus 唔重複；待辨識／紀錄卡／Study Room 每日詳情時間線
    （標籤、刪除確認文案）同自訂紀錄 chip、手機 390px 無溢出；截圖核對。

## 休息區（`rest.html`）

溫習中轉頁 `study.html` 的專區卡片多咗一張「**♪ 休息區**」（卡尾隔籬就係「⚒ 工作區」），
點入去就係一個安靜嘅音樂播放器，播嘅就係主頁的 **My Favorite Music**
（同一個 `data.js` → `music` 資料，加歌、改歌名都係改嗰度）。

- **同主頁共用同一個播放器**（v28 `music-player.js`）：左右箭頭換專輯、曲目列表、
  播放／暫停、進度條拖曳跳秒、音量、專輯主題色跟住換；主頁 `#sec-music` 同休息區
  用同一份程式碼，改一次兩邊都生效。
- **播放模式（v28）**：
  - 循環模式（播放列第二個掣，`#music-loop`）：**關**（播完最後一首就停）→ **整張循環**
    （最後一首播完返去第 1 首）→ **單曲循環**（同一首由頭再播，掣上有「1」徽章）→ 關。
    `aria-label`／`title` 會講明現時模式，狀態存 `ciallo:rest:v1`（`loop`）。
  - 隨機播放（播放列第一個掣，`#music-shuffle`）：專輯內洗牌，一輪播完每首歌一次；
    循環係「整張」就再洗牌繼續，循環係「關」就播完呢一輪停。`aria-pressed` 反映開關。
  - 兩者都係**跟播放中專輯**（唔理畫面顯示緊邊張）；手動點曲目／媒體鍵上下一首會重設隨機隊列。
- **睡眠定時（v28，只限休息區）**：播放列最右邊🌙掣（`#music-sleep`）打開選單：
  關閉／15／30／45／60／90 分鐘。設定後掣上顯示剩餘時間（`m:ss`），`aria-live` 播報；
  到時音量 3 秒淡出跟住自動暫停，音量還原；可以隨時再開選單改時間或取消。
- **記住上次播放進度（v28）**：除專輯／曲目／音量／循環／隨機之外，每 5 秒、暫停、
  拖完進度條、轉背景／關分頁都會把「播放中專輯＋曲目＋秒數」寫入 `ciallo:rest:v1`
  （`timeAlbum`／`timeTrack`／`time`）。下次入休息區會停返上次嗰首同**上次位置**
  （唔自動播，撳播放就由嗰度續；太接近結尾就由頭開始）。主頁唔記進度（唔影響主頁行為）。
- **換專輯預載相鄰封面（v28）**：切去某張專輯時會用 `new Image()` 預載左右相鄰專輯封面，
  下次轉過去唔會空白（封面已喺 cache）。
- **手機提示（v28）**：休息區底部提示分兩款：桌面 `← → 換專輯 · 空白鍵 播放／暫停 · 🌙 睡眠定時`；
  觸控裝置（`hover: none`／`pointer: coarse`）自動改成 `點箭咀換專輯 · 點曲目播放 · 拖進度條跳轉`
  （`data-rest.js` 嘅 `hintTouch`）。
- **無障礙（v28）**：
  - `#music-play` 嘅 `aria-label` 跟狀態轉「播放」／「暫停」（`title` 同步）；
  - 當前曲目 `.track` 加 `aria-current="true"`（播放中標題旁提示轉「播放中」）；
  - 進度條 `aria-valuetext` = `已播 / 總長`（例 `1:23 / 3:45`）；
  - 換專輯／換曲／定時設定／定時結束經隱藏 `#music-live`（`role="status" aria-live="polite"`）播報。
- **其他細節**：
  - 鍵盤：`←` `→` 換專輯；`空白鍵` 播放／暫停（游標喺按鈕、拉桿、輸入框時唔會搶）。
  - 支援系統媒體控制（iPad 鎖屏、耳機線控）：顯示歌名／專輯／封面，
    可播放、暫停、上一首／下一首（同專輯內循環）、前後跳 10 秒。
  - 播放中分頁標題會變成 `♪ 歌名 — 休息區 — ciallo`。
  - 背景有一層好淡的專輯主題色柔光（`--rest-accent`），跟住換專輯變色。
- **頁首／頁尾**：由 `study-header.js` 產生（v28 起唔再用 study-core.js），
  文字在 `data-rest.js` 的 `rest`（`title` / `subtitle` / `description` / `hint` / `hintTouch`）——
  v25 由 `data-study.js` 抽出，`rest.html` 唔再載入成個溫習資料庫。
- **改內容**：只改 `data.js` 的 `music`（同主頁共用），
  `rest` 只係呢一頁的標題同提示字。
- **貪饕侵蝕特效**：全站已於 2026-12-31 移除（連 `erosion.js`／`erosion-boot.js`／設定／樣式一併刪除），休息區亦一樣。
- 主頁 `script.js` 順手修咗一個小 bug：切去第二張專輯後撳第一首，
  以前會誤當成「再撳同一首」而暫停舊歌，而家會正確播放新專輯第一首。

### v25 優化與修正（2026-12-30）

- **CLS 0.5576 → 0**：`rest.js`／`study-core.js` 喺 `</body>` 前載入、DOM 已 parse 好就直接
  `init()`（唔等 `DOMContentLoaded`）；`rest.html` 加 `<html class="rest-pending">`，
  播放器未畫好前 `.page` 先 `visibility: hidden`（`rest.js` `markReady()` 解除；2.5 秒自動 fallback，
  `<noscript>` 亦有 fallback）。首次繪製已經係完整播放器，頁尾唔會跳位。
- **首屏 −20.9 KB gz**：`rest.html` 唔再載入 `data-study.js`，改載 `data-rest.js`；
  首頁 JS+CSS 96.9 → 78.1 KB gz（預算 100 → 84）。
- **封面轉 WebP**：4 張專輯封面 512×512 WebP（共約 158 KB，原本 PNG 2.94 MB，按原比例中心裁切唔變形）；`loading="eager"`
  ＋`fetchpriority="high"`（LCP 圖唔應該 lazy）＋`decoding="async"`；封面一定要保持正方形 ——
  唔好加 `<img width height>`（HTML height 屬性會蓋過 CSS `aspect-ratio`，令封面變長方形），
  `style.css` `.music__cover` 已加 `height: auto` 鎖死 1:1。
- **`<link rel="preconnect">`** 到 `https://study-room-sync.ciall0.workers.dev`，首次播放快啲。
- **`_headers`**：`/media/music/covers/*` 快取 30 日（其餘資產不變）。
- **修正播錯歌**：播放中切去睇其他專輯，舊歌播完會跳去新專輯嘅歌
  （`playNext()` 同 Media Session `stepTrack()` 用咗「顯示中專輯」）；而家固定跟 `music.playingAlbum`。
  主頁 `script.js` 同樣修正。
- **v25 實測**：Electron+CDP 23/23 PASS（CLS≈0、無 data-study.js、WebP 封面、preconnect、
  eager/fetchpriority、ATRI 播放中切去 Aokana 後播完接 `atri/24-dear-moments.mp3`、Media Session
  next／prev 留喺播放中專輯循環、首頁同樣修正、390px 無溢出、0 runtime 錯誤）。

### v28 體驗增強＋播放器共用（2026-12-30）

- **共用播放器 `music-player.js`**：主頁 `script.js` 第 4 節同 `rest.js` 原本各有一份幾乎相同嘅播放器
  （換專輯／曲目／進度條／音量／Media Session／鍵盤）。v28 抽出 `window.MusicPlayer.create(opts)`：
  - 主頁：`persistKey: null`、`coverLoading: 'lazy'`、`sleepTimer: false`、`spaceKey: false`、
    `onLyricsNeeded: ensureLyrics`、`canArrow: musicCanArrow`（有彈窗／漫畫區／音樂區隱藏時唔搶左右鍵）。
  - 休息區：`persistKey: 'ciallo:rest:v1'`、`restoreProgress: true`、`coverLoading: 'eager'`、
    `pageTitle: '休息區'`、`bodyAccentVar: '--rest-accent'`、`sleepTimer: true`、`spaceKey: true`。
  - 元素 id／class 維持不變（`#music-content`、`#music-cover`、`#music-play`、`#music-bar`…）；
    主頁歌詞仍然 lazy 載入（`lrc.js`＋`lyrics-panel.js` 捲到音樂區先載入，再 `player.mountLyrics()`）；
    休息區照舊即時 mount。
  - `MusicPlayer.last` 係最新建立嘅播放器 API（debug／自動化測試用，例如 `setSleep(0.03)`）。
- **`study-header.js`**：`study-core.js` 拆出細版頁首／頁尾，`rest.html`／`workspace.html`／
  `custom-task.html` 改用佢；`study-core.js` 只剩 `hub`／`room`／`subject` 分支
  （`study.html`／`study-room.html`／`dse`／`chinese`／`history` 不變）。
- **v28 實測**：Electron+CDP 休息區 31/31＋主頁／頁首頁尾 23/23 PASS，重點：
  - 循環 off→all→one→off（標籤／徽章）、單曲循環 ended 重播同一首、整張循環最後一首 ended 返第 1 首、
    循環關閉單曲專輯 ended 停止並清走 `aria-current`；隨機播放一輪 4 首唔重複、循環關閉播完即停；
  - 睡眠定時選單／倒數／`aria-live`／到期淡出 3 秒暫停＋音量還原；取消／再設正常；
  - 關頁前寫入進度 → 重載還原專輯／曲目／封面並由 ≈42 秒繼續（唔係 0:00）；
    重載保留循環（整張）＋隨機狀態；`showAlbum` 唔會再蓋走待還原曲目；
  - 切去專輯 1 時預載相鄰封面 `aokana.webp`；手機 390 觸控提示、無橫向溢出、睡眠選單在畫面內；
  - 無障礙：`aria-label` 播放↔暫停、`aria-current`、`aria-valuetext` `已播/總長`、`#music-live` 播報；
  - 主頁：共用播放器、歌詞 lazy、封面正方形 512 WebP、鍵盤換專輯（漫畫區唔搶）、
    循環切換、手機 390 按鈕在畫面內、0 runtime 錯誤；
  - `rest`／`workspace`／`custom-task` 頁首頁尾內容／返回連結／頁尾連結正常、`study.html` 中轉頁不變。
- **效能預算**：index 102 → 112（實測 108.2 KB gz）；rest 77.8 KB gz；其他頁面不變。

### v29 字幕同步收緊（2026-12-30）

- 成因：歌詞面板本身設計成「下一句提前 2 秒亮起、主句再提早 0.6 秒預亮」，
  所以主句放大高亮同捲動最多會比 LRC 時間早 0.6 秒、下一句更早 2 秒就著燈，睇落字幕快過人聲。
- 修法：`lyrics-panel.js` `LEAD_SEC` 2.0 → **0.8**、`PRE_LEAD` 0.6 → **0**；
  `lrc.js` 預設 `leadSec` 0.8／`preLeadSec` 0（只有歌詞面板用）。
  主句／放大／捲動跟 LRC 時間準時，下一句只早 0.8 秒做預告。
- 實測（Electron+CDP 8/8 PASS）：`audio.currentTime` 邊界 `21.90` 未亮、`22.20` 只係 `is-next`、
  `22.92` 仍未切、`22.99` 先 `is-current`（18.5px 全亮）；連續句 `51.60` 仍停留上一句、`51.70` 才切；
  中文翻譯同一時間軸；`LRC.lookup` 預設值正確。

## 工作區（`workspace.html`，獨立分頁）

溫習中轉頁 `study.html` 的專區卡片多咗一張「**⚒ 工作區**」，就喺「♪ 休息區」旁邊。
同休息區一樣，工作區係**獨立分頁** `workspace.html`（唔再係 `/study` 入面的一個 section）：

- **頁首／頁尾**：由 `study-header.js`（`data-study-page="workspace"`）產生（v28 前係 study-core.js），
  文字在 `data-study.js` → `workspace`（`title` / `subtitle` / `description`）。
- **中轉頁卡片**：`data-study.js` → `study.subjects`（`key: 'workspace'`、`icon: '⚒'`、
  `page: 'workspace.html'`、`meta: '2 個工具'`）。
- **分頁切換**：`workspace.js`，用 localStorage key `ciallo:study:workspace-tab` 記住上次揀邊個：

| 分頁 | 內容 |
| :-- | :-- |
| ⌖ CS2 XP 計算器（預設） | 由**主頁搬入**。原本主頁的 `#sec-cs2-xp` 區塊、導覽列項目與 `cs2-xp.js` 載入都已移除；`cs2-xp.js` 的計算邏輯本身冇改，只係改為掛載到 `#cs2-xp-content` |
| 🚌 到站預報 | 香港公共交通實時到站（見下） |

深層連結：`workspace.html#bus` 直接開到站預報、`workspace.html#cs2` 開計算器
（即使上次記住的是另一個分頁）。

### 🚌 香港公共交通到站預報（`hkbus-eta.js`）

- **搜尋**：輸入路線號碼（例：`1A`）、營運商（`九巴`／`城巴`／`嶼巴`／`港鐵`／`小巴`）或港鐵綫名（`機場快綫`）。
  先試完全符合 → 前綴 → 營運商／綫名，以上皆空才做「包含」匹配；結果按路線號碼、營運商優先次序排序。
- **流程**：揀路線 → 揀方向（`orig ↔ dest`，重複站數最多者去重）→ 揀站 → 顯示**未來 3 班**到站：
  剩餘分鐘（≤45 秒顯示「即將到站」）、營運商、預計到站時刻、目的地、備註（實時／預定班次／列車延誤／月台）。
- **車費**：由 hkbus 資料的 `fares`（按上車站計）顯示，部分路線有假日車費。
- **收藏**：每站可加星，存喺 localStorage `ciallo:hkbus:fav:v1`（上限 20 個），首頁可一鍵返回該站。
- **自動更新**：每 30 秒重新查 ETA（分頁喺背景時暫停），並有每秒倒數同「立即更新」。

#### 資料來源（全部免 API key、CORS 開放）

| 用途 | 來源 |
| :-- | :-- |
| 路線／站名／車費靜態資料 | `https://data.hkbus.app/routeFareList.min.json`（`hkbus/hk-bus-crawling`，每日更新，~8.2 MB；失敗回退 `https://hkbus.github.io/hk-bus-crawling/routeFareList.min.json`） |
| 九巴 ETA | `https://data.etabus.gov.hk/v1/transport/kmb/stop-eta/{stopId}` |
| 城巴 ETA | `https://rt.data.gov.hk/v2/transport/citybus/eta/CTB/{stopId}/{route}` |
| 嶼巴 ETA | `https://rt.data.gov.hk/v2/transport/nlb/stop.php?action=estimatedArrivals&...` |
| 專線小巴 ETA | `https://data.etagmb.gov.hk/eta/route-stop/{gtfsId}/{route_seq}/{stop_seq}` |
| 港鐵 ETA | `https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line={line}&sta={code}&lang=tc` |

- **聯營路線**（如 101 九巴＋城巴）：以站數最多公司為骨幹、靠 `stopMap` 對齊站序，再並行查各公司 ETA 合併排序。
- **港鐵**：用 `getSchedule` 嘅 UP/DOWN 合併，按「該站之後嘅站」篩目的地，東鐵羅湖／落馬洲、將軍澳綫寶琳／康城分支都處理到；
  終點站會註明「列車只會到達，冇開出班次」。
- **輕鐵／港鐵巴士**：官方冇實時 ETA API，只顯示路線、站點、車費並喺畫面註明。

#### 效能與離線

- **按需載入**：工作區預設係 CS2 分頁，**唔會**下載約 8 MB 的路線資料。只有切去「到站預報」分頁、喺到站預報輸入、或者網址係 `workspace.html#bus`，先會開始下載。
- **IndexedDB 每日快取**：DB `ciallo-hkbus`、store `kv`、key `routeFareList`，存 `{text, savedAt, lastModified}`；
  用香港日期（`Asia/Hong_Kong`）判斷係咪同日，同日直接由快取建索引，唔使重新下載。
- **過期快取**：跨日先重新下載並顯示進度；下載失敗會**降級用舊資料**並顯示「暫用舊資料」；完全冇快取又連唔到就顯示錯誤＋「重試」。

### 改動範圍一覽

- `workspace.html`（新）：獨立工作區分頁，內含兩個 tab 與面板；載入 `data.js`、`hkbus-eta.js`、`cs2-xp.js`、`study.js`、`workspace.js`、`erosion.js`。
- `workspace.js`（新）：由 `study.js` 搬出的分頁切換（tab 點擊、鍵盤左右鍵、`#bus`／`#cs2` hash 深鏈、localStorage 記憶、hashchange）。
- `data.js`：`study.subjects` 加「⚒ 工作區」卡（喺「♪ 休息區」旁邊，`meta` 可直接寫卡片副標）；新增 `workspace` 頁首設定。
- `study.html`：移除 `#workspace` 分區、頁首「⚒ 工作區」錨點與 `hkbus-eta.js`／`cs2-xp.js` 載入（回復只載入 `data.js`＋`study.js`）。
- `study.js`：移除 `initWorkspace()`；新增 `PAGE === 'workspace'` 頁首分支；`renderHub()` 支援卡片 `meta` 覆寫。
- `index.html`／`script.js`：刪主頁 CS2 XP 區塊、`cs2-xp.js` 載入與導覽項目。
- `cs2-xp.js`／`hkbus-eta.js`：只更新頂部註解，邏輯不變。
- `style.css`：沿用先前新增的 `.wk*` 與 `.hkb*` 樣式（含手機版與 `prefers-reduced-motion`）。


## 部署到 Cloudflare（`.assetsignore` 很重要）

這個專案的 Cloudflare 設定是「**輸出目錄 = `.`**」（倉庫根目錄）。
也就是說 wrangler 會把**整個根目錄**都當成要上傳的靜態資產。

### 這會出什麼事

`.git` 資料夾裡有一個 **176 MB** 的 pack 檔，而 Cloudflare 對單一靜態資產的
上限是 **25 MiB**。所以部署會直接失敗：

```
Asset too large: .git/objects/pack/pack-xxxx.pack is larger than 25 MiB
```

### 解法：`.assetsignore`

在根目錄放一個 `.assetsignore`，格式跟 `.gitignore` 一樣。
wrangler **不會上傳**符合裡面規則的檔案。

```
.git
.git/
**/.git
**/.git/**
```

這樣就排除了 `.git`。**不需要改任何 Cloudflare 後台的設定。**

官方說明：[Workers Static Assets — Ignoring assets](https://developers.cloudflare.com/workers/static-assets/binding/#ignoring-assets)

> ⚠️ **這個檔案不能刪。** 刪掉之後下次部署又會因為 `.git` 太大而失敗。
> 而且它必須留在倉庫裡（不能只放在你本機）。

### 順便還排除了什麼

`.assetsignore` 裡除了 `.git`，也排除了這些**不是網站內容**的東西：

| 排除的 | 為什麼 |
| :-- | :-- |
| `steam-api-key.txt` | 你的 API 金鑰。雲端 clone 不會有它，但**萬一你在本機直接跑 wrangler**，這行可以擋住它被上傳 |
| `context/` | 小說原稿（本機才有；原始圖片／音樂素材已於 2027-01-01 清理） |
| `README.md`、`tools/` | 說明文件與抓資料的工具，不是網頁 |
| `update-website.bat` / `.ps1` | 只有你自己電腦上用得到 |
| `.gitignore`、`.assetsignore`、`wrangler.*` | 設定檔 |
| `*.pack`、`*.idx`、`*.log` | 雜項 |

### 部署後實際會上傳多少

用 `ignore` 套件（gitignore 語意的實作）實際算過：

```
會被上傳 = 88 個檔案，182.0 MB
超過 25 MiB 的 = 0
最大的一個 = history/s4-cold-war.pdf（18.45 MB）
```

Cloudflare 的 Static Assets **沒有總容量上限**，只限制單檔 25 MiB 和
檔案數（免費 20,000 / 付費 100,000）。所以這個規模完全沒問題。

來源：[Workers Platform Limits — Static Assets](https://developers.cloudflare.com/workers/platform/limits/#static-assets)

### 如果還是失敗

那就表示你的專案可能還是舊的 **Pages** 形式（不是 Workers static assets），
`Pages` 不讀 `.assetsignore`。這種情況要改後台設定，把「建置輸出目錄」
從 `.` 改成一個**子目錄**（例如把網站檔案全部搬進 `public/`），
這樣 `.git` 就不在資產目錄裡了。要做的話跟我說。


## 注意事項

**API 金鑰**：`steam-api-key.txt` 是你的私密金鑰。這個資料夾要上傳到 GitHub
或任何公開空間之前，**務必先刪掉或排除這個檔案**。網站本身（HTML/CSS/JS）
不會讀取它，只有 `tools/fetch-steam.mjs` 在你自己電腦上跑的時候會用到。

**版權**：頁尾已經註明「非官方頁面，與 Valve 及 Steam 無關」，
以及遊戲封面版權屬各自發行者。這幾行建議保留。

**瀏覽器支援**：用到 CSS Grid、`aspect-ratio`、`backdrop-filter`、
`IntersectionObserver`，在 2021 年之後的 Chrome / Edge / Firefox / Safari 都正常。

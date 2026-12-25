# 出題框架 Question Generation Framework v1.0

> 交俾其他 AI 出題前，先讀「[0. 點樣交俾其他 AI](#0-點樣交俾其他-ai)」；
> 佢只需要遵守本文件 + `question-pack.schema.json`，輸出一個嚴格 JSON 題包（question pack），
> 再用 `validate.mjs` 驗證，通過就可以 `--emit-english` 產生 `data-study.js` 嘅 `english.words` 陣列。

- **目前正式支援的 profile**：`english-spelling`（英文專區「主動拼寫特訓」）
- **框架版本**：`1.0`
- **相關檔案**：
  - `question-pack.schema.json` — 機器可讀 JSON Schema（Draft 2020-12）
  - `validate.mjs` — 零依賴驗證器＋English 轉接器
  - `example-pack.json` — 三題示例（foundation / standard / challenge 各一）
- **核心原則**：一題只考一個明確目標；答案唯一、可機檢；解釋一定講「點解」而唔係只repeat答案；
  輸出必須可以直接 `JSON.parse`，唔可以有人手加工。

---

## 0. 點樣交俾其他 AI

### 0.1 你需要提供嘅「出題簡報」（brief）

| 欄位 | 例子 | 備註 |
| :-- | :-- | :-- |
| `topic` | `環境` | 只可以用網站現有主題：`環境` / `科技` / `社會` / `教育` / `經濟`（新主題要同時改 `data-study.js` `english.topics`） |
| `tier` | `standard` 或 `mixed` | `foundation` / `standard` / `challenge`，或 `mixed` 平均分配 |
| `count` | `10` | 每個 pack 1–50 題；建議每 pack 5–20 題 |
| `avoid` | 已有 11 個 id（見下） | 唔好重複現有 `english.words` 嘅 `id` / 答案 |
| `notes` | 例如「針對 Paper 2 環境段落」 | 選填 |

現有 11 個 id（**唔可以重用**）：
`deteriorate`, `mitigate`, `sustainable`, `innovation`, `obsolete`, `inequality`,
`marginalised`, `curriculum`, `academic`, `inflation`, `subsidy`

### 0.2 複製呢段提示詞俾其他 AI

```text
你係 DSE 英文出題專員。請嚴格依照「出題框架 Question Generation Framework v1.0」
（文件：question-framework/README.md；JSON Schema：question-framework/question-pack.schema.json）
生成一個英文拼寫題包。

【出題簡報】
- subject / profile：english / english-spelling
- 主題（topic）：{{環境}}（只可用：環境、科技、社會、教育、經濟）
- 難度：{{standard}}（foundation / standard / challenge / mixed）
- 題數：{{10}}
- 其他要求：{{針對 DSE Paper 2 環境議題；避免以下現有 id：deteriorate, mitigate, sustainable, innovation, obsolete, inequality, marginalised, curriculum, academic, inflation, subsidy}}

【硬性規則】
1. 輸出只可以係一個 JSON 物件（UTF-8、嚴格 JSON）：唔可以有任何解釋文字、Markdown 標題、
   註解、trailing comma；如果平台強制 code fence，只可以用單一 ```json fence 包住。
2. 頂層欄位固定：frameworkVersion、packId、subject、profile、title、promptLocale、answerLocale、
   createdAt、generator、progressPolicy、topics、questions。
3. 每題欄位固定：id、type、tier、difficulty、topic、estimatedSeconds、prompt、answer、explanation。
   - id：細楷英文字母、數字、連字符，3–40 字元， pack 內唯一，唔可以同現有 id 重複。
   - type 固定 "spelling"；answer.canonical 用英式拼法細楷；其他可接受拼法放 answer.accept。
   - prompt.sentence 必須恰好有一個 ___（前後有空格），句子 6–28 個英文字，唔可以喺句子洩露答案。
   - 難度分級、collocations / upgrade / confusables / wrongTips 數量同長度限制完全跟框架。
4. 進度政策固定 progressPolicy = "spelling-mastery-v1"（答啱一題 correct +1、streak +1，
   streak ≥ 2 畢業；答錯 correct 不變、streak 歸零、3 題後重練）。
5. 出完之後，喺心裡逐項對照框架第 9 節檢查清單；唔好輸出檢查過程。
6. 而家只輸出題包 JSON。
```

### 0.3 收到題包之後

```powershell
cd "D:\My website"

# 1) 驗證（English 專區請加 --allowed-topics）
node question-framework/validate.mjs my-pack.json --allowed-topics "環境,科技,社會,教育,經濟"

# 2) 轉成 data-study.js 嘅 english.words 陣列（輸出純 JSON）
node question-framework/validate.mjs my-pack.json --allowed-topics "環境,科技,社會,教育,經濟" --emit-english > english-words.json

# 3) 將 english-words.json 入面嘅項目貼入 data-study.js → english.words（保留舊有項目）
```

驗證器會逐項檢查；有錯會以 `exit code 1` 結束並列出位置同原因，全過會印 `PACK_OK`。

---

## 1. 題包格式（Pack Envelope）

```json
{
  "frameworkVersion": "1.0",
  "packId": "english-env-standard-2026-12-25-01",
  "subject": "english",
  "profile": "english-spelling",
  "title": "環境議題 · 標準難度題包",
  "description": "針對 DSE Paper 2 環境段落的高頻動詞與形容詞。",
  "promptLocale": "zh-Hant-HK",
  "answerLocale": "en-GB",
  "createdAt": "2026-12-25",
  "generator": "ChatGPT / Claude / 其他 AI 名稱",
  "progressPolicy": "spelling-mastery-v1",
  "topics": ["環境"],
  "questions": []
}
```

| 欄位 | 必要 | 類型 | 限制 |
| :-- | :-- | :-- | :-- |
| `frameworkVersion` | ✅ | string | 固定 `"1.0"` |
| `packId` | ✅ | string | `^[a-z0-9][a-z0-9-]{3,63}$`，全站唯一，建議 `english-<topic>-<tier>-<YYYY-MM-DD>-<序號>` |
| `subject` | ✅ | string | 固定 `"english"` |
| `profile` | ✅ | string | 固定 `"english-spelling"` |
| `title` | ✅ | string | 2–80 字 |
| `description` | ❌ | string | ≤ 300 字 |
| `promptLocale` | ✅ | string | 固定 `"zh-Hant-HK"`（題目／解釋用繁體中文） |
| `answerLocale` | ✅ | string | 固定 `"en-GB"`（canonical 用英式拼法） |
| `createdAt` | ✅ | string | `YYYY-MM-DD`，有效日期 |
| `generator` | ✅ | string | 2–120 字，寫明模型／agent 名 |
| `progressPolicy` | ✅ | string | 固定 `"spelling-mastery-v1"`（見第 6 節） |
| `topics` | ✅ | string[] | 至少 1 個；必須包含所有題目用到的 `topic` |
| `questions` | ✅ | Question[] | 1–50 題 |

**嚴格輸出規則（Standardized Output）**

1. 只輸出**一個 JSON 物件**；唔可以有前後解釋、Markdown 標題、HTML 註解或 `//` 註解。
2. UTF-8、唔可以有 BOM、唔可以有 trailing comma；字串用雙引號；唔可以用單引號。
3. 如果平台強制用 code fence，只可以用**單一** ` ```json ` fence 包住整個物件，入面唔可以有其他文字。
4. 欄位順序跟上面例子（JSON 語意上唔影響，但方便 diff）；`questions` 按 tier（foundation → standard → challenge）再按 `id` 排序。
5. 同一個 pack 入面：`id`、`answer.canonical`、`prompt.sentence` 都唔可以重複（不分大小寫）。
6. 題數 1–50；`topics` 每個字串去重。

---

## 2. 題目欄位（Question Fields）

```json
{
  "id": "emphasise",
  "type": "spelling",
  "tier": "challenge",
  "difficulty": 4,
  "topic": "教育",
  "estimatedSeconds": 35,
  "prompt": {
    "meaning": "強調；着重指出",
    "partOfSpeech": "v.",
    "sentence": "Many educators ___ the importance of critical thinking in the classroom.",
    "translation": "許多教育工作者強調課堂上批判性思考的重要性。"
  },
  "answer": {
    "canonical": "emphasise",
    "accept": ["emphasize"]
  },
  "explanation": {
    "correct": "emphasise 係英式拼法（美式 emphasize），指特別強調某事；主語 Many educators 係複數，用原形 emphasise。",
    "wrongTips": [
      { "pattern": "emphasise → emphazise / emphasizes", "tip": "中間係 -pha-（ph 發 /f/），唔好寫成 -fa-；主語複數要用原形。" }
    ],
    "collocations": [
      { "phrase": "emphasise the importance of", "zh": "強調……的重要性" },
      { "phrase": "strongly emphasise", "zh": "大力強調" },
      { "phrase": "repeatedly emphasise", "zh": "反覆強調" }
    ],
    "upgrade": {
      "replaces": "say that something is important",
      "reason": "emphasise 一個字就表達到「強調」，更簡潔有力，適合 Paper 2 議論段落。"
    },
    "confusables": [
      { "word": "emphasis", "zh": "強調；重點（名詞）", "difference": "emphasis 係名詞，常用 place emphasis on；emphasise 係動詞，直接接受詞。" },
      { "word": "emphatic", "zh": "強調的；斬釘截鐵的（形容詞）", "difference": "emphatic 係形容詞，修飾名詞或作表語；emphasise 係動詞，表示動作。" }
    ],
    "memoryHook": "emphasis（名詞）→ emphasise（動詞）：-is 變 -ise，好似 realise / organise。"
  }
}
```

| 欄位 | 必要 | 類型 | 限制／說明 |
| :-- | :-- | :-- | :-- |
| `id` | ✅ | string | `^[a-z][a-z0-9-]{2,39}$`；全站唯一、永久不變（改 id 會令舊進度失效）；建議直接用 canonical 字（如 `emphasise`） |
| `type` | ✅ | string | v1 固定 `"spelling"`（其他題型係預留擴充，見第 10 節） |
| `tier` | ✅ | string | `foundation` / `standard` / `challenge`（見第 3 節） |
| `difficulty` | ✅ | integer | 1–5，必須落入 tier 對應範圍：foundation 1–2、standard 3、challenge 4–5 |
| `topic` | ✅ | string | 必須在 pack `topics` 內；English 專區只可用 `環境` / `科技` / `社會` / `教育` / `經濟` |
| `estimatedSeconds` | ✅ | integer | 10–60；tier 對應範圍見第 3 節 |
| `prompt.meaning` | ✅ | string | 繁體中文釋義，1–40 字；**唔可以出現答案英文字** |
| `prompt.partOfSpeech` | ✅ | string | 只可用：`n.` / `v.` / `adj.` / `adv.` / `phr.` / `n./v.` / `adj./adv.` |
| `prompt.sentence` | ✅ | string | 挖空例句：**恰好一個 `___`**（三個底線、前後有空格），6–28 個英文字；唔可以包含答案或 `accept` 任何拼法（word boundary 計） |
| `prompt.translation` | ❌ | string | 例句繁中翻譯；有就 4–80 字，唔可以包含 `___` |
| `answer.canonical` | ✅ | string | 細楷英式拼法 `^[a-z][a-z-]{1,24}[a-z]$`；單字（唔好空格、唔好標點）；英式 -ise 優先，美式變體放 `accept` |
| `answer.accept` | ❌ | string[] | 最多 4 個、去重、唔可以等於 canonical；**只可以放拼法變體**（英／美拼法、可接受異體），唔可以放同義詞 |
| `explanation.correct` | ✅ | string | 12–300 字；1–2 句：點解係呢個答案＋題目語境嘅文法／搭配理由；必須包含 canonical 字 |
| `explanation.wrongTips` | 按 tier | object[] | `{ pattern, tip }`；`pattern` 1–80 字（常見錯拼／混淆），`tip` 8–160 字（記法或分辨方法）；數量見第 3 節 |
| `explanation.collocations` | ✅ | object[] | `{ phrase, zh }`；`phrase` 必須包含 canonical 完整單字（whole word），`zh` 2–40 字；數量見第 3 節 |
| `explanation.upgrade` | ✅ | object | `{ replaces, reason }`；`replaces` 係被取代嘅較簡單／較口語講法（唔可以等於 canonical），`reason` ≥ 8 字講明語域／精準度／寫作好處 |
| `explanation.confusables` | ✅ | object[] | `{ word, zh, difference }`；`word` ≠ canonical、唔可以同 `accept` 重複；`zh` 2–40 字；`difference` ≥ 12 字明確講出用法／詞性／意思差別；數量見第 3 節 |
| `explanation.memoryHook` | ❌ | string | 8–160 字記憶法（字根、諧音、聯想），建議 challenge 題必填 |

**其他內容規則**

- 一題只考**一個**字；`answer.canonical` 必須係 DSE（Paper 1–3，尤其 Paper 2 寫作）合理會用到嘅字，
  唔好用專有名詞、品牌、人名、超技術術語或已過時嘅字。
- 答案要由例句語境唯一決定：唔可以同一句同時合理填兩個以上嘅字（除非兩個都列入 `accept`，
  但 `accept` 只限拼法變體，所以同義詞情況應該改寫句子）。
- 例句用中性、學術／時事語境（環境、科技、社會、教育、經濟），避免私人資料、政治敏感內容、
  暴力、歧視或廣告；英式拼法、正式書面語。
- 釋義、翻譯、解釋一律繁體中文（香港用語），英文詞性用 `n.` / `v.` / `adj.` 等縮寫。
- 解釋卡只會在用戶提交後顯示：`prompt` 任何欄位都唔可以洩露答案（記憶法、collocations、upgrade
  可以包含答案，因為屬於 `explanation`）。

---

## 3. 難度分級（Difficulty Tiers）

| tier | difficulty | estimatedSeconds | 揀字標準（DSE 相關度） | 例句要求 | collocations | confusables | wrongTips | 解釋要求 |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `foundation` 基礎 | 1–2 | 10–25 | 高頻核心字：Paper 2 常用動詞／形容詞／名詞；拼法規則、少於 12 個字母為佳；中文釋義直接 | 6–16 字；單一子句或簡單複句；語境提示充足（時間、主語、搭配） | 2–3 個 | 1–2 個 | 0–1 個（可選） | 直接講詞義＋詞性；collocations 用高頻搭配；upgrade 取代最常見嘅口語字 |
| `standard` 標準 | 3 | 20–35 | 中頻但 DSE 寫作加分字：抽象概念、社會／科技議題動詞與形容詞；有固定介詞／副詞搭配 | 8–22 字；一個從句或對比結構；需要理解上下文才確定詞形 | 2–4 個 | 2–3 個 | 1–2 個 | 講清語境文法（時態／語態／詞性）＋1 個常見錯拼或混淆；upgrade 講明語域提升 |
| `challenge` 挑戰 | 4–5 | 30–60 | 低頻但 DSE 合理可用的精準字：近義詞辨析、拼寫陷阱（雙寫字母、無聲字母、-ise/-ence/-ance）、學術動詞 | 12–28 字；複合句、讓步／因果／條件結構；答案依賴搭配而非直譯 | 3–4 個 | 2–3 個 | 1–2 個（至少 1 個講拼寫陷阱或詞性混淆） | 講清 nuance、搭配限制、常見中式英文誤用；memoryHook 建議必填；confusables 要包含詞性相同但意思／用法不同嘅字 |

**分級判斷口訣**

1. **Foundation**：睇中文釋義就幾乎一定識；錯通常係串錯，唔係唔識用。
2. **Standard**：識個字但未必用啱搭配／詞形；例句要提供足夠語境。
3. **Challenge**：識字面意思都未必識分辨近義詞或詞性；干擾項要「似」但用法有明確分別。

同一 pack 如果係 `mixed`，建議 foundation : standard : challenge ≈ 4 : 4 : 2 或 3 : 4 : 3，並平均分配去 `topics`。

---

## 4. 答案格式（Answer Format）

- **Canonical**：英式拼法、細楷、原形（lemma）；例如 `emphasise`、`marginalised`、`deteriorate`。
  唔好用 `Emphasise`、`emphasise.`、`to emphasise`、`emphasise/emphasize`。
- **可接受變體**：只放喺 `answer.accept`，例如 `emphasise` 的 `accept: ["emphasize"]`；
  上限 4 個；唔可以重複；唔可以包含 canonical 本身。
- **比對規則**（`english.js` `isCorrectAnswer` / `normalizeSpelling`，框架沿用）：
  1. 去除前後空格 → 轉細楷；
  2. 尾碼互通：`-isation(s)` ↔ `-ization(s)`、`-ised` ↔ `-ized`、`-ising` ↔ `-izing`、
     `-ises` ↔ `-izes`、`-ise` ↔ `-ize`（所以 `marginalised` 打 `marginalized` 都算啱）；
  3. 再逐個比對 `canonical` 同 `accept[]`；中咗任何一個都算正確。
- **唯一性**：例句語境下只可以有一個正確答案；如果一個同義詞都講得通，改寫句子。
- **防洩露**：`prompt.sentence` 唔可以出現答案（包括 `accept` 變體）任何完整單字；
  `prompt.meaning` 唔可以出現答案英文字；例句只可以有一個 `___`。
- **詞形**：如果考的是屈折形式（例如過去式），canonical 就要寫該形式，並在 `explanation.correct`
  解釋點解用呢個形式；但 v1 英文拼寫特訓預設考原形，建議例句用 `to` / `should` / `can` / 複數主語等
  令答案保持原形。
- **唔收錄**：拼法一樣但意思唔同嘅字（例如 `lead` 兩個讀音）除非句子語境完全唯一；
  英式／美式都可以但只可有一個 canonical（英式），另一個入 `accept`。

---

## 5. 解釋格式（Explanation Format）

`explanation` 係用戶提交後「寫作升級復盤卡」同未來 AI 回饋嘅資料來源，每個欄位都有固定用途：

| 欄位 | 用途 | 格式 | 好例子 | 唔好 |
| :-- | :-- | :-- | :-- | :-- |
| `correct` | 答對後解釋 | 1–2 句；「詞義＋題目語境文法／搭配」；必須包含 canonical | `conserve 係動詞，指節約使用資源；should 後面用原形 conserve。` | `conserve 就係答案。`（無解釋）／只 repeat 中文釋義 |
| `wrongTips[]` | 答錯／常見錯法提示 | `{ pattern, tip }`；`pattern` 寫「錯 → 正」或「混淆字對」；`tip` 講記法或分辨方法 | `{ "pattern": "conserve → concern", "tip": "concern 係關心；conserve 多咗 -se，記 con + serve。" }` | 只寫「串錯咗」；tip 無記法又無分辨點 |
| `collocations[]` | 地道配搭（復盤卡藍格） | `{ phrase, zh }`；`phrase` 必須含 canonical 完整單字；phrasal verb／介詞搭配要自然 | `{ "phrase": "conserve water", "zh": "節約用水" }` | `{ "phrase": "use conserve", "zh": "使用節約" }`（中式英文）／phrase 唔含 canonical |
| `upgrade` | 寫作升級（金格） | `{ replaces, reason }`；`replaces` 係學生常寫嘅較低階講法；`reason` 講語域／精準度／簡潔 | `{ "replaces": "carry out", "reason": "implement 更正式，常用於政策與計劃。" }` | `replaces` 等於答案；reason 只寫「更高級」 |
| `confusables[]` | 易混淆字（紅格） | `{ word, zh, difference }`；word 唔可以係自己或 accept 變體；difference 要講清詞性／意思／用法差別 | `{ "word": "complement", "zh": "補充；襯托", "difference": "complement 指補足整體；implement 指實行計劃。" }` | `{ word: "emphasise" }`（自己）／difference 只寫「唔同意思」 |
| `memoryHook` | 記憶法（選填，challenge 建議填） | 字根／諧音／聯想，8–160 字；可以包含答案 | `im-（入）＋ ple（填滿）＋ -ment：把計劃填入現實 → 實施。` | 無關聯想或包含錯誤字源當事實 |

**解釋語言**：繁體中文（香港用語）為主，英文只出現喺要考嘅字、對比字、搭配同詞性標籤。

---

## 6. 進度觸發條件（Progress-Trigger Conditions）

`progressPolicy = "spelling-mastery-v1"`（對應 `english.js` 現行實作）：

### 6.1 每題狀態（`progress[wordId]`）

```json
{ "correct": 0, "wrong": 0, "streak": 0, "mastered": false }
```

### 6.2 觸發表

| 事件 | `correct` | `wrong` | `streak` | `mastered` | 重練佇列 | 進度條 |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| **答對**（正規化後命中 `canonical` 或 `accept`） | **+1** | 不變 | **+1** | 當 `streak >= 2` 時 `true` | 唔加 | **即時 +** |
| **答錯**（任何其他非空答案） | 不變 | +1 | **歸零** | 維持 `false` | 加入，`retryAfterQuestions = 3` 題後再出 | 唔會因答錯而升；若 streak 歸零，需要嘅答對次數回升，百分比可能略跌 |
| 只撳「提示」／「揭曉」／重播發音／切主題／重載頁面 | 不變 | 不變 | 不變 | 不變 | 不變 | 不變 |
| 空答案提交 | 不觸發（直接忽略） | — | — | — | — | — |
| 已提交後再撳提交／再按 Enter | 不重複計（`submitted` 鎖） | — | — | — | — | — |
| 已畢業（`mastered: true`） | 唔會再出題 | — | — | — | 自動清走 | 已計入掌握 |

### 6.3 進度條公式（v19 起）

```text
masterStreak = 2（可改 data-study.js → english.masterStreak）
correct      = Σ 所有字 progress[id].correct（累計答對次數）
need         = Σ 未掌握字 max(0, masterStreak − min(masterStreak, streak))
pct          = 全部字已掌握 ? 100 : round(correct / (correct + need) × 100) （上限 99）
```

- **每答啱一題**：`correct +1`、`need` 減 1（或該字畢業時 `need` 由 1 變 0），所以 `pct` **即時上升**；
  唔使等連續答啱 2 次或切主題。
- **答錯**：`correct` 唔變；如果該字之前已有 streak，`streak` 歸零會令 `need` +1，`pct` 可能微跌（合理反映要重新累積）。
- **100%**：只有全部字 `mastered: true`（`need = 0`）先會出現；即使累計答對次數超過 `總字數 × 2`，
  只要仍有字未掌握，都唔會提早 100%。
- **即時更新**：提交後先 `saveCache()`、即時重畫進度（`renderFilter()`），再非同步上傳；
  唔使等雲端回應或重新載入。
- **持久化**：本機 `localStorage['ciallo:english:v1']`；登入後同步到雲端
  `english/progress.json`（R2，經 Worker `/store`）。跨裝置載入以雲端為準。
- **重練**：答錯嘅字會加入 `pendingQueue`，`dueAfter = askedSince + retryAfterQuestions + 1`
  （`retryAfterQuestions` 預設 3）；到期後只會在当前主題、未畢業嘅前提下優先再出。
- **畢業**：`streak >= masterStreak` → `mastered = true`，之後 `eligible()` 唔會再抽中，
  並由 `pendingQueue` 清走。

> 出題 AI **唔使**自己實作呢套邏輯；佢只需要知道：所有題目共用 `spelling-mastery-v1`。
> 如果將來要改 `masterStreak` / `retryAfter`，只改 `data-study.js` 嘅 `english` 設定，
> 並同步更新本節同 `validate.mjs` 嘅常數。

---

## 7. 標準化輸出格式要求（給其他 AI 的硬性規格）

1. **只輸出一個 JSON 物件**（strict JSON）；唔可以有解釋、前言、後語、Markdown 標題或註解。
2. 如果一定要 code fence：只准**一個** ` ```json ` … ` ``` `，前後唔可以有其他字元。
3. 使用雙引號、UTF-8、無 BOM、無 trailing comma、無 `NaN` / `Infinity` / 單引號 / 未轉義換行。
4. 欄位名、層級、enum 值**完全**跟本文件同 `question-pack.schema.json`；唔可以自創欄位（`additionalProperties: false`）。
5. 所有必要欄位都要有；`accept`、`translation`、`memoryHook`、`description` 冇用就**省略**，唔好寫 `null` 或空陣列充數。
6. 題目排序：tier（foundation → standard → challenge），同 tier 內按 `id` 字母序。
7. 同一 pack：`id`、`answer.canonical`、`prompt.sentence` 各自唯一。
8. 自我檢查（唔使輸出過程）：
   - [ ] 每個 `id` / canonical 冇同現有 `english.words` 重複
   - [ ] 每題 `topic` 喺 pack `topics` 內，而且係 English 專區五個主題之一
   - [ ] `tier`、`difficulty`、`estimatedSeconds`、collocations / confusables / wrongTips 數量符合第 3 節
   - [ ] 例句恰好一個 `___`、6–28 字、冇答案洩露
   - [ ] `correct` 包含 canonical 並解釋語境文法
   - [ ] `collocations[].phrase` 全部含 canonical 完整單字
   - [ ] `upgrade.replaces` 唔等於答案；`confusables[].word` 唔等於答案亦唔喺 `accept`
   - [ ] 全部繁體中文、英式拼法、無重複題目
9. 建議一個 pack 5–20 題；一次過生成超過 30 題請拆成多個 pack（每個 pack 一個 `packId`）。

---

## 8. 同網站對接（English 專區）

| 框架欄位 | `data-study.js` → `english.words[]` | 備註 |
| :-- | :-- | :-- |
| `id` | `id` | 永久不變 |
| `answer.canonical` | `word` | 顯示答案、發音、比對基準 |
| `prompt.meaning` | `zh` | 中文釋義 |
| `prompt.partOfSpeech` | `pos` | 詞性 |
| `topic` | `topic` | 對應 `english.topics[].name` |
| `prompt.sentence` | `example` | 必須有 `___` |
| `explanation.collocations[].phrase` | `collocations[]` | 只取 `phrase`（字串） |
| `explanation.upgrade` | `upgrade` | 轉成字串：`取代 "<replaces>"：<reason>` |
| `explanation.confusables[]` | `confusable[]` | 轉成 `{ w: word, zh: zh }`（`difference` 保留喺 pack） |
| `answer.accept[]` | `accept[]` | 冇就唔輸出 |
| `tier` / `difficulty` | 一併輸出（`english.js` 暫時忽略，預留篩選用） |  |
| `explanation.correct` / `wrongTips` / `memoryHook` / `prompt.translation` | 保留喺 pack JSON；`english.words` 暫時唔收錄 | 將來 AI 回饋／復盤可用 |

`validate.mjs --emit-english` 會自動做以上轉換。`english.js` 目前支援嘅 `upgrade` 係字串或 `{ w, zh }`；
`confusable` 支援字串或 `{ w, zh }`；`english.js` 會自動過濾自己。

**加新主題**：`data-study.js` → `english.topics` 加 `{ "name": "新主題", "icon": "✨" }`，
同時 update UI chips；English 驗證命令嘅 `--allowed-topics` 亦要加。

**題目 id 唔可以改**：`id` 係 `progress` 嘅 key，改咗等於新字，舊進度會對唔上。

---

## 9. 驗證（validate.mjs）

```powershell
node question-framework/validate.mjs question-framework/example-pack.json --allowed-topics "環境,科技,社會,教育,經濟"
# → ✓ … 3 題全部通過 / PACK_OK

node question-framework/validate.mjs my-pack.json --allowed-topics "環境,科技,社會,教育,經濟" --emit-english > english-words.json
# → stdout 只輸出 english.words 陣列 JSON；摘要／錯誤去 stderr
```

驗證器檢查範圍（零依賴，Node 18+）：

- JSON 語法、禁止 code fence／BOM、頂層與每題欄位白名單、必要欄位、型別、enum、pattern、長度；
- `createdAt` 有效日期；`packId` 格式；`pack.topics` 非空、去重、包含所有題目 `topic`；`--allowed-topics` 限制；
- `questions` 1–50；`id` / `canonical` / `sentence` 去重；`accept` 重複／等於 canonical；
- tier ↔ difficulty / estimatedSeconds / collocations / confusables / wrongTips 數量；
- 例句恰好一個 `___`、6–28 英文字、無答案或 accept 變體洩露；
- `prompt.meaning` 無英文答案；`prompt.translation` 無 `___`；
- `explanation.correct` 包含 canonical；collocations 每句含 canonical 完整單字、無重複；
- `upgrade.replaces` ≠ canonical；confusables word ≠ canonical、不在 accept、無重複、difference 長度夠；
- wrongTips pattern / tip 長度；
- 錯誤逐條列出 `路徑：原因`，任何一項失敗即 `exit 1`。

**常見錯誤 → 修正**

| 錯誤訊息 | 原因 | 修正 |
| :-- | :-- | :-- |
| `唔可以用 Markdown code fence` | AI 回覆包住 ```json | 叫佢只輸出 JSON，或自己刪走 fence 再驗 |
| `tier 對應唔到 difficulty` | 例如 standard 填 4 | 跟第 3 節改返 3 |
| `collocations 數量不符` | foundation 少過 2 個 | 補夠或升級 tier |
| `collocation 唔包含答案` | `implement` 寫咗 `carrying out` | phrase 要含 canonical 原形 |
| `例句洩露答案` | sentence 出現 `conserve` | 改寫做 `___` 或者換字 |
| `confusable 唔可以係答案或 accept 變體` | confuse 自己／美式變體 | 換另一個真正易混淆字 |
| `upgrade.replaces 唔可以等於答案` | 直接寫咗答案 | 寫原本較低階講法，例如 `carry out` |

---

## 10. 擴充（其他科目／題型）

核心 envelope（`frameworkVersion` / `packId` / `subject` / `profile` / `questions`）向後兼容；
v1 只實作 `subject: "english"` + `profile: "english-spelling"`（`type: "spelling"`）。
要加其他題型（例如 `mcq`、`cloze`、`short`）或科目：

1. 新增一個 profile（例如 `chinese-mcq`）同相應 JSON Schema（可 copy 本 schema 改 `$defs`）；
2. 題目共用核心欄位 `id` / `type` / `tier` / `difficulty` / `topic` / `prompt` / `answer` / `explanation`；
   題型專屬資料放 `prompt` / `answer` / `explanation` 子欄位（例如 MCQ：`prompt.stem`、`prompt.options[4]`、
   `answer.index`、`explanation.distractors[].whyWrong`）；
3. 進度政策另立 policy id（例如 `mcq-first-try-v1`），必須喺文件寫清楚觸發表同公式；
4. `validate.mjs` 加分支（或另寫 validator）；English profile 嘅檢查唔好放寬。

---

## 11. 快速示例（最小合法題目）

見 `example-pack.json`（可直接跑驗證器）。最小合法單題：

```json
{
  "id": "conserve",
  "type": "spelling",
  "tier": "foundation",
  "difficulty": 1,
  "topic": "環境",
  "estimatedSeconds": 15,
  "prompt": {
    "meaning": "節約使用；保護（自然資源）",
    "partOfSpeech": "v.",
    "sentence": "We should ___ water during the dry season.",
    "translation": "旱季期間我們應該節約用水。"
  },
  "answer": { "canonical": "conserve" },
  "explanation": {
    "correct": "conserve 係動詞，指節約使用資源、避免浪費；should 後面用原形 conserve。",
    "collocations": [
      { "phrase": "conserve water", "zh": "節約用水" },
      { "phrase": "conserve energy", "zh": "節約能源" }
    ],
    "upgrade": {
      "replaces": "save",
      "reason": "conserve 更正式，強調有意識地保護資源，適合 Paper 2 環境議題。"
    },
    "confusables": [
      { "word": "preserve", "zh": "保存；保護（維持原狀）", "difference": "preserve 強調保持原狀；conserve 強調節約使用、避免浪費。" }
    ]
  }
}
```

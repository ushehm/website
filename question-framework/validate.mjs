#!/usr/bin/env node
/* ============================================================================
 *  question-framework/validate.mjs — 出題框架 v1.0 驗證器（零依賴，Node 18+）
 * ----------------------------------------------------------------------------
 *  用法：
 *    node question-framework/validate.mjs <pack.json> [--allowed-topics "環境,科技,社會,教育,經濟"]
 *    node question-framework/validate.mjs <pack.json> --allowed-topics "..." --emit-english > english-words.json
 *
 *  只驗證、唔會改任何檔案；--emit-english 會將通過驗證嘅題包轉成
 *  data-study.js → english.words 嘅 JSON 陣列（stdout 只出 JSON，摘要去 stderr）。
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';

const FRAMEWORK_VERSION = '1.0';
const PROGRESS_POLICY = 'spelling-mastery-v1';
const POS = new Set(['n.', 'v.', 'adj.', 'adv.', 'phr.', 'n./v.', 'adj./adv.']);
const TIER_RULES = {
  foundation: { diff: [1, 2], sec: [10, 25], colloc: [2, 3], conf: [1, 2], tips: [0, 1] },
  standard: { diff: [3, 3], sec: [20, 35], colloc: [2, 4], conf: [2, 3], tips: [1, 2] },
  challenge: { diff: [4, 5], sec: [30, 60], colloc: [3, 4], conf: [2, 3], tips: [1, 2] }
};
const WORD_RE = /^[a-z][a-z-]{1,24}$/;
const ID_RE = /^[a-z][a-z0-9-]{2,39}$/;
const PACK_ID_RE = /^[a-z0-9][a-z0-9-]{3,63}$/;

const errors = [];
function err(p, msg) { errors.push({ path: p, msg }); }
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function isStr(v) { return typeof v === 'string'; }
function isInt(v) { return Number.isInteger(v); }
function len(v) { return typeof v === 'string' ? [...v].length : 0; }
function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function containsWord(text, word) {
  return new RegExp('(^|[^a-z])' + escRe(word) + '($|[^a-z])', 'i').test(String(text));
}
function checkKeys(obj, allowed, required, p) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) err(p + '.' + k, '唔識呢個欄位（additionalProperties: false；多咗就刪走）');
  }
  for (const k of required) {
    if (!(k in obj) || obj[k] === undefined) err(p, '缺少必要欄位「' + k + '」');
  }
}
function checkString(v, p, min, max) {
  if (!isStr(v)) { err(p, '要係字串'); return false; }
  const n = len(v);
  if (n < min || n > max) { err(p, '長度要 ' + min + '–' + max + ' 字（而家 ' + n + '）'); return false; }
  return true;
}
function checkRange(v, p, range, label) {
  if (!isInt(v)) { err(p, '要係整數'); return false; }
  if (v < range[0] || v > range[1]) {
    const want = range[0] === range[1] ? String(range[0]) : (range[0] + '–' + range[1]);
    err(p, label + ' 要 ' + want + '（而家 ' + v + '）');
    return false;
  }
  return true;
}
function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function validatePack(pack, allowedTopics) {
  if (!isObj(pack)) { err('$', '頂層要係 JSON 物件'); return; }
  const TOP_KEYS = ['frameworkVersion', 'packId', 'subject', 'profile', 'title', 'description',
    'promptLocale', 'answerLocale', 'createdAt', 'generator', 'progressPolicy', 'topics', 'questions'];
  const TOP_REQ = ['frameworkVersion', 'packId', 'subject', 'profile', 'title', 'promptLocale',
    'answerLocale', 'createdAt', 'generator', 'progressPolicy', 'topics', 'questions'];
  checkKeys(pack, TOP_KEYS, TOP_REQ, '$');

  if ('frameworkVersion' in pack && pack.frameworkVersion !== FRAMEWORK_VERSION) err('$.frameworkVersion', '固定要 "' + FRAMEWORK_VERSION + '"');
  if ('packId' in pack && (!isStr(pack.packId) || !PACK_ID_RE.test(pack.packId))) err('$.packId', '要符合 ' + PACK_ID_RE);
  if ('subject' in pack && pack.subject !== 'english') err('$.subject', 'v1 只支援 "english"');
  if ('profile' in pack && pack.profile !== 'english-spelling') err('$.profile', 'v1 只支援 "english-spelling"');
  if ('title' in pack) checkString(pack.title, '$.title', 2, 80);
  if ('description' in pack) checkString(pack.description, '$.description', 1, 300);
  if ('promptLocale' in pack && pack.promptLocale !== 'zh-Hant-HK') err('$.promptLocale', '固定要 "zh-Hant-HK"');
  if ('answerLocale' in pack && pack.answerLocale !== 'en-GB') err('$.answerLocale', '固定要 "en-GB"');
  if ('createdAt' in pack && (!isStr(pack.createdAt) || !validDate(pack.createdAt))) err('$.createdAt', '要係有效日期 YYYY-MM-DD');
  if ('generator' in pack) checkString(pack.generator, '$.generator', 2, 120);
  if ('progressPolicy' in pack && pack.progressPolicy !== PROGRESS_POLICY) err('$.progressPolicy', '固定要 "' + PROGRESS_POLICY + '"');

  /* topics */
  const topics = pack.topics;
  const topicSet = new Set();
  if (!Array.isArray(topics) || topics.length < 1) {
    err('$.topics', '要係至少 1 個主題嘅陣列');
  } else {
    topics.forEach((t, i) => {
      if (!isStr(t) || len(t) < 1 || len(t) > 20) { err('$.topics[' + i + ']', '要係 1–20 字字串'); return; }
      if (topicSet.has(t)) err('$.topics[' + i + ']', '主題重複：' + t);
      topicSet.add(t);
    });
  }
  const allowedSet = allowedTopics ? new Set(allowedTopics) : null;
  if (allowedSet) {
    topicSet.forEach((t) => { if (!allowedSet.has(t)) err('$.topics', '主題「' + t + '」唔喺允許清單：' + [...allowedSet].join('、')); });
  }

  /* questions */
  const qs = pack.questions;
  if (!Array.isArray(qs)) { err('$.questions', '要係陣列'); return; }
  if (qs.length < 1 || qs.length > 50) err('$.questions', '題數要 1–50（而家 ' + qs.length + '）');

  const Q_KEYS = ['id', 'type', 'tier', 'difficulty', 'topic', 'estimatedSeconds', 'prompt', 'answer', 'explanation'];
  const Q_REQ = Q_KEYS.slice();
  const seenId = new Set();
  const seenWord = new Set();
  const seenSentence = new Set();

  qs.forEach((q, idx) => {
    const P = '$.questions[' + idx + ']';
    if (!isObj(q)) { err(P, '要係物件'); return; }
    checkKeys(q, Q_KEYS, Q_REQ, P);

    /* id / type / tier / difficulty / topic / seconds */
    if ('id' in q) {
      if (!isStr(q.id) || !ID_RE.test(q.id)) err(P + '.id', '要符合 ' + ID_RE);
      else if (seenId.has(q.id)) err(P + '.id', 'id 重複：' + q.id);
      else seenId.add(q.id);
    }
    if ('type' in q && q.type !== 'spelling') err(P + '.type', 'v1 固定 "spelling"');
    const rule = TIER_RULES[q.tier];
    if ('tier' in q && !rule) err(P + '.tier', '只可以係 foundation / standard / challenge');
    if ('difficulty' in q && rule) checkRange(q.difficulty, P + '.difficulty', rule.diff, q.tier + ' difficulty');
    if ('estimatedSeconds' in q && rule) checkRange(q.estimatedSeconds, P + '.estimatedSeconds', rule.sec, q.tier + ' estimatedSeconds');
    if ('topic' in q) {
      if (!isStr(q.topic) || !q.topic) err(P + '.topic', '要係非空字串');
      else if (topicSet.size && !topicSet.has(q.topic)) err(P + '.topic', '「' + q.topic + '」唔喺 pack.topics 入面');
    }

    /* answer */
    let canonical = '';
    let accept = [];
    if (isObj(q.answer)) {
      checkKeys(q.answer, ['canonical', 'accept'], ['canonical'], P + '.answer');
      if ('canonical' in q.answer) {
        if (!isStr(q.answer.canonical) || !WORD_RE.test(q.answer.canonical)) {
          err(P + '.answer.canonical', '要係細楷英文字（可含連字符），3–26 字元：' + WORD_RE);
        } else {
          canonical = q.answer.canonical;
          if (seenWord.has(canonical)) err(P + '.answer.canonical', '答案重複：' + canonical);
          else seenWord.add(canonical);
        }
      }
      if ('accept' in q.answer) {
        const acc = q.answer.accept;
        if (!Array.isArray(acc) || acc.length < 1 || acc.length > 4) {
          err(P + '.answer.accept', '要係 1–4 個拼法變體嘅陣列（冇就省略）');
        } else {
          const set = new Set();
          acc.forEach((a, i) => {
            const AP = P + '.answer.accept[' + i + ']';
            if (!isStr(a) || !WORD_RE.test(a)) { err(AP, '要係細楷英文字（可含連字符），3–26 字元'); return; }
            if (canonical && a === canonical) err(AP, '唔可以等於 canonical');
            if (set.has(a)) err(AP, '重複：' + a);
            set.add(a);
          });
          accept = acc.filter((a) => isStr(a));
        }
      }
    } else if ('answer' in q) err(P + '.answer', '要係物件');

    /* prompt */
    if (!isObj(q.prompt)) {
      if ('prompt' in q) err(P + '.prompt', '要係物件');
    } else {
      checkKeys(q.prompt, ['meaning', 'partOfSpeech', 'sentence', 'translation'], ['meaning', 'partOfSpeech', 'sentence'], P + '.prompt');
      if ('meaning' in q.prompt && checkString(q.prompt.meaning, P + '.prompt.meaning', 1, 40)) {
        if (q.prompt.meaning.includes('___')) err(P + '.prompt.meaning', '唔可以有 ___');
        if (canonical && containsWord(q.prompt.meaning, canonical)) err(P + '.prompt.meaning', '唔可以洩露答案英文字');
      }
      if ('partOfSpeech' in q.prompt && !POS.has(q.prompt.partOfSpeech)) {
        err(P + '.prompt.partOfSpeech', '只可以用：' + [...POS].join(' / '));
      }
      if ('sentence' in q.prompt) {
        const s = q.prompt.sentence;
        if (checkString(s, P + '.prompt.sentence', 12, 200)) {
          const blanks = (s.match(/___/g) || []).length;
          if (blanks !== 1) err(P + '.prompt.sentence', '必須恰好一個 ___（而家 ' + blanks + ' 個）');
          else if (!/(^|\s)___(?=\s|$)/.test(s)) err(P + '.prompt.sentence', '___ 前後要有空格');
          const tokens = s.trim().split(/\s+/).filter(Boolean);
          if (tokens.length < 6 || tokens.length > 28) err(P + '.prompt.sentence', '例句要 6–28 個英文字（而家 ' + tokens.length + '）');
          if (canonical && containsWord(s, canonical)) err(P + '.prompt.sentence', '例句洩露答案：' + canonical);
          accept.forEach((a) => { if (containsWord(s, a)) err(P + '.prompt.sentence', '例句洩露 accept 變體：' + a); });
          const norm = s.trim().replace(/\s+/g, ' ').toLowerCase();
          if (seenSentence.has(norm)) err(P + '.prompt.sentence', '例句重複');
          else seenSentence.add(norm);
        }
      }
      if ('translation' in q.prompt && checkString(q.prompt.translation, P + '.prompt.translation', 4, 80)) {
        if (q.prompt.translation.includes('___')) err(P + '.prompt.translation', '唔可以有 ___');
      }
    }

    /* explanation */
    const ex = q.explanation;
    if (!isObj(ex)) {
      if ('explanation' in q) err(P + '.explanation', '要係物件');
      return;
    }
    checkKeys(ex, ['correct', 'wrongTips', 'collocations', 'upgrade', 'confusables', 'memoryHook'],
      ['correct', 'collocations', 'upgrade', 'confusables'], P + '.explanation');
    if ('correct' in ex && checkString(ex.correct, P + '.explanation.correct', 12, 300)) {
      if (canonical && ex.correct.toLowerCase().indexOf(canonical.toLowerCase()) < 0) {
        err(P + '.explanation.correct', '要包含答案「' + canonical + '」');
      }
    }

    /* wrongTips */
    if ('wrongTips' in ex) {
      const wt = ex.wrongTips;
      if (!Array.isArray(wt) || wt.length < 1 || wt.length > 2) {
        err(P + '.explanation.wrongTips', '要係 1–2 個物件嘅陣列（冇就省略，唔好寫空陣列）');
      } else if (rule && wt.length > rule.tips[1]) {
        err(P + '.explanation.wrongTips', q.tier + ' 最多 ' + rule.tips[1] + ' 個（而家 ' + wt.length + '）');
      } else if (rule && wt.length < rule.tips[0]) {
        err(P + '.explanation.wrongTips', q.tier + ' 最少 ' + rule.tips[0] + ' 個（而家 ' + wt.length + '）');
      }
      if (Array.isArray(wt)) {
        wt.forEach((w, i) => {
          const WP = P + '.explanation.wrongTips[' + i + ']';
          if (!isObj(w)) { err(WP, '要係物件'); return; }
          checkKeys(w, ['pattern', 'tip'], ['pattern', 'tip'], WP);
          if ('pattern' in w) checkString(w.pattern, WP + '.pattern', 1, 80);
          if ('tip' in w) checkString(w.tip, WP + '.tip', 8, 160);
        });
      }
    } else if (rule && rule.tips[0] > 0) {
      err(P + '.explanation.wrongTips', q.tier + ' 需要 ' + rule.tips[0] + '–' + rule.tips[1] + ' 個 wrongTips');
    }

    /* collocations */
    if ('collocations' in ex) {
      const cs = ex.collocations;
      if (!Array.isArray(cs)) {
        err(P + '.explanation.collocations', '要係陣列');
      } else {
        if (rule && (cs.length < rule.colloc[0] || cs.length > rule.colloc[1])) {
          err(P + '.explanation.collocations', q.tier + ' 要 ' + rule.colloc[0] + '–' + rule.colloc[1] + ' 個（而家 ' + cs.length + '）');
        }
        const set = new Set();
        cs.forEach((c, i) => {
          const CP = P + '.explanation.collocations[' + i + ']';
          if (!isObj(c)) { err(CP, '要係物件'); return; }
          checkKeys(c, ['phrase', 'zh'], ['phrase', 'zh'], CP);
          if ('phrase' in c && checkString(c.phrase, CP + '.phrase', 3, 60)) {
            const ph = c.phrase.trim();
            if (!canonical || !containsWord(ph, canonical)) err(CP + '.phrase', '必須包含答案「' + canonical + '」完整單字（用原形）');
            if (canonical && ph.toLowerCase() === canonical) err(CP + '.phrase', '要係配搭，唔可以淨係答案本身');
            if (set.has(ph.toLowerCase())) err(CP + '.phrase', '重複：' + ph);
            set.add(ph.toLowerCase());
          }
          if ('zh' in c) checkString(c.zh, CP + '.zh', 2, 40);
        });
      }
    }

    /* upgrade */
    if ('upgrade' in ex) {
      const up = ex.upgrade;
      if (!isObj(up)) err(P + '.explanation.upgrade', '要係 { replaces, reason } 物件');
      else {
        const UP = P + '.explanation.upgrade';
        checkKeys(up, ['replaces', 'reason'], ['replaces', 'reason'], UP);
        if ('replaces' in up && checkString(up.replaces, UP + '.replaces', 1, 60)) {
          const rep = up.replaces.trim().toLowerCase();
          if (canonical && rep === canonical) err(UP + '.replaces', '唔可以等於答案');
          if (accept.map((a) => a.toLowerCase()).includes(rep)) err(UP + '.replaces', '唔可以等於 accept 變體');
        }
        if ('reason' in up) checkString(up.reason, UP + '.reason', 8, 200);
      }
    }

    /* confusables */
    if ('confusables' in ex) {
      const cf = ex.confusables;
      if (!Array.isArray(cf)) {
        err(P + '.explanation.confusables', '要係陣列');
      } else {
        if (rule && (cf.length < rule.conf[0] || cf.length > rule.conf[1])) {
          err(P + '.explanation.confusables', q.tier + ' 要 ' + rule.conf[0] + '–' + rule.conf[1] + ' 個（而家 ' + cf.length + '）');
        }
        const set = new Set();
        cf.forEach((c, i) => {
          const CP = P + '.explanation.confusables[' + i + ']';
          if (!isObj(c)) { err(CP, '要係物件'); return; }
          checkKeys(c, ['word', 'zh', 'difference'], ['word', 'zh', 'difference'], CP);
          if ('word' in c) {
            if (!isStr(c.word) || !WORD_RE.test(c.word)) { err(CP + '.word', '要係細楷英文字，3–26 字元'); }
            else {
              if (canonical && c.word === canonical) err(CP + '.word', '唔可以係答案本身');
              if (accept.includes(c.word)) err(CP + '.word', '唔可以係 accept 變體');
              if (set.has(c.word)) err(CP + '.word', '重複：' + c.word);
              set.add(c.word);
            }
          }
          if ('zh' in c) checkString(c.zh, CP + '.zh', 2, 40);
          if ('difference' in c) checkString(c.difference, CP + '.difference', 12, 200);
        });
      }
    }

    /* memoryHook */
    if ('memoryHook' in ex) checkString(ex.memoryHook, P + '.explanation.memoryHook', 8, 160);
  });
}

function toEnglishWords(pack) {
  return pack.questions.map((q) => {
    const out = {
      id: q.id,
      word: q.answer.canonical,
      zh: q.prompt.meaning,
      pos: q.prompt.partOfSpeech,
      topic: q.topic,
      tier: q.tier,
      difficulty: q.difficulty,
      example: q.prompt.sentence,
      collocations: q.explanation.collocations.map((c) => c.phrase),
      upgrade: '取代 "' + q.explanation.upgrade.replaces + '"：' + q.explanation.upgrade.reason,
      confusable: q.explanation.confusables.map((c) => ({ w: c.word, zh: c.zh }))
    };
    if (Array.isArray(q.answer.accept) && q.answer.accept.length) out.accept = q.answer.accept.slice();
    return out;
  });
}

/* ── CLI ─────────────────────────────────────────────────────────────── */
const argv = process.argv.slice(2);
if (!argv.length || argv.includes('--help') || argv.includes('-h')) {
  console.log('用法：node question-framework/validate.mjs <pack.json> [--allowed-topics "環境,科技,社會,教育,經濟"] [--emit-english]');
  process.exit(argv.length ? 0 : 1);
}
let file = '';
let allowedTopics = null;
let emit = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--allowed-topics') {
    const v = argv[i + 1];
    if (!v || v.startsWith('--')) { console.error('✗ --allowed-topics 要跟逗號分隔清單'); process.exit(1); }
    allowedTopics = v.split(',').map((s) => s.trim()).filter(Boolean);
    i++;
  } else if (a === '--emit-english') {
    emit = true;
  } else if (a.startsWith('--')) {
    console.error('✗ 唔識呢個選項：' + a);
    process.exit(1);
  } else if (!file) {
    file = a;
  }
}

if (!file || !fs.existsSync(file)) {
  console.error('✗ 搵唔到題包檔案：' + (file || '(冇提供)'));
  process.exit(1);
}

let raw = fs.readFileSync(file, 'utf8');
if (raw.charCodeAt(0) === 0xFEFF) {
  err('$', '檔案開頭有 BOM（UTF-8 BOM）；請存做無 BOM UTF-8');
  raw = raw.replace(/^\uFEFF/, '');
}
const trimmed = raw.trim();
if (/^```/.test(trimmed)) {
  err('$', '唔可以用 Markdown code fence；請只輸出純 JSON 物件（刪走 ```json 同 ```）');
} else {
  let pack = null;
  try {
    pack = JSON.parse(trimmed);
  } catch (e) {
    err('$', 'JSON 解析失敗：' + e.message);
  }
  if (pack) validatePack(pack, allowedTopics);

  if (!errors.length) {
    if (emit) {
      process.stdout.write(JSON.stringify(toEnglishWords(pack), null, 2) + '\n');
      console.error('✓ ' + pack.questions.length + ' 題全部通過／PACK_OK（已輸出 english.words JSON）');
    } else {
      const tiers = { foundation: 0, standard: 0, challenge: 0 };
      pack.questions.forEach((q) => { tiers[q.tier] = (tiers[q.tier] || 0) + 1; });
      console.log('✓ ' + pack.packId + '：' + pack.questions.length + ' 題全部通過'
        + '（foundation ' + tiers.foundation + '／standard ' + tiers.standard + '／challenge ' + tiers.challenge + '）');
      console.log('PACK_OK');
    }
    process.exit(0);
  }
}

console.error('✗ 驗證失敗，共 ' + errors.length + ' 項：');
errors.forEach((e) => console.error('  - ' + e.path + '：' + e.msg));
process.exit(1);

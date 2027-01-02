/* ============================================================================
 *  timetable-data.js — 時間表初始資料（本地 sample／新帳號第一次載入用）
 * ----------------------------------------------------------------------------
 *  - settings.periods：8 節上課時間（同舊時間表圖一致）
 *  - settings.layout ：課表 grid 每一行（課前集會／節／小息／午膳）
 *  - calendar        ：校曆（2026–27 下學期，用戶提供 eClass 校曆表截圖）
 *                      anchorDate = 2027-01-04（Day 1），只計上課日（Mon–Fri，
 *                      扣假期同考試日，考試日唔計 Day 循環）
 *  - courses         ：個人 Day 1–6 課堂；每格 entries 只存科目同房間（唔存老師名）
 *  - 之後 AI 影相匯入可以成張 courses 換走，或者加 overrides 改單日
 * ========================================================================== */
(function () {
  'use strict';

  var DAY_NAMES = ['', 'Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6'];

  var PERIODS = [
    { n: 1, start: '08:35', end: '09:15' },
    { n: 2, start: '09:15', end: '09:55' },
    { n: 3, start: '10:15', end: '10:55' },
    { n: 4, start: '10:55', end: '11:35' },
    { n: 5, start: '11:55', end: '12:35' },
    { n: 6, start: '12:35', end: '13:15' },
    { n: 7, start: '14:25', end: '15:05' },
    { n: 8, start: '15:05', end: '15:45' }
  ];

  var LAYOUT = [
    { type: 'break', label: '課前集會', start: '08:00', end: '08:35' },
    { type: 'period', n: 1 },
    { type: 'period', n: 2 },
    { type: 'break', label: '小息', start: '09:55', end: '10:15' },
    { type: 'period', n: 3 },
    { type: 'period', n: 4 },
    { type: 'break', label: '小息', start: '11:35', end: '11:55' },
    { type: 'period', n: 5 },
    { type: 'period', n: 6 },
    { type: 'break', label: '午膳', start: '13:15', end: '14:25' },
    { type: 'period', n: 7 },
    { type: 'period', n: 8 }
  ];

  /* 個人課表（2027-01-02 用戶提供；唔顯示老師名，只留科目同房間）：
     - 中文 → RM301；英文 → RM401；數學 → RM401；公民 → RM401
     - 選修：旅款 RM401、歷史 RM401
     - SBL：Day 1 P5–6 SBL 英文 RM402；Day 2 P7–8 SBL 中文 RM402；Day 4 P3–4 SBL 數學 RM402
     - 體育 PG；LFED RM401
     entries 每項係 { subject, room }，唔再包含老師名字 */
  function entries(list) {
    return list.map(function (a) {
      return { subject: a[0], room: a[1] || '' };
    });
  }

  function buildCourses() {
    var raw = [
      /* ── Day 1 ── */
      [1, 1, 1, entries([['數學', 'RM401']])],
      [1, 2, 2, entries([['公民', 'RM401']])],
      [1, 3, 4, entries([['中文', 'RM301']])],
      [1, 5, 6, entries([['SBL 英文', 'RM402']])],
      [1, 7, 8, entries([['旅款', 'RM401']])],

      /* ── Day 2 ── */
      [2, 1, 2, entries([['英文', 'RM401']])],
      [2, 3, 4, entries([['數學', 'RM401']])],
      [2, 5, 6, entries([['中文', 'RM301']])],
      [2, 7, 8, entries([['SBL 中文', 'RM402']])],

      /* ── Day 3 ── */
      [3, 1, 2, entries([['旅款', 'RM401']])],
      [3, 3, 4, entries([['英文', 'RM401']])],
      [3, 5, 6, entries([['歷史', 'RM401']])],
      [3, 7, 8, entries([['中文', 'RM301']])],

      /* ── Day 4 ── */
      [4, 1, 2, entries([['公民', 'RM401']])],
      [4, 3, 4, entries([['SBL 數學', 'RM402']])],
      [4, 5, 6, entries([['體育', 'PG']])],
      [4, 7, 8, entries([['數學', 'RM401']])],

      /* ── Day 5 ── */
      [5, 1, 1, entries([['LFED', 'RM401']])],
      [5, 2, 2, entries([['數學', 'RM401']])],
      [5, 3, 4, entries([['歷史', 'RM401']])],
      [5, 5, 6, entries([['旅款', 'RM401']])],
      [5, 7, 8, entries([['英文', 'RM401']])],

      /* ── Day 6 ── */
      [6, 1, 2, entries([['英文', 'RM401']])],
      [6, 3, 4, entries([['數學', 'RM401']])],
      [6, 5, 6, entries([['中文', 'RM301']])],
      [6, 7, 8, entries([['歷史', 'RM401']])]
    ];
    return raw.map(function (r) {
      return {
        id: 'seed-d' + r[0] + '-p' + r[1],
        day: r[0],
        start: r[1],
        end: r[2],
        entries: r[3],
        note: ''
      };
    });
  }

  /* 中六模擬考試（2027-01-20 至 02-01）：只加入用戶自己會考嘅科（核心四科＋選修
     旅遊與款待、世界歷史）；由用戶 2027-01-02 提供嘅 eClass 考試時間表截圖整理。
     kind 用 exam（顯示「考試」chip；唔影響 Day 循環，因為 1/20–2/2 本來已經係考試期）。
     用獨立 migration id，舊有雲端／本機 state 會自動補入一次。 */
  var MOCK_EXAM_EVENTS = [
    { id: 'mock-en-0120', start: '2027-01-20', end: '2027-01-20', title: '模擬考試 · 英文科', kind: 'exam', time: '閱讀理解 08:15–09:45｜寫作 10:15–12:15', note: '禮堂（小息 09:45–10:15）' },
    { id: 'mock-chin-0121', start: '2027-01-21', end: '2027-01-21', title: '模擬考試 · 中文科', kind: 'exam', time: '閱讀理解 08:15–09:45｜寫作 10:15–12:30', note: '禮堂（小息 09:45–10:15）' },
    { id: 'mock-math-0122', start: '2027-01-22', end: '2027-01-22', title: '模擬考試 · 數學', kind: 'exam', time: '卷一 08:15–10:30｜卷二 11:00–12:15', note: '禮堂（小息 10:30–11:00）' },
    { id: 'mock-en-0127', start: '2027-01-27', end: '2027-01-27', title: '模擬考試 · 英文科（聆聽＋口試）', kind: 'exam', time: '聆聽 08:15–10:15｜口試 10:45–12:45', note: '禮堂／301室（小息 10:15–10:45；口試分組見附頁）' },
    { id: 'mock-csd-0128', start: '2027-01-28', end: '2027-01-28', title: '模擬考試 · 公民與社會發展', kind: 'exam', time: '08:15–10:15', note: '502–505室' },
    { id: 'mock-th-0129', start: '2027-01-29', end: '2027-01-29', title: '模擬考試 · 旅遊與款待', kind: 'exam', time: '卷一 08:15–09:45｜卷二 10:15–12:00', note: '504室（小息 09:45–10:15）' },
    { id: 'mock-hist-0201', start: '2027-02-01', end: '2027-02-01', title: '模擬考試 · 世界歷史', kind: 'exam', time: '卷一 08:15–10:15｜卷二 10:45–12:15', note: '404室（小息 10:15–10:45）' }
  ];

  /* 校曆：由用戶提供嘅 eClass 校曆表截圖整理（2027-01 至 2027-03）
     kind: holiday（假期，暫停 Day 循環）／exam（考試，暫停 Day 循環）／event（活動，唔影響循環） */
  var CAL_EVENTS = [
    { id: 'cal-xmas', start: '2027-01-01', end: '2027-01-03', title: '聖誕節及新年假期', kind: 'holiday', note: 'eClass 校曆表' },
    { id: 'cal-exam', start: '2027-01-20', end: '2027-02-02', title: '上學期考試', kind: 'exam', note: 'eClass 校曆表' },
    { id: 'cal-lny', start: '2027-02-03', end: '2027-02-12', title: '農曆新年假期', kind: 'holiday', note: 'eClass 校曆表' },
    { id: 'cal-parent', start: '2027-03-06', end: '2027-03-06', title: '家長日', kind: 'event', note: 'eClass 校曆表' },
    { id: 'cal-parenthol', start: '2027-03-08', end: '2027-03-08', title: '家長日補假', kind: 'holiday', note: 'eClass 校曆表' },
    { id: 'cal-easter', start: '2027-03-24', end: '2027-03-31', title: '復活節假期', kind: 'holiday', note: 'eClass 校曆表' }
  ].concat(MOCK_EXAM_EVENTS);

  /* 一次性 migration：舊 state 補入模擬考試日程（唔會重複加；用戶刪咗之後唔會再彈返） */
  window.TIMETABLE_SEED_MIGRATIONS = [
    { id: 'mock-exam-2027', events: MOCK_EXAM_EVENTS }
  ];

  window.TIMETABLE_SEED = {
    v: 1,
    updatedAt: '',
    migrations: ['mock-exam-2027'],
    settings: {
      title: '時間表',
      className: 'S6-6C',
      cycleDays: 6,
      termStart: '2027-01-04',
      periods: PERIODS,
      layout: LAYOUT,
      dayNames: DAY_NAMES
    },
    calendar: {
      anchorDate: '2027-01-04',
      anchorDay: 1,
      events: CAL_EVENTS
    },
    courses: buildCourses(),
    overrides: [],
    appliedProposals: []
  };

  /* 只讀顏色票（暖紙色系） */
  window.TIMETABLE_PALETTE = {
    coral: { c: '#C24E32', bg: '#F7E3DA' },
    olive: { c: '#5F7A4B', bg: '#E9EFE1' },
    blue:  { c: '#3F5C8A', bg: '#E2E8F1' },
    plum:  { c: '#6A4E8E', bg: '#EEE6F3' },
    gold:  { c: '#A8791F', bg: '#F7EDD8' },
    teal:  { c: '#2F7A78', bg: '#E0F0EE' },
    clay:  { c: '#9A5A3A', bg: '#F3E4DA' },
    rose:  { c: '#B04A6A', bg: '#F6E2E9' },
    slate: { c: '#52606D', bg: '#E8ECEF' }
  };

  window.TIMETABLE_SUBJECT_COLORS = {
    CHIN: 'olive', CHIS: 'clay', ENG: 'coral', MACO: 'blue', CS: 'plum',
    BIO: 'teal', ECON: 'gold', HIST: 'clay', MAM2: 'rose',
    SBLM: 'teal', SBLE: 'teal', SBLC: 'teal',
    Acc: 'gold', CHEM: 'blue', GEOG: 'olive', ICT: 'slate',
    PE: 'blue', LFED: 'olive', TH: 'gold', VAD: 'rose',
    中文: 'olive', 英文: 'coral', 數學: 'blue', 公民: 'plum',
    旅款: 'gold', 歷史: 'clay', 體育: 'blue',
    'SBL 英文': 'teal', 'SBL 中文': 'teal', 'SBL 數學': 'teal'
  };
})();

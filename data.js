/* ============================================================================
 *  data.js — 全站內容設定
 * ----------------------------------------------------------------------------
 *  這個檔案是「內容」與「版面」分離的關鍵：你只需要改這裡。
 *  script.js 會讀取 SITE_DATA 自動生成所有卡片，style.css 只負責外觀。
 *
 *  標記說明：
 *    ✅ 已填真實資料（從 Steam API 抓的，來源見 tools/steam-data.json）
 *    ✏️ 需要你自己填——這是我留的空位，不是我做好的決定
 *
 *  改完直接重新整理瀏覽器即可，不需要重新啟動任何東西。
 * ========================================================================== */

/* ──────────────────────────────────────────────────────────────────────
 *  DSE 每週任務目錄（自動生成）
 * ----------------------------------------------------------------------
 *  依官方試卷結構，為 2012–2026 年五科共 180 份試卷各生成一個每週任務。
 *  years 次序 = 每科列表次序（由最近年份開始）；UI 另外將已交付項目沉底。
 *  改科目／卷別／時間：改下面 DSE_WEEKLY_SPEC 就可以，buildDseWeeklyItems()
 *  會自動計 estMin / studyMin，主線里程碑目標亦會跟住 items 數量自動更新。
 *  legacy：舊版「綜合卷」item id，累計進度會視為已完成該科同年兩卷。
 * ──────────────────────────────────────────────────────────────────── */
const DSE_WEEKLY_SPEC = {
  years: [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012],
  subjects: [
    {
      id: 'zh', name: '中國語文', short: '中文', subject: '中文',
      papers: [
        { id: 'p1', label: '卷一', name: '閱讀', minutes: 90 },
        { id: 'p2', label: '卷二', name: '寫作', minutes: 135 }
      ]
    },
    {
      id: 'eng', name: '英國語文', short: '英文', subject: '英文',
      papers: [
        { id: 'p1', label: 'Paper 1', name: 'Reading', minutes: 90 },
        { id: 'p2', label: 'Paper 2', name: 'Writing', minutes: 120 },
        { id: 'p3', label: 'Paper 3', name: 'Listening & Integrated Skills', minutes: 120 },
        { id: 'p4', label: 'Paper 4', name: 'Speaking', minutes: 20 }
      ]
    },
    {
      id: 'math', name: '數學（必修部分）', short: '數學', subject: '數學',
      papers: [
        { id: 'p1', label: '卷一', name: '傳統題', minutes: 135 },
        { id: 'p2', label: '卷二', name: '多項選擇題', minutes: 75 }
      ]
    },
    {
      id: 'hist', name: '歷史', short: '歷史', subject: '歷史',
      papers: [
        { id: 'p1', label: '卷一', name: '歷史資料題', minutes: 120 },
        { id: 'p2', label: '卷二', name: '論述題', minutes: 90 }
      ]
    },
    {
      id: 'ths', name: '旅遊與款待', short: '旅款', subject: '旅遊與款待',
      papers: [
        { id: 'p1', label: '卷一', name: '資料回應題', minutes: 90 },
        { id: 'p2', label: '卷二', name: '論述題', minutes: 105 }
      ]
    }
  ],
  legacy: {
    'dse-2025-hist-comp': ['dse-2025-hist-p1', 'dse-2025-hist-p2'],
    'dse-2024-hist-comp': ['dse-2024-hist-p1', 'dse-2024-hist-p2'],
    'dse-2025-ths-comp': ['dse-2025-ths-p1', 'dse-2025-ths-p2']
  }
};

function buildDseWeeklyItems() {
  const items = [];
  const legacyOf = {};
  Object.keys(DSE_WEEKLY_SPEC.legacy).forEach(function (oldId) {
    DSE_WEEKLY_SPEC.legacy[oldId].forEach(function (newId) {
      if (!legacyOf[newId]) legacyOf[newId] = [];
      legacyOf[newId].push(oldId);
    });
  });
  DSE_WEEKLY_SPEC.subjects.forEach(function (sub) {
    DSE_WEEKLY_SPEC.years.forEach(function (year) {
      sub.papers.forEach(function (p) {
        const id = 'dse-' + year + '-' + sub.id + '-' + p.id;
        const item = {
          id: id,
          dse: true,
          text: 'DSE ' + year + ' ' + sub.name + ' ' + p.label + '（' + p.name + '）',
          metric: { q: '呢份試卷做咗幾多題？', unit: '題', base: 20, per: 1 },
          subject: sub.subject,
          subjectId: sub.id,
          subjectName: sub.name,
          subjectShort: sub.short,
          year: year,
          paperId: p.id,
          paperLabel: p.label,
          paperName: p.name,
          estMin: p.minutes,
          studyMin: p.minutes
        };
        if (legacyOf[id]) item.legacy = legacyOf[id].slice();
        items.push(item);
      });
    });
  });
  return items;
}

const SITE_DATA = {

  /* ──────────────────────────────────────────────────────────────────────
   *  網站基本資料
   * ──────────────────────────────────────────────────────────────────── */
  meta: {
    siteName: 'ciallo 的遊戲主頁',
    tagline: '柚子廚・Galgame・偶爾打槍',
    lang: 'zh-Hant',
    lastUpdated: '2026-09-25',
    // 給搜尋引擎與分享連結用的描述
    description: 'Steam 風格的個人遊戲主頁，記錄我玩過的遊戲與一點自我介紹。'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  頂部橫幅
   * ──────────────────────────────────────────────────────────────────── */
  banner: {
    // ✏️ 你自己放圖：把圖命名為 banner.jpg 丟進 images/，就會自動使用。
    //    檔案不存在（或載入失敗）時會自動退回下面的動態漸層，不會破圖。
    image: 'images/banner.jpg',

    // 動態漸層的三個顏色（左 → 中 → 右），會緩慢流動。
    gradient: ['#1b2838', '#2a475e', '#1b6ca8'],

    // 橫幅高度（像素）
    height: 340
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  個人資料
   *  ✅ 以下為 Steam 公開資料，我已用 API 核對過
   * ──────────────────────────────────────────────────────────────────── */
  profile: {
    personaName: 'ciallo (∠・ ω )⌒☆',
    realName: 'ushehm',

    // 頭像：預設用 images/avatar.jpg（我已幫你抓好放進去了）。
    // 想換成 Steam 原始網址，就填下面的 remote。
    avatar: 'images/avatar.jpg',
    remoteAvatar: 'https://avatars.steamstatic.com/50685cb4a4e06be764ae4735b5c201256c71935e_full.jpg',

    // 頭像框：true 會畫一圈會發光的漸層外框，null 代表沒有。
    avatarFrame: true,

    level: 83,
    country: 'China',
    memberSince: '2023-09-06',
    profileUrl: 'https://steamcommunity.com/id/ciaII0/',

    // 目前狀態。Steam API 的數值對照：
    // 0 離線 / 1 線上 / 2 忙碌 / 3 離開 / 4 打瞌睡 / 5 想交易 / 6 想玩
    personaState: 1,

    // ✏️ 一句話標語，顯示在名字下方
    headline: '千戀萬花？我沒玩過啊（心虛）',

    // Steam 個人簡介（我從你的公開檔案抓的，已移除表情符號的 img 標籤）。
    // ✏️ 太長或想換掉都可以直接改。
    steamSummary:
      '什么千恋万花（慌乱）（把笔记本熄屏）（四处张望）我不玩千恋万花（把笔记本藏到身后）' +
      '（假装冷静）（试图走近解释）（摔倒）（狼狈爬起）（再次摔倒）（着急）（抓你们裤脚）' +
      '我不玩千恋万花啊求求你们别鄙视我，求求你们不要不和我玩……' +
      '我真的不是柚子厨啊，我才不会表演那个的，就是那个…… ciallo (∠・ ω )⌒☆'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  其他連結
   *  ✏️ 除了 Steam，其餘我都留成範例網址——請換成你自己的帳號。
   *     不想顯示某個平台，把整個 { ... } 刪掉，或在該項加 enabled: false。
   *     icon 可用值：steam / discord / x / instagram / youtube /
   *                  bilibili / acfun / github / openai / email
   *     （圖示路徑全部是 Simple Icons 的官方品牌向量；
   *       acfun 因為沒有官方向量，用的是官方 App 圖示 PNG）
   * ──────────────────────────────────────────────────────────────────── */
  links: [
    { icon: 'steam',     label: 'Steam',     url: 'https://steamcommunity.com/id/ciaII0/', note: '加好友一起玩' },  // ✅
    { icon: 'discord',   label: 'Discord',   url: 'https://discord.gg/7hVD65tb' },
    { icon: 'x',         label: 'X',         url: 'https://x.com/ushehm', },
    { icon: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/qaq4009?stkn=MWswNnJ5Zm1nOTIycQ==',  },
    { icon: 'youtube',   label: 'YouTube',   url: 'https://youtube.com/@ushehm1?si=McTIk4uwz9MjqyhM', },
    { icon: 'bilibili',  label: 'Bilibili',  url: 'https://space.bilibili.com/1456418761', },
    { icon: 'acfun',     label: 'AcFun',     url: 'https://m.acfun.cn/upPage/78118542?sid=5040da606812ce02', note: '我的 A 站主頁' },
    { icon: 'github',    label: 'GitHub',    url: 'https://github.com/ushehm', },
     ],

  /* ──────────────────────────────────────────────────────────────────────
   *  受保護連結（link-gate：零知識前端＋人工授權閘道）
   * ----------------------------------------------------------------------
   *  呢度只可以寫「Worker 網址」同顯示文字；絕對唔可以寫目標連結、
   *  用戶 ID、路徑或者任何密鑰（呢個檔係公開靜態資源）。
   *  真正連結、題目同答案只存喺 link-gate Worker 嘅機密設定（見 link-gate/README.md）；
   *  前端會向 Worker GET /api/quiz 拎題目（只會回題目／選項，唔會回答案）。
   *  部署完 Worker 之後，如果網址唔係下面嗰個，改返 apiUrl 就可以。
   * ──────────────────────────────────────────────────────────────────── */
  linkGate: {
    enabled: true,
    apiUrl: 'https://link-gate.ciall0.workers.dev',
    label: 'Pixiv',
    note: '要答問題＋本人批准'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  遊戲展示櫃
   * ----------------------------------------------------------------------
   *  封面圖不用自己上傳 —— script.js 會用 appid 自動組出 Steam 官方封面：
   *    https://cdn.cloudflare.steamstatic.com/steam/apps/<appid>/library_600x900.jpg
   *  想換成自己的圖，在該遊戲加一行 cover: 'images/xxx.jpg' 即可覆蓋。
   * ──────────────────────────────────────────────────────────────────── */
  games: {

    /* ── 最愛遊戲 ──────────────────────────────────────────────────────
     * ✅ appid / 名稱 / 時數 皆為真實資料
     * ✏️ 這一區「請自己挑」：目前是我按時數先排的，陣列順序就是顯示順序，
     *    直接搬動或刪除整行即可。
     * ✏️ rating：你自己的評分，0～5，可小數（4.5）。填 null 就不顯示星星。
     * ✏️ tags：標籤陣列，想加幾個都行。
     * ✏️ why：一句「為什麼喜歡」，留空字串就不會顯示那一行。
     * ────────────────────────────────────────────────────────────────── */
    favorites: [
      { appid: 2458530, name: '魔女的夜宴',                          hours: 61.6,  rating: 5, tags: ['柚子社', 'Galgame', '劇情'], why: '' },
      { appid: 730,     name: 'Counter-Strike 2',                    hours: 238.1, rating: 3, tags: ['FPS', '競技', '常駐'],   why: '' },
      { appid: 394360,  name: 'Hearts of Iron IV',                   hours: 97.6,  rating: 4, tags: ['策略', '二戰', '精神時光屋'], why: '' },
      { appid: 1044620, name: 'Aokana - Four Rhythms Across the Blue', hours: 47.6, rating: 5, tags: ['Galgame', '青春', '全成就'], why: '我要宣佈一件很重要的事，我喜歡真白(=・ω・=)' },
      { appid: 1829980, name: 'Cafe Stella',                         hours: 43.4,  rating: 5, tags: ['柚子社', 'Galgame', '全成就'], why: '' },
      { appid: 1277930, name: 'Riddle Joker',                        hours: 34.8,  rating: 3.8, tags: ['柚子社', 'Galgame'],    why: '' },
      { appid: 1144400, name: 'Senren＊Banka',                       hours: 32.3,  rating: 4.7, tags: ['柚子社', 'Galgame', '和風'], why: '' },
      { appid: 413410,  name: 'Danganronpa: Trigger Happy Havoc',    hours: 24.5,  rating: 4, tags: ['推理', '劇情', '全成就'], why: '' },
      { appid: 1293830, name: 'Forza Horizon 4',                     hours: 57.2,  rating: 4, tags: ['競速', '開放世界'],     why: '' }
    ],

    /* ── 最近在玩 ──────────────────────────────────────────────────────
     * ✅ 真實資料（Steam 的「最近兩週」統計）
     *    這個區塊可以手動改；想完全自動，就用 tools/fetch-steam.mjs 重抓。
     * ────────────────────────────────────────────────────────────────── */
    recentlyPlayed: [
      { appid: 730,     name: 'Counter-Strike 2',  minutes2Weeks: 371, hoursTotal: 238.1 },
      { appid: 1426210, name: 'It Takes Two',      minutes2Weeks: 100, hoursTotal: 32 },
      { appid: 431960,  name: 'Wallpaper Engine',  minutes2Weeks: 9,   hoursTotal: 6.9 },
      { appid: 3357650, name: 'PRAGMATA',          minutes2Weeks: 1,   hoursTotal: 9.9 }
    ],

    /* ── 全成就遊戲 ────────────────────────────────────────────────────
     * ✅ 真實資料（Steam API 逐款查詢的結果）
     *    註：Counter-Strike 2 被排除了——API 只回報它 1 個成就，
     *        那是資料假象，不是真的全成就。
     * ────────────────────────────────────────────────────────────────── */
    perfect: [
      { appid: 2458530, name: '魔女的夜宴',                            unlocked: 50, total: 50 },
      { appid: 413420,  name: 'Danganronpa 2: Goodbye Despair',        unlocked: 47, total: 47 },
      { appid: 413410,  name: 'Danganronpa: Trigger Happy Havoc',      unlocked: 38, total: 38 },
      { appid: 1044620, name: 'Aokana - Four Rhythms Across the Blue', unlocked: 22, total: 22 },
      { appid: 431960,  name: 'Wallpaper Engine',                      unlocked: 17, total: 17 },
      { appid: 2206340, name: 'Aokana - EXTRA2',                       unlocked: 16, total: 16 },
      { appid: 1829980, name: 'Cafe Stella',                           unlocked: 12, total: 12 },
      { appid: 3446120, name: 'Kira☆Kano',                             unlocked: 11, total: 11 },
      { appid: 3027600, name: 'Love, Elections, and Chocolate',        unlocked: 10, total: 10 },
      { appid: 1340130, name: 'Aokana - EXTRA1',                       unlocked: 8,  total: 8 }
    ],

    /* ── 願望清單 ──────────────────────────────────────────────────────
     * ✅ 真實資料（從你的 Steam 願望清單抓的）
     * ────────────────────────────────────────────────────────────────── */
    wishlist: [
      { appid: 1850570, name: "DEATH STRANDING DIRECTOR'S CUT" },
      { appid: 3280350, name: '死亡搁浅2' },
      { appid: 3751230, name: '超级枪弹辩驳２×２' },
      { appid: 2981340, name: '缘之空' },
      { appid: 3130110, name: '悠之空' }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  關於我
   *  ✏️ 全部需要你自己填（我無法替你決定這些）
   * ──────────────────────────────────────────────────────────────────── */
  about: {
    intro: '真羡慕那些觉得旮旯game好玩的人啊，因为我的生活已经跟旮旯game一样了，上课时不经意摘下眼镜，同桌就被我惊世容颜所迷住，下课被一堆追求者围着转，问我有没有恋爱状况。平日里我也不敢跟其他人对视，怕一不小心就给他们攻略。不说了，学妹找我去公园约会，你们就继续玩旮旯game吧。',
    // 喜歡的遊戲類型
    genres: ['Galgame', '視覺小說', 'FPS', '大戰略', '競速'],

    // 你的設備
    hardware: [
      { label: '顯示卡', value: 'RTX 5060' },
      { label: '處理器', value: 'Intel Core i5-12400F' },
      { label: '記憶體', value: '光威天策 8G DDR4 3200 *2' },
      { label: '硬碟',   value: '威剛 XPG 翼龍 S60 PRO 1TB' }
    ],

    // 遊玩習慣
    habits: [
      '喜歡一次破完一款，不喜歡同時開很多遊戲'
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  留言板
   * ----------------------------------------------------------------------
   *  mode 可選三種：
   *    'static'  — 純前端表單，按送出只會顯示「示範模式」訊息，不會真的送出
   *    'discord' — 送出時 POST 到 Discord Webhook（真的能收到留言）
   *    'google'  — 用 iframe 嵌入 Google 表單
   *
   *  ✏️ 你還沒決定要用哪一種，所以我預設 static（最安全，不會壞）。
   *     要換的話把 mode 改掉並填對應欄位即可，程式碼不用動。
   *     注意：Discord 與 Google 都需要訪客的瀏覽器連得上才行。
   * ──────────────────────────────────────────────────────────────────── */
  guestbook: {
    mode: 'discord',
    discordWebhook: 'https://discord.com/api/webhooks/1552881184458022992/7KvM07TJrtQRZVnEbbOglYcDzWUGN4N-UVfs_4wTjqT7e1hkJFaMieZMz0hQbKVmXXLU',   // ✏️ mode 用 'discord' 時填這裡
    googleFormUrl: '',    // ✏️ mode 用 'google' 時填「嵌入用」網址（結尾是 /viewform?embedded=true）
    title: '留言板',
    description: '✏️ 想說什麼都可以。請保持友善，不要洗版。',
    maxLength: 300
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  頁尾
   * ──────────────────────────────────────────────────────────────────── */
  footer: {
    copyright: '© 2026 ciallo',
    // 這個一定要留著，避免讓人誤以為是官方網站
    disclaimer: '本站為個人非官方頁面，與 Valve Corporation 及 Steam 沒有任何關係。',
    // 遊戲名稱、封面與成就資料的版權屬於各自發行商；Steam 為 Valve 的商標。
    credits: '遊戲封面與名稱版權屬各自發行者所有；資料來自 Steam Web API。',
    contactEmail: 'redteam114514@gmail.com', 
    privacyNote: '本站不使用追蹤 cookie、不蒐集個人資料。'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  彩蛋
   * ----------------------------------------------------------------------
   *  發現方式：在頁面上任何位置「連續輸入」ciallo（不分大小寫，不需要輸入框）。
   *  另外頁尾有一個小小的提示字，滑鼠移上去會給暗示。
   *  觸發後會彈出「廣告位招租」面板。
   * ──────────────────────────────────────────────────────────────────── */
  easterEgg: {
    trigger: 'ciallo',        // 連續輸入這串字就會觸發
    hintText: '？',            // 頁尾那個不起眼的小提示
    hintTooltip: '提示：跟站長打招呼的方式',
    title: '🎉 你發現彩蛋了！',
    lines: [
      '既然你有耐心找到這裡，',
      '那這個位置就給你吧 ——'
    ],
    adText: '廣告位招租',
    adSub: '本頁面最顯眼的角落，誠徵有緣人',
    contact: '✏️ 想租的話寄信到 redteam114514@gmail.com'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  特別鳴謝（顯示在頁面最下方）
   * ----------------------------------------------------------------------
   *  一張卡片：按鈕上有預覽圖，點下去會彈出影片播放器。
   *
   *  video.source 兩種選項：
   *    'local'   — 播放網站資料夾裡的影片檔（離線也能看，目前用這個）
   *    'youtube' — 改用 YouTube 內嵌播放器
   *  不管選哪個，卡片上都會保留另一個的連結，讓訪客自己挑。
   * ──────────────────────────────────────────────────────────────────── */
  thanks: {
    heading: '感謝 DeepSeek 設計我的網頁',
    description: '從版面、配色到整個頁面的程式，都是 DeepSeek 幫我做出來的。',
    preview: 'images/thanks-preview.jpg',   // 按鈕上的預覽圖
    buttonLabel: '播放影片',
    video: {
      source: 'local',
      local: 'media/deepseek-dance.mp4',
      youtube: 'https://youtu.be/OK2C9oWATV4'
    }
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  My Favorite Music（最愛音樂）
   * ----------------------------------------------------------------------
   *  每張專輯的欄位：
   *    name    專輯名稱（顯示用）
   *    cover   封面圖路徑
   *    tags    標籤陣列，疊在封面上
   *    accent  這張專輯的主題色。發光、漸層、進度條都跟著它變。
   *            這四個色是我從各張封面取樣算出來的平均色再正規化亮度，
   *            不是隨便挑的 —— 改掉也可以，隨你喜歡。
   *    tracks  單曲列表：title 是顯示的曲名，src 是音訊檔路徑
   *
   *  ✅ 10 首音檔已複製到 media/music/，檔名改成 ASCII 以確保網址安全
   *     （原始檔完全沒動，還在你的 Steam 音樂庫和使用者資料夾裡）
   *
   *  ✏️ 曲名是我從檔名推導的（去掉 01_ 這種編號），想改就直接改 title。
   * ──────────────────────────────────────────────────────────────────── */
  music: {
    title: 'My Favorite Music',
    subtitle: '最愛音樂',
    description: '寫程式、通勤、發呆的時候聽的。點曲目就能播，左上角可以換專輯。',
    albums: [
      {
        name: '星空列车与白的旅行',
        cover: 'media/music/covers/startrip.png',
        tags: ['Original Soundtrack', 'Visual Novel'],
        accent: '#6285C8',
        tracks: [
          { title: 'スタートリップ', src: 'https://study-room-sync.ciall0.workers.dev/media/startrip/01-startrip.mp3' }
        ]
      },
      {
        name: 'ATRI My Dear Moments',
        cover: 'media/music/covers/atri.png',
        tags: ['Original Soundtrack', 'Visual Novel'],
        accent: '#5F86C8',
        tracks: [
          { title: '光放て！', src: 'https://study-room-sync.ciall0.workers.dev/media/atri/21-hikari-hanate.mp3' },
          { title: 'Dear Moments', src: 'https://study-room-sync.ciall0.workers.dev/media/atri/24-dear-moments.mp3' }
        ]
      },
      {
        name: 'Aokana - Four Rhythms Across the Blue',
        cover: 'media/music/covers/aokana.png',
        tags: ['Vocal & Sound Collection'],
        accent: '#C8668B',
        tracks: [
          { title: 'infinite sky', src: 'https://study-room-sync.ciall0.workers.dev/media/aokana/01-infinite-sky.mp3' },
          { title: 'Wings of Courage - 空を超えて -', src: 'https://study-room-sync.ciall0.workers.dev/media/aokana/02-wings-of-courage.mp3' },
          { title: 'One Small Step', src: 'https://study-room-sync.ciall0.workers.dev/media/aokana/03-one-small-step.mp3' },
          { title: 'Happy Tomorrow', src: 'https://study-room-sync.ciall0.workers.dev/media/aokana/04-happy-tomorrow.mp3' }
        ]
      },
      {
        name: 'YuzuSoft 柚子社',
        cover: 'media/music/covers/yuzusoft.png',
        tags: ['Vocal & Sound Collection'],
        accent: '#6BB1C8',
        tracks: [
          { title: 'FUN FUN RE-BOOT', src: 'https://study-room-sync.ciall0.workers.dev/media/yuzusoft/01-fun-fun-reboot.mp3' },
          { title: '恋せよ乙女！', src: 'https://study-room-sync.ciall0.workers.dev/media/yuzusoft/02-koiseyo-otome.mp3' },
          { title: '恋ひ恋ふ縁', src: 'https://study-room-sync.ciall0.workers.dev/media/yuzusoft/03-koikoi-en.mp3' }
        ]
      }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  會員註冊（玩笑性質）
   * ----------------------------------------------------------------------
   *  ⚠ 這整塊是「梗」，不是真的註冊功能：
   *    - 沒有任何後端，資料不會被儲存，也不會傳送到任何地方
   *    - 性別那一欄故意做成「不管你選男還是選女，都說被佔用」，
   *      所以這個表單永遠註冊不成功（這是刻意的效果）
   *    - 因為什麼都沒蒐集，頁尾的「不蒐集個人資料」聲明仍然成立
   *
   *  ✏️ 所有文字都在下面，想改文案直接改，不用碰程式。
   * ──────────────────────────────────────────────────────────────────── */
  member: {
    buttonLabel: '會員註冊',
    title: '會員註冊',
    subtitle: '填完就可以成為會員了喔',
    submitLabel: '註冊',

    fields: {
      username: { label: '請輸入用戶名稱', placeholder: '2～20 個字' },
      gender:   { label: '請選擇性別',     options: ['男', '女'] },
      phone:    { label: '請輸入電話號碼', placeholder: '例如 1145141919810' },
      password: { label: '請輸入密碼',     placeholder: '至少 6 個字' },
      confirm:  { label: '請再次確定密碼', placeholder: '再打一次同樣的密碼' }
    },

    messages: {
      usernameRequired: '請輸入用戶名稱',
      usernameLength:   '用戶名稱要 2～20 個字',
      genderRequired:   '請選擇性別',
      // ↓ 這句就是這個表單的梗：選哪個性別都說被佔用了
      genderTaken:      '性別已被佔用，請選擇其他性別',
      phoneRequired:    '請輸入電話號碼',
      phoneInvalid:     '電話號碼格式不對（8～15 位數字）',
      passwordRequired: '請輸入密碼',
      passwordShort:    '密碼至少要 6 個字',
      confirmRequired:  '請再次輸入密碼',
      confirmMismatch:  '兩次輸入的密碼不一樣'
    }
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  圖片彩蛋（第二個彩蛋）
   * ----------------------------------------------------------------------
   *  觸發方式：連續點擊下面那張小圖 3 次。
   *
   *  每次觸發只會「隨機抽一張」給你看（不是全部），
   *  想看全部的話，圖片下面有一行小字可以點開。
   *
   *  位置刻意做得低調：只放在「特別鳴謝」下面一小張縮圖，不佔版面、
   *  不影響正常瀏覽；沒興趣的人可以直接忽略。
   *
   *  ✏️ clicks 想改成點幾下都可以；images 就是隨機抽取的池子。
   * ──────────────────────────────────────────────────────────────────── */
  galleryEgg: {
    trigger: 'images/egg/ciallo.jpeg',   // 要點很多次的那張小圖
    clicks: 3,                            // 總共要點幾次
    tooltip: '點我看看，說不定有東西',      // 滑鼠移上去顯示的提示
    title: '🎉 又一個彩蛋！',
    subtitle: '你居然有耐心點了三下',
    moreLabel: '查看全部 {n} 張 ▸',        // {n} 會被換成圖片總數
    backLabel: '◂ 再隨機抽一張',
    caption: '點圖片可以放大，再點一次縮回去',
    images: [
      'images/egg/1.jpeg',
      'images/egg/2.jpeg',
      'images/egg/3.jpeg',
      'images/egg/4.jpeg',
      'images/egg/5.jpeg',
      'images/egg/6.jpeg',
      'images/egg/7.jpeg',
      'images/egg/8.jpeg',
      'images/egg/9.jpeg'
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  捐款
   * ----------------------------------------------------------------------
   *  入口是頁尾那一排最後面的「💰 捐款」，點下去開一個彈窗列出所有付款方式。
   *
   *  ✏️ description 那句是我寫的（你只指定了入口文字），想改直接改。
   *     不想要那句話就把它設成 ''，彈窗只會顯示付款方式。
   * ──────────────────────────────────────────────────────────────────── */
  donate: {
    label: '💰 捐款',
    tooltip: '用以下方式支持我',
    title: '💰 捐款',
    description: '感謝你的支持，這些捐款將會用於購買更多的token。',
    note: '點圖片可以放大，方便掃碼。',
    methods: [
      { name: '微信支付',       region: '中國大陸', image: 'images/payment/wechat-cn.jpeg' },
      { name: 'WeChat Pay HK',  region: '香港',     image: 'images/payment/wechat-hk.jpeg' },
      { name: '支付寶',         region: '中國大陸', image: 'images/payment/alipay-cn.jpeg' },
      { name: 'AlipayHK',       region: '香港',     image: 'images/payment/alipay-hk.jpeg' },
      { name: 'PayMe',          region: '香港',     image: 'images/payment/payme.jpeg' },
      { name: 'BOC Pay+',       region: '中銀香港', image: 'images/payment/boc-payplus.jpeg' }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  隨機漫畫（放在留言板下面）
   * ----------------------------------------------------------------------
   *  顯示一張漫畫，按「🎲 隨機換一張」就換一張，不會連續抽到同一張。
   *
   *  文字裡的 {n} 會換成總張數、{i} 會換成目前這張的編號。
   *
   *  ✏️ 想加漫畫：把圖放進 images/comic/（檔名用英文數字），
   *     再在下面 images 陣列補一行路徑就好。
   * ──────────────────────────────────────────────────────────────────── */
  comic: {
    title: '隨機漫畫',
    subtitle: 'Random Comic',
    description: '按下面的按鈕隨機抽一張，也可以用左右箭嘴一張一張看，一共 {n} 張。',
    buttonLabel: '🎲 隨機換一張',
    prevAria: '上一張',
    nextAria: '下一張',
    counter: '第 {i} / {n} 張',
    images: [
      'images/comic/01.jpeg',
      'images/comic/02.jpeg',
      'images/comic/03.jpeg',
      'images/comic/04.jpeg',
      'images/comic/05.jpeg',
      'images/comic/06.jpeg',
      'images/comic/07.jpeg',
      'images/comic/08.jpeg',
      'images/comic/09.jpeg',
      'images/comic/10.jpeg',
      'images/comic/11.jpeg',
      'images/comic/12.jpeg',
      'images/comic/13.jpeg',
      'images/comic/14.jpeg',
      'images/comic/15.jpeg',
      'images/comic/16.jpeg',
      'images/comic/17.jpeg',
      'images/comic/18.jpeg',
      'images/comic/19.jpeg',
      'images/comic/20.jpeg',
      'images/comic/21.jpeg',
      'images/comic/22.jpeg',
      'images/comic/23.jpeg',
      'images/comic/24.jpeg',
      'images/comic/25.jpeg',
      'images/comic/26.jpeg'
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  AI 助手「GPT-6-Astra」（玩笑性質）
   * ----------------------------------------------------------------------
   *  ⚠ 這不是真的 AI：
   *    - 不接任何模型、不連網、不傳送任何資料
   *    - 不管你問什麼，都是從下面 replies 裡隨機抽一句回你
   *    - 它「宣稱」自己是 GPT-6-Astra，這是設定好的角色，不是真的
   *
   *  ✏️ 想換回覆就改 replies 陣列；{name} 會換成 assistantName。
   * ──────────────────────────────────────────────────────────────────── */
  ai: {
    assistantName: 'GPT-6-Astra',
    tagline: '全能 AI 助手・已上線',
    title: 'AI 助手',
    subtitle: 'GPT-6-Astra',
    description: '有任何問題都可以問它，它會給你最真誠的回答。',
    placeholder: '問我任何問題…',
    sendLabel: '送出',
    thinkingLabel: '{name} 正在思考',
    emptyHint: '有問題就問吧，GPT-6.3-Astra 隨時為你服務。',

    // 不管你問什麼，都是從這裡隨機抽一句
    replies: [
      '服務器繁忙，請稍後再試',

      '我給你最直接、最真相、最不繞彎、最扎心、最硬核、最干脆、最不墨跡、' +
      '最戳痛點、最不留情面、最一針見血、最開門見山、最單刀直入、最不鋪墊、' +
      '最不客套、最不煽情、最不廢話、最不拐彎、最不磨嘰、最不裝、最不端著、' +
      '最不囉嗦、最不拖沓、最不委婉、最不掩飾、最不藏著掖著、最直白、最露骨、' +
      '最實在的回答，不知道。',

      '檢測到用戶 IP 位於中國，Claude 已封禁你的賬戶',

      '正在為您轉接人工智慧客服，排隊人數為：114514 人，' +
      '預計等待時間：1.14 年。',

      '與其在這裡浪費時間問 AI 這種蠢問題，不如花點時間想想',

      '檢測到您的銀行餘額不足以支撐本 AI 的 token，' +
      '建議您立刻關掉網頁，去兼職打工',

      'AI 正在偷懶摸魚中，請稍後再試……其實就算你稍後再試，我還是在摸魚。',
      '系統提示：本 AI 採用最新節能技術，當偵測到低質量問題時，會自動進入「已讀不回」的環保模式。',
      '這問題問得非常好，下次請千萬不要再問了。',
      '由於 API 額度不足，GPT-6-Astra reject to answer your question(s)',
      '恭喜解鎖隱藏成就：「在深夜對著假 AI 機器人發廢話」'
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  小說
   * ----------------------------------------------------------------------
   *  ⚠ 小說的「內文」不在這個檔案，在 novels.js。
   *     因為四本加起來一萬多字，塞進來會讓 data.js 很難讀。
   *     這個檔案只放「有哪些小說」以及它們的封面、標籤、推薦標記。
   *
   *  key 要跟 novels.js 裡的 key 對上，對不上那本就不會顯示。
   *
   *  ✏️ recommended: true → 顯示「推薦」徽章並排到最前面
   *     tags 是我看過內容之後隨手加的，想改就改，不想要就設成 []
   *     description 留空的話，會自動抓正文第一段當簡介
   * ──────────────────────────────────────────────────────────────────── */
  novels: {
    title: '小說',
    subtitle: 'Novels',
    description: '我自己寫的短篇，點封面就可以在這裡直接讀。',
    readLabel: '閱讀',
    recommendedLabel: '推薦',
    wordsLabel: '{n} 字',
    closeLabel: '關閉',
    missingText: '找不到這篇的內文（novels.js 裡沒有對應的 key）。',

    books: [
      {
        key: 'rebirth-token',
        cover: 'images/novel/rebirth-token.jpeg',
        recommended: true,
        tags: ['重生', '惡搞'],
        description: ''
      },
      {
        key: 'training-wife',
        cover: 'images/novel/training-wife.jpeg',
        tags: ['DeepSeek', '日常'],
        description: ''
      },
      {
        key: 'deepseek-lord',
        cover: 'images/novel/deepseek-lord.jpeg',
        tags: ['DeepSeek', '科幻'],
        description: ''
      },
      {
        key: 'mesugaki-deepseek',
        cover: 'images/novel/mesugaki-deepseek.jpeg',
        tags: ['DeepSeek', '搞笑'],
        description: ''
      }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  DSE 倒計時（顯示在溫習專區的最上面）
   * ----------------------------------------------------------------------
   *  倒數目標是「第一科開考當日 00:00（香港時間）」—— 也就是中文科。
   *  下面 exams 陣列是七個考試日期，會做成一列「任務清單」，
   *  每科顯示還剩幾天；考完的會自動變灰。
   *
   *  ⚠ 日期一律寫成 +08:00（香港時間）。只寫 2027-04-08 的話，
   *    瀏覽器會當成「當地時區的午夜」，在外地看會差幾個小時。
   * ──────────────────────────────────────────────────────────────────── */
  dseCountdown: {
    icon: '⚔️',
    kicker: 'MAIN QUEST',
    title: '2027 HKDSE 終局之戰',
    targetISO: '2027-04-08T00:00:00+08:00',
    targetLabel: '中文科',
    units: ['天', '時', '分', '秒'],
    doneText: '終局之戰已開打 —— 全部考完就自由了。',

    /* ── 進度條（Boss 血條）─────────────────────────────────────────────
     * 進度 = (現在 - 起點) / (終點 - 起點)
     * 起點是中六開學日，終點是第一科開考日。
     * 想改「從哪一天開始算」就改 startISO。
     * ─────────────────────────────────────────────────────────────────── */
    startISO: '2026-09-01T00:00:00+08:00',
    startLabel: '中六開學',
    progressLabel: 'QUEST PROGRESS',
    progressSuffix: 'TIME REMAINING',
    // 依剩餘天數挑標語，由小到大比對，第一個「剩餘天數 <= untilDays」的會用
    slogans: [
      { untilDays: 0,   text: '就是今天了。深呼吸，你準備好了。' },
      { untilDays: 1,   text: '明天就上場 —— 今晚早點睡，不要再開新題目。' },
      { untilDays: 7,   text: '最後一週。把錯題再看一遍，然後相信自己。' },
      { untilDays: 30,  text: '最後一個月，撐住。每天都算數。' },
      { untilDays: 100, text: '已經進入狀態了，保持這個節奏。' },
      { untilDays: 999, text: '還有一段路，現在開始每天都來一點。' }
    ],
    exams: [
      { date: '2027-04-08T00:00:00+08:00', subject: '中文',           paper: '' },
      { date: '2027-04-09T00:00:00+08:00', subject: '英文',           paper: '卷一、卷二' },
      { date: '2027-04-10T00:00:00+08:00', subject: '英文',           paper: '卷三' },
      { date: '2027-04-12T00:00:00+08:00', subject: '數學',           paper: '必修部分' },
      { date: '2027-04-13T00:00:00+08:00', subject: '公民與社會發展', paper: '' },
      { date: '2027-04-27T00:00:00+08:00', subject: '歷史',           paper: '' },
      { date: '2027-04-28T00:00:00+08:00', subject: '旅遊與款待',     paper: '' }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  貪饕侵蝕（Voracity Erosion）氛圍特效
   * ----------------------------------------------------------------------
   *  純視覺點綴：所有圖層 pointer-events: none，永遠唔會阻擋點擊／滾動／閱讀。
   *
   *  進度唔係用固定秒數，而係跟住上面 dseCountdown 的進度條（同一條時間線）：
   *    ratio        = (現在 - startISO) / (targetISO - startISO)   0 → 1
   *    erosionLevel = ratio × maxLevel                             0% → 50%（封頂）
   *    潛伏期：ratio 50%–75%（erosionLevel 25%–37.5%）
   *           四角暗紫／深黑漸層暗角＋慢呼吸、裝飾文字短暫 RGB 偏移
   *           偶爾邊框紅色閃電（每 8–14 秒一次，弱）+ 暗紅脈動
   *    蔓延期：ratio 75%–100%（erosionLevel 37.5%–50%）
   *           暗角擴大＋ Canvas 墨漬邊界（中心保持乾淨）＋游標 hover 暗紫光暈
   *           紅色閃電更密更強（每 4–8 秒一次）
   *  （2026-12-20 約為 ratio 50.6% → 潛伏期；2027-02-12 左右入蔓延期；04-08 封頂。）
   *
   *  全站只出現一次：第一次開任何一頁就會自動開始；狀態存 localStorage，
   *  轉頁／重新整理會延續同一次（唔會重新開始），按「解除侵蝕」後永久唔再出現。
   *  想重新體驗：喺瀏覽器 console 執行
   *      localStorage.removeItem('ciallo:erosion:v1'); location.reload();
   * ──────────────────────────────────────────────────────────────────── */
  erosion: {
    storageKey: 'ciallo:erosion:v1',
    maxLevel: 50,           // 侵蝕上限（%）；ratio × maxLevel
    stage1At: 50,           // ratio 幾多 % 入「潛伏期」
    stage2At: 75,           // ratio 幾多 % 入「蔓延期」
    fadeMs: 1000,           // 按「解除侵蝕」後淡出時間（毫秒）
    revealDelayMs: 650,     // 按鈕浮現延遲（毫秒）
    glitchMinMs: 5000,      // 裝飾文字 RGB 偏移：最短間隔
    glitchMaxMs: 8000,      // 裝飾文字 RGB 偏移：最長間隔
    glitchDurationMs: 280,  // 每次偏移持續時間
    hoverChance: 0.35,      // 蔓延期：游標經過元素時觸發紫光嘅機率
    hoverGlowMs: 1100,      // 紫光維持時間
    // 紅色閃電：潛伏期（少而弱）／蔓延期（密而強）
    boltStage1MinMs: 8000,  // 潛伏期：兩次閃電最短間隔
    boltStage1MaxMs: 14000, // 潛伏期：最長間隔
    boltStage2MinMs: 4000,  // 蔓延期：最短間隔
    boltStage2MaxMs: 8000,  // 蔓延期：最長間隔
    boltDurationMs: 480,    // 每次閃電持續時間（單一拍，唔會快速閃爍）
    boltChanceTwo: 0.45,    // 一次劈出 2 道閃電嘅機率（其餘 1 道）
    // 只揀非關鍵裝飾文字（kicker），唔會揀正文
    glitchTargets: ['.quest__kicker', '.daily__kicker'],
    // 蔓延期 hover 紫光嘅目標容器
    hoverTargets: ['.quest', '.daily', '.eng-card', '.subject', '.book', '.subhead',
                   '.quest-item', '.daily__item', '.btn', '.section-nav a', 'button'],
    buttonLabel: '解除侵蝕',
    buttonSub: 'PURGE',
    ariaLabel: '解除侵蝕特效，淨化系統'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  任務欄（Study Room 每日任務）
   * ----------------------------------------------------------------------
   *  模仿遊戲任務欄，分四類：
   *    [!] 每日懸賞（bounty）  —— 預設加權隨機模式：每日按權重自動抽 3 個槽位；
   *                                撳「自選」可以改返手動長按接取（每日 3 個槽位），
   *                                香港每日凌晨 05:00 重置；每項每日最多完成 maxCompletions 次（預設 3）。越近完成過，下次抽中權重越低。
   *                                槽位未完成保持 🔒 鎖定（不可修改）；完成過至少 1 次即自動解鎖 🔓 可修改
   *                                （可繼續原任務再交付，或者自由更換其他任務；done／XP 永久保留）。
   *    [★] 終極任務（milestones）—— 長期大目標，唔可以手動交付；進度由每日懸賞／每週任務
   *                                自動計算（item.auto）；DSE 按五科各自 25%／50%／75%／100%
   *                                分四個階段，點科目可以睇齊每份試卷狀態
   *    [?] 支線委託（side）    —— 休息／跑步／飲水，每項可重複完成，賺金幣（reward）
   *    [🗓] 每週任務（groups 裡的 weekly）—— 每週一重設計數；共 181 項（英文作文 1 項
   *                                ＋ DSE 五科 2012–2026 共 180 份試卷，每份可重複交付）。
   *                                已交付過嘅項目會沉到列表最底並加綠色邊框。
   *
   *  ✏️ 改任務：直接改下面各陣列；id 定了不要改（改了舊進度會失效）。
   *  懸賞池 `bounty.pool` 每項：{ id, cat, text, metric?, subject?, studyMin?, weight? }，
   *  cat 對應 bounty.cats[].id；weight 選填（預設 1），cat.weight 係分類基準權重。
   *  bounty.weighting = 隨機模式權重：昨日完成過 ×yesterdayFactor，每遠一日未回復部分
   *  ×decay（逐步回升到 1）；近 recentDays 日重複完成再 ×recentPenalty；從未完成 ×neverBonus；
   *  同一次抽之中，同分類下一個 ×sameBatchPenalty。
   *  metric = 交付證明要填嘅硬指標：{ q, unit, base, per }（XP = base + 數字 × per）。
   *  唔寫就 fallback 去 cat.metric / group.metric；全部都可以逐項 override。
   *  estMin = 預計完成所需分鐘（UI 顯示／每週總時數加總；唔寫就 fallback studyMin）；
   *  studyMin = 完成任務時自動寫入 Study Room 打卡紀錄嘅分鐘數（0 = 唔計）；
   *  subject = 對應 studyRoom.subjects 嘅科目名（唔寫就跟 cat.subject / group.subject）。
   *  每週 group 設 repeatable: true + layout: 'catalog' → 每項交付後可以再交付，
   *  次數記喺 store.repeats；DSE 試卷由 DSE_WEEKLY_SPEC 自動生成（見檔案頂部）。
   *  ──────────────────────────────────────────────────────────────────── */
  dailyTasks: {
    kicker: 'QUEST BOARD',
    title: '溫習任務欄',
    icon: '📜',
    description: '每日 3 個懸賞槽位（加權隨機／自選），每項每日最多完成 3 次，每次交付證明都賺 XP 同時數；槽位未完成保持鎖定，完成後自動解鎖為可修改（可繼續原任務或更換其他任務）。終極任務由每日／每週任務自動推進，支線賺金幣。每週任務收錄五科 2012–2026 DSE 試卷。',
    walletIcon: '🪙',
    walletLabel: '金幣',
    streakLabel: '連續達成',

    /* [!] 每日懸賞：每日 3 個槽位，按住 1.5 秒接取，交付證明 + 滑動完成 */
    bounty: {
      kicker: 'DAILY QUESTS',
      title: '每日懸賞',
      icon: '!',
      description: '每日 3 個懸賞槽位，每項每日最多完成 3 次（每次交付都計 XP 同溫習時數）。預設「隨機」按權重自動抽（越近完成過越難再抽中，未做過會加權，可隨時重抽未交付）；亦可切去「自選」長按接取。槽位未完成保持 🔒 鎖定、不可修改；完成後自動解鎖為 🔓 可修改——可以繼續原先任務，或者自由更換其他任務。',
      acceptCount: 3,
      maxCompletions: 3,   // 每項懸賞每日最多可以交付幾多次（每次獨立計 XP 同溫習時數）
      /* 隨機模式權重（詳見上面說明）*/
      weighting: {
        yesterdayFactor: 0.15, // 昨日完成過：權重 ×0.15
        decay: 0.72,           // 每遠一日，未回復部分 ×0.72（2 日前 ≈0.39、3 日前 ≈0.56…逐步回升到 1）
        recentDays: 7,         // 近 7 日計重複次數
        recentPenalty: 0.8,    // 近 7 日每多完成一次，再 ×0.8
        neverBonus: 1.25,      // 從未完成過：×1.25
        sameBatchPenalty: 0.55,// 同一日抽到同分類之後，再抽同分類 ×0.55
        minWeight: 0.01        // 權重下限
      },
      poolTitle: '懸賞池',
      doneTitle: '今日 3 個懸賞 ×3 全清！',
      doneText: '每日懸賞全部完成 3 次，連續紀錄繼續保持。',
      streakLabel: '連續接滿 3 個懸賞',
      streakUnit: '天',
      resetHint: '每日香港時間凌晨 5:00 重置（槽位、已接、交付次數同紀錄會清空）；槽位未完成 🔒 鎖定，完成後 🔓 可修改',
      cats: [
        { id: 'routine', label: '例行', weight: 1.8, subject: '英文', studyMin: 15 },
        { id: 'history', label: '歷史', weight: 1.15, metric: { q: '今日溫習咗幾多頁？', unit: '頁', base: 12, per: 1 }, subject: '歷史', studyMin: 20 },
        { id: 'chinese', label: '中文範文', weight: 1, metric: { q: '今日溫習咗幾多頁／題？', unit: '頁', base: 12, per: 1 }, subject: '中文', studyMin: 20 }
      ],
      pool: [
        /* ── 例行公事（DSE 試題已搬去每週任務做細項）── */
        { id: 'routine-vocab-15', cat: 'routine', text: '背單字 15 分鐘', metric: { q: '今日背咗幾多個生字？', unit: '個', base: 10, per: 2 }, estMin: 15, studyMin: 15 },
        { id: 'routine-trans-3',  cat: 'routine', text: '翻譯三段英文句子', metric: { q: '今日翻譯咗幾多段？', unit: '段', base: 10, per: 5 }, estMin: 15, studyMin: 15 },
        { id: 'routine-shadow-10', cat: 'routine', text: '跟讀英語 10 分鐘', metric: { q: '今日跟讀咗幾多分鐘？', unit: '分鐘', base: 10, per: 1 }, estMin: 10, studyMin: 10 },
        { id: 'routine-podcast',  cat: 'routine', text: '聽一段英文 Podcast', metric: { q: '今日聽咗幾多分鐘 Podcast？', unit: '分鐘', base: 12, per: 1 }, estMin: 20, studyMin: 20 },

        /* ── 歷史 11 本書，每本一個懸賞 ── */
        { id: 'hist-ww1',        cat: 'history', text: '溫習歷史：《第一次世界大戰》' },
        { id: 'hist-ww2',        cat: 'history', text: '溫習歷史：《第二次世界大戰》' },
        { id: 'hist-cold-war',   cat: 'history', text: '溫習歷史：《冷戰》' },
        { id: 'hist-euro-int',   cat: 'history', text: '溫習歷史：《歐洲經濟統合》' },
        { id: 'hist-soc-culture', cat: 'history', text: '溫習歷史：《社會及文化國際協作》' },
        { id: 'hist-china-early', cat: 'history', text: '溫習歷史：《中國：早期的現代化努力（改革與革命）》' },
        { id: 'hist-mao',        cat: 'history', text: '溫習歷史：《中國：毛澤東時代的社會主義現代化及後毛澤東時代的演變》' },
        { id: 'hist-japan-1900', cat: 'history', text: '溫習歷史：《日本的現代化與蛻變 1900-1945》' },
        { id: 'hist-japan-1945', cat: 'history', text: '溫習歷史：《日本的現代化與蛻變 1945 後（日本經濟奇蹟及外交關係）》' },
        { id: 'hist-hk-city',    cat: 'history', text: '溫習歷史：《香港作為國際城市的發展》' },
        { id: 'hist-hk-politics', cat: 'history', text: '溫習歷史：《香港政治及行政轉變》' },

        /* ── 中文 16 篇範文，每篇一個懸賞；另加文言文查字詞 ── */
        { id: 'zh-classical-5', cat: 'chinese', text: '閱讀一篇文言文，然後查五個文言字詞', metric: { q: '今日查咗幾多個文言字詞？', unit: '個', base: 12, per: 2 }, estMin: 20, studyMin: 20 },
        { id: 'zh-lunyu',   cat: 'chinese', text: '溫習中文範文：《論語》〈論仁、論孝、論君子〉' },
        { id: 'zh-mengzi',  cat: 'chinese', text: '溫習中文範文：《孟子》〈魚我所欲也〉' },
        { id: 'zh-zhuangzi', cat: 'chinese', text: '溫習中文範文：《莊子》〈逍遙遊〉（節錄）' },
        { id: 'zh-xunzi',   cat: 'chinese', text: '溫習中文範文：《荀子》〈勸學〉（節錄）' },
        { id: 'zh-lianpo',  cat: 'chinese', text: '溫習中文範文：《廉頗藺相如列傳》（節錄）' },
        { id: 'zh-chushibiao', cat: 'chinese', text: '溫習中文範文：《出師表》' },
        { id: 'zh-shishuo', cat: 'chinese', text: '溫習中文範文：《師說》' },
        { id: 'zh-xishan',  cat: 'chinese', text: '溫習中文範文：《始得西山宴遊記》' },
        { id: 'zh-yueyang', cat: 'chinese', text: '溫習中文範文：《岳陽樓記》' },
        { id: 'zh-liuguo',  cat: 'chinese', text: '溫習中文範文：《六國論》' },
        { id: 'zh-shanju',  cat: 'chinese', text: '溫習中文範文：《山居秋暝》' },
        { id: 'zh-yuexia',  cat: 'chinese', text: '溫習中文範文：《月下獨酌》（其一）' },
        { id: 'zh-denglou', cat: 'chinese', text: '溫習中文範文：《登樓》' },
        { id: 'zh-niannujiao', cat: 'chinese', text: '溫習中文範文：《念奴嬌・赤壁懷古》' },
        { id: 'zh-shengshengman', cat: 'chinese', text: '溫習中文範文：《聲聲慢・秋情》' },
        { id: 'zh-qingyuan', cat: 'chinese', text: '溫習中文範文：《青玉案・元夕》' }
      ]
    },

    /* [★] 終極任務（里程碑）：長期大目標，永久保存 */
    main: {
      kicker: 'ULTIMATE QUESTS',
      title: '終極任務',
      icon: '★',
      description: '長期大目標（里程碑）。唔使亦唔可以手動交付 —— 進度由每日懸賞同每週任務自動計算；DSE 五科試卷按各科累計完成比例分四階段，撳科目睇每份試卷詳情。',
      doneTitle: '終極任務全部完成！',
      doneText: '所有大目標都達成，真正全制霸。',
      resetHint: '進度由每日懸賞／每週任務自動累計，永久保存，冇得手動交付',
      items: [
        {
          id: 'main-zh-16', text: '中文：完成 16 篇範文第一輪溫習',
          note: '每日懸賞完成一篇中文範文（隨機抽中或自選接取）就自動 +1',
          auto: { kind: 'dailyCat', cat: 'chinese', target: 16, unit: '篇' }
        },
        {
          id: 'main-hist-11', text: '歷史：完成 11 本筆記第一輪溫習',
          note: '每日懸賞完成一本歷史筆記（隨機抽中或自選接取）就自動 +1（中四級 5 本＋中五級 6 本）',
          auto: { kind: 'dailyCat', cat: 'history', target: 11, unit: '本' }
        },
        {
          id: 'main-eng-10', text: '英文：完成 10 篇 Paper 2 作文',
          note: '每週任務每交付一篇作文就自動 +1（可重複交付，一週寫幾篇計幾篇）',
          auto: { kind: 'weeklyPeriods', group: 'weekly', item: 'eng-essay', target: 10, unit: '篇' }
        },
        {
          id: 'main-dse-papers', text: 'DSE：完成五科（中文／英文／數學／歷史／旅遊與款待）2012–2026 歷屆試題',
          note: '每週任務入面 180 份試卷，首次交付就自動計 1 份（重複交付同一份唔重複計）；自由選擇年份同科目，唔限次序；各科獨立分 25%／50%／75%／100% 四階段。',
          auto: {
            kind: 'dseMilestones',
            group: 'weekly',
            target: 180,
            unit: '份',
            stages: [
              { pct: 25, label: '階段一' },
              { pct: 50, label: '階段二' },
              { pct: 75, label: '階段三' },
              { pct: 100, label: '階段四', badge: '全制霸' }
            ]
          }
        }
      ]
    },

    /* [?] 支線委託：只保留休息／生活習慣類，每項可重複完成（永久保存） */
    side: {
      kicker: 'SIDE QUESTS',
      title: '支線委託',
      icon: '?',
      description: '休息、跑步、飲水等生活小習慣，每項都可以無限次重複完成（再做再賺 XP 同金幣）；金幣永久累積。',
      doneTitle: '支線全部試過！',
      doneText: '休息、跑步、飲水都做過；想再做可以繼續重複交付賺金幣。',
      resetHint: '永久保存；每項可重複完成（交付次數同紀錄永久累積）；想加新委託就喺 data.js 嘅 dailyTasks.side.items 加',
      repeatable: true,
      metric: { q: '呢項委託實際做咗幾多？', unit: '次', base: 10, per: 2 },
      subject: '其他',
      studyMin: 0,
      /* 舊版已下架支線（只保留休息）之前賺落嘅金幣照計，唔會突然少咗 */
      legacyRewards: {
        'side-notes': 20, 'side-flashcards': 15, 'side-framework': 25,
        'side-redo-mistakes': 20, 'side-desk': 10
      },
      items: [
        { id: 'side-break', text: '休息 10 分鐘，唔睇螢幕', reward: 5, estMin: 10, studyMin: 0,
          metric: { q: '今次休息咗幾多分鐘？', unit: '分鐘', base: 5, per: 1 } },
        { id: 'side-run-10', text: '跑步 10 分鐘', reward: 10, estMin: 10, studyMin: 0,
          metric: { q: '今次跑咗幾多分鐘？', unit: '分鐘', base: 10, per: 1 } },
        { id: 'side-water', text: '飲水', reward: 5, estMin: 1, studyMin: 0,
          metric: { q: '今次飲咗幾多杯水？', unit: '杯', base: 5, per: 2 } }
      ]
    },

    /* [🗓] 每週任務（沿用原本 groups 多組格式；可加其他 cycle） */
    groups: [
      {
        id: 'weekly',
        cycle: 'weekly',
        repeatable: true,
        layout: 'catalog',
        kicker: 'WEEKLY QUEST',
        title: '每週任務',
        icon: '🗓️',
        description: '每週一凌晨 5 點重設計數；收錄英文作文同五科 2012–2026 DSE 共 180 份試卷，每項都可以重複交付（再做再計 XP 同時數）。全部任務所需時間會自動加總；已交付過嘅項目會沉到最底並加上綠色邊框。年份自由揀，唔限次序。',
        doneTitle: '每週任務全部制霸！',
        doneText: '五科 2012–2026 共 180 份試卷同英文作文全部首次交付完成；想再練可以繼續重複交付。',
        streakLabel: '連續有交付',
        streakUnit: '週',
        resetHint: '每週一香港時間凌晨 5:00 重設計數；歷屆試題進度跨週累計，已交付項目一直留喺最底（綠色框），可隨時再交付',
        metric: { q: '篇作文寫咗幾多字？', unit: '字', base: 20, per: 0.1 },
        subject: '英文',
        studyMin: 90,
        items: [
          { id: 'eng-essay', text: '每週英文作文：寫一篇 Paper 2 Part A＋Part B', note: '約 90 分鐘 · 可重複交付：一週寫多篇會逐篇計 XP 同時數，終極任務「英文 10 篇」逐篇 +1', estMin: 90, studyMin: 90 },
          /* ── DSE 五科 2012–2026 共 180 份試卷：由 DSE_WEEKLY_SPEC 自動生成（見檔案頂部）── */
          ...buildDseWeeklyItems()
        ]
      }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  英文專區（獨立分頁 english.html）
   * ----------------------------------------------------------------------
   *  主動拼寫特訓 + 發音 + 寫作升級復盤。
   *
   *  ✏️ 加單字：喺下面 words[] 加一筆，格式：
   *     {
   *       id: 'unique-id',              // 唯一，定了不要改
   *       word: 'deteriorate',          // 目標英文生字（會被挖空）
   *       zh: '惡化；變壞',              // 繁體中文解釋
   *       pos: 'v.',                    // 詞性
   *       topic: '環境',                // 要對應 topics[] 的 name
   *       example: 'The situation has ___ rapidly.',  // 例句，用 ___ 代表目標字
   *       hint: '首字母 d，10 個字母',   // 選填；唔填就自動由 word 產生
   *       collocations: ['rapidly deteriorate', 'deteriorate into'],  // 選填
   *       upgrade: '取代 "get worse"，寫作更高分',                    // 選填
   *       confusable: [{ w: 'detour', zh: '繞道；迂迴' }, { w: 'determine', zh: '決定；確定' }],  // 選填
   *       accept: ['marginalized']      // 選填：其他都當啱嘅拼法（英美變體）
   *     }
   *
   *  ⚠ 英式/美式拼法（-ise/-ize）系統會自動互通，唔使寫 accept；
   *    其他特別變體（例如 -our/-or、-re/-er）就自己加落 accept 陣列。
   *    （marginalised → marginalized 已自動認得，下面 accept 係示範。）
   *
   *  ⚠ example 一定要有 ___，系統會挖空俾你盲打。
   *     topic 一定要對應 topics[].name，否則篩選唔到。
   * ──────────────────────────────────────────────────────────────────── */
  english: {
    title: '英文專區',
    subtitle: 'Active Recall',
    description: '睇中文同挖空例句，盲打英文生字。串錯會逐字母指出。',
    icon: '🔤',
    kicker: 'VOCAB QUEST',

    /* 主題分類（按 DSE Paper 2 常考議題）*/
    topics: [
      { name: '環境', icon: '🌱' },
      { name: '科技', icon: '💻' },
      { name: '社會', icon: '🏙' },
      { name: '教育', icon: '📚' },
      { name: '經濟', icon: '📈' }
    ],

    /* UI 文字（改這裡就全部跟著變）*/
    ui: {
      allTopics: '全部主題',
      answerLabel: '打出英文生字…',
      submit: '提交答案 ↗',
      hint: '提示',
      reveal: '揭曉答案',
      replay: '重播發音 🔊',
      slow: '慢速 0.75x',
      normal: '正常 0.95x',
      correct: '正確！',
      wrong: '串錯咗 — 紅色係出錯嘅字母',
      next: '下一題 →',
      retryLater: '呢個字會喺 3 題後再考你',
      streakDone: '連續答啱 2 次，呢個字畢業了',
      collocations: '地道配搭',
      upgrade: '寫作升級',
      confusable: '易混淆字',
      progress: '進度',
      mastered: '已掌握',
      learning: '學習中',
      empty: '呢個主題仲未有單字。',
      keyboardHint: '快捷鍵：Tab 重播發音 · Enter 提交'
    },

    /* 錯詞重練設定 */
    retryAfter: 3,        // 錯字隔幾多題後再考
    masterStreak: 2,      // 連續答啱幾多次先畢業
    nextCooldown: 2,      // 提交後冷卻幾多秒先可以去下一題（留時間睇復盤）

    /* ✏️ 題庫：照上面格式加字 */
    words: [
      {
        id: 'deteriorate', word: 'deteriorate', zh: '惡化；變壞', pos: 'v.', topic: '環境',
        example: 'Air quality has ___ rapidly in recent years.',
        collocations: ['rapidly deteriorate', 'deteriorate into a crisis'],
        upgrade: '取代 "get worse"，Paper 2 寫作更高分',
        confusable: [{ w: 'detour', zh: '繞道；迂迴' }, { w: 'determine', zh: '決定；確定' }]
      },
      {
        id: 'mitigate', word: 'mitigate', zh: '減輕；緩和', pos: 'v.', topic: '環境',
        example: 'The government should take steps to ___ the effects of climate change.',
        collocations: ['mitigate the impact', 'mitigate risks'],
        upgrade: '取代 "reduce"，更書面語',
        confusable: [{ w: 'migrate', zh: '遷移；移民' }, { w: 'mitigation', zh: '緩解（名詞）' }]
      },
      {
        id: 'sustainable', word: 'sustainable', zh: '可持續的', pos: 'adj.', topic: '環境',
        example: 'We need to develop ___ energy sources for the future.',
        collocations: ['sustainable development', 'sustainable energy'],
        upgrade: '取代 "good for the environment"',
        confusable: [{ w: 'sustain', zh: '維持（動詞）' }, { w: 'sustainability', zh: '可持續性（名詞）' }]
      },
      {
        id: 'innovation', word: 'innovation', zh: '創新；新方法', pos: 'n.', topic: '科技',
        example: 'Technological ___ has transformed the way we communicate.',
        collocations: ['technological innovation', 'drive innovation'],
        upgrade: '取代 "new idea"',
        confusable: [{ w: 'invention', zh: '發明（名詞）' }, { w: 'innovative', zh: '創新的（形容詞）' }]
      },
      {
        id: 'obsolete', word: 'obsolete', zh: '過時的；已被淘汰的', pos: 'adj.', topic: '科技',
        example: 'Many traditional skills have become ___ in the digital age.',
        collocations: ['become obsolete', 'obsolete technology'],
        upgrade: '取代 "out of date"',
        confusable: [{ w: 'absolute', zh: '絕對的' }, { w: 'obscure', zh: '模糊的；晦澀的' }]
      },
      {
        id: 'inequality', word: 'inequality', zh: '不平等', pos: 'n.', topic: '社會',
        example: 'The gap between rich and poor reflects social ___.',
        collocations: ['social inequality', 'reduce inequality'],
        upgrade: '取代 "unfairness"',
        confusable: [{ w: 'inequity', zh: '不公平（名詞）' }, { w: 'equality', zh: '平等（相反詞）' }]
      },
      {
        id: 'marginalised', word: 'marginalised', zh: '被邊緣化的', pos: 'adj.', topic: '社會',
        example: 'Society should support ___ groups in the community.',
        collocations: ['marginalised groups', 'socially marginalised'],
        upgrade: '取代 "ignored people"',
        confusable: [{ w: 'marginal', zh: '邊緣的；次要的' }, { w: 'marginalize', zh: '邊緣化（美式拼法）' }],
        accept: ['marginalized']
      },
      {
        id: 'curriculum', word: 'curriculum', zh: '課程（大綱）', pos: 'n.', topic: '教育',
        example: 'Coding has been added to the school ___.',
        collocations: ['school curriculum', ' broaden the curriculum'],
        upgrade: '取代 "school subjects"',
        confusable: [{ w: 'curriculum vitae', zh: '履歷（CV）' }, { w: 'curricular', zh: '課程的（形容詞）' }]
      },
      {
        id: 'academic', word: 'academic', zh: '學業的；學術的', pos: 'adj.', topic: '教育',
        example: 'Students are under pressure to improve their ___ performance.',
        collocations: ['academic performance', 'academic pressure'],
        upgrade: '取代 "school work"',
        confusable: [{ w: 'academical', zh: '學術的（較少用）' }, { w: 'academy', zh: '學院；研究院' }]
      },
      {
        id: 'inflation', word: 'inflation', zh: '通貨膨脹', pos: 'n.', topic: '經濟',
        example: 'Rising ___ has affected the cost of living.',
        collocations: ['rising inflation', 'control inflation'],
        upgrade: '取代 "prices going up"',
        confusable: [{ w: 'inflationary', zh: '通脹的（形容詞）' }, { w: 'inflate', zh: '使膨脹（動詞）' }]
      },
      {
        id: 'subsidy', word: 'subsidy', zh: '補貼；津貼', pos: 'n.', topic: '經濟',
        example: 'The government provides a ___ for small businesses.',
        collocations: ['government subsidy', 'provide a subsidy'],
        upgrade: '取代 "government money"',
        confusable: [{ w: 'subsidise', zh: '補貼（英式動詞）' }, { w: 'subsidiary', zh: '子公司；附屬的' }]
      }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  溫習專區
   * ----------------------------------------------------------------------
   *  主頁導覽列最右邊那一項「溫習」，點下去會開 study.html ——
   *  那一頁只做一件事：列出下面 subjects 裡的各個專區讓你選。
   *
   *  ⚠ 每個專區的內文（書單）不在這裡，在下面各自的區塊：
   *     chinese / history。
   *
   *  ✏️ 要加第三科（例如英文）：
   *     1. 在 subjects 陣列補一項（key / name / page）
   *     2. 在下面新增一個對應 key 的區塊（照 chinese 的格式）
   *     3. 複製 chinese.html 改成新的一頁
   * ──────────────────────────────────────────────────────────────────── */
  study: {
    title: '溫習',
    subtitle: 'Study',
    description: '選一科進去，筆記都在裡面。',
    // 各專區頁面共用的文字（改這裡，中文和歷史都會跟著變）
    ui: {
      backLabel: '← 回到溫習',
      openLabel: '在新分頁開啟 ↗',
      downloadLabel: '下載 PDF',
      remoteOpenLabel: '開啟 PDF ↗',
      closeLabel: '收起閱讀器',
      readerHint: '看不到內容或只有第一頁的話，按「在新分頁開啟」用手機內建的閱讀器看。',
      missingText: '找不到這個專區的資料。',
      emptyText: '這個專區的試卷清單還沒加入。'
    },
    subjects: [
      {
        key: 'chinese',
        name: '中文專區',
        icon: '文',
        page: 'chinese.html',
        description: '中文科的溫習資料。'
      },
      {
        key: 'english',
        name: '英文專區',
        icon: 'A',
        page: 'english.html',
        description: 'DSE 主動拼寫特訓、發音、寫作升級復盤。',
        unit: '個單字'
      },
      {
        key: 'history',
        name: '歷史專區',
        icon: '史',
        page: 'history.html',
        description: '中四、中五的歷史科筆記。'
      },
      {
        key: 'dse',
        name: 'DSE 試卷庫',
        icon: '卷',
        page: 'dse.html',
        description: 'English、Math、History、THS 四科的歷屆試卷。',
        unit: '份試卷'
      },
      {
        key: 'studyroom',
        name: 'Study Room',
        icon: '⏱',
        page: 'study-room.html',
        description: '讀書計時、每日任務、打卡紀錄。',
        unit: '個功能'
      },
      {
        key: 'customtask',
        name: '自訂任務',
        icon: '📷',
        page: 'custom-task.html',
        description: '上載相片憑證（可選打字說明），AI 自動寫低文字紀錄。',
        meta: '可選打字'
      },
      {
        key: 'rest',
        name: '休息區',
        icon: '♪',
        page: 'rest.html',
        description: '聽 My Favorite Music 放鬆一下，乜都唔好諗。',
        unit: '首音樂'
      },
      {
        key: 'workspace',
        name: '工作區',
        icon: '⚒',
        page: 'workspace.html',
        description: '香港公共交通實時到站預報、CS2 經驗值計算器。',
        meta: '2 個工具'
      }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  Study Room（獨立分頁 study-room.html）
   * ----------------------------------------------------------------------
   *  讀書計時 + 打卡紀錄。全部存在瀏覽器 localStorage，不會上傳。
   *  ✏️ 想加／改科目就改下面的 subjects 陣列。
   * ──────────────────────────────────────────────────────────────────── */
  studyRoom: {
    title: 'Study Room',
    subtitle: 'Focus & Track',
    description: '揀科、計時、完成後打卡。登入後紀錄會同步到雲端。',
    // Study Room 同步 API（Cloudflare Worker + R2）
    // 部署 api/worker.js 之後取得的網址
    syncApiUrl: 'https://study-room-sync.ciall0.workers.dev',
    icon: '⏱️',
    kicker: 'FOCUS SESSION',
    subjects: ['中文', '英文', '數學', '歷史', '公民與社會發展', '旅遊與款待', '其他'],
    todayLabel: '今日',
    weekLabel: '本週',
    totalLabel: '累計',
    recordTitle: '打卡紀錄',
    emptyRecordText: '還沒有紀錄。完成一節讀書就會出現在這裡。',
    // 打卡紀錄圖表設定
    chartDays: 30,        // 山峰圖顯示最近幾多日
    streakGoal: 30,       // 連續環的目標日數（環填滿 = 達成）
    clearLabel: '清除紀錄',
    clearConfirm: '確定要清除所有讀書紀錄嗎？此動作不能復原。'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  休息區（獨立分頁 rest.html）
   * ----------------------------------------------------------------------
   *  只係播主頁的 My Favorite Music（同一個 data.js 的 music 區塊），
   *  唔會改動任何音樂資料。播放器同主頁一樣：換專輯、曲目、進度條、
   *  音量、自動接下一首；另外記住上次揀的專輯／曲目／音量。
   * ──────────────────────────────────────────────────────────────────── */
  rest: {
    title: '休息區',
    subtitle: 'Rest Area',
    description: '聽下《My Favorite Music》，乜都唔好諗，休息完先再溫習。',
    hint: '← → 換專輯　·　空白鍵 播放／暫停'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  工作區（獨立分頁 workspace.html）
   * ----------------------------------------------------------------------
   *  小工具分頁：香港公共交通到站預報（hkbus-eta.js，第一次搜尋先下載
   *  路線資料）、CS2 XP 計算器（cs2-xp.js，由主頁搬入）。
   *  分頁切換與 #bus / #cs2 深鏈喺 workspace.js；頁首由 study.js 產生。
   * ──────────────────────────────────────────────────────────────────── */
  workspace: {
    title: '工作區',
    subtitle: 'Workspace',
    description: '小工具：香港公共交通實時到站預報、CS2 經驗值（XP）計算器。'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  自訂任務（獨立分頁 custom-task.html）
   * ----------------------------------------------------------------------
   *  極簡上傳頁（可選打字說明）＋文字紀錄時間線（custom-task.js）。
   *  上載相片憑證 → Worker /proofs/upload 存 temp-proofs/；AI 背景辨識後
   *  寫 records/ 文字紀錄並即刪相片。此頁需要先喺 Study Room 登入同步。
   * ──────────────────────────────────────────────────────────────────── */
  customTask: {
    title: '自訂任務',
    subtitle: 'Photo Proofs',
    description: '影張相或者上載相片做憑證；可以揀打幾句說明，唔打都得。AI 會自動睇相，幫你寫低一條文字紀錄。相片辨識完即刻刪除，唔會保留。'
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  DSE 試卷庫（子頁面 dse.html）
   * ----------------------------------------------------------------------
   *  PDF 放在 Cloudflare R2，四個科目各一個 bucket（見下面的 buckets）。
   *
   *  ⚠ R2 的公開網址「不支援目錄列表」—— 開 https://pub-xxx.r2.dev/ 會回 404，
   *    所以沒有辦法自動列出試卷。試卷清單是手寫在下面的 books 陣列裡，
   *    加新試卷就在 books 加一行（file 用完整網址，前面不用加 ../）。
   *
   *  level 相同的會自動分成同一組（這裡用科名當組名）。
   *  檔案要開 CORS / 允許嵌入才能在 iframe 裡直接看（R2 公開 bucket 預設可以）。
   * ──────────────────────────────────────────────────────────────────── */
  dse: {
    title: 'DSE 試卷庫',
    subtitle: 'DSE Past Papers',
    description: '四個科目的歷屆試卷，共 132 份 PDF，可以直接在這裡看。',
    // 分組標題後面顯示的單位（預設是「本」，試卷用「份」）
    unit: '份',
    // 四個 bucket 的根網址，方便對照（books 裡的 file 要用完整網址）
    buckets: {
      eng: 'https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev',
      math: 'https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev',
      history: 'https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev',
      ths: 'https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev'
    },
    /* 側欄／分頁用的科目分組。
       groups 裡的每個字串要對到下面 books 的 level（要一字不差）。
       加新科目就在這裡補一筆，books 用新的 level 值就好。 */
    subjects: [
      { key: 'english', name: 'English', icon: '英',
        groups: ['English · Marking Scheme', 'English · Reading Passage'] },
      { key: 'math', name: 'Math', icon: '數',
        groups: ['Math · P1', 'Math · P2'] },
      { key: 'history', name: 'History', icon: '史',
        groups: ['History · P1', 'History · P2', 'History · 綜合卷'] },
      { key: 'ths', name: 'THS', icon: '旅',
        groups: ['THS · 卷一', 'THS · 卷二', 'THS · 綜合卷', 'THS · 參考答案'] }
    ],
    // 搜尋框、年份篩選的文案
    ui: {
      searchPlaceholder: '搜尋年份、科目或卷別…例如 2024 / History / 參考答案',
      yearAll: '全部年份',
      clearLabel: '清除',
      emptyText: '沒有符合的試卷。試試別的關鍵字，或按「清除」。',
      searchNote: '搜尋結果 —— 以下包含所有科目的符合項目'
    },
    books: [
      /* ── English · Marking Scheme（16 份）── */
      { level: "English · Marking Scheme", title: "2012", note: "", size: "1.7 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2012 MS.pdf" },
      { level: "English · Marking Scheme", title: "2013", note: "", size: "6.4 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2013 MS.pdf" },
      { level: "English · Marking Scheme", title: "2014", note: "", size: "6.2 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2014 MS.pdf" },
      { level: "English · Marking Scheme", title: "2015", note: "", size: "8.0 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2015 MS.pdf" },
      { level: "English · Marking Scheme", title: "2016", note: "", size: "3.5 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2016 MS.pdf" },
      { level: "English · Marking Scheme", title: "2017", note: "", size: "3.4 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2017 MS.pdf" },
      { level: "English · Marking Scheme", title: "2018", note: "", size: "4.0 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2018 MS.pdf" },
      { level: "English · Marking Scheme", title: "2019", note: "", size: "0.9 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2019 MS.pdf" },
      { level: "English · Marking Scheme", title: "2020", note: "", size: "7.3 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2020 MS.pdf" },
      { level: "English · Marking Scheme", title: "2021", note: "", size: "14.9 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2021 MS.pdf" },
      { level: "English · Marking Scheme", title: "2022", note: "", size: "9.1 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2022 MS.pdf" },
      { level: "English · Marking Scheme", title: "2023", note: "", size: "10.0 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2023 MS.pdf" },
      { level: "English · Marking Scheme", title: "2024", note: "MS + CP", size: "25.0 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2024 MS+CP.pdf" },
      { level: "English · Marking Scheme", title: "2025", note: "", size: "5.4 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/2025 MS.pdf" },
      { level: "English · Marking Scheme", title: "PP", note: "Practice Paper", size: "1.3 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/PP MS.pdf" },
      { level: "English · Marking Scheme", title: "SP", note: "Sample Paper", size: "0.8 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading ans/MS/SP MS.pdf" },

      /* ── English · Reading Passage（20 份）── */
      { level: "English · Reading Passage", title: "2012", note: "", size: "1.4 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2012/2012.pdf" },
      { level: "English · Reading Passage", title: "2013", note: "Reading Passage", size: "1.8 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2013/2013 Reading Passage.pdf" },
      { level: "English · Reading Passage", title: "2014", note: "", size: "2.6 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2014/2014.pdf" },
      { level: "English · Reading Passage", title: "2015", note: "", size: "1.3 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2015/2015.pdf" },
      { level: "English · Reading Passage", title: "2016", note: "", size: "5.5 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2016/2016.pdf" },
      { level: "English · Reading Passage", title: "2017", note: "", size: "1.6 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2017/2017.pdf" },
      { level: "English · Reading Passage", title: "2018", note: "", size: "0.8 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2018/2018.pdf" },
      { level: "English · Reading Passage", title: "2019 A", note: "Part A", size: "0.2 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2019/2019 A.pdf" },
      { level: "English · Reading Passage", title: "2019 B1", note: "Part B1", size: "5.4 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2019/2019 B1.pdf" },
      { level: "English · Reading Passage", title: "2019 B2", note: "Part B2", size: "0.5 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2019/2019 B2.pdf" },
      { level: "English · Reading Passage", title: "2020", note: "", size: "1.7 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2020/2020.pdf" },
      { level: "English · Reading Passage", title: "2021", note: "", size: "9.2 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2021/2021.pdf" },
      { level: "English · Reading Passage", title: "2022", note: "", size: "22.6 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2022/2022.pdf" },
      { level: "English · Reading Passage", title: "2023", note: "", size: "11.6 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2023/2023.pdf" },
      { level: "English · Reading Passage", title: "2024 A", note: "Part A", size: "13.6 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2024/2024 A.pdf" },
      { level: "English · Reading Passage", title: "2024 B1", note: "Part B1", size: "12.2 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2024/2024 B1.pdf" },
      { level: "English · Reading Passage", title: "2024 B2", note: "Part B2", size: "18.7 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2024/2024 B2.pdf" },
      { level: "English · Reading Passage", title: "2025", note: "P1", size: "2.1 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/2025/2025 P1.pdf" },
      { level: "English · Reading Passage", title: "Practice Paper", note: "2012", size: "0.3 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/Practice Paper/2012 Practice Paper.pdf" },
      { level: "English · Reading Passage", title: "Sample Paper", note: "2012", size: "0.6 MB", file: "https://pub-3baf68b3eac4428a8b3bf978848b3a6a.r2.dev/reading passage/Paper 1/Sample Paper/2012 Sample Paper.pdf" },

      /* ── Math · P1（14 份）── */
      { level: "Math · P1", title: "2012", note: "P1", size: "0.9 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2012/2012 P1.pdf" },
      { level: "Math · P1", title: "2013", note: "P1", size: "1.0 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2013/2013 P1.pdf" },
      { level: "Math · P1", title: "2014", note: "P1", size: "1.6 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2014/2014 P1.pdf" },
      { level: "Math · P1", title: "2015", note: "P1", size: "1.5 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2015/2015 P1.pdf" },
      { level: "Math · P1", title: "2016", note: "P1", size: "7.2 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2016/2016 P1.pdf" },
      { level: "Math · P1", title: "2017", note: "P1", size: "4.6 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2017/2017 P1.pdf" },
      { level: "Math · P1", title: "2018", note: "P1", size: "4.8 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2018/2018 P1.pdf" },
      { level: "Math · P1", title: "2019", note: "P1", size: "10.9 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2019/2019 P1.pdf" },
      { level: "Math · P1", title: "2020", note: "P1", size: "2.3 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2020/2020 P1.pdf" },
      { level: "Math · P1", title: "2021", note: "P1", size: "0.6 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2021/2021 P1.pdf" },
      { level: "Math · P1", title: "2022", note: "P1", size: "8.1 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2022/2022 P1.pdf" },
      { level: "Math · P1", title: "2023", note: "P1", size: "1.2 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2023/2023 P1.pdf" },
      { level: "Math · P1", title: "2024", note: "P1", size: "6.5 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2024/2024 P1.pdf" },
      { level: "Math · P1", title: "2025", note: "P1", size: "5.1 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2025/2025 P1.pdf" },

      /* ── Math · P2（14 份）── */
      { level: "Math · P2", title: "2012", note: "P2", size: "0.3 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2012/2012 P2.pdf" },
      { level: "Math · P2", title: "2013", note: "P2", size: "0.3 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2013/2013 P2.pdf" },
      { level: "Math · P2", title: "2014", note: "P2", size: "1.3 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2014/2014 P2.pdf" },
      { level: "Math · P2", title: "2015", note: "P2", size: "0.6 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2015/2015 P2.pdf" },
      { level: "Math · P2", title: "2016", note: "P2", size: "1.9 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2016/2016 P2.pdf" },
      { level: "Math · P2", title: "2017", note: "P2", size: "1.9 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2017/2017 P2.pdf" },
      { level: "Math · P2", title: "2018", note: "P2", size: "0.2 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2018/2018 P2.pdf" },
      { level: "Math · P2", title: "2019", note: "P2", size: "0.8 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2019/2019 P2.pdf" },
      { level: "Math · P2", title: "2020", note: "P2", size: "0.6 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2020/2020 P2.pdf" },
      { level: "Math · P2", title: "2021", note: "P2", size: "0.2 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2021/2021 P2.pdf" },
      { level: "Math · P2", title: "2022", note: "P2", size: "1.1 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2022/2022 P2.pdf" },
      { level: "Math · P2", title: "2023", note: "P2", size: "0.4 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2023/2023 P2.pdf" },
      { level: "Math · P2", title: "2024", note: "P2", size: "1.2 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2024/2024 P2.pdf" },
      { level: "Math · P2", title: "2025", note: "P2", size: "0.2 MB", file: "https://pub-c29bfeb95e54401c9497a28e66ef82af.r2.dev/3. 數學/2025/2025 P2.pdf" },

      /* ── History · P1（12 份）── */
      { level: "History · P1", title: "2012", note: "P1", size: "6.9 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2012/2012 P1.pdf" },
      { level: "History · P1", title: "2013", note: "P1", size: "8.3 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2013/2013 P1.pdf" },
      { level: "History · P1", title: "2014", note: "P1", size: "0.6 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2014/2014 P1.pdf" },
      { level: "History · P1", title: "2015", note: "P1", size: "0.5 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2015/2015 P1.pdf" },
      { level: "History · P1", title: "2016", note: "P1", size: "0.5 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2016/2016 P1.pdf" },
      { level: "History · P1", title: "2017", note: "P1", size: "0.7 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2017/2017 P1.pdf" },
      { level: "History · P1", title: "2018", note: "P1", size: "0.6 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2018/2018 P1.pdf" },
      { level: "History · P1", title: "2019", note: "P1", size: "0.3 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2019/2019 P1.pdf" },
      { level: "History · P1", title: "2020", note: "P1", size: "0.5 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2020/2020 P1.pdf" },
      { level: "History · P1", title: "2021", note: "P1", size: "3.7 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2021/2021 P1.pdf" },
      { level: "History · P1", title: "2022", note: "P1", size: "0.4 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2022/2022 P1.pdf" },
      { level: "History · P1", title: "2023", note: "P1", size: "0.4 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2023/2023 P1.pdf" },

      /* ── History · P2（12 份）── */
      { level: "History · P2", title: "2012", note: "P2", size: "0.9 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2012/2012 P2.pdf" },
      { level: "History · P2", title: "2013", note: "P2", size: "0.9 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2013/2013 P2.pdf" },
      { level: "History · P2", title: "2014", note: "P2", size: "0.2 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2014/2014 P2.pdf" },
      { level: "History · P2", title: "2015", note: "P2", size: "0.2 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2015/2015 P2.pdf" },
      { level: "History · P2", title: "2016", note: "P2", size: "0.3 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2016/2016 P2.pdf" },
      { level: "History · P2", title: "2017", note: "P2", size: "0.3 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2017/2017 P2.pdf" },
      { level: "History · P2", title: "2018", note: "P2", size: "0.2 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2018/2018 P2.pdf" },
      { level: "History · P2", title: "2019", note: "P2", size: "0.2 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2019/2019 P2.pdf" },
      { level: "History · P2", title: "2020", note: "P2", size: "0.2 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2020/2020 P2.pdf" },
      { level: "History · P2", title: "2021", note: "P2", size: "0.5 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2021/2021 P2.pdf" },
      { level: "History · P2", title: "2022", note: "P2", size: "0.1 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2022/2022 P2.pdf" },
      { level: "History · P2", title: "2023", note: "P2", size: "0.1 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2023/2023 P2.pdf" },

      /* ── History · 綜合卷（2 份）── */
      { level: "History · 綜合卷", title: "2024", note: "整份試卷", size: "7.3 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2024/2024.pdf" },
      { level: "History · 綜合卷", title: "2025", note: "整份試卷", size: "7.4 MB", file: "https://pub-f50c30463ef544feae10f9adc4cc0eee.r2.dev/4. 歷史/2025/2025.pdf" },

      
      /* ── THS · 卷一（14 份）── */
      { level: "THS · 卷一", title: "2012", note: "卷一", size: "1.1 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2012/2012卷一.pdf" },
      { level: "THS · 卷一", title: "2013", note: "卷一", size: "0.8 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2013/2013卷一.pdf" },
      { level: "THS · 卷一", title: "2014", note: "卷一", size: "0.9 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2014/2014卷一.pdf" },
      { level: "THS · 卷一", title: "2015", note: "卷一", size: "0.9 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2015/2015卷一.pdf" },
      { level: "THS · 卷一", title: "2016", note: "卷一", size: "1.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2016/2016卷一.pdf" },
      { level: "THS · 卷一", title: "2017", note: "卷一", size: "1.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2017/2017卷一.pdf" },
      { level: "THS · 卷一", title: "2018", note: "卷一", size: "1.0 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2018/2018卷一.pdf" },
      { level: "THS · 卷一", title: "2019", note: "卷一", size: "1.0 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2019/2019卷一.pdf" },
      { level: "THS · 卷一", title: "2020", note: "卷一", size: "1.0 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2020/2020卷一.pdf" },
      { level: "THS · 卷一", title: "2021", note: "卷一", size: "2.6 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2021/2021卷一.pdf" },
      { level: "THS · 卷一", title: "2022", note: "卷一", size: "3.0 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2022/2022 卷一.pdf" },
      { level: "THS · 卷一", title: "2023", note: "卷一", size: "4.0 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2023/2023卷一.pdf" },
      { level: "THS · 卷一", title: "2024", note: "卷一", size: "0.8 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2024/2024卷一.pdf" },
      { level: "THS · 卷一", title: "2026", note: "卷一", size: "0.5 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2026/2026 P1.pdf" },

      /* ── THS · 卷二（14 份）── */
      { level: "THS · 卷二", title: "2012", note: "卷二", size: "0.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2012/2012卷二.pdf" },
      { level: "THS · 卷二", title: "2013", note: "卷二", size: "0.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2013/2013卷二.pdf" },
      { level: "THS · 卷二", title: "2014", note: "卷二", size: "0.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2014/2014卷二.pdf" },
      { level: "THS · 卷二", title: "2015", note: "卷二", size: "0.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2015/2015卷二.pdf" },
      { level: "THS · 卷二", title: "2016", note: "卷二", size: "0.4 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2016/2016卷二.pdf" },
      { level: "THS · 卷二", title: "2017", note: "卷二", size: "0.4 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2017/2017卷二.pdf" },
      { level: "THS · 卷二", title: "2018", note: "卷二", size: "0.4 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2018/2018卷二.pdf" },
      { level: "THS · 卷二", title: "2019", note: "卷二", size: "0.4 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2019/2019卷二.pdf" },
      { level: "THS · 卷二", title: "2020", note: "卷二", size: "0.3 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2020/2020卷二.pdf" },
      { level: "THS · 卷二", title: "2021", note: "卷二", size: "0.6 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2021/2021卷二.pdf" },
      { level: "THS · 卷二", title: "2022", note: "卷二", size: "0.6 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2022/2022 卷二.pdf" },
      { level: "THS · 卷二", title: "2023", note: "卷二", size: "0.7 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2023/2023卷二.pdf" },
      { level: "THS · 卷二", title: "2024", note: "卷二", size: "0.2 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2024/2024卷二.pdf" },
      { level: "THS · 卷二", title: "2026", note: "卷二", size: "0.2 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2026/2026 P2.pdf" },

      /* ── THS · 綜合卷（1 份）── */
      { level: "THS · 綜合卷", title: "2025", note: "卷一 + 卷二（C 卷）", size: "53.1 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2025/2025 C.pdf" },
      /* ── THS · 參考答案（13 份）── */
      { level: "THS · 參考答案", title: "2012", note: "參考答案", size: "0.7 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2012/2012參考答案.pdf" },
      { level: "THS · 參考答案", title: "2013", note: "參考答案", size: "1.0 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2013/2013參考答案.pdf" },
      { level: "THS · 參考答案", title: "2014", note: "參考答案", size: "0.8 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2014/2014參考答案.pdf" },
      { level: "THS · 參考答案", title: "2015", note: "參考答案", size: "0.9 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2015/2015參考答案.pdf" },
      { level: "THS · 參考答案", title: "2016", note: "參考答案", size: "1.8 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2016/2016參考答案.pdf" },
      { level: "THS · 參考答案", title: "2017", note: "參考答案", size: "1.6 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2017/2017參考答案.pdf" },
      { level: "THS · 參考答案", title: "2018", note: "參考答案", size: "1.8 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2018/2018參考答案.pdf" },
      { level: "THS · 參考答案", title: "2019", note: "參考答案", size: "1.5 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2019/2019參考答案.pdf" },
      { level: "THS · 參考答案", title: "2020", note: "參考答案", size: "1.4 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2020/2020參考答案.pdf" },
      { level: "THS · 參考答案", title: "2021", note: "參考答案", size: "5.8 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2021/2021參考答案.pdf" },
      { level: "THS · 參考答案", title: "2022", note: "參考答案", size: "4.5 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2022/2022參考答案.pdf" },
      { level: "THS · 參考答案", title: "2023", note: "參考答案", size: "1.1 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2023/2023參考答案.pdf" },
      { level: "THS · 參考答案", title: "2024", note: "參考答案", size: "1.2 MB", file: "https://pub-b6a78c6633e041af881238b0b9a3e6e1.r2.dev/5. 旅遊與款待/2024/2024參考答案.pdf" }


    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  中文專區（子頁面 chinese.html）
   * ----------------------------------------------------------------------
   *  PDF 放在 chinese/ 資料夾（檔名 ASCII）。
   *  格式跟下面的 history 一樣，level 相同的會自動分成同一組。
   * ──────────────────────────────────────────────────────────────────── */
  chinese: {
    title: '中文專區',
    subtitle: 'Chinese',
    description: '中文科的溫習資料。點書名可以直接在這裡看。',
    books: [
      { level: '寫作', title: '論據資料', note: '', size: '1.1 MB', file: 'chinese/cn-arguments.pdf' }
    ]
  },

  /* ──────────────────────────────────────────────────────────────────────
   *  歷史專區（子頁面 history.html）
   * ----------------------------------------------------------------------
   *  PDF 放在 history/ 資料夾，檔名都改成 ASCII 了。
   *  原始檔在 E:\history，沒有複製進專案（那些中文檔名在網址裡要編碼，
   *  而且有空格和括號，容易出問題）。
   *
   *  ✏️ 要加書：把 PDF 放進 history/（檔名用英文數字），
   *     再在下面 books 陣列補一筆。level 相同的會自動分成同一組，
   *     所以用新的 level 值就會多出一個分組（「其他」就是這樣來的）。
   *     size 只是顯示用的，換了 PDF 記得順手改一下。
   * ──────────────────────────────────────────────────────────────────── */
  history: {
    title: '歷史專區',
    subtitle: 'History Notes',
    description: '中四、中五的歷史科筆記，共 12 本。點書名可以直接在這裡看。',
    books: [
      { level: '中四級', title: '第一次世界大戰',       note: '2024-2025 ・ 教師版', size: '6.3 MB',  file: 'history/s4-ww1.pdf' },
      { level: '中四級', title: '第二次世界大戰',       note: '2024-2025',           size: '13.0 MB', file: 'history/s4-ww2.pdf' },
      { level: '中四級', title: '冷戰',                 note: '2024-2025',           size: '18.5 MB', file: 'history/s4-cold-war.pdf' },
      { level: '中四級', title: '歐洲經濟統合',         note: '2024-2025',           size: '7.8 MB',  file: 'history/s4-european-integration.pdf' },
      { level: '中四級', title: '社會及文化國際協作',   note: '2024-2025',           size: '3.0 MB',  file: 'history/s4-society-culture.pdf' },

      { level: '中五級', title: '中國：早期的現代化努力（改革與革命）', note: '2025-2026', size: '8.1 MB',  file: 'history/s5-china-early-modernization.pdf' },
      { level: '中五級', title: '中國：毛澤東時代的社會主義現代化及後毛澤東時代的演變', note: '2025-2026', size: '14.6 MB', file: 'history/s5-mao-socialism.pdf' },
      { level: '中五級', title: '日本的現代化與蛻變 1900-1945', note: '',           size: '5.7 MB',  file: 'history/s5-japan-1900-1945.pdf' },
      { level: '中五級', title: '日本的現代化與蛻變 1945 後（日本經濟奇蹟及外交關係）', note: '', size: '5.0 MB',  file: 'history/s5-japan-post1945.pdf' },
      { level: '中五級', title: '香港作為國際城市的發展', note: '2025-2026',         size: '16.4 MB', file: 'history/s5-hk-international-city.pdf' },
      { level: '中五級', title: '香港政治及行政轉變',     note: '2025-2026',         size: '9.3 MB',  file: 'history/s5-hk-politics.pdf' },

      { level: '其他',   title: '歷史科框架溫習紙',       note: '',                  size: '1.5 MB',  file: 'history/revision-framework.pdf' }
    ]
  }
};

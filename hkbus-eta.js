/* ============================================================================
 *  hkbus-eta.js — 香港公共交通到站預報（workspace.html「工作區」→ 到站預報工具）
 * ----------------------------------------------------------------------------
 *  資料來源（全部係公開、免 API key、支援跨網域 CORS）：
 *    路線／站點／車費：hkbus/hk-bus-crawling 每日更新嘅 routeFareList.min.json
 *                      https://data.hkbus.app/routeFareList.min.json
 *    實時到站：data.gov.hk 各營運商官方 API
 *      九巴   data.etabus.gov.hk/v1/transport/kmb/stop-eta/{stop}
 *      城巴   rt.data.gov.hk/v2/transport/citybus/eta/CTB/{stop}/{route}
 *      NLB    rt.data.gov.hk/v2/transport/nlb/stop.php?action=estimatedArrivals
 *      小巴   data.etagmb.gov.hk/eta/route-stop/{route_id}/{route_seq}/{stop_seq}
 *      港鐵   rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line=&sta=
 *    （輕鐵、港鐵巴士：官方冇對外實時到站 API，只顯示路線／站點／車費並註明。）
 *
 *  效能設計：
 *    - 只有打開「工作區 → 到站預報」並第一次搜尋／點收藏時，先下載全港路線
 *      資料（約 8 MB）；平時唔會拖慢主頁或 /study 一開始嘅載入
 *    - 路線資料存 IndexedDB，同一個香港日期內再開直接用快取，翌日首用才更新
 *    - 收藏車站存 localStorage（ciallo:hkbus:fav:v1）
 *    - 到站結果每 30 秒自動更新；分頁喺背景時暫停，返嚟先補一次
 *
 *  對外：window.HKBusEta = { mount, load }，由 workspace.js 喺切到工作區分頁時叫。
 * ========================================================================== */
(function () {
  'use strict';

  var DATA_URLS = [
    'https://data.hkbus.app/routeFareList.min.json',
    'https://hkbus.github.io/hk-bus-crawling/routeFareList.min.json'
  ];
  var DB_NAME = 'ciallo-hkbus', DB_STORE = 'kv', DS_KEY = 'routeFareList';
  var FAV_KEY = 'ciallo:hkbus:fav:v1';
  var REFRESH_MS = 30000;          // 到站資料自動更新間隔
  var MAX_RESULTS = 40;            // 搜尋結果最多顯示幾多條
  var MAX_FAVS = 20;

  var OPERATORS = {
    kmb:       { label: '九巴',         short: '九巴' },
    ctb:       { label: '城巴',         short: '城巴' },
    nlb:       { label: '新大嶼山巴士', short: '嶼巴' },
    gmb:       { label: '專線小巴',     short: '小巴' },
    mtr:       { label: '港鐵',         short: '港鐵' },
    lightRail: { label: '輕鐵',         short: '輕鐵' },
    lrtfeeder: { label: '港鐵巴士',     short: '鐵巴' }
  };
  var NO_ETA = { lightRail: true, lrtfeeder: true };   // 官方未提供實時到站 API
  var MTR_LINES = {
    AEL: '機場快綫', TCL: '東涌綫', DRL: '迪士尼綫', EAL: '東鐵綫', TML: '屯馬綫',
    TKL: '將軍澳綫', SIL: '南港島綫', TWL: '荃灣綫', KTL: '觀塘綫', ISL: '港島綫'
  };
  var OP_ALIAS = {
    '九巴': 'kmb', 'kmb': 'kmb',
    '城巴': 'ctb', 'ctb': 'ctb',
    '新大嶼山巴士': 'nlb', '大嶼山巴士': 'nlb', '嶼巴': 'nlb', 'nlb': 'nlb',
    '小巴': 'gmb', '專線小巴': 'gmb', 'gmb': 'gmb',
    '港鐵': 'mtr', '地鐵': 'mtr', 'mtr': 'mtr',
    '輕鐵': 'lightRail', 'lightrail': 'lightRail',
    '港鐵巴士': 'lrtfeeder', '鐵巴': 'lrtfeeder', 'lrtfeeder': 'lrtfeeder'
  };

  /* ── 小工具 ───────────────────────────────────────────────────────────── */
  function h(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k === 'dataset') { for (var d in v) n.dataset[d] = v[d]; }
        else if (k === 'on') { for (var ev in v) n.addEventListener(ev, v[ev]); }
        else if (k.indexOf('on') === 0 && typeof v === 'function' && k.length > 2) {
          n.addEventListener(k.slice(2).toLowerCase(), v);
        }
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    for (var i = 2; i < arguments.length; i++) add(n, arguments[i]);
    return n;
  }
  function add(parent, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (x) { add(parent, x); }); return; }
    parent.appendChild(typeof kid === 'object' ? kid : document.createTextNode(String(kid)));
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  var HK_FMT = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  function hkParts(ts) {
    var o = {};
    HK_FMT.formatToParts(new Date(ts)).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function hkDayKey(ts) {
    var p = hkParts(ts);
    return p.year + p.month + p.day;
  }
  function fmtClock(ts) {
    var p = hkParts(ts);
    return p.hour + ':' + p.minute;
  }
  function fmtDateTime(ts) {
    var p = hkParts(ts);
    return p.month + '/' + p.day + ' ' + p.hour + ':' + p.minute;
  }
  /* 政府 API 有時回 "2026-12-22 20:35:00"（香港時間、冇時區），有時回 ISO */
  function parseHkTime(s) {
    if (!s) return NaN;
    if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) return Date.parse(s);
    var m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(String(s));
    if (!m) return Date.parse(s);
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5], +(m[6] || 0));
  }

  function opLabel(c) { return (OPERATORS[c] && OPERATORS[c].label) || c; }
  function opShort(c) { return (OPERATORS[c] && OPERATORS[c].short) || c; }
  function opChip(c, small) {
    return h('span', { class: 'hkb-op hkb-op--' + c + (small ? ' hkb-op--sm' : ''), text: opShort(c) });
  }

  function getJSON(url) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 12000);
    return fetch(url, { signal: ctrl.signal, cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).finally(function () { clearTimeout(timer); });
  }

  /* ── IndexedDB（路線資料每日快取）────────────────────────────────────── */
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('此瀏覽器不支援 IndexedDB')); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB 開啟失敗')); };
    });
  }
  function idbGet(key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readonly');
        var req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }
  function idbSet(key, val) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(val, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  /* 下載 JSON 文字；有 content-length 就逐 chunk 報進度（0~1），冇就報 -1 */
  function fetchDatasetText(onProgress) {
    var idx = 0;
    function attempt() {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 60000);
      return fetch(DATA_URLS[idx], { signal: ctrl.signal, cache: 'no-store' }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var lm = res.headers.get('last-modified') || '';
        var total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
        if (res.body && res.body.getReader) {
          var reader = res.body.getReader();
          var chunks = [], got = 0;
          function pump() {
            return reader.read().then(function (r) {
              if (r.done) {
                var all = new Uint8Array(got), off = 0;
                chunks.forEach(function (c) { all.set(c, off); off += c.length; });
                return { text: new TextDecoder('utf-8').decode(all), lastModified: lm };
              }
              chunks.push(r.value);
              got += r.value.length;
              if (onProgress) onProgress(total ? Math.min(1, got / total) : -1);
              return pump();
            });
          }
          return pump();
        }
        if (onProgress) onProgress(-1);
        return res.text().then(function (t) { return { text: t, lastModified: lm }; });
      }).catch(function (err) {
        if (idx < DATA_URLS.length - 1) { idx++; return attempt(); }
        throw err;
      }).finally(function () { clearTimeout(timer); });
    }
    return attempt();
  }

  /* ── 狀態 ─────────────────────────────────────────────────────────────── */
  var mounted = false;
  var root = null;
  var els = {};
  var ds = null;                 // { meta: { fetchedAt, lastModified, fromCache, stale } }
  var loadingPromise = null;
  var loadProgress = -1;
  var loadError = '';
  var tickTimer = null;

  var stopList = {};
  var rawData = null;            // 只保留 stopMap 等建索引時要用嘅欄位
  var entries = [];
  var entryById = {};
  var byCode = {};
  var todayHoliday = false;

  var state = {
    query: '', view: 'home', entry: null, stopIndex: -1,
    eta: null, etaLoading: false, etaError: '', etaToken: 0, etaAt: 0,
    favs: []
  };

  /* ── 收藏（localStorage）──────────────────────────────────────────────── */
  function readFavs() {
    try {
      var arr = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (f) {
        return f && typeof f.id === 'string' && typeof f.idx === 'number' && f.idx >= 0;
      }).slice(0, MAX_FAVS);
    } catch (e) { return []; }
  }
  function saveFavs() {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(state.favs)); } catch (e) { /* 私密模式 */ }
  }
  function isFav(e, idx) {
    return state.favs.some(function (f) { return f.id === e.id && f.idx === idx; });
  }
  function toggleFav(e, idx) {
    var at = -1;
    state.favs.forEach(function (f, i) { if (f.id === e.id && f.idx === idx) at = i; });
    if (at >= 0) state.favs.splice(at, 1);
    else {
      state.favs.unshift({
        id: e.id, idx: idx, code: e.code, co: e.co.slice(),
        stop: stopName(e.stops[idx]), ts: Date.now()
      });
      if (state.favs.length > MAX_FAVS) state.favs.length = MAX_FAVS;
    }
    saveFavs();
    paintFavs();
    paintEta();
  }
  function removeFav(i) {
    state.favs.splice(i, 1);
    saveFavs();
    paintFavs();
    paintEta();
  }

  /* ── 路線索引 ─────────────────────────────────────────────────────────── */
  function stopName(id) {
    var s = stopList[id];
    return (s && s.name && (s.name.zh || s.name.en)) || String(id);
  }
  function numFare(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function money(n) {
    return (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');
  }
  /* 上車車費：假日如果有假日收費就優先；最後一站冇 fare（fares 長度 = 站數 - 1） */
  function stopFare(e, idx) {
    var f = null, holiday = false;
    if (todayHoliday && e.faresHoliday && idx < e.faresHoliday.length) {
      var hf = numFare(e.faresHoliday[idx]);
      if (hf !== null) { f = hf; holiday = true; }
    }
    if (f === null && e.fares && idx < e.fares.length) {
      var nf = numFare(e.fares[idx]);
      if (nf !== null) f = nf;
    }
    if (f === null) return null;
    return { fare: f, holiday: holiday };
  }

  function buildIndex(raw) {
    stopList = raw.stopList || {};
    rawData = raw;
    var routeList = raw.routeList || {};
    var holidaySet = {};
    (raw.holidays || []).forEach(function (d) { holidaySet[String(d)] = true; });
    todayHoliday = !!holidaySet[hkDayKey(Date.now())];

    entries = [];
    entryById = {};
    byCode = {};
    var seen = {};

    Object.keys(routeList).forEach(function (key) {
      var r = routeList[key];
      if (!r || !r.stops) return;
      var ops = (r.co || []).filter(function (c) {
        return OPERATORS[c] && Array.isArray(r.stops[c]) && r.stops[c].length;
      });
      if (!ops.length) return;

      /* 參考站序：聯營路線揀站數最多嗰間公司做骨幹 */
      var refOp = ops[0], refStops = r.stops[refOp];
      ops.forEach(function (c) {
        if (r.stops[c].length > refStops.length) { refOp = c; refStops = r.stops[c]; }
      });

      /* 每間公司對應同一位置嘅站 ID；站數唔同就靠 stopMap（同一實體站）對齊 */
      var stopOps = {};
      var usable = [];
      ops.forEach(function (c) {
        if (r.stops[c].length === refStops.length) { stopOps[c] = r.stops[c]; usable.push(c); }
      });
      if (usable.length < ops.length && raw.stopMap) {
        ops.forEach(function (c) {
          if (stopOps[c]) return;
          var mapped = refStops.map(function (id) {
            var arr = raw.stopMap[id] || [];
            for (var i = 0; i < arr.length; i++) if (arr[i][0] === c) return arr[i][1];
            return null;
          });
          if (mapped.some(function (x) { return !!x; })) { stopOps[c] = mapped; usable.push(c); }
        });
      }
      if (!usable.length) return;

      var bound = r.bound || {};
      var code = String(r.route || '').replace(/\*+$/, '');
      var codeNorm = code.toUpperCase().replace(/\s+/g, '');
      var e = {
        id: key, code: code, codeNorm: codeNorm,
        co: usable, bound: bound,
        serviceType: String(r.serviceType == null ? '1' : r.serviceType),
        orig: (r.orig && (r.orig.zh || r.orig.en)) || '',
        dest: (r.dest && (r.dest.zh || r.dest.en)) || '',
        stops: refStops,
        stopOps: stopOps,
        fares: Array.isArray(r.fares) ? r.fares : null,
        faresHoliday: Array.isArray(r.faresHoliday) ? r.faresHoliday : null,
        nlbId: r.nlbId || null,
        gtfsId: r.gtfsId || null,
        lineName: MTR_LINES[code] || ''
      };

      /* 去重：同一路線、同一方向、同一服務類型只留站數最多嗰條
         （NLB 同一個 nlbId 會有幾個唔同站數嘅變體；KMB 亦有重覆條目） */
      var dedupe = [
        codeNorm, usable.slice().sort().join('+'),
        usable.map(function (c) { return bound[c] || ''; }).join('+'),
        e.serviceType, e.nlbId || '', e.gtfsId || '', e.orig, e.dest
      ].join('|');
      if (Object.prototype.hasOwnProperty.call(seen, dedupe)) {
        var at = seen[dedupe];
        if (e.stops.length > entries[at].stops.length) entries[at] = e;
        return;
      }
      seen[dedupe] = entries.length;
      entries.push(e);
    });

    entries.forEach(function (e) {
      entryById[e.id] = e;
      (byCode[e.codeNorm] = byCode[e.codeNorm] || []).push(e);
    });
  }

  var OP_ORDER = ['kmb', 'ctb', 'nlb', 'mtr', 'gmb', 'lightRail', 'lrtfeeder'];
  function opRank(list) {
    var best = OP_ORDER.length;
    (list || []).forEach(function (c) {
      var i = OP_ORDER.indexOf(c);
      if (i >= 0 && i < best) best = i;
    });
    return best;
  }
  function bySort(a, b) {
    var c = a.codeNorm.localeCompare(b.codeNorm, 'en', { numeric: true });
    if (c) return c;
    var ra = opRank(a.co), rb = opRank(b.co);
    if (ra !== rb) return ra - rb;
    if (a.serviceType !== b.serviceType) return a.serviceType < b.serviceType ? -1 : 1;
    var d = (a.orig + a.dest).localeCompare(b.orig + b.dest, 'zh-Hant');
    if (d) return d;
    return 0;
  }

  /* 搜尋：完全符合 → 前綴 → 營運商／港鐵綫名；完全冇結果先再做「包含」匹配，
     避免打「1A」時成堆 11A、21A 之類完全無關嘅路線洗版 */
  function searchEntries(q) {
    var raw = String(q || '').trim();
    var norm = raw.toUpperCase().replace(/\s+/g, '');
    if (!norm) return { list: [], total: 0 };
    var out = [], seenId = {};
    function push(e) { if (!seenId[e.id]) { seenId[e.id] = true; out.push(e); } }

    (byCode[norm] || []).slice().sort(bySort).forEach(push);

    Object.keys(byCode)
      .filter(function (c) { return c !== norm && c.indexOf(norm) === 0; })
      .sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }); })
      .forEach(function (c) { byCode[c].slice().sort(bySort).forEach(push); });

    var op = OP_ALIAS[raw.toLowerCase()] || OP_ALIAS[norm.toLowerCase()];
    if (op) {
      entries.filter(function (e) { return e.co.indexOf(op) >= 0; }).sort(bySort).forEach(push);
    }

    var qLine = norm.replace(/綫/g, '线');
    if (qLine.length >= 2) {
      Object.keys(MTR_LINES).forEach(function (line) {
        var nm = MTR_LINES[line].replace(/綫/g, '线');
        if (nm.indexOf(qLine) >= 0 || nm.replace(/线$/, '') === qLine) {
          entries.filter(function (e) { return e.codeNorm === line; }).sort(bySort).forEach(push);
        }
      });
    }

    if (!out.length) {
      Object.keys(byCode)
        .filter(function (c) { return c.indexOf(norm) > 0; })
        .sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }); })
        .forEach(function (c) { byCode[c].slice().sort(bySort).forEach(push); });
    }

    return { list: out.slice(0, MAX_RESULTS), total: out.length };
  }

  /* ── 載入資料（IndexedDB 每日快取）────────────────────────────────────── */
  function ensureLoaded() {
    if (ds) return Promise.resolve(ds);
    if (loadingPromise) return loadingPromise;
    loadError = '';
    loadProgress = -1;
    paintStatus();

    loadingPromise = idbGet(DS_KEY).catch(function () { return null; }).then(function (cached) {
      var now = Date.now();
      if (cached && cached.text && cached.savedAt && hkDayKey(cached.savedAt) === hkDayKey(now)) {
        return useDataset(cached.text, {
          fetchedAt: cached.savedAt, lastModified: cached.lastModified || '',
          fromCache: true, stale: false
        });
      }
      return fetchDatasetText(function (p) {
        loadProgress = p;
        paintProgress();
      }).then(function (r) {
        var rec = { text: r.text, savedAt: Date.now(), lastModified: r.lastModified || '' };
        idbSet(DS_KEY, rec).catch(function () { /* 配額不足就下次再下載 */ });
        return useDataset(r.text, {
          fetchedAt: rec.savedAt, lastModified: rec.lastModified,
          fromCache: false, stale: false
        });
      }).catch(function (err) {
        if (cached && cached.text) {
          return useDataset(cached.text, {
            fetchedAt: cached.savedAt, lastModified: cached.lastModified || '',
            fromCache: true, stale: true
          });
        }
        throw err;
      });
    }).catch(function (err) {
      loadError = (err && err.message) ? err.message : '載入失敗';
      loadProgress = -1;
      loadingPromise = null;
      paintStatus();
      throw err;
    });
    return loadingPromise;
  }

  function useDataset(text, meta) {
    var raw = JSON.parse(text);
    buildIndex(raw);
    ds = { meta: meta };
    loadingPromise = null;
    loadError = '';
    loadProgress = 1;
    paintStatus();
    paintFavs();
    if (state.view === 'home') renderResults();
    return ds;
  }

  function triggerLoad() {
    if (ds || loadingPromise) return;
    ensureLoaded().catch(function () { /* 錯誤已顯示喺狀態列，用戶可撳重試 */ });
  }

  /* ── 到站時間：各營運商 adapter ───────────────────────────────────────── */

  /* 九巴：stop-eta 回傳該站所有路線，要自己篩 route + dir + service_type */
  function etaKmb(e, stopId) {
    return getJSON('https://data.etabus.gov.hk/v1/transport/kmb/stop-eta/' + encodeURIComponent(stopId))
      .then(function (j) {
        var dir = e.bound.kmb || '';
        var rows = (j.data || []).filter(function (x) {
          return x.route === e.code && x.dir === dir && String(x.service_type) === e.serviceType;
        }).map(function (x) {
          return {
            ts: Date.parse(x.eta), raw: x.eta, remark: x.rmk_tc || '',
            dest: x.dest_tc || ''
          };
        }).filter(function (r) { return isFinite(r.ts); });
        rows.sort(function (a, b) { return a.ts - b.ts; });
        return rows.slice(0, 3);
      });
  }

  /* 城巴：eta 回傳該站該路線所有方向，要篩 dir */
  function etaCtb(e, stopId) {
    var url = 'https://rt.data.gov.hk/v2/transport/citybus/eta/CTB/' +
      encodeURIComponent(stopId) + '/' + encodeURIComponent(e.code);
    return getJSON(url).then(function (j) {
      var dir = e.bound.ctb || '';
      var rows = (j.data || []).filter(function (x) {
        return x.dir === dir && x.stop === stopId;
      }).map(function (x) {
        return { ts: Date.parse(x.eta), raw: x.eta, remark: x.rmk_tc || '', dest: x.dest_tc || '' };
      }).filter(function (r) { return isFinite(r.ts); });
      rows.sort(function (a, b) { return a.ts - b.ts; });
      return rows.slice(0, 3);
    });
  }

  /* 新大嶼山巴士：routeId（nlbId）本身已代表方向 */
  function etaNlb(e, stopId) {
    var url = 'https://rt.data.gov.hk/v2/transport/nlb/stop.php?action=estimatedArrivals' +
      '&routeId=' + encodeURIComponent(e.nlbId) +
      '&stopId=' + encodeURIComponent(stopId) + '&language=zh';
    return getJSON(url).then(function (j) {
      var arr = j.estimatedArrivals || [];
      var rows = arr.map(function (x) {
        return {
          ts: parseHkTime(x.estimatedArrivalTime), raw: x.estimatedArrivalTime,
          remark: x.noGPS ? '預定班次' : '',
          extra: x.wheelChair ? '輪椅適用' : ''
        };
      }).filter(function (r) { return isFinite(r.ts); });
      rows.sort(function (a, b) { return a.ts - b.ts; });
      return rows.slice(0, 3);
    });
  }

  /* 專線小巴：hkbus 嘅 bound「O」對應 route_seq 1、「I」對應 route_seq 2（已對照官方 route-stop 站序） */
  function etaGmb(e, idx) {
    var seq = (e.bound.gmb === 'I') ? 2 : 1;
    var url = 'https://data.etagmb.gov.hk/eta/route-stop/' +
      encodeURIComponent(e.gtfsId) + '/' + seq + '/' + (idx + 1);
    return getJSON(url).then(function (j) {
      var d = j.data || {};
      if (d.enabled === false) return [];
      var rows = (d.eta || []).map(function (x) {
        var note = x.remarks_tc || '';
        return {
          ts: Date.parse(x.timestamp), raw: x.timestamp,
          remark: note === '未開出' ? '預定班次' : note,
          remarkRaw: note
        };
      }).filter(function (r) { return isFinite(r.ts); });
      rows.sort(function (a, b) { return a.ts - b.ts; });
      return rows.slice(0, 3);
    });
  }

  /* 港鐵：getSchedule 每個方向最多 4 班；用「路線站序入面，呢站之後會經嘅站」做目的地篩選，
     咁就唔使估 UP/DOWN，亦可以處理東鐵（羅湖／落馬洲）、將軍澳綫（寶琳／康城）分支 */
  function etaMtr(e, sta) {
    var url = 'https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line=' +
      encodeURIComponent(e.code) + '&sta=' + encodeURIComponent(sta) + '&lang=tc';
    return getJSON(url).then(function (j) {
      if (j.status !== 1) throw new Error(j.message || '港鐵 API 錯誤');
      var box = j.data && j.data[e.code + '-' + sta];
      if (!box) return [];
      var idx = e.stops.indexOf(sta);
      var downstream = {}, cnt = 0;
      e.stops.slice(idx + 1).forEach(function (s) { downstream[s] = true; cnt++; });
      if (!cnt) return [];   // 終點站：冇下一站
      var rows = [];
      ['UP', 'DOWN'].forEach(function (dir) {
        (box[dir] || []).forEach(function (x) {
          if (x.valid === 'N') return;
          if (!downstream[x.dest]) return;
          var ts = parseHkTime(x.time);
          if (!isFinite(ts)) return;
          rows.push({
            ts: ts, raw: x.time,
            remark: j.isdelay === 'Y' ? '列車延誤' : '',
            dest: stopName(x.dest), platform: x.plat || ''
          });
        });
      });
      rows.sort(function (a, b) { return a.ts - b.ts; });
      return rows.slice(0, 3);
    });
  }

  function fetchOpRows(e, op, stopId, idx) {
    switch (op) {
      case 'kmb': return etaKmb(e, stopId);
      case 'ctb': return etaCtb(e, stopId);
      case 'nlb': return etaNlb(e, stopId);
      case 'gmb': return etaGmb(e, idx);
      case 'mtr': return etaMtr(e, stopId);
    }
    return Promise.resolve([]);
  }

  /* ── 到站時間：整理與格式化 ───────────────────────────────────────────── */
  function remarkInfo(r) {
    var t = String(r.remark || '').trim();
    if (!t) return { text: '實時', kind: 'live' };
    if (/原定|預定|未開出|預定班次/.test(t)) {
      return { text: (t === '原定班次' || t === '未開出' || t === '預定班次') ? '預定班次' : t, kind: 'sched' };
    }
    if (t === '列車延誤') return { text: t, kind: 'warn' };
    return { text: t, kind: 'plain' };
  }
  function relInfo(ts) {
    var ms = ts - Date.now();
    if (ms <= 45000) return { num: '即將', unit: '到站' };
    var m = Math.max(1, Math.round(ms / 60000));
    return { num: String(m), unit: '分鐘' };
  }

  function fetchEta() {
    var e = state.entry, idx = state.stopIndex;
    if (!e || idx < 0 || idx >= e.stops.length || !ds) return;
    var token = ++state.etaToken;
    state.etaLoading = true;
    state.etaError = '';
    paintEta();

    var jobs = [], notes = [];
    e.co.forEach(function (op) {
      if (NO_ETA[op]) {
        notes.push(opLabel(op) + '官方暫未提供實時到站 API，以下只顯示' +
          ((e.fares && e.fares.length) ? '路線、站點同車費' : '路線同站點'));
        return;
      }
      var stopId = e.stopOps[op] && e.stopOps[op][idx];
      if (!stopId) return;
      if (op === 'nlb' && !e.nlbId) return;
      if (op === 'gmb' && !e.gtfsId) return;
      if (op === 'mtr' && idx === e.stops.length - 1) {
        notes.push('呢個係終點站，列車只會到達，冇開出班次');
        return;
      }
      jobs.push(fetchOpRows(e, op, stopId, idx).then(function (rows) {
        rows.forEach(function (r) { r.op = op; });
        return { op: op, ok: true, rows: rows };
      }, function (err) {
        return { op: op, ok: false, error: (err && err.message) || '連線失敗' };
      }));
    });

    if (!jobs.length) {
      state.eta = { rows: [], errs: [], notes: notes };
      state.etaAt = Date.now();
      state.etaLoading = false;
      paintEta();
      return;
    }

    Promise.all(jobs).then(function (settled) {
      if (token !== state.etaToken) return;
      var rows = [], errs = [];
      settled.forEach(function (s) {
        if (s.ok) rows = rows.concat(s.rows);
        else errs.push(opLabel(s.op) + '：' + s.error);
      });
      rows.sort(function (a, b) { return a.ts - b.ts; });
      state.eta = { rows: rows.slice(0, 3), errs: errs, notes: notes };
      state.etaAt = Date.now();
      state.etaLoading = false;
      state.etaError = errs.join('；');
      paintEta();
    }).catch(function (err) {
      if (token !== state.etaToken) return;
      state.etaLoading = false;
      state.etaError = (err && err.message) || '查詢失敗';
      paintEta();
    });
  }

  /* ── 畫面：狀態列 ─────────────────────────────────────────────────────── */
  function paintProgress() {
    var bar = els.status && els.status.querySelector('.hkb-progress__fill');
    if (!bar) { paintStatus(); return; }
    var pct = loadProgress >= 0 ? Math.round(loadProgress * 100) : -1;
    if (pct >= 0) bar.style.width = pct + '%';
    var label = els.status.querySelector('.hkb-progress__pct');
    if (label) label.textContent = pct >= 0 ? pct + '%' : '下載中…';
  }

  function paintStatus() {
    var box = els.status;
    if (!box) return;
    box.innerHTML = '';
    if (loadError && !ds) {
      box.appendChild(h('div', { class: 'hkb-error' }, [
        h('span', { text: '路線資料載入失敗：' + loadError + '。' }),
        h('button', {
          class: 'hkb-mini', type: 'button',
          onclick: function () { loadError = ''; loadingPromise = null; triggerLoad(); }
        }, '重試')
      ]));
      return;
    }
    if (!ds) {
      if (loadingPromise) {
        var pct = loadProgress >= 0 ? Math.round(loadProgress * 100) : -1;
        box.appendChild(h('div', { class: 'hkb-loading' }, [
          h('div', { class: 'hkb-loading__row' }, [
            h('p', { class: 'hkb-loading__text', text: '首次使用：正在下載全港路線資料（約 8 MB），只下載一次，之後存喺本機每日更新。' }),
            h('span', { class: 'hkb-progress__pct', text: pct >= 0 ? pct + '%' : '下載中…' })
          ]),
          h('div', { class: 'hkb-progress' }, [
            h('div', { class: 'hkb-progress__fill', style: 'width:' + (pct >= 0 ? pct : 30) + '%' })
          ])
        ]));
      } else {
        box.appendChild(h('p', {
          class: 'hkb-hint hkb-hint--small',
          text: '第一次搜尋時會下載全港路線資料（約 8 MB）並存到本機；同一日再開直接用快取，唔使再等下載。'
        }));
      }
      return;
    }
    var meta = ds.meta || {};
    var text = '路線資料已就緒（' + entries.length + ' 條路線';
    if (meta.lastModified) {
      var t = Date.parse(meta.lastModified);
      if (isFinite(t)) text += ' · 版本 ' + fmtDateTime(t);
    }
    text += meta.fromCache ? ' · 本機快取' : ' · 已更新';
    text += '）';
    if (meta.stale) text += ' — 未能連線更新，暫用舊資料';
    box.appendChild(h('p', { class: 'hkb-hint hkb-hint--small', text: text }));
  }

  /* ── 畫面：收藏 ───────────────────────────────────────────────────────── */
  function paintFavs() {
    var box = els.favs;
    if (!box) return;
    box.innerHTML = '';
    if (!state.favs.length) { box.hidden = true; return; }
    box.hidden = false;
    box.appendChild(h('div', { class: 'hkb-favs__head' }, [
      h('span', { class: 'hkb-favs__title', text: '★ 收藏車站' }),
      h('span', { class: 'hkb-favs__hint', text: '一按直達 · 存喺呢個瀏覽器' })
    ]));
    var list = h('div', { class: 'hkb-favs__list' });
    state.favs.forEach(function (f, i) {
      list.appendChild(h('div', { class: 'hkb-fav' }, [
        h('button', {
          class: 'hkb-fav__go', type: 'button', title: '查看到站時間',
          onclick: function () { openFav(f); }
        }, [
          h('span', { class: 'hkb-badge hkb-badge--sm', text: f.code || '—' }),
          h('span', { class: 'hkb-fav__ops' }, (f.co || []).map(function (c) { return opChip(c, true); })),
          h('span', { class: 'hkb-fav__stop', text: f.stop || '' })
        ]),
        h('button', {
          class: 'hkb-fav__del', type: 'button',
          'aria-label': '移除收藏 ' + (f.code || '') + ' ' + (f.stop || ''), title: '移除收藏',
          onclick: function (ev) { ev.stopPropagation(); removeFav(i); }
        }, '×')
      ]));
    });
    box.appendChild(list);
  }

  function openFav(f) {
    triggerLoad();
    ensureLoaded().then(function () {
      var e = entryById[f.id];
      if (!e) {
        state.favs = state.favs.filter(function (x) { return x.id !== f.id; });
        saveFavs();
        paintFavs();
        return;
      }
      var idx = Math.min(Math.max(0, f.idx), e.stops.length - 1);
      openRoute(e, idx);
    }).catch(function () { /* 已顯示錯誤 */ });
  }

  /* ── 畫面：首頁（搜尋 + 結果）─────────────────────────────────────────── */
  function routeSummary(e) {
    var parts = [e.stops.length + ' 站'];
    var f0 = stopFare(e, 0);
    if (f0) parts.push('全程 $' + money(f0.fare) + (f0.holiday ? '（假日）' : ''));
    else if (e.lineName) parts.push(e.lineName);
    if (e.serviceType !== '1' && !e.lineName) parts.push('服務類型 ' + e.serviceType);
    return parts.join(' · ');
  }

  function resultButton(e) {
    return h('button', {
      class: 'hkb-result', type: 'button',
      onclick: function () { openRoute(e, 0); }
    }, [
      h('span', { class: 'hkb-badge', text: e.code }),
      h('span', { class: 'hkb-result__body' }, [
        h('span', { class: 'hkb-result__dir' }, [h('b', { text: e.orig }), ' → ', h('b', { text: e.dest })]),
        h('span', { class: 'hkb-result__meta', text: routeSummary(e) })
      ]),
      h('span', { class: 'hkb-result__ops' }, e.co.map(function (c) { return opChip(c, true); })),
      h('span', { class: 'hkb-result__go', 'aria-hidden': 'true', text: '▸' })
    ]);
  }

  function renderResults() {
    var box = els.results;
    if (!box) return;
    box.innerHTML = '';
    var q = (state.query || '').trim();
    if (!q) {
      box.appendChild(h('p', {
        class: 'hkb-hint',
        text: '輸入路線號碼或營運商，例如 1A、960、E33、AEL、城巴、港鐵、輕鐵。'
      }));
      return;
    }
    if (!ds) return;   // 下載進度會顯示喺狀態列；完成後會自動再畫
    var res = searchEntries(q);
    if (!res.list.length) {
      box.appendChild(h('p', {
        class: 'hkb-hint',
        text: '找不到「' + q + '」相關路線。試試只輸入路線號碼（例如 1A）或營運商名稱（例如 九巴／城巴／港鐵）。'
      }));
      return;
    }
    if (res.total > res.list.length) {
      box.appendChild(h('p', {
        class: 'hkb-hint hkb-hint--small',
        text: '共 ' + res.total + ' 條路線，以下顯示前 ' + res.list.length + ' 條；輸入更完整號碼可收窄範圍。'
      }));
    }
    var list = h('div', { class: 'hkb-results__list' });
    res.list.forEach(function (e) { list.appendChild(resultButton(e)); });
    box.appendChild(list);
  }

  /* ── 畫面：路線詳情（站點 + 到站）────────────────────────────────────── */
  function srcText() {
    var meta = (ds && ds.meta) || {};
    var upd = '';
    if (meta.lastModified) {
      var t = Date.parse(meta.lastModified);
      if (isFinite(t)) upd = ' · 路線資料版本 ' + fmtDateTime(t);
    }
    var stale = meta.stale ? '（今次未能連線更新，暫用本機舊快取）' : '';
    return '路線／站點／車費：hkbus/hk-bus-crawling 每日更新，存於本機 IndexedDB 快取' + upd + stale +
      '<br>實時到站：data.gov.hk 官方開放數據（九巴、城巴、新大嶼山巴士、專線小巴、港鐵）。' +
      '輕鐵同港鐵巴士官方未提供實時到站 API；港鐵票價請以官方收費表為準。';
  }

  function paintRoute() {
    var e = state.entry;
    var wrap = els.route;
    if (!wrap || !e) return;
    els.home.hidden = true;
    wrap.hidden = false;
    wrap.innerHTML = '';

    var head = h('div', { class: 'hkb-route__head' }, [
      h('button', { class: 'hkb-back', type: 'button', onclick: backHome }, '← 返回搜尋'),
      h('div', { class: 'hkb-route__title' }, [
        h('span', { class: 'hkb-badge', text: e.code })
      ].concat(e.co.map(function (c) { return opChip(c); })).concat(
        e.lineName ? [h('span', { class: 'hkb-line', text: e.lineName })] : []
      )),
      h('p', { class: 'hkb-route__dir' }, [h('b', { text: e.orig }), ' → ', h('b', { text: e.dest })]),
      h('p', { class: 'hkb-route__meta', text: routeSummary(e) })
    ]);
    wrap.appendChild(head);

    var stopsBox = h('div', {
      class: 'hkb-stops', role: 'listbox', 'aria-label': '路線車站（由上至下）'
    });
    e.stops.forEach(function (sid, i) {
      var fare = stopFare(e, i);
      var active = i === state.stopIndex;
      stopsBox.appendChild(h('button', {
        class: 'hkb-stop' + (active ? ' is-active' : ''), type: 'button',
        dataset: { idx: String(i) }, role: 'option', 'aria-selected': active ? 'true' : 'false',
        onclick: function () { selectStop(i); }
      }, [
        h('span', { class: 'hkb-stop__no', text: String(i + 1) }),
        h('span', { class: 'hkb-stop__name', text: stopName(sid) }),
        h('span', { class: 'hkb-stop__fare', text: fare ? '$' + money(fare.fare) : '' })
      ]));
    });

    var etaBox = h('div', { class: 'hkb-eta', id: 'hkbus-eta' });
    wrap.appendChild(h('div', { class: 'hkb-route__grid' }, [stopsBox, etaBox]));
    wrap.appendChild(h('p', { class: 'hkb-src', html: srcText() }));

    els.stopsBox = stopsBox;
    paintEta();
    scrollActiveStop(false);
  }

  function scrollActiveStop(smooth) {
    var box = els.stopsBox;
    if (!box) return;
    var el = box.querySelector('.hkb-stop.is-active');
    if (!el) return;
    var top = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
    if (box.scrollTo) box.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
    else box.scrollTop = Math.max(0, top);
  }

  function selectStop(i) {
    var e = state.entry;
    if (!e || i < 0 || i >= e.stops.length) return;
    state.stopIndex = i;
    state.eta = null;
    state.etaError = '';
    state.etaAt = 0;
    state.etaToken++;
    if (els.stopsBox) {
      Array.prototype.forEach.call(els.stopsBox.children, function (n, k) {
        var on = k === i;
        n.classList.toggle('is-active', on);
        n.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    scrollActiveStop(true);
    fetchEta();
  }

  function openRoute(e, stopIdx) {
    state.view = 'route';
    state.entry = e;
    state.stopIndex = (typeof stopIdx === 'number' && stopIdx >= 0 && stopIdx < e.stops.length) ? stopIdx : 0;
    state.eta = null;
    state.etaError = '';
    state.etaAt = 0;
    state.etaToken++;
    paintRoute();
    fetchEta();
  }

  function backHome() {
    state.view = 'home';
    state.eta = null;
    state.etaLoading = false;
    state.etaError = '';
    state.etaAt = 0;
    state.etaToken++;
    if (els.route) { els.route.hidden = true; els.route.innerHTML = ''; }
    if (els.home) els.home.hidden = false;
    els.stopsBox = null;
    renderResults();
    if (els.input) els.input.focus();
  }

  /* ── 畫面：到站面板 ───────────────────────────────────────────────────── */
  function paintEta() {
    var box = document.getElementById('hkbus-eta');
    if (!box) return;
    box.innerHTML = '';
    var e = state.entry, idx = state.stopIndex;
    if (!e || idx < 0) return;

    var stopId = e.stops[idx];
    var favOn = isFav(e, idx);
    box.appendChild(h('div', { class: 'hkb-eta__head' }, [
      h('div', null, [
        h('p', { class: 'hkb-eta__kicker', text: '第 ' + (idx + 1) + ' 站 / 共 ' + e.stops.length + ' 站' }),
        h('h4', { class: 'hkb-eta__stop', text: stopName(stopId) })
      ]),
      h('button', {
        class: 'hkb-favbtn' + (favOn ? ' is-on' : ''), type: 'button',
        'aria-pressed': favOn ? 'true' : 'false',
        title: favOn ? '取消收藏' : '收藏此站，下次一按直達',
        onclick: function () { toggleFav(e, idx); }
      }, favOn ? '★ 已收藏' : '☆ 收藏此站')
    ]));

    var fare = stopFare(e, idx);
    if (fare) {
      box.appendChild(h('p', { class: 'hkb-eta__fare' }, [
        '上車車費 ', h('b', { text: '$' + money(fare.fare) }),
        fare.holiday ? h('span', { class: 'hkb-eta__tag', text: '假日車費' }) : null,
        idx === e.stops.length - 1 ? h('span', { class: 'hkb-eta__tag', text: '終點站' }) : null
      ]));
    } else if (e.co.indexOf('mtr') >= 0) {
      box.appendChild(h('p', { class: 'hkb-eta__fare hkb-eta__fare--muted', text: '港鐵票價按車站與票種而異，請以官方收費表為準。' }));
    }

    var etaOps = e.co.filter(function (c) { return !NO_ETA[c]; });
    var eta = state.eta;

    if (state.etaLoading && !eta) {
      box.appendChild(h('div', { class: 'hkb-loadingrows' }, [
        h('div', { class: 'hkb-loadingrows__text' }, [h('span', { class: 'hkb-spin', 'aria-hidden': 'true' }), '正在查詢到站時間…']),
        h('div', { class: 'hkb-skel' }), h('div', { class: 'hkb-skel' }), h('div', { class: 'hkb-skel' })
      ]));
      return;
    }

    if (!etaOps.length) {
      /* 輕鐵／港鐵巴士：官方冇實時 API */
      if (eta && eta.notes && eta.notes.length) {
        box.appendChild(h('div', { class: 'hkb-empty' }, [
          h('span', { class: 'hkb-empty__icon', 'aria-hidden': 'true', text: 'ⓘ' }),
          h('p', { text: eta.notes.join('；') + '。' })
        ]));
      }
      return;
    }

    if (eta && eta.rows && eta.rows.length) {
      var list = h('div', { class: 'hkb-arrs' });
      eta.rows.forEach(function (r) {
        var info = remarkInfo(r);
        var ri = relInfo(r.ts);
        list.appendChild(h('div', { class: 'hkb-arr' }, [
          h('div', { class: 'hkb-arr__min' }, [
            h('span', { class: 'hkb-arr__num', dataset: { etaTs: String(r.ts) }, text: ri.num }),
            h('span', { class: 'hkb-arr__unit', dataset: { etaTs: String(r.ts) }, text: ri.unit })
          ]),
          h('div', { class: 'hkb-arr__body' }, [
            h('div', { class: 'hkb-arr__line' }, [
              opChip(r.op, true),
              h('strong', { class: 'hkb-arr__time', text: fmtClock(r.ts) }),
              r.dest ? h('span', { class: 'hkb-arr__dest', text: '往 ' + r.dest }) : null
            ]),
            h('div', { class: 'hkb-arr__tags' }, [
              h('span', {
                class: 'hkb-chip hkb-chip--' + info.kind,
                title: r.remarkRaw || '',
                text: info.text
              }),
              r.platform ? h('span', { class: 'hkb-chip hkb-chip--plain', text: '月台 ' + r.platform }) : null,
              r.extra ? h('span', { class: 'hkb-chip hkb-chip--plain', text: r.extra }) : null
            ])
          ])
        ]));
      });
      box.appendChild(list);
    } else if (eta) {
      var emptyMsg = (eta.notes && eta.notes.length)
        ? eta.notes.join('；') + '。'
        : '未來 60 分鐘暫無班次資料（可能已收班、未開始服務，或呢個站冇班次停靠）。';
      box.appendChild(h('div', { class: 'hkb-empty' }, [
        h('span', { class: 'hkb-empty__icon', 'aria-hidden': 'true', text: '◷' }),
        h('p', { text: emptyMsg })
      ]));
    }

    if (eta && eta.notes && eta.notes.length && eta.rows && eta.rows.length) {
      box.appendChild(h('p', { class: 'hkb-eta__note', text: eta.notes.join('；') }));
    }
    if (eta && eta.errs && eta.errs.length) {
      box.appendChild(h('p', { class: 'hkb-eta__warn', text: '部分營運商暫時未能取得資料：' + eta.errs.join('；') }));
    }

    box.appendChild(h('div', { class: 'hkb-eta__foot' }, [
      h('span', {
        class: 'hkb-eta__updated',
        text: state.etaAt ? '每 30 秒自動更新 · 上次更新 ' + fmtClock(state.etaAt) : '每 30 秒自動更新'
      }),
      h('button', {
        class: 'hkb-mini', type: 'button', disabled: state.etaLoading,
        onclick: function () { fetchEta(); }
      }, state.etaLoading ? '更新中…' : '立即更新')
    ]));
  }

  function updateCountdowns() {
    if (state.view !== 'route' || !root) return;
    var nums = root.querySelectorAll('.hkb-arr__num[data-eta-ts]');
    for (var i = 0; i < nums.length; i++) {
      var n = nums[i], ts = Number(n.getAttribute('data-eta-ts'));
      if (!isFinite(ts)) continue;
      var info = relInfo(ts);
      if (n.textContent !== info.num) n.textContent = info.num;
      var u = n.nextElementSibling;
      if (u && u.classList.contains('hkb-arr__unit') && u.textContent !== info.unit) u.textContent = info.unit;
    }
  }

  /* ── 掛載 ─────────────────────────────────────────────────────────────── */
  function buildShell() {
    root.innerHTML = '';

    var input = h('input', {
      class: 'hkb-search__input', id: 'hkbus-q', type: 'search',
      placeholder: '輸入路線號碼，例如 1A、960、E33、AEL…',
      'aria-label': '搜尋路線號碼或營運商',
      autocomplete: 'off', spellcheck: 'false'
    });
    var home = h('section', { class: 'hkb__home', 'aria-label': '搜尋路線' }, [
      h('div', { class: 'hkb-search' }, [
        h('span', { class: 'hkb-search__icon', 'aria-hidden': 'true', text: '⌕' }),
        input
      ]),
      h('div', { class: 'hkb-favs', hidden: true }),
      h('div', { class: 'hkb-status', 'aria-live': 'polite' }),
      h('div', { class: 'hkb-results' }),
      h('p', {
        class: 'hkb-src',
        html: '路線／站點／車費：hkbus/hk-bus-crawling 每日更新；實時到站：data.gov.hk 官方開放數據。' +
          '<br>第一次搜尋才會下載全港路線資料（約 8 MB），存喺本機 IndexedDB，同一日再開直接用快取。'
      })
    ]);
    var route = h('section', { class: 'hkb__route', 'aria-label': '路線到站時間', hidden: true });

    root.appendChild(home);
    root.appendChild(route);

    els.input = input;
    els.home = home;
    els.favs = home.querySelector('.hkb-favs');
    els.status = home.querySelector('.hkb-status');
    els.results = home.querySelector('.hkb-results');
    els.route = route;

    input.addEventListener('focus', triggerLoad);
    input.addEventListener('input', function () {
      state.query = input.value;
      triggerLoad();
      renderResults();
    });

    paintFavs();
    paintStatus();
    renderResults();
  }

  function mount() {
    if (mounted) return;
    root = document.getElementById('hkbus-app');
    if (!root) return;
    mounted = true;
    state.favs = readFavs();
    buildShell();

    if (!tickTimer) {
      tickTimer = setInterval(function () {
        updateCountdowns();
        if (state.view === 'route' && document.visibilityState !== 'hidden' && ds &&
            !state.etaLoading && Date.now() - state.etaAt >= REFRESH_MS) {
          fetchEta();
        }
      }, 1000);
    }
  }

  window.HKBusEta = {
    mount: mount,
    load: triggerLoad
  };
})();

/*!
 * lrc.js — 輕量 LRC 解析與「提前顯示」查詢（UMD：瀏覽器 / Node 共用）
 *
 * parse(text)  → [{ time, text }]，已排序、去重、過濾製作人員標籤
 * lookup(lines, t, opts) → { current, next } 供歌詞面板與桌面浮窗使用
 *
 * 「提前顯示」規則（opts.leadSec，預設 0.8 秒；v29 由 2 秒調細）：
 *   - 下一句會在它開始前 leadSec 秒就出現在第二行（副行）作預告。
 *   - 主行最多提前 preLeadSec（預設 0 秒＝準時切換；以前 0.6 秒會快過人聲），
 *     如果設定 >0 會先以半透明預亮，到精確時間才全亮。
 *   - 間奏太長時主行會在 outroSec 秒後淡出，副行在下一句前 leadSec 秒重新出現。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LRC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TIME_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

  // 製作人員資訊（不是歌詞），例：「作詞 : 川田まみ」「編曲：井ノ原智」
  var CREDIT_RE = /^\s*(作词|作詞|作曲|编曲|編曲|制作人|製作人|演唱|作詞者|作曲者|编词|混音|母带|母帶|錄音|录音|监制|監製|企划|企劃|吉他|貝斯|贝斯|鼓|和声|和聲|製作|制作|OP|SP|Lyricist|Composer|Arranger|Producer|Vocals?|Mixing|Mastering)\s*[:：]\s*.{0,40}$/i;

  function padMs(frac) {
    if (!frac) return 0;
    if (frac.length === 1) frac = frac + '00';
    else if (frac.length === 2) frac = frac + '0';
    return parseInt(frac, 10) || 0;
  }

  function parse(text) {
    var src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var rows = src.split(/\r?\n/);
    var offset = 0;
    var out = [];

    for (var r = 0; r < rows.length; r++) {
      var raw = rows[r].trim();
      if (!raw) continue;

      // 標籤行：[ti:...] [ar:...] [offset:500] ...
      var meta = raw.match(/^\[(ti|ar|al|by|offset|re|ve|length)\s*:\s*([^\]]*)\]\s*$/i);
      if (meta) {
        if (meta[1].toLowerCase() === 'offset') offset = parseInt(meta[2], 10) || 0;
        continue;
      }
      if (raw.charAt(0) === '[' && raw.indexOf(':', raw.indexOf(']') + 1) !== -1 &&
          raw.indexOf(']') !== -1 && !/\[\d/.test(raw.slice(0, raw.indexOf(']') + 1))) {
        // 其他非時間標籤（例如 [00:00.00] 以外的 [lyricist:...]），直接忽略
        if (!/^\[\d/.test(raw)) continue;
      }

      var times = [];
      var m;
      TIME_RE.lastIndex = 0;
      while ((m = TIME_RE.exec(raw))) {
        var min = parseInt(m[1], 10) || 0;
        var sec = parseInt(m[2], 10) || 0;
        var ms = padMs(m[3]);
        times.push(min * 60 + sec + ms / 1000);
      }
      if (!times.length) continue;

      var body = raw.replace(TIME_RE, '').trim();
      if (!body) continue;                       // 空白分隔行，不顯示
      if (CREDIT_RE.test(body)) continue;        // 製作人員，不顯示

      for (var k = 0; k < times.length; k++) {
        // LRC 的 offset 正值代表歌詞要提早（乘 -1）
        var t = times[k] - offset / 1000;
        out.push({ time: Math.max(0, t), text: body });
      }
    }

    out.sort(function (a, b) { return a.time - b.time; });

    // 同一時間的多行合併成一行，用「 / 」分隔
    var merged = [];
    for (var i = 0; i < out.length; i++) {
      var last = merged[merged.length - 1];
      if (last && Math.abs(last.time - out[i].time) < 0.005) {
        if (last.text !== out[i].text) last.text += ' / ' + out[i].text;
      } else {
        merged.push({ time: out[i].time, text: out[i].text });
      }
    }
    return merged;
  }

  function lookup(lines, t, opts) {
    opts = opts || {};
    var lead = opts.leadSec == null ? 0.8 : Math.max(0, Number(opts.leadSec) || 0);
    var preLead = opts.preLeadSec == null ? 0 : Math.max(0, Number(opts.preLeadSec) || 0);
    if (preLead > lead) preLead = lead;
    var outro = opts.outroSec == null ? 10 : Math.max(1, Number(opts.outroSec) || 10);
    var showNext = opts.showNext !== false;

    if (!lines || !lines.length) return { current: null, next: null };

    // 主行：最後一句已進入「預亮窗口」(time - preLead) 的歌詞
    var idx = -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].time - preLead <= t) idx = i;
      else break;
    }

    var current = null;
    var next = null;

    if (idx >= 0) {
      var cur = lines[idx];
      var hasNext = idx + 1 < lines.length;
      var nextLine = hasNext ? lines[idx + 1] : null;

      // 間奏太長：主行淡出（等下一句進入提前窗口再以副行出現）
      var expired = (t > cur.time + outro);
      var nextInWindow = !!(nextLine && (nextLine.time - preLead <= t)); // 其實等於 idx 已右移
      if (!expired || nextInWindow) {
        current = {
          index: idx,
          text: cur.text,
          time: cur.time,
          pre: t < cur.time
        };
      }

      if (hasNext && showNext) {
        // 副行（下一句）在它開始前 lead 秒出現
        if (nextLine.time - lead <= t) {
          next = { index: idx + 1, text: nextLine.text, time: nextLine.time };
        }
      }
    } else if (showNext) {
      // 第一句之前的空白/前奏：第一句在開始前 lead 秒以副行率先出現
      if (lines[0].time - lead <= t) {
        next = { index: 0, text: lines[0].text, time: lines[0].time };
      }
    }

    return { current: current, next: next };
  }

  return { parse: parse, lookup: lookup };
});

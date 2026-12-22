/* ============================================================================
 *  cs2-xp.js — CS2 (CS:GO) 經驗值（XP）與升級計算器
 *  掛載於 #cs2-xp-content（study.html「工作區」→ CS2 XP 計算器分頁；
 *  原本放喺主頁 AI 助手下面，現已搬入 /study 工作區）
 * ========================================================================== */
(function () {
  'use strict';

  var MODES = {
    premier: {
      name: '優先 / 競技模式 (Premier / Competitive)',
      inputLabel: '勝出回合數',
      inputPlaceholder: '0 ~ 13',
      maxHint: '每回合 30 XP，單場基礎上限 390 XP（13 回合）',
      calcBase: function (v) { return Math.min(Math.max(0, v) * 30, 390); }
    },
    wingman: {
      name: '搭檔模式 (Wingman)',
      inputLabel: '勝出回合數',
      inputPlaceholder: '0 ~ 9',
      maxHint: '每回合 15 XP，單場基礎上限 135 XP（9 回合）',
      calcBase: function (v) { return Math.min(Math.max(0, v) * 15, 135); }
    },
    casual: {
      name: '休閒模式 (Casual)',
      inputLabel: '個人得分',
      inputPlaceholder: '例如 40',
      maxHint: '個人得分 × 4 基礎 XP',
      calcBase: function (v) { return Math.max(0, v) * 4; }
    },
    deathmatch: {
      name: '死亡競賽 (Deathmatch)',
      inputLabel: '個人得分',
      inputPlaceholder: '例如 375',
      maxHint: '個人得分 × 0.2，單場基礎上限 75 XP（超過 375 分只計 75）',
      calcBase: function (v) { return Math.min(Math.max(0, v) * 0.2, 75); }
    },
    armsrace: {
      name: '軍備競賽 (Arms Race)',
      inputLabel: '個人得分',
      inputPlaceholder: '例如 50',
      maxHint: '個人得分 × 1 基礎 XP',
      calcBase: function (v) { return Math.max(0, v) * 1; }
    }
  };

  var TIERS = [
    { limit: 4500,  mult: 4,     tag: '4x 加成中',   desc: '基礎 1x + 每週加成 3x（0 ~ 4,500 XP）',   cls: 'tier-4x' },
    { limit: 7500,  mult: 2,     tag: '2x 加成中',   desc: '基礎 1x + 每週加成 1x（4,500 ~ 7,500 XP）', cls: 'tier-2x' },
    { limit: 11167, mult: 1,     tag: '1x 無加成',   desc: '正常經驗（7,500 ~ 11,167 XP）',             cls: 'tier-1x' },
    { limit: Infinity, mult: 0.175, tag: '0.175x 折減中', desc: '經驗過載折減（超過 11,167 XP）',      cls: 'tier-low' }
  ];

  var LEVEL_XP = 5000;
  var MEDAL_TOTAL_XP = 39 * LEVEL_XP; // 195,000 XP（達到 Lv.40）

  function getTier(weeklyXp) {
    for (var i = 0; i < TIERS.length; i++) {
      if (weeklyXp < TIERS[i].limit) return TIERS[i];
    }
    return TIERS[TIERS.length - 1];
  }

  /**
   * 根據起始每週累積 XP 與單場基礎 XP，分段套用每週經驗倍率階梯。
   */
  function applyWeeklyMultiplier(startWeeklyXp, baseXp) {
    var cur = Math.max(0, startWeeklyXp);
    var remBase = Math.max(0, baseXp);
    var segments = [];

    for (var i = 0; i < TIERS.length && remBase > 1e-9; i++) {
      var tier = TIERS[i];
      if (cur >= tier.limit) continue;

      if (tier.limit === Infinity) {
        var gainedInf = remBase * tier.mult;
        segments.push({ mult: tier.mult, tag: tier.tag, base: remBase, total: gainedInf });
        cur += gainedInf;
        remBase = 0;
      } else {
        var roomTotal = tier.limit - cur;
        var baseCap = roomTotal / tier.mult;
        if (remBase <= baseCap) {
          var gainedPart = remBase * tier.mult;
          segments.push({ mult: tier.mult, tag: tier.tag, base: remBase, total: gainedPart });
          cur += gainedPart;
          remBase = 0;
        } else {
          segments.push({ mult: tier.mult, tag: tier.tag, base: baseCap, total: roomTotal });
          cur += roomTotal;
          remBase -= baseCap;
        }
      }
    }

    var actualTotal = Math.round(cur - startWeeklyXp);
    var roundedBase = Math.round(baseXp * 10) / 10;
    var bonusXp = Math.round(actualTotal - baseXp);
    return {
      baseXp: roundedBase,
      bonusXp: bonusXp,
      actualTotal: actualTotal,
      endWeeklyXp: Math.round(startWeeklyXp + actualTotal),
      segments: segments
    };
  }

  /**
   * 反向估算：從目前每週累積 XP 出發，欲獲得 targetTotalXp 的實際經驗，需要多少基礎 XP。
   */
  function estimateBaseXpNeeded(startWeeklyXp, targetTotalXp) {
    var cur = Math.max(0, startWeeklyXp);
    var remTarget = Math.max(0, targetTotalXp);
    var baseNeeded = 0;

    for (var i = 0; i < TIERS.length && remTarget > 1e-9; i++) {
      var tier = TIERS[i];
      if (cur >= tier.limit) continue;

      if (tier.limit === Infinity) {
        baseNeeded += remTarget / tier.mult;
        remTarget = 0;
      } else {
        var roomTotal = tier.limit - cur;
        if (remTarget <= roomTotal) {
          baseNeeded += remTarget / tier.mult;
          remTarget = 0;
        } else {
          baseNeeded += roomTotal / tier.mult;
          cur += roomTotal;
          remTarget -= roomTotal;
        }
      }
    }
    return baseNeeded;
  }

  function fmt(n) {
    return Number(n).toLocaleString('zh-TW');
  }

  function init() {
    var root = document.getElementById('cs2-xp-content');
    if (!root) return;

    root.innerHTML =
      '<div class="cs2xp">' +
        '<div class="cs2xp__grid">' +
          '<div class="cs2xp__panel">' +
            '<h3 class="cs2xp__subhead">目前帳號狀態</h3>' +
            '<div class="cs2xp__fields">' +
              '<label class="cs2xp__field">' +
                '<span>目前等級 (1–40)</span>' +
                '<input id="cs2-level" type="number" min="1" max="40" value="1" />' +
              '</label>' +
              '<label class="cs2xp__field">' +
                '<span>目前等級經驗 (0–4999)</span>' +
                '<input id="cs2-level-xp" type="number" min="0" max="4999" value="0" />' +
              '</label>' +
              '<label class="cs2xp__field">' +
                '<span>本週已獲得總 XP</span>' +
                '<input id="cs2-weekly-xp" type="number" min="0" step="1" value="0" />' +
              '</label>' +
              '<label class="cs2xp__field">' +
                '<span>本週已領取每週掉落獎勵</span>' +
                '<select id="cs2-drop-claimed">' +
                  '<option value="no" selected>否（尚未升級領取）</option>' +
                  '<option value="yes">是（本週已領取）</option>' +
                '</select>' +
              '</label>' +
            '</div>' +

            '<h3 class="cs2xp__subhead cs2xp__subhead--mt">單場／連續比賽模擬</h3>' +
            '<div class="cs2xp__fields">' +
              '<label class="cs2xp__field cs2xp__field--wide">' +
                '<span>遊玩模式</span>' +
                '<select id="cs2-mode">' +
                  '<option value="premier">優先 / 競技模式 (Premier / Competitive)</option>' +
                  '<option value="wingman">搭檔模式 (Wingman)</option>' +
                  '<option value="casual">休閒模式 (Casual)</option>' +
                  '<option value="deathmatch">死亡競賽 (Deathmatch)</option>' +
                  '<option value="armsrace">軍備競賽 (Arms Race)</option>' +
                '</select>' +
              '</label>' +
              '<label class="cs2xp__field cs2xp__field--wide">' +
                '<span id="cs2-score-label">勝出回合數</span>' +
                '<input id="cs2-score" type="number" min="0" step="1" value="13" placeholder="0 ~ 13" />' +
                '<small class="cs2xp__hint" id="cs2-mode-hint"></small>' +
              '</label>' +
            '</div>' +

            '<div class="cs2xp__actions">' +
              '<button type="button" class="btn btn--steam" id="cs2-add-match">＋ 加入連續模擬清單</button>' +
              '<button type="button" class="btn btn--primary" id="cs2-apply-state" title="將目前模擬後結果套用為帳號狀態">套用為目前狀態</button>' +
              '<button type="button" class="btn cs2xp__btn-ghost" id="cs2-reset">重設模擬</button>' +
            '</div>' +

            '<div class="cs2xp__queue" id="cs2-queue" hidden></div>' +
          '</div>' +

          '<div class="cs2xp__panel cs2xp__panel--result" id="cs2-result"></div>' +
        '</div>' +
      '</div>';

    var elLevel = document.getElementById('cs2-level');
    var elLevelXp = document.getElementById('cs2-level-xp');
    var elWeeklyXp = document.getElementById('cs2-weekly-xp');
    var elDropClaimed = document.getElementById('cs2-drop-claimed');
    var elMode = document.getElementById('cs2-mode');
    var elScore = document.getElementById('cs2-score');
    var elScoreLabel = document.getElementById('cs2-score-label');
    var elModeHint = document.getElementById('cs2-mode-hint');
    var elQueue = document.getElementById('cs2-queue');
    var elResult = document.getElementById('cs2-result');
    var btnAdd = document.getElementById('cs2-add-match');
    var btnApply = document.getElementById('cs2-apply-state');
    var btnReset = document.getElementById('cs2-reset');

    var queuedMatches = [];

    function syncModeUI() {
      var m = MODES[elMode.value] || MODES.premier;
      elScoreLabel.textContent = m.inputLabel;
      elScore.placeholder = m.inputPlaceholder;
      elModeHint.textContent = m.maxHint;
    }

    function readBaseState() {
      var lv = Math.min(40, Math.max(1, parseInt(elLevel.value, 10) || 1));
      var lvXp = Math.min(4999, Math.max(0, parseInt(elLevelXp.value, 10) || 0));
      var wkXp = Math.max(0, parseInt(elWeeklyXp.value, 10) || 0);
      var claimed = elDropClaimed.value === 'yes';
      return { level: lv, levelXp: lvXp, weeklyXp: wkXp, claimed: claimed };
    }

    function render() {
      syncModeUI();
      var state = readBaseState();

      // 若清單有比賽，計算清單全部場次；同時即時預覽目前輸入欄這場
      var matchesToRun = queuedMatches.length
        ? queuedMatches
        : [{ mode: elMode.value, score: Math.max(0, parseFloat(elScore.value) || 0) }];

      var curWeekly = state.weeklyXp;
      var totalBase = 0;
      var totalActual = 0;
      var matchDetails = [];

      for (var i = 0; i < matchesToRun.length; i++) {
        var item = matchesToRun[i];
        var modeCfg = MODES[item.mode] || MODES.premier;
        var base = modeCfg.calcBase(item.score);
        var res = applyWeeklyMultiplier(curWeekly, base);
        curWeekly = res.endWeeklyXp;
        totalBase += res.baseXp;
        totalActual += res.actualTotal;
        matchDetails.push({
          idx: i + 1,
          modeName: modeCfg.name,
          score: item.score,
          inputLabel: modeCfg.inputLabel,
          res: res
        });
      }

      var totalBonus = Math.round(totalActual - totalBase);
      var initCumXp = (state.level - 1) * LEVEL_XP + state.levelXp;
      var newCumXp = initCumXp + totalActual;
      var newLevel = Math.floor(newCumXp / LEVEL_XP) + 1;
      var newLevelXp = newCumXp % LEVEL_XP;
      var xpToNext = LEVEL_XP - newLevelXp;
      var leveledUp = newLevel > state.level;

      var tierNow = getTier(curWeekly);
      var dropDone = state.claimed || leveledUp;
      var xpToDrop = dropDone ? 0 : xpToNext;
      var dropBaseNeeded = dropDone ? 0 : estimateBaseXpNeeded(curWeekly, xpToDrop);
      var dropCompRounds = dropDone ? 0 : Math.ceil(dropBaseNeeded / 30);

      var xpToMedal = Math.max(0, MEDAL_TOTAL_XP - newCumXp);
      var pctLevel = Math.min(100, Math.round((newLevelXp / LEVEL_XP) * 100));

      // 渲染連續比賽清單
      if (queuedMatches.length) {
        elQueue.hidden = false;
        var qHtml = '<div class="cs2xp__queue-head">已加入模擬（共 ' + queuedMatches.length + ' 場）</div>';
        for (var j = 0; j < matchDetails.length; j++) {
          var md = matchDetails[j];
          qHtml +=
            '<div class="cs2xp__queue-item">' +
              '<span>#' + md.idx + ' ' + md.modeName.split(' ')[0] + '（' + md.inputLabel + ' ' + md.score + '）</span>' +
              '<span>+' + fmt(md.res.actualTotal) + ' XP <button type="button" class="cs2xp__del" data-del="' + j + '" aria-label="移除">×</button></span>' +
            '</div>';
        }
        elQueue.innerHTML = qHtml;
      } else {
        elQueue.hidden = true;
        elQueue.innerHTML = '';
      }

      var bonusSign = totalBonus >= 0 ? '+' : '';
      var scopeLabel = queuedMatches.length ? '（共 ' + queuedMatches.length + ' 場模擬總計）' : '（本場即時預覽）';
      var segNote = '';
      if (matchDetails.length === 1 && matchDetails[0].res.segments.length > 1) {
        segNote = '<div class="cs2xp__seg">跨階梯分段：' +
          matchDetails[0].res.segments.map(function (s) {
            return s.tag + ' +' + fmt(Math.round(s.total)) + ' XP';
          }).join(' → ') +
          '</div>';
      }

      elResult.innerHTML =
        '<div class="cs2xp__res-top">' +
          '<h3 class="cs2xp__subhead">計算結果 ' + scopeLabel + '</h3>' +
          '<span class="cs2xp__badge ' + tierNow.cls + '">' + tierNow.tag + '</span>' +
        '</div>' +
        '<p class="cs2xp__tier-desc">目前階梯：' + tierNow.desc + '（本週累積：' + fmt(curWeekly) + ' XP）</p>' +

        '<div class="cs2xp__stats">' +
          '<div class="cs2xp__stat">' +
            '<span class="cs2xp__stat-k">基礎 XP</span>' +
            '<strong class="cs2xp__stat-v">' + fmt(Math.round(totalBase)) + '</strong>' +
          '</div>' +
          '<div class="cs2xp__stat">' +
            '<span class="cs2xp__stat-k">每週加成 / 折減 XP</span>' +
            '<strong class="cs2xp__stat-v ' + (totalBonus >= 0 ? 'is-pos' : 'is-neg') + '">' + bonusSign + fmt(totalBonus) + '</strong>' +
          '</div>' +
          '<div class="cs2xp__stat cs2xp__stat--accent">' +
            '<span class="cs2xp__stat-k">實際總獲得 XP</span>' +
            '<strong class="cs2xp__stat-v">+' + fmt(totalActual) + '</strong>' +
          '</div>' +
        '</div>' +
        segNote +

        '<div class="cs2xp__level-box">' +
          '<div class="cs2xp__level-row">' +
            '<strong>更新後等級：Lv.' + (newLevel > 40 ? '40+' : newLevel) + '（' + fmt(newLevelXp) + ' / 5,000 XP）</strong>' +
            '<span>距離下一級還差 <b>' + fmt(xpToNext) + '</b> XP</span>' +
          '</div>' +
          '<div class="cs2xp__bar"><div class="cs2xp__bar-fill" style="width:' + pctLevel + '%"></div></div>' +
        '</div>' +

        '<div class="cs2xp__goals">' +
          '<div class="cs2xp__goal">' +
            '<span class="cs2xp__goal-title">每週掉落獎勵（本週首次升級）</span>' +
            (dropDone
              ? '<strong class="cs2xp__goal-val is-pos">已達成 / 已領取（還差 0 XP）</strong>'
              : '<strong class="cs2xp__goal-val">還差 ' + fmt(xpToDrop) + ' XP（預估需贏 <b>' + fmt(dropCompRounds) + '</b> 回合競技模式）</strong>') +
          '</div>' +
          '<div class="cs2xp__goal">' +
            '<span class="cs2xp__goal-title">Lv.40 年度服役勳章</span>' +
            (xpToMedal === 0
              ? '<strong class="cs2xp__goal-val is-pos">已達 Lv.40，可兌換年度服役勳章！</strong>'
              : '<strong class="cs2xp__goal-val">總計還差 ' + fmt(xpToMedal) + ' XP</strong>') +
          '</div>' +
        '</div>';
    }

    [elLevel, elLevelXp, elWeeklyXp, elDropClaimed, elMode, elScore].forEach(function (el) {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });

    btnAdd.addEventListener('click', function () {
      queuedMatches.push({
        mode: elMode.value,
        score: Math.max(0, parseFloat(elScore.value) || 0)
      });
      render();
    });

    elQueue.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-del]');
      if (!btn) return;
      var idx = parseInt(btn.getAttribute('data-del'), 10);
      if (!isNaN(idx)) {
        queuedMatches.splice(idx, 1);
        render();
      }
    });

    btnApply.addEventListener('click', function () {
      var state = readBaseState();
      var matchesToRun = queuedMatches.length
        ? queuedMatches
        : [{ mode: elMode.value, score: Math.max(0, parseFloat(elScore.value) || 0) }];
      var curWeekly = state.weeklyXp;
      var totalActual = 0;
      for (var i = 0; i < matchesToRun.length; i++) {
        var modeCfg = MODES[matchesToRun[i].mode] || MODES.premier;
        var res = applyWeeklyMultiplier(curWeekly, modeCfg.calcBase(matchesToRun[i].score));
        curWeekly = res.endWeeklyXp;
        totalActual += res.actualTotal;
      }
      var newCum = (state.level - 1) * LEVEL_XP + state.levelXp + totalActual;
      var newLv = Math.min(40, Math.floor(newCum / LEVEL_XP) + 1);
      var newLvXp = newLv >= 40 && newCum >= MEDAL_TOTAL_XP ? Math.min(4999, newCum % LEVEL_XP) : (newCum % LEVEL_XP);
      if (newLv > state.level) elDropClaimed.value = 'yes';
      elLevel.value = newLv;
      elLevelXp.value = newLvXp;
      elWeeklyXp.value = curWeekly;
      queuedMatches = [];
      render();
    });

    btnReset.addEventListener('click', function () {
      queuedMatches = [];
      elLevel.value = 1;
      elLevelXp.value = 0;
      elWeeklyXp.value = 0;
      elDropClaimed.value = 'no';
      elMode.value = 'premier';
      elScore.value = 13;
      render();
    });

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

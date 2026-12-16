/**
 * 宝くじシミュレーター ～夢の10億円～
 * 3層ハイブリッド厳密統計エンジン＆ゲーム状態管理（DOM/Canvas非依存）
 */
(function (global) {
  'use strict';

  const LotterySim = (global.LotterySim = global.LotterySim || {});
  const STORAGE_KEY = 'lottery_sim_sfc_v1';

  // 1枚ずつのリアルタイム開票でも連番・バラ・3連バラ・福連100のパック構造を保つインメモリキュー
  let ticketQueue = [];
  let ticketQueueMeta = '';

  function clearTicketQueue() {
    ticketQueue = [];
    ticketQueueMeta = '';
  }

  function takeTicketsFromQueue(count, buyType, lottery) {
    const meta = `${lottery.id}:${buyType}`;
    if (ticketQueueMeta !== meta) {
      ticketQueue = [];
      ticketQueueMeta = meta;
    }
    const packSizes = { renban: 10, bara: 10, sanren_bara: 30, fukuren_100: 100, single: 1 };
    const packSize = packSizes[buyType] || 1;
    while (ticketQueue.length < count) {
      const pack = generateTicketsTier1(packSize, buyType, lottery);
      for (let i = 0; i < pack.length; i++) {
        ticketQueue.push(pack[i]);
      }
    }
    return ticketQueue.splice(0, count);
  }

  function getDATA() {
    return LotterySim.DATA;
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function formatGroup(g) {
    return String(g).padStart(2, '0');
  }

  function formatNumber6(n) {
    return String(n).padStart(6, '0');
  }

  function wrapNumber(n, lottery) {
    if (n < lottery.numMin) return lottery.numMax;
    if (n > lottery.numMax) return lottery.numMin;
    return n;
  }

  /**
   * ランダムな標準正規乱数（Box-Muller法）
   */
  function randNormal() {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  /**
   * 超幾何分布 Hypergeometric(N, K, n) からの高速厳密サンプリング
   * - K や n が小さいときは正確な逐次ループ（O(min(K, n))）
   * - 両方大きいときは有限母集団修正付き正規近似＋範囲クランプ（O(1)）
   */
  function sampleHypergeometric(N, K, n) {
    if (N <= 0 || K <= 0 || n <= 0) return 0;
    if (n >= N) return K;
    if (K >= N) return n;

    const minBound = Math.max(0, n - (N - K));
    const maxBound = Math.min(n, K);
    if (minBound >= maxBound) return minBound;

    // 対称性を使ってループ回数を最小化
    let useComplement = false;
    let effK = K;
    if (K > N / 2) {
      effK = N - K;
      useComplement = true;
    }

    let result;
    if (effK <= 1000) {
      // 正確な逐次サンプリング（最大1000回＝0.01ms未満）
      let remN = N;
      let remDraw = n;
      let hits = 0;
      for (let i = 0; i < effK; i++) {
        if (Math.random() < remDraw / remN) {
          hits++;
          remDraw--;
          if (remDraw <= 0) break;
        }
        remN--;
      }
      result = useComplement ? n - hits : hits;
    } else if (n <= 1000) {
      let remN = N;
      let remK = K;
      let hits = 0;
      for (let i = 0; i < n; i++) {
        if (Math.random() < remK / remN) {
          hits++;
          remK--;
          if (remK <= 0) break;
        }
        remN--;
      }
      result = hits;
    } else {
      // 有限母集団修正付き正規近似
      const p = K / N;
      const mean = n * p;
      const fpc = N > 1 ? Math.sqrt((N - n) / (N - 1)) : 0;
      const std = Math.sqrt(n * p * (1 - p)) * fpc;
      const raw = Math.round(mean + randNormal() * std);
      result = Math.max(minBound, Math.min(maxBound, raw));
    }

    return Math.max(minBound, Math.min(maxBound, result));
  }

  /**
   * 独立二項分布 Binomial(n, p) からの高速サンプリング
   */
  function sampleBinomial(n, p) {
    if (n <= 0 || p <= 0) return 0;
    if (p >= 1) return n;

    const mean = n * p;
    if (n <= 200) {
      let hits = 0;
      for (let i = 0; i < n; i++) {
        if (Math.random() < p) hits++;
      }
      return hits;
    }
    if (mean < 40) {
      // ポアソン近似（Knuth法）
      const L = Math.exp(-mean);
      let k = 0;
      let prod = 1;
      do {
        k++;
        prod *= Math.random();
      } while (prod > L);
      return Math.min(n, k - 1);
    }
    const std = Math.sqrt(mean * (1 - p));
    const val = Math.round(mean + randNormal() * std);
    return Math.max(0, Math.min(n, val));
  }

  /**
   * 指定くじ種別の当選番号を本物ルールに従って生成
   */
  function drawWinningNumbers(lottery) {
    const usedExact = new Set();
    const keyOf = (g, num) => `${g}:${num}`;

    // 1等位置の基準番号
    const mainGroup = randInt(1, lottery.groups);
    const mainNum = randInt(lottery.numMin, lottery.numMax);

    const byGrade = {};

    if (lottery.id === 'nenmatsu_1134') {
      // 1等：1組・1番号
      usedExact.add(keyOf(mainGroup, mainNum));
      const prevNum = wrapNumber(mainNum - 1, lottery);
      const nextNum = wrapNumber(mainNum + 1, lottery);
      usedExact.add(keyOf(mainGroup, prevNum));
      usedExact.add(keyOf(mainGroup, nextNum));

      byGrade.t1 = { group: mainGroup, number: mainNum };
      byGrade.t1_adj = { group: mainGroup, numbers: [prevNum, nextNum] };
      byGrade.t1_diff = { excludeGroup: mainGroup, number: mainNum };

      // 2等：1本（1等・前後賞と排他）
      let t2g, t2n;
      do {
        t2g = randInt(1, lottery.groups);
        t2n = randInt(lottery.numMin, lottery.numMax);
      } while (usedExact.has(keyOf(t2g, t2n)));
      usedExact.add(keyOf(t2g, t2n));
      byGrade.t2 = { group: t2g, number: t2n };

      // 3等：2本（排他）
      const t3List = [];
      for (let i = 0; i < 2; i++) {
        let g, n;
        do {
          g = randInt(1, lottery.groups);
          n = randInt(lottery.numMin, lottery.numMax);
        } while (usedExact.has(keyOf(g, n)));
        usedExact.add(keyOf(g, n));
        t3List.push({ group: g, number: n });
      }
      byGrade.t3 = t3List;

      // 4等：組下1桁（1通り=20組）× 6桁番号（3通り）= 60本
      const t4GroupLast1 = randInt(0, 9);
      const t4NumSet = new Set();
      while (t4NumSet.size < 3) {
        const candidate = randInt(lottery.numMin, lottery.numMax);
        let conflict = false;
        for (let g = 1; g <= lottery.groups; g++) {
          if (g % 10 === t4GroupLast1 && usedExact.has(keyOf(g, candidate))) {
            conflict = true;
            break;
          }
        }
        if (!conflict) t4NumSet.add(candidate);
      }
      byGrade.t4 = {
        groupLast1: t4GroupLast1,
        numbers: Array.from(t4NumSet)
      };

      // 下位等級（5〜7等）：一の位・下2桁が互いに重複しないよう生成（期待値30.0%＆連番・福連確定配当を厳密保証）
      const t7Digit = randInt(0, 9);
      let t6Last2;
      do {
        t6Last2 = randInt(0, 99);
      } while (t6Last2 % 10 === t7Digit);

      const t5Set = new Set();
      while (t5Set.size < 3) {
        const cand = randInt(0, 999);
        if (cand % 10 !== t7Digit && cand % 100 !== t6Last2) {
          t5Set.add(cand);
        }
      }
      byGrade.t5 = { patterns: Array.from(t5Set) };
      byGrade.t6 = { patterns: [t6Last2] };
      byGrade.t7 = { patterns: [t7Digit] };
    } else {
      // 年末ジャンボミニ（第1135回）
      const m1GroupLast1 = randInt(0, 9);
      const prevNum = wrapNumber(mainNum - 1, lottery);
      const nextNum = wrapNumber(mainNum + 1, lottery);

      byGrade.m1 = { groupLast1: m1GroupLast1, number: mainNum };
      byGrade.m1_adj = { groupLast1: m1GroupLast1, numbers: [prevNum, nextNum] };

      // 2等：各組共通 6桁1通り（100本）
      let m2Num;
      do {
        m2Num = randInt(lottery.numMin, lottery.numMax);
      } while (m2Num === mainNum || m2Num === prevNum || m2Num === nextNum);
      byGrade.m2 = { number: m2Num };

      // 下位等級（3〜5等）：一の位・下2桁が互いに重複しないよう生成
      const m5Digit = randInt(0, 9);
      let m4Last2;
      do {
        m4Last2 = randInt(0, 99);
      } while (m4Last2 % 10 === m5Digit);

      const m3Set = new Set();
      while (m3Set.size < 3) {
        const cand = randInt(0, 999);
        if (cand % 10 !== m5Digit && cand % 100 !== m4Last2) {
          m3Set.add(cand);
        }
      }
      byGrade.m3 = { patterns: Array.from(m3Set) };
      byGrade.m4 = { patterns: [m4Last2] };
      byGrade.m5 = { patterns: [m5Digit] };
    }

    return {
      lotteryId: lottery.id,
      byGrade: byGrade
    };
  }

  /**
   * 1ユニットの非復元残数プールを初期化
   */
  function createUnitPool(lottery, winning) {
    const remainingCounts = {};
    lottery.grades.forEach(function (g) {
      remainingCounts[g.id] = g.countPerUnit;
    });

    const totalBlocks = Math.floor(lottery.unitSize / 10);
    const t1Info = winning.byGrade[lottery.jackpotGradeId];
    const t1Num = t1Info.number;
    const t1Last1 = t1Num % 10;
    const t1EndsEdge = t1Last1 === 0 || t1Last1 === 9;

    // 連番ブロック用（1等＋前後賞の相関追跡）
    // 末尾1..8: 1等+前後賞同時ブロック(1本あたり1組 or ミニ10組)
    // 末尾0/9: 1等+片側前後賞ブロック と 片側前後賞単独ブロック
    const t1Count = lottery.grades[0].countPerUnit; // 1 (ジャンボ) or 10 (ミニ)
    const renbanBlockPool = {
      totalBlocks: totalBlocks,
      remainingBlocks: totalBlocks,
      t1EndsEdge: t1EndsEdge,
      combo10bCount: t1EndsEdge ? 0 : t1Count,       // 1等+前+後
      edgeMainCount: t1EndsEdge ? t1Count : 0,       // 1等+片側
      edgeSoloAdjCount: t1EndsEdge ? t1Count : 0     // 片側のみ
    };

    return {
      remainingTickets: lottery.unitSize,
      remainingCounts: remainingCounts,
      renbanBlockPool: renbanBlockPool
    };
  }

  function createEmptyCounts(lottery) {
    const counts = {};
    lottery.grades.forEach(function (g) {
      counts[g.id] = 0;
    });
    return counts;
  }

  /**
   * チケット1枚の等級判定（重複当選あり・本物準拠）
   * 返り値: { upperGradeId, lowerGradeId, isNearMiss, nearMissDesc }
   */
  function evaluateSingleTicket(ticket, lottery, winning) {
    const g = ticket.group;
    const num = ticket.number;
    const bg = winning.byGrade;

    let upperGradeId = null;
    let lowerGradeId = null;
    let isNearMiss = false;
    let nearMissDesc = '';

    if (lottery.id === 'nenmatsu_1134') {
      // 上位等級（1等・前後賞・組違い・2等・3等・4等）
      if (g === bg.t1.group && num === bg.t1.number) {
        upperGradeId = 't1';
      } else if (g === bg.t1_adj.group && (num === bg.t1_adj.numbers[0] || num === bg.t1_adj.numbers[1])) {
        upperGradeId = 't1_adj';
      } else if (g !== bg.t1.group && num === bg.t1.number) {
        upperGradeId = 't1_diff';
        isNearMiss = true;
        nearMissDesc = `${formatGroup(g)}組 ${formatNumber6(num)}（1等組違い賞！）`;
      } else if (g === bg.t2.group && num === bg.t2.number) {
        upperGradeId = 't2';
      } else if (
        (g === bg.t3[0].group && num === bg.t3[0].number) ||
        (g === bg.t3[1].group && num === bg.t3[1].number)
      ) {
        upperGradeId = 't3';
      } else if (g % 10 === bg.t4.groupLast1 && bg.t4.numbers.indexOf(num) !== -1) {
        upperGradeId = 't4';
      }

      // ニアミス判定（組違い以外で1等と超惜しい場合）
      if (!upperGradeId) {
        if (g === bg.t1.group && Math.abs(num - bg.t1.number) <= 3) {
          isNearMiss = true;
          nearMissDesc = `${formatGroup(g)}組 ${formatNumber6(num)}（1等と同組・あと数番違い！）`;
        } else if (num % 100000 === bg.t1.number % 100000 && g === bg.t1.group) {
          // 既に1等だが念のため
        } else if (num % 10000 === bg.t1.number % 10000 && g === bg.t1.group) {
          isNearMiss = true;
          nearMissDesc = `${formatGroup(g)}組 ${formatNumber6(num)}（1等と同組・下4桁一致！）`;
        }
      }

      // 下位等級（5〜7等：重複なし・上位とは独立）
      const last3 = num % 1000;
      const last2 = num % 100;
      const last1 = num % 10;
      if (bg.t5.patterns.indexOf(last3) !== -1) {
        lowerGradeId = 't5';
      } else if (last2 === bg.t6.patterns[0]) {
        lowerGradeId = 't6';
      } else if (last1 === bg.t7.patterns[0]) {
        lowerGradeId = 't7';
      }
    } else {
      // 年末ジャンボミニ
      if (g % 10 === bg.m1.groupLast1 && num === bg.m1.number) {
        upperGradeId = 'm1';
      } else if (
        g % 10 === bg.m1_adj.groupLast1 &&
        (num === bg.m1_adj.numbers[0] || num === bg.m1_adj.numbers[1])
      ) {
        upperGradeId = 'm1_adj';
      } else if (num === bg.m2.number) {
        upperGradeId = 'm2';
      }

      if (!upperGradeId && g % 10 === bg.m1.groupLast1 && Math.abs(num - bg.m1.number) <= 3) {
        isNearMiss = true;
        nearMissDesc = `${formatGroup(g)}組 ${formatNumber6(num)}（ミニ1等とあと数番違い！）`;
      }

      const last3 = num % 1000;
      const last2 = num % 100;
      const last1 = num % 10;
      if (bg.m3.patterns.indexOf(last3) !== -1) {
        lowerGradeId = 'm3';
      } else if (last2 === bg.m4.patterns[0]) {
        lowerGradeId = 'm4';
      } else if (last1 === bg.m5.patterns[0]) {
        lowerGradeId = 'm5';
      }
    }

    return {
      upperGradeId: upperGradeId,
      lowerGradeId: lowerGradeId,
      isNearMiss: isNearMiss,
      nearMissDesc: nearMissDesc
    };
  }

  /**
   * Tier 1: 実体チケット列の生成（連番・バラ・3連バラ・福連100・単発）
   */
  function generateTicketsTier1(count, buyType, lottery) {
    const tickets = [];
    let idx = 0;

    if (buyType === 'renban') {
      // 10枚単位は連続番号（20枚以上は連続通し番号にして境界カバーも再現）
      while (idx < count) {
        const rem = count - idx;
        if (rem >= 10) {
          const blocks = Math.min(Math.floor(rem / 10), 1000);
          const group = randInt(1, lottery.groups);
          const maxStartTen = Math.max(0, Math.floor((lottery.numSpan - blocks * 10) / 10));
          const startNum = lottery.numMin + randInt(0, maxStartTen) * 10;
          for (let j = 0; j < blocks * 10; j++) {
            tickets.push({ group: group, number: wrapNumber(startNum + j, lottery) });
          }
          idx += blocks * 10;
        } else {
          // 端数
          const group = randInt(1, lottery.groups);
          const base = randInt(lottery.numMin, lottery.numMax - rem);
          for (let j = 0; j < rem; j++) {
            tickets.push({ group: group, number: wrapNumber(base + j, lottery) });
          }
          idx += rem;
        }
      }
    } else if (buyType === 'bara') {
      while (idx < count) {
        const rem = count - idx;
        if (rem >= 10) {
          for (let d = 0; d < 10; d++) {
            const g = randInt(1, lottery.groups);
            const upper5 = randInt(10000, 19999);
            tickets.push({ group: g, number: upper5 * 10 + d });
          }
          idx += 10;
        } else {
          tickets.push({
            group: randInt(1, lottery.groups),
            number: randInt(lottery.numMin, lottery.numMax)
          });
          idx++;
        }
      }
    } else if (buyType === 'sanren_bara') {
      while (idx < count) {
        const rem = count - idx;
        if (rem >= 30) {
          // 下1桁0〜9を各3枚網羅しつつ、3枚連番×10セット（各セット異なる組）
          // 10セットの開始末尾: 0,1,2,3,4,5,6,7,8,9 の各シフトで均等網羅
          for (let s = 0; s < 10; s++) {
            const g = randInt(1, lottery.groups);
            const upper5 = randInt(10000, 19998);
            const startDigit = s;
            const base = upper5 * 10 + startDigit;
            tickets.push({ group: g, number: wrapNumber(base, lottery) });
            tickets.push({ group: g, number: wrapNumber(base + 1, lottery) });
            tickets.push({ group: g, number: wrapNumber(base + 2, lottery) });
          }
          idx += 30;
        } else if (rem >= 3) {
          const g = randInt(1, lottery.groups);
          const base = randInt(lottery.numMin, lottery.numMax - 2);
          tickets.push({ group: g, number: base });
          tickets.push({ group: g, number: base + 1 });
          tickets.push({ group: g, number: base + 2 });
          idx += 3;
        } else {
          tickets.push({
            group: randInt(1, lottery.groups),
            number: randInt(lottery.numMin, lottery.numMax)
          });
          idx++;
        }
      }
    } else if (buyType === 'fukuren_100') {
      while (idx < count) {
        const rem = count - idx;
        if (rem >= 100) {
          // 異なる10の位(0..9)の10連番を10セット＝下2桁00〜99完全網羅
          const basePrefix = randInt(1000, 1999);
          for (let tens = 0; tens < 10; tens++) {
            const g = randInt(1, lottery.groups);
            for (let ones = 0; ones < 10; ones++) {
              tickets.push({ group: g, number: basePrefix * 100 + tens * 10 + ones });
            }
          }
          idx += 100;
        } else {
          // 残り分は10枚連番で埋める
          const sub = generateTicketsTier1(rem, 'renban', lottery);
          for (let k = 0; k < sub.length; k++) tickets.push(sub[k]);
          idx += rem;
        }
      }
    } else {
      // single
      for (let i = 0; i < count; i++) {
        tickets.push({
          group: randInt(1, lottery.groups),
          number: randInt(lottery.numMin, lottery.numMax)
        });
      }
    }

    return tickets;
  }

  /**
   * 1つのユニット内で指定枚数 drawCount を抽選（Tier 1 / Tier 2 ハイブリッド）
   */
  function drawWithinUnit(drawCount, buyType, state, lottery, winning, unitPool) {
    const counts = createEmptyCounts(lottery);
    const highWinTickets = [];
    let nearMissDesc = '';
    let isTenBillion = false;

    const gradeMap = {};
    lottery.grades.forEach(function (g) {
      gradeMap[g.id] = g;
    });

    const roundNo = state.currentRound;
    const yearNo = state.currentYear;
    const shopId = state.settings.shopId;

    // 実在する当選券記録を追加するヘルパー
    function pushHighWinTicket(gradeId, group, number, customLabel) {
      const grade = gradeMap[gradeId];
      if (!grade) return;
      highWinTickets.push({
        gradeId: gradeId,
        rankLabel: customLabel || grade.rankLabel,
        prize: grade.prize,
        prizeLabel: grade.prizeLabel,
        group: group,
        number: number,
        round: roundNo,
        year: yearNo,
        lotteryId: lottery.id,
        lotteryName: lottery.name,
        shopId: shopId
      });
    }

    // Tier 1 を使う条件：購入枚数が10,000以下 かつ 残票が十分あり買い切り直前でない場合
    const useTier1 =
      drawCount <= 10000 &&
      unitPool.remainingTickets > 20000 &&
      drawCount < unitPool.remainingTickets;

    if (useTier1) {
      const tickets =
        drawCount <= 100 && buyType !== 'single'
          ? takeTicketsFromQueue(drawCount, buyType, lottery)
          : generateTicketsTier1(drawCount, buyType, lottery);
      const t1Id = lottery.jackpotGradeId;
      const adjId = lottery.adjGradeId;
      let hitT1InBatch = false;
      let hitAdjInBatch = 0;

      for (let i = 0; i < tickets.length; i++) {
        const tk = tickets[i];
        const res = evaluateSingleTicket(tk, lottery, winning);
        if (res.upperGradeId) {
          if (unitPool.remainingCounts[res.upperGradeId] > 0) {
            unitPool.remainingCounts[res.upperGradeId]--;
            counts[res.upperGradeId]++;
            if (res.upperGradeId === t1Id) hitT1InBatch = true;
            if (res.upperGradeId === adjId) hitAdjInBatch++;
            if (gradeMap[res.upperGradeId].prize >= 100000) {
              pushHighWinTicket(res.upperGradeId, tk.group, tk.number);
            }
          }
        }
        if (res.lowerGradeId) {
          if (unitPool.remainingCounts[res.lowerGradeId] > 0) {
            unitPool.remainingCounts[res.lowerGradeId]--;
            counts[res.lowerGradeId]++;
          }
        }
        if (res.isNearMiss && !nearMissDesc) {
          nearMissDesc = res.nearMissDesc;
        }
      }

      if (hitT1InBatch && hitAdjInBatch >= 2) {
        isTenBillion = true;
      }

      unitPool.remainingTickets -= drawCount;
      // ブロックプール概算同期
      const consumedBlocks = Math.floor(drawCount / 10);
      unitPool.renbanBlockPool.remainingBlocks = Math.max(
        0,
        unitPool.renbanBlockPool.remainingBlocks - consumedBlocks
      );
      if (hitT1InBatch) {
        unitPool.renbanBlockPool.combo10bCount = Math.max(0, unitPool.renbanBlockPool.combo10bCount - 1);
        unitPool.renbanBlockPool.edgeMainCount = Math.max(0, unitPool.renbanBlockPool.edgeMainCount - 1);
      }
      if (hitAdjInBatch > 0 && unitPool.renbanBlockPool.edgeSoloAdjCount > 0) {
        unitPool.renbanBlockPool.edgeSoloAdjCount = Math.max(
          0,
          unitPool.renbanBlockPool.edgeSoloAdjCount - hitAdjInBatch
        );
      }
    } else {
      // ================================================================
      // Tier 2: ブロック構造保存・O(1) 厳密超幾何サンプリング
      // ================================================================
      const effDraw = Math.min(drawCount, unitPool.remainingTickets);
      const remTickets = unitPool.remainingTickets;
      const blocks10 = Math.floor(effDraw / 10);
      const remainder = effDraw % 10;

      const t1Id = lottery.jackpotGradeId;
      const adjId = lottery.adjGradeId;
      const last1Grade = lottery.grades[lottery.grades.length - 1];
      const last2Grade = lottery.grades[lottery.grades.length - 2];
      const last3Grade = lottery.grades[lottery.grades.length - 3];

      // 1) 7等（下1桁）：10枚セットごとに1本確定（端数は超幾何）
      if (blocks10 > 0) {
        let hitLast1 = Math.min(blocks10, unitPool.remainingCounts[last1Grade.id]);
        if (remainder > 0 && unitPool.remainingCounts[last1Grade.id] > hitLast1) {
          hitLast1 += sampleHypergeometric(
            Math.max(1, remTickets - blocks10 * 10),
            unitPool.remainingCounts[last1Grade.id] - hitLast1,
            remainder
          );
        }
        counts[last1Grade.id] += hitLast1;
        unitPool.remainingCounts[last1Grade.id] -= hitLast1;
      } else if (remainder > 0) {
        const hitLast1 = sampleHypergeometric(
          remTickets,
          unitPool.remainingCounts[last1Grade.id],
          remainder
        );
        counts[last1Grade.id] += hitLast1;
        unitPool.remainingCounts[last1Grade.id] -= hitLast1;
      }

      // 2) 6等（下2桁）
      if (buyType === 'fukuren_100' && effDraw >= 100) {
        const sets100 = Math.floor(effDraw / 100);
        const restAfter100 = effDraw % 100;
        let hitLast2 = Math.min(sets100, unitPool.remainingCounts[last2Grade.id]);
        if (restAfter100 > 0 && unitPool.remainingCounts[last2Grade.id] > hitLast2) {
          hitLast2 += sampleHypergeometric(
            Math.max(1, remTickets - sets100 * 100),
            unitPool.remainingCounts[last2Grade.id] - hitLast2,
            restAfter100
          );
        }
        counts[last2Grade.id] += hitLast2;
        unitPool.remainingCounts[last2Grade.id] -= hitLast2;
      } else {
        // 連番・バラ・3連バラ・単発：下1桁一致の枚数がちょうど全体の1/10なので超幾何で厳密一致
        const hitLast2 = sampleHypergeometric(
          remTickets,
          unitPool.remainingCounts[last2Grade.id],
          effDraw
        );
        counts[last2Grade.id] += hitLast2;
        unitPool.remainingCounts[last2Grade.id] -= hitLast2;
      }

      // 3) 5等（下3桁 3通り）
      const hitLast3 = sampleHypergeometric(
        remTickets,
        unitPool.remainingCounts[last3Grade.id],
        effDraw
      );
      counts[last3Grade.id] += hitLast3;
      unitPool.remainingCounts[last3Grade.id] -= hitLast3;

      // 4) 1等＋前後賞の相関サンプリング
      const bp = unitPool.renbanBlockPool;
      if ((buyType === 'renban' || buyType === 'fukuren_100') && blocks10 > 0 && bp.remainingBlocks >= blocks10) {
        if (!bp.t1EndsEdge) {
          // 1等末尾 1..8（80%）：同一10枚ブロックに1等+前賞+後賞が全部入る
          const hitCombo = sampleHypergeometric(bp.remainingBlocks, bp.combo10bCount, blocks10);
          if (hitCombo > 0) {
            const actualT1 = Math.min(hitCombo, unitPool.remainingCounts[t1Id]);
            const actualAdj = Math.min(hitCombo * 2, unitPool.remainingCounts[adjId]);
            counts[t1Id] += actualT1;
            counts[adjId] += actualAdj;
            unitPool.remainingCounts[t1Id] -= actualT1;
            unitPool.remainingCounts[adjId] -= actualAdj;
            bp.combo10bCount -= actualT1;
            if (actualT1 > 0 && actualAdj >= 2) {
              isTenBillion = true;
            }
          }
        } else {
          // 1等末尾 0 or 9（20%）：8.5億ブロック + 1.5億単独ブロック
          const hitMain = sampleHypergeometric(bp.remainingBlocks, bp.edgeMainCount, blocks10);
          let hitSolo = 0;
          if (bp.remainingBlocks - hitMain > 0) {
            hitSolo = sampleHypergeometric(
              bp.remainingBlocks - hitMain,
              bp.edgeSoloAdjCount,
              blocks10 - hitMain
            );
          }
          // 通し買いで境界を跨ぐケース：blocks10>=2 かつ hitMain>0 で未取得の隣接1.5億ブロックがあれば、
          // 確率的に隣接ブロックとして既に hitSolo が含まれている（上のサンプリングで自然に表現済み）
          const actualT1 = Math.min(hitMain, unitPool.remainingCounts[t1Id]);
          const actualAdj = Math.min(hitMain + hitSolo, unitPool.remainingCounts[adjId]);
          counts[t1Id] += actualT1;
          counts[adjId] += actualAdj;
          unitPool.remainingCounts[t1Id] -= actualT1;
          unitPool.remainingCounts[adjId] -= actualAdj;
          bp.edgeMainCount -= actualT1;
          bp.edgeSoloAdjCount = Math.max(0, bp.edgeSoloAdjCount - hitSolo);
          if (actualT1 > 0 && actualAdj >= 2) {
            isTenBillion = true;
          }
        }
        bp.remainingBlocks -= blocks10;

        // 端数分があれば独立に超幾何
        if (remainder > 0) {
          const remPoolAfterBlocks = Math.max(1, remTickets - blocks10 * 10);
          const extraT1 = sampleHypergeometric(remPoolAfterBlocks, unitPool.remainingCounts[t1Id], remainder);
          counts[t1Id] += extraT1;
          unitPool.remainingCounts[t1Id] -= extraT1;
          const extraAdj = sampleHypergeometric(remPoolAfterBlocks, unitPool.remainingCounts[adjId], remainder);
          counts[adjId] += extraAdj;
          unitPool.remainingCounts[adjId] -= extraAdj;
        }
      } else if (buyType === 'sanren_bara' && effDraw >= 30 && bp.remainingBlocks >= blocks10) {
        // 3連バラ：1等が3枚セットの真ん中(1/3)なら前後賞2本同時、端(2/3)なら1本同時
        const hitT1 = sampleHypergeometric(remTickets, unitPool.remainingCounts[t1Id], effDraw);
        counts[t1Id] += hitT1;
        unitPool.remainingCounts[t1Id] -= hitT1;

        let correlatedAdj = 0;
        for (let k = 0; k < hitT1; k++) {
          const r = Math.random();
          if (r < 1 / 3) correlatedAdj += 2;
          else correlatedAdj += 1;
        }
        correlatedAdj = Math.min(correlatedAdj, unitPool.remainingCounts[adjId]);
        // 残りの前後賞は独立に引く
        const remAdjPool = Math.max(0, unitPool.remainingCounts[adjId] - correlatedAdj);
        const otherAdj = sampleHypergeometric(
          Math.max(1, remTickets - hitT1 * 3),
          remAdjPool,
          Math.max(0, effDraw - hitT1 * 3)
        );
        const totalAdj = Math.min(unitPool.remainingCounts[adjId], correlatedAdj + otherAdj);
        counts[adjId] += totalAdj;
        unitPool.remainingCounts[adjId] -= totalAdj;
        if (hitT1 > 0 && correlatedAdj >= 2) isTenBillion = true;
        bp.remainingBlocks = Math.max(0, bp.remainingBlocks - blocks10);
      } else {
        // バラ・単発・残り不足時：1等と前後賞を独立超幾何
        const hitT1 = sampleHypergeometric(remTickets, unitPool.remainingCounts[t1Id], effDraw);
        counts[t1Id] += hitT1;
        unitPool.remainingCounts[t1Id] -= hitT1;

        const hitAdj = sampleHypergeometric(remTickets, unitPool.remainingCounts[adjId], effDraw);
        counts[adjId] += hitAdj;
        unitPool.remainingCounts[adjId] -= hitAdj;
        bp.remainingBlocks = Math.max(0, bp.remainingBlocks - blocks10);
      }

      // 5) その他の上位等級（組違い・2等・3等・4等 / ミニは2等）
      lottery.grades.forEach(function (g) {
        if (
          g.id === t1Id ||
          g.id === adjId ||
          g.id === last1Grade.id ||
          g.id === last2Grade.id ||
          g.id === last3Grade.id
        ) {
          return;
        }
        const remK = unitPool.remainingCounts[g.id];
        if (remK > 0) {
          const hit = sampleHypergeometric(remTickets, remK, effDraw);
          counts[g.id] += hit;
          unitPool.remainingCounts[g.id] -= hit;
        }
      });

      unitPool.remainingTickets -= effDraw;

      // 6) 当選した高額等級に実在番号を割り当てる（UI表示＆記念くじ券用）
      const bg = winning.byGrade;
      if (lottery.id === 'nenmatsu_1134') {
        for (let i = 0; i < counts.t1; i++) {
          pushHighWinTicket('t1', bg.t1.group, bg.t1.number);
        }
        for (let i = 0; i < Math.min(counts.t1_adj, 4); i++) {
          pushHighWinTicket('t1_adj', bg.t1_adj.group, bg.t1_adj.numbers[i % 2]);
        }
        for (let i = 0; i < Math.min(counts.t1_diff, 5); i++) {
          let dg = randInt(1, lottery.groups);
          if (dg === bg.t1.group) dg = (dg % lottery.groups) + 1;
          pushHighWinTicket('t1_diff', dg, bg.t1.number);
          if (!nearMissDesc) {
            nearMissDesc = `${formatGroup(dg)}組 ${formatNumber6(bg.t1.number)}（1等組違い賞！）`;
          }
        }
        for (let i = 0; i < counts.t2; i++) {
          pushHighWinTicket('t2', bg.t2.group, bg.t2.number);
        }
        for (let i = 0; i < Math.min(counts.t3, 4); i++) {
          const item = bg.t3[i % bg.t3.length];
          pushHighWinTicket('t3', item.group, item.number);
        }
        for (let i = 0; i < Math.min(counts.t4, 5); i++) {
          const g4 = randInt(0, 19) * 10 + bg.t4.groupLast1 || 10 + bg.t4.groupLast1;
          const validG = g4 === 0 ? 10 : g4 > lottery.groups ? bg.t4.groupLast1 || 10 : g4;
          const n4 = bg.t4.numbers[i % bg.t4.numbers.length];
          pushHighWinTicket('t4', validG, n4);
        }
      } else {
        for (let i = 0; i < Math.min(counts.m1, 5); i++) {
          const baseG = randInt(0, 9) * 10 + bg.m1.groupLast1;
          const validG = baseG === 0 ? 10 : baseG;
          pushHighWinTicket('m1', validG, bg.m1.number);
        }
        for (let i = 0; i < Math.min(counts.m1_adj, 5); i++) {
          const baseG = randInt(0, 9) * 10 + bg.m1_adj.groupLast1;
          const validG = baseG === 0 ? 10 : baseG;
          pushHighWinTicket('m1_adj', validG, bg.m1_adj.numbers[i % 2]);
        }
        for (let i = 0; i < Math.min(counts.m2, 5); i++) {
          pushHighWinTicket('m2', randInt(1, lottery.groups), bg.m2.number);
        }
      }
    }

    return {
      counts: counts,
      highWinTickets: highWinTickets,
      nearMissDesc: nearMissDesc,
      isTenBillion: isTenBillion
    };
  }

  /**
   * 初期セーブデータ生成
   */
  function createInitialState() {
    const DATA = getDATA();
    const lottery = DATA.LOTTERIES.nenmatsu_1134;
    const winning = drawWinningNumbers(lottery);
    const unitPool = createUnitPool(lottery, winning);

    const byShop = {};
    DATA.SHOPS.forEach(function (s) {
      byShop[s.id] = { tickets: 0, spent: 0, won: 0 };
    });

    const byJinx = {};
    DATA.JINXES.forEach(function (j) {
      byJinx[j.id] = { tickets: 0, spent: 0, won: 0 };
    });

    const lastCounts = {};
    const totalCounts = {};
    lottery.grades.forEach(function (g) {
      lastCounts[g.id] = 0;
      totalCounts[g.id] = 0;
    });

    return {
      version: 1,
      lotteryId: lottery.id,
      currentRound: lottery.baseRound,
      currentYear: lottery.baseYear,
      currentMonth: lottery.baseMonth,
      currentDay: lottery.baseDay,
      initialBudget: 3000000,
      money: 3000000,
      totalSpent: 0,
      totalWon: 0,
      totalTickets: 0,
      totalDraws: 0,
      owarematenYearTicketAcc: 0,
      settings: {
        buyType: 'renban',
        batchCount: 500,
        continuousMode: false,
        autoSpeedId: 'x1',
        reinvest: true,
        stopConditionId: 'high_3',
        owarematen: false,
        dateProgressMode: 'yearly',
        yearlyTickets: 100,
        shopId: 'ginza_dream',
        jinxId: 'taian',
        soundEnabled: true,
        volume: 0.7
      },
      winning: winning,
      unitPool: unitPool,
      lastBatch: {
        tickets: 0,
        spent: 0,
        won: 0,
        counts: lastCounts,
        highWinTickets: [],
        fxTier: 'none',
        isTenBillion: false,
        nearMissDesc: '',
        eraEventText: ''
      },
      stats: {
        countsByGrade: totalCounts,
        maxSingleWin: 0,
        maxDrawWon: 0,
        yearsElapsed: 0,
        byShop: byShop,
        byJinx: byJinx,
        convergenceHistory: [],
        highWinTickets: [],
        hallOfFame: {
          fastestOwarematenYears: null,
          longestOwarematenYears: null,
          maxDebtOwarematen: 0,
          totalJackpotsWon: 0,
          tenBillionCount: 0
        }
      },
      achievements: {}
    };
  }

  /**
   * 状態の妥当性修復・保存・読み込み
   */
  function saveState(state) {
    try {
      const compact = JSON.stringify(state);
      global.localStorage.setItem(STORAGE_KEY, compact);
    } catch (e) {
      // ストレージ容量超過等のエラーは無視してゲーム継続
    }
  }

  function loadState() {
    const DATA = getDATA();
    const fresh = createInitialState();
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fresh;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fresh;

      const lottery = DATA.LOTTERIES[parsed.lotteryId] || DATA.LOTTERIES.nenmatsu_1134;
      fresh.lotteryId = lottery.id;
      fresh.currentRound = Number.isFinite(parsed.currentRound) ? parsed.currentRound : lottery.baseRound;
      fresh.currentYear = Number.isFinite(parsed.currentYear) ? parsed.currentYear : lottery.baseYear;
      fresh.currentMonth = lottery.baseMonth;
      fresh.currentDay = lottery.baseDay;
      fresh.initialBudget = Number.isFinite(parsed.initialBudget) ? parsed.initialBudget : fresh.initialBudget;
      fresh.money = Number.isFinite(parsed.money) ? parsed.money : fresh.money;
      fresh.totalSpent = Number.isFinite(parsed.totalSpent) ? parsed.totalSpent : 0;
      fresh.totalWon = Number.isFinite(parsed.totalWon) ? parsed.totalWon : 0;
      fresh.totalTickets = Number.isFinite(parsed.totalTickets) ? parsed.totalTickets : 0;
      fresh.totalDraws = Number.isFinite(parsed.totalDraws) ? parsed.totalDraws : 0;

      if (parsed.settings && typeof parsed.settings === 'object') {
        Object.keys(fresh.settings).forEach(function (k) {
          if (parsed.settings[k] !== undefined) {
            fresh.settings[k] = parsed.settings[k];
          }
        });
      }
      if (!DATA.AUTO_SPEEDS.some(function (s) { return s.id === fresh.settings.autoSpeedId; })) {
        fresh.settings.autoSpeedId = 'x1';
      }
      fresh.owarematenYearTicketAcc = Number(parsed.owarematenYearTicketAcc) || 0;

      if (parsed.winning && parsed.winning.lotteryId === lottery.id && parsed.winning.byGrade) {
        fresh.winning = parsed.winning;
      } else {
        fresh.winning = drawWinningNumbers(lottery);
      }

      if (parsed.unitPool && parsed.unitPool.remainingCounts) {
        fresh.unitPool = parsed.unitPool;
      } else {
        fresh.unitPool = createUnitPool(lottery, fresh.winning);
      }

      if (parsed.lastBatch && parsed.lastBatch.counts) {
        fresh.lastBatch = Object.assign(fresh.lastBatch, parsed.lastBatch);
      }

      if (parsed.stats) {
        if (parsed.stats.countsByGrade) {
          Object.assign(fresh.stats.countsByGrade, parsed.stats.countsByGrade);
        }
        fresh.stats.maxSingleWin = Number(parsed.stats.maxSingleWin) || 0;
        fresh.stats.maxDrawWon = Number(parsed.stats.maxDrawWon) || 0;
        fresh.stats.yearsElapsed = Number(parsed.stats.yearsElapsed) || 0;
        if (parsed.stats.byShop) {
          Object.keys(fresh.stats.byShop).forEach(function (sid) {
            if (parsed.stats.byShop[sid]) Object.assign(fresh.stats.byShop[sid], parsed.stats.byShop[sid]);
          });
        }
        if (parsed.stats.byJinx) {
          Object.keys(fresh.stats.byJinx).forEach(function (jid) {
            if (parsed.stats.byJinx[jid]) Object.assign(fresh.stats.byJinx[jid], parsed.stats.byJinx[jid]);
          });
        }
        if (Array.isArray(parsed.stats.convergenceHistory)) {
          fresh.stats.convergenceHistory = parsed.stats.convergenceHistory.slice(-160);
        }
        if (Array.isArray(parsed.stats.highWinTickets)) {
          fresh.stats.highWinTickets = parsed.stats.highWinTickets.slice(0, 60);
        }
        if (parsed.stats.hallOfFame) {
          Object.assign(fresh.stats.hallOfFame, parsed.stats.hallOfFame);
        }
      }

      if (parsed.achievements && typeof parsed.achievements === 'object') {
        fresh.achievements = parsed.achievements;
      }

      return fresh;
    } catch (e) {
      return fresh;
    }
  }

  /**
   * 実績判定
   */
  function evaluateAchievements(state, lottery, batchResult) {
    const unlocked = [];
    const ach = state.achievements;
    function unlock(id) {
      if (!ach[id]) {
        ach[id] = { unlockedAt: Date.now(), round: state.currentRound, year: state.currentYear };
        unlocked.push(id);
      }
    }

    if (state.totalTickets > 0) unlock('first_buy');

    const counts = state.stats.countsByGrade;
    if (lottery.id === 'nenmatsu_1134') {
      if ((counts.t5 || 0) > 0) unlock('ten_thousand_win');
      if ((counts.t1_diff || 0) > 0) unlock('diff_group_tragedy');
      if ((counts.t4 || 0) > 0) unlock('grade4_win');
      if ((counts.t3 || 0) > 0) unlock('grade3_win');
      if ((counts.t2 || 0) > 0 || (counts.t1 || 0) > 0 || (counts.t1_adj || 0) > 0) unlock('okuribito');
      if ((counts.t1 || 0) > 0) unlock('jackpot_700m');
    } else {
      if ((counts.m3 || 0) > 0) unlock('ten_thousand_win');
      if ((counts.m2 || 0) > 0) unlock('grade4_win');
      if ((counts.m1 || 0) > 0 && state.stats.maxSingleWin >= 100000000) unlock('okuribito');
    }

    if (batchResult.isTenBillion || state.stats.hallOfFame.tenBillionCount > 0) {
      unlock('legend_1billion');
    }

    if (state.totalTickets >= 100 && state.totalSpent > 0 && state.totalWon > state.totalSpent) {
      unlock('miracle_profit');
    }

    if (state.settings.buyType === 'fukuren_100' && batchResult.tickets >= 100) {
      unlock('fukuren_master');
    }
    if (state.settings.buyType === 'sanren_bara' && batchResult.tickets >= 30) {
      unlock('sanren_master');
    }
    if (state.totalTickets >= 100000) {
      unlock('law_of_large_numbers');
    }
    if (batchResult.tickets >= 10000000) {
      unlock('unit_buyer');
    }
    if (state.stats.yearsElapsed >= 100) {
      unlock('century_wait');
    }
    if (state.settings.owarematen && state.totalWon - state.totalSpent <= -100000000) {
      unlock('debt_king');
    }

    const t1Id = lottery.jackpotGradeId;
    if (
      state.settings.owarematen &&
      (batchResult.counts[t1Id] || 0) > 0 &&
      state.totalWon - state.totalSpent < 0
    ) {
      unlock('debt_clear_t1');
    }

    return unlocked;
  }

  /**
   * 収束グラフ用履歴点の追加
   */
  function recordConvergencePoint(state) {
    if (state.totalSpent <= 0) return;
    const rtp = (state.totalWon / state.totalSpent) * 100;
    const hist = state.stats.convergenceHistory;
    const last = hist[hist.length - 1];

    // 先頭数回は毎回、それ以降は枚数の増加率が一定以上なら記録
    const shouldAdd =
      !last ||
      hist.length < 20 ||
      state.totalTickets - last.tickets >= Math.max(10, Math.floor(last.tickets * 0.12));

    if (shouldAdd) {
      hist.push({
        tickets: state.totalTickets,
        rtp: Number(rtp.toFixed(3)),
        net: state.totalWon - state.totalSpent
      });
      if (hist.length > 160) {
        // 均等間引き
        const reduced = [hist[0]];
        const step = (hist.length - 2) / 140;
        for (let i = 1; i < 140; i++) {
          reduced.push(hist[Math.round(i * step)]);
        }
        reduced.push(hist[hist.length - 1]);
        state.stats.convergenceHistory = reduced;
      }
    }
  }

  /**
   * 現在のラン（下パネルのシミュレーション結果）をゼロ初期化
   */
  function resetCurrentRun(state) {
    const DATA = getDATA();
    const lottery = DATA.LOTTERIES[state.lotteryId];
    clearTicketQueue();
    state.lastBatch = {
      tickets: 0,
      spent: 0,
      won: 0,
      counts: createEmptyCounts(lottery),
      highWinTickets: [],
      fxTier: 'none',
      isTenBillion: false,
      nearMissDesc: '',
      eraEventText: ''
    };
  }

  /**
   * 1回の購入・抽選を実行するメインAPI
   */
  function executePurchase(state, requestedCount, options) {
    const DATA = getDATA();
    const opts = options || {};
    const lottery = DATA.LOTTERIES[state.lotteryId];
    const buyType = state.settings.buyType;
    const isOwarematen = Boolean(state.settings.owarematen);

    let count = Math.max(1, Math.floor(Number(requestedCount) || 1));

    // 所持金チェック（通常モード時）
    if (!isOwarematen) {
      const maxAffordable = Math.floor(state.money / lottery.price);
      if (maxAffordable <= 0) {
        return {
          ok: false,
          reason: 'INSUFFICIENT_FUNDS',
          message: '軍資金が300円未満のため購入できません。'
        };
      }
      if (count > maxAffordable) {
        // 連番/バラなどの単位に合わせるか買える最大にする
        count = maxAffordable;
      }
    }

    const totalCost = count * lottery.price;
    state.money -= totalCost;
    state.totalSpent += totalCost;
    state.totalTickets += count;
    state.totalDraws += 1;

    const aggCounts = createEmptyCounts(lottery);
    const aggHighWins = [];
    let nearMissDesc = '';
    let isTenBillion = false;
    let remainingToBuy = count;
    let unitSwitches = 0;

    while (remainingToBuy > 0) {
      if (state.unitPool.remainingTickets <= 0) {
        // ユニット終了 → 次ユニット＆新抽選番号へ
        unitSwitches++;
        if (state.settings.dateProgressMode !== 'fixed') {
          state.currentRound += 1;
          state.currentYear += 1;
          state.stats.yearsElapsed += 1;
        }
        state.winning = drawWinningNumbers(lottery);
        state.unitPool = createUnitPool(lottery, state.winning);
      }

      const chunk = Math.min(remainingToBuy, state.unitPool.remainingTickets);
      const res = drawWithinUnit(chunk, buyType, state, lottery, state.winning, state.unitPool);

      lottery.grades.forEach(function (g) {
        aggCounts[g.id] += res.counts[g.id] || 0;
      });
      for (let i = 0; i < res.highWinTickets.length; i++) {
        aggHighWins.push(res.highWinTickets[i]);
      }
      if (res.nearMissDesc && !nearMissDesc) nearMissDesc = res.nearMissDesc;
      if (res.isTenBillion) isTenBillion = true;

      remainingToBuy -= chunk;
    }

    // 終われまテンモード時のタイムマシン年次進行（dateProgressMode === 'yearly' のとき年間購入換算で進行）
    let eraEventText = '';
    if (
      isOwarematen &&
      state.settings.dateProgressMode !== 'fixed' &&
      unitSwitches === 0 &&
      !opts.skipYearAdvance
    ) {
      const yTickets = Math.max(1, Number(state.settings.yearlyTickets) || 100);
      state.owarematenYearTicketAcc = (state.owarematenYearTicketAcc || 0) + count;
      if (state.owarematenYearTicketAcc >= yTickets) {
        const yearsAdded = Math.floor(state.owarematenYearTicketAcc / yTickets);
        state.owarematenYearTicketAcc = state.owarematenYearTicketAcc % yTickets;
        state.currentYear += yearsAdded;
        state.currentRound += yearsAdded;
        state.stats.yearsElapsed += yearsAdded;
        state.winning = drawWinningNumbers(lottery);
        state.unitPool = createUnitPool(lottery, state.winning);
      }
    }

    if (isOwarematen && state.settings.dateProgressMode !== 'fixed') {
      for (let i = DATA.ERA_EVENTS.length - 1; i >= 0; i--) {
        if (state.currentYear >= DATA.ERA_EVENTS[i].minYear) {
          eraEventText = DATA.ERA_EVENTS[i].text;
          break;
        }
      }
    }

    // 当選金計算
    let batchWon = 0;
    let maxSingleInBatch = 0;
    let bestFxTier = 'none';
    const fxPriority = { none: 0, small: 1, mid: 2, jackpot: 3 };

    lottery.grades.forEach(function (g) {
      const c = aggCounts[g.id] || 0;
      if (c > 0) {
        state.stats.countsByGrade[g.id] = (state.stats.countsByGrade[g.id] || 0) + c;
        batchWon += c * g.prize;
        if (g.prize > maxSingleInBatch) maxSingleInBatch = g.prize;
        if (fxPriority[g.fxTier] > fxPriority[bestFxTier]) {
          bestFxTier = g.fxTier;
        }
      }
    });

    // 再投資（または終われまテン中は常に収支に反映）
    if (state.settings.reinvest || isOwarematen) {
      state.money += batchWon;
    }
    state.totalWon += batchWon;

    if (maxSingleInBatch > state.stats.maxSingleWin) {
      state.stats.maxSingleWin = maxSingleInBatch;
    }
    if (batchWon > state.stats.maxDrawWon) {
      state.stats.maxDrawWon = batchWon;
    }

    // 売り場別・ジンクス別記録
    const shopStat = state.stats.byShop[state.settings.shopId];
    if (shopStat) {
      shopStat.tickets += count;
      shopStat.spent += totalCost;
      shopStat.won += batchWon;
    }
    const jinxStat = state.stats.byJinx[state.settings.jinxId];
    if (jinxStat) {
      jinxStat.tickets += count;
      jinxStat.spent += totalCost;
      jinxStat.won += batchWon;
    }

    // 殿堂入り更新
    const netTotal = state.totalWon - state.totalSpent;
    if (netTotal < 0 && Math.abs(netTotal) > state.stats.hallOfFame.maxDebtOwarematen) {
      state.stats.hallOfFame.maxDebtOwarematen = Math.abs(netTotal);
    }

    const t1Id = lottery.jackpotGradeId;
    const hitT1Count = aggCounts[t1Id] || 0;
    if (hitT1Count > 0) {
      state.stats.hallOfFame.totalJackpotsWon += hitT1Count;
      if (isTenBillion) state.stats.hallOfFame.tenBillionCount += 1;
      if (isOwarematen) {
        const elapsed = Math.max(1, state.stats.yearsElapsed);
        if (
          state.stats.hallOfFame.fastestOwarematenYears === null ||
          elapsed < state.stats.hallOfFame.fastestOwarematenYears
        ) {
          state.stats.hallOfFame.fastestOwarematenYears = elapsed;
        }
        if (
          state.stats.hallOfFame.longestOwarematenYears === null ||
          elapsed > state.stats.hallOfFame.longestOwarematenYears
        ) {
          state.stats.hallOfFame.longestOwarematenYears = elapsed;
        }
      }
    }

    // 高額当選チケット履歴に追加（高賞金順・最新優先で最大60件）
    if (aggHighWins.length > 0) {
      const combined = aggHighWins.concat(state.stats.highWinTickets);
      combined.sort(function (a, b) {
        if (b.prize !== a.prize) return b.prize - a.prize;
        return b.year - a.year;
      });
      state.stats.highWinTickets = combined.slice(0, 60);
    }

    recordConvergencePoint(state);

    const stepBatch = {
      tickets: count,
      spent: totalCost,
      won: batchWon,
      counts: aggCounts,
      highWinTickets: aggHighWins,
      fxTier: bestFxTier,
      isTenBillion: isTenBillion,
      nearMissDesc: nearMissDesc,
      eraEventText: eraEventText
    };

    if (opts.accumulateToBatch && state.lastBatch && state.lastBatch.counts) {
      const acc = state.lastBatch;
      acc.tickets += count;
      acc.spent += totalCost;
      acc.won += batchWon;
      lottery.grades.forEach(function (g) {
        acc.counts[g.id] = (acc.counts[g.id] || 0) + (aggCounts[g.id] || 0);
      });
      if (aggHighWins.length > 0) {
        acc.highWinTickets = aggHighWins.concat(acc.highWinTickets || []).slice(0, 80);
      }
      if (fxPriority[bestFxTier] > fxPriority[acc.fxTier || 'none']) {
        acc.fxTier = bestFxTier;
      }
      if (isTenBillion) acc.isTenBillion = true;
      if (nearMissDesc) acc.nearMissDesc = nearMissDesc;
      if (eraEventText) acc.eraEventText = eraEventText;
    } else {
      state.lastBatch = stepBatch;
    }

    const newAchievements = evaluateAchievements(state, lottery, state.lastBatch);

    // オート停止判定
    let shouldStopAuto = false;
    const stopCond = DATA.STOP_CONDITIONS.find((c) => c.id === state.settings.stopConditionId);
    const minLevel = stopCond ? stopCond.minRankLevel : 3;

    if (minLevel > 0) {
      if (minLevel >= 5 && bestFxTier !== 'none') shouldStopAuto = true;
      else if (minLevel >= 4 && (bestFxTier === 'mid' || bestFxTier === 'jackpot')) shouldStopAuto = true;
      else if (minLevel >= 3 && bestFxTier === 'jackpot') shouldStopAuto = true;
      else if (minLevel === 1 && hitT1Count > 0) shouldStopAuto = true;
    }

    if (!isOwarematen && state.money < lottery.price) {
      shouldStopAuto = true;
    }

    return {
      ok: true,
      batch: state.lastBatch,
      stepBatch: stepBatch,
      hitJackpotT1: hitT1Count > 0,
      shouldStopAuto: shouldStopAuto,
      newAchievements: newAchievements
    };
  }

  /**
   * Tier 3: 「1等が出るまで一瞬でワープ」（幾何分布 O(1) サンプリング）
   */
  function warpToJackpot(state) {
    const DATA = getDATA();
    const lottery = DATA.LOTTERIES[state.lotteryId];
    const t1Grade = lottery.grades[0];
    const pSingle = t1Grade.countPerUnit / lottery.unitSize;
    const yearlyTickets = Math.max(1, Math.min(lottery.unitSize, Number(state.settings.yearlyTickets) || 100));

    // 1年に1回 yearlyTickets 枚買ったとき、1等が出る確率
    const pYear = 1 - Math.pow(1 - pSingle, yearlyTickets);

    // 幾何分布から何年目に1等が出るかサンプリング（安全上限 200,000,000 年）
    const u = Math.max(1e-12, Math.random());
    const yearsToHit = Math.max(1, Math.min(200000000, Math.ceil(Math.log(u) / Math.log(1 - pYear))));
    const skippedYears = yearsToHit - 1;
    const skippedTickets = skippedYears * yearlyTickets;

    const skippedCounts = createEmptyCounts(lottery);
    const skippedHighWins = [];
    let skippedCost = 0;
    let skippedWon = 0;
    const startYear = state.currentYear;
    const startRound = state.currentRound;

    if (skippedTickets > 0) {
      skippedCost = skippedTickets * lottery.price;
      state.money -= skippedCost;
      state.totalSpent += skippedCost;
      state.totalTickets += skippedTickets;
      state.totalDraws += skippedYears;
      state.currentYear += skippedYears;
      state.currentRound += skippedYears;
      state.stats.yearsElapsed += skippedYears;

      const buyType = state.settings.buyType;

      lottery.grades.forEach(function (g) {
        if (g.id === lottery.jackpotGradeId) return; // 途中年は1等不発が条件
        let hits = 0;
        if (g.ruleType === 'last1' && (buyType === 'renban' || buyType === 'bara' || buyType === 'sanren_bara' || buyType === 'fukuren_100')) {
          const blocks10 = Math.floor(yearlyTickets / 10) * skippedYears;
          const rem = (yearlyTickets % 10) * skippedYears;
          hits = blocks10 + sampleBinomial(rem, 0.1);
        } else if (g.ruleType === 'last2' && buyType === 'fukuren_100' && yearlyTickets >= 100) {
          const sets100 = Math.floor(yearlyTickets / 100) * skippedYears;
          const rem = (yearlyTickets % 100) * skippedYears;
          hits = sets100 + sampleBinomial(rem, 0.01);
        } else {
          hits = sampleBinomial(skippedTickets, g.countPerUnit / lottery.unitSize);
        }

        if (hits > 0) {
          skippedCounts[g.id] = hits;
          state.stats.countsByGrade[g.id] = (state.stats.countsByGrade[g.id] || 0) + hits;
          skippedWon += hits * g.prize;
          if (g.prize > state.stats.maxSingleWin) state.stats.maxSingleWin = g.prize;

          // 途中年で当選した高額等級（10万円以上）の代表記念番号を生成して履歴に残す
          if (g.prize >= 100000) {
            const sampleCap = Math.min(hits, g.prize >= 10000000 ? 6 : 3);
            for (let k = 0; k < sampleCap; k++) {
              const offsetY = randInt(1, Math.max(1, skippedYears));
              skippedHighWins.push({
                gradeId: g.id,
                rankLabel: g.rankLabel,
                prize: g.prize,
                prizeLabel: g.prizeLabel,
                group: randInt(1, lottery.groups),
                number: randInt(lottery.numMin, lottery.numMax),
                round: startRound + offsetY,
                year: startYear + offsetY,
                lotteryId: lottery.id,
                lotteryName: lottery.name,
                shopId: state.settings.shopId
              });
            }
          }
        }
      });

      state.money += skippedWon;
      state.totalWon += skippedWon;

      const shopStat = state.stats.byShop[state.settings.shopId];
      if (shopStat) {
        shopStat.tickets += skippedTickets;
        shopStat.spent += skippedCost;
        shopStat.won += skippedWon;
      }
      const jinxStat = state.stats.byJinx[state.settings.jinxId];
      if (jinxStat) {
        jinxStat.tickets += skippedTickets;
        jinxStat.spent += skippedCost;
        jinxStat.won += skippedWon;
      }

      if (skippedHighWins.length > 0) {
        const merged = skippedHighWins.concat(state.stats.highWinTickets);
        merged.sort(function (a, b) {
          if (b.prize !== a.prize) return b.prize - a.prize;
          return b.year - a.year;
        });
        state.stats.highWinTickets = merged.slice(0, 60);
      }
    }

    // 最後に1等当選の1年分を実行
    state.currentYear += 1;
    state.currentRound += 1;
    state.stats.yearsElapsed += 1;
    state.winning = drawWinningNumbers(lottery);
    state.unitPool = createUnitPool(lottery, state.winning);

    // 残年分を通常購入しつつ、途中年（skippedYears）の全等級当選本数も今回のワープ結果（lastBatch）へ合算する
    const finalRes = executePurchase(state, yearlyTickets, { skipYearAdvance: true });
    if (skippedTickets > 0) {
      finalRes.batch.tickets += skippedTickets;
      finalRes.batch.spent += skippedCost;
      finalRes.batch.won += skippedWon;
      lottery.grades.forEach(function (g) {
        finalRes.batch.counts[g.id] = (finalRes.batch.counts[g.id] || 0) + (skippedCounts[g.id] || 0);
      });
      if (skippedHighWins.length > 0) {
        finalRes.batch.highWinTickets = finalRes.batch.highWinTickets
          .concat(skippedHighWins)
          .sort(function (a, b) {
            if (b.prize !== a.prize) return b.prize - a.prize;
            return b.year - a.year;
          })
          .slice(0, 80);
      }
    }
    if (!finalRes.hitJackpotT1) {
      // 強制的に1等1本をこの年の購入から的中させる（条件付き確率の確定処理）
      const t1Id = lottery.jackpotGradeId;
      const adjId = lottery.adjGradeId;
      finalRes.batch.counts[t1Id] += 1;
      state.stats.countsByGrade[t1Id] = (state.stats.countsByGrade[t1Id] || 0) + 1;
      state.unitPool.remainingCounts[t1Id] = Math.max(0, state.unitPool.remainingCounts[t1Id] - 1);

      let extraPrize = t1Grade.prize;
      const bg = state.winning.byGrade;
      const t1Info = bg[t1Id];
      const t1Group =
        lottery.id === 'nenmatsu_1134'
          ? t1Info.group
          : randInt(0, 9) * 10 + t1Info.groupLast1 || 10;

      finalRes.batch.highWinTickets.unshift({
        gradeId: t1Id,
        rankLabel: t1Grade.rankLabel,
        prize: t1Grade.prize,
        prizeLabel: t1Grade.prizeLabel,
        group: t1Group,
        number: t1Info.number,
        round: state.currentRound,
        year: state.currentYear,
        lotteryId: lottery.id,
        lotteryName: lottery.name,
        shopId: state.settings.shopId
      });

      // 連番かつ末尾1..8なら前後賞も同時当選（80%）
      const last1 = t1Info.number % 10;
      const buyType = state.settings.buyType;
      if ((buyType === 'renban' || buyType === 'fukuren_100') && yearlyTickets >= 10) {
        const adjGrade = lottery.grades[1];
        if (last1 >= 1 && last1 <= 8) {
          finalRes.batch.counts[adjId] += 2;
          state.stats.countsByGrade[adjId] = (state.stats.countsByGrade[adjId] || 0) + 2;
          extraPrize += adjGrade.prize * 2;
          finalRes.batch.isTenBillion = lottery.id === 'nenmatsu_1134';
        } else {
          finalRes.batch.counts[adjId] += 1;
          state.stats.countsByGrade[adjId] = (state.stats.countsByGrade[adjId] || 0) + 1;
          extraPrize += adjGrade.prize;
        }
      }

      finalRes.batch.won += extraPrize;
      finalRes.batch.fxTier = 'jackpot';
      state.money += extraPrize;
      state.totalWon += extraPrize;
      if (t1Grade.prize > state.stats.maxSingleWin) state.stats.maxSingleWin = t1Grade.prize;
      if (finalRes.batch.won > state.stats.maxDrawWon) state.stats.maxDrawWon = finalRes.batch.won;

      state.stats.hallOfFame.totalJackpotsWon += 1;
      if (finalRes.batch.isTenBillion) state.stats.hallOfFame.tenBillionCount += 1;
      const elapsed = state.stats.yearsElapsed;
      if (
        state.stats.hallOfFame.fastestOwarematenYears === null ||
        elapsed < state.stats.hallOfFame.fastestOwarematenYears
      ) {
        state.stats.hallOfFame.fastestOwarematenYears = elapsed;
      }
      if (
        state.stats.hallOfFame.longestOwarematenYears === null ||
        elapsed > state.stats.hallOfFame.longestOwarematenYears
      ) {
        state.stats.hallOfFame.longestOwarematenYears = elapsed;
      }

      state.stats.highWinTickets = finalRes.batch.highWinTickets
        .concat(state.stats.highWinTickets)
        .slice(0, 60);
      finalRes.hitJackpotT1 = true;
    }

    const netTotal = state.totalWon - state.totalSpent;
    if (netTotal < 0 && Math.abs(netTotal) > state.stats.hallOfFame.maxDebtOwarematen) {
      state.stats.hallOfFame.maxDebtOwarematen = Math.abs(netTotal);
    }

    recordConvergencePoint(state);
    const newlyUnlocked = evaluateAchievements(state, lottery, finalRes.batch);
    finalRes.newAchievements = Array.from(new Set(finalRes.newAchievements.concat(newlyUnlocked)));
    finalRes.yearsToHit = yearsToHit;
    finalRes.shouldStopAuto = true;
    return finalRes;
  }

  /**
   * くじ種別切替
   */
  function switchLottery(state, lotteryId) {
    const DATA = getDATA();
    const lottery = DATA.LOTTERIES[lotteryId];
    if (!lottery) return false;
    state.lotteryId = lottery.id;
    state.currentRound = lottery.baseRound + state.stats.yearsElapsed;
    state.currentYear = lottery.baseYear + state.stats.yearsElapsed;
    state.currentMonth = lottery.baseMonth;
    state.currentDay = lottery.baseDay;
    state.winning = drawWinningNumbers(lottery);
    state.unitPool = createUnitPool(lottery, state.winning);
    state.lastBatch = {
      tickets: 0,
      spent: 0,
      won: 0,
      counts: createEmptyCounts(lottery),
      highWinTickets: [],
      fxTier: 'none',
      isTenBillion: false,
      nearMissDesc: '',
      eraEventText: ''
    };
    return true;
  }

  /**
   * 軍資金リセット（実績・殿堂入り保持オプション付き）
   */
  function resetBudget(state, newBudget, keepRecords) {
    const DATA = getDATA();
    const lottery = DATA.LOTTERIES[state.lotteryId];
    const safeBudget = Math.max(300, Math.floor(Number(newBudget) || 3000000));

    state.initialBudget = safeBudget;
    state.money = safeBudget;
    state.totalSpent = 0;
    state.totalWon = 0;
    state.totalTickets = 0;
    state.totalDraws = 0;
    state.currentRound = lottery.baseRound;
    state.currentYear = lottery.baseYear;
    state.stats.yearsElapsed = 0;
    state.stats.convergenceHistory = [];
    state.winning = drawWinningNumbers(lottery);
    state.unitPool = createUnitPool(lottery, state.winning);
    state.lastBatch = {
      tickets: 0,
      spent: 0,
      won: 0,
      counts: createEmptyCounts(lottery),
      highWinTickets: [],
      fxTier: 'none',
      isTenBillion: false,
      nearMissDesc: '',
      eraEventText: ''
    };

    if (!keepRecords) {
      const fresh = createInitialState();
      state.stats = fresh.stats;
      state.achievements = {};
    }
  }

  /**
   * 金額に応じたユーモア換算コメントを返す
   */
  function getMoneyComparisonText(netAmount) {
    const DATA = getDATA();
    const comp = DATA.MONEY_COMPARISONS;
    if (netAmount === 0) return comp.even;

    const absVal = Math.abs(netAmount);
    const list = netAmount < 0 ? comp.loss : comp.profit;
    let template = list[list.length - 1].text;
    for (let i = 0; i < list.length; i++) {
      if (absVal <= list[i].maxAbs) {
        template = list[i].text;
        break;
      }
    }

    const umaibo = Math.max(1, Math.round(absVal / 15)).toLocaleString('ja-JP');
    const yakiniku = Math.max(1, Math.round(absVal / 3500)).toLocaleString('ja-JP');
    return template.replace('{umaibo}', umaibo).replace('{yakiniku}', yakiniku);
  }

  LotterySim.Engine = {
    createInitialState: createInitialState,
    loadState: loadState,
    saveState: saveState,
    drawWinningNumbers: drawWinningNumbers,
    createUnitPool: createUnitPool,
    executePurchase: executePurchase,
    resetCurrentRun: resetCurrentRun,
    warpToJackpot: warpToJackpot,
    switchLottery: switchLottery,
    resetBudget: resetBudget,
    getMoneyComparisonText: getMoneyComparisonText,
    formatGroup: formatGroup,
    formatNumber6: formatNumber6
  };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * 宝くじシミュレーター ～夢の10億円～
 * マスターデータ定義（完全データ駆動・不変定数）
 */
(function (global) {
  'use strict';

  const LotterySim = (global.LotterySim = global.LotterySim || {});

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    Object.freeze(obj);
    Object.keys(obj).forEach(function (key) {
      if (typeof obj[key] === 'object' && obj[key] !== null && !Object.isFrozen(obj[key])) {
        deepFreeze(obj[key]);
      }
    });
    return obj;
  }

  const LOTTERIES = {
    nenmatsu_1134: {
      id: 'nenmatsu_1134',
      name: '年末ジャンボ宝くじ',
      shortName: '年末ジャンボ',
      stageBanner: '年末ジャンボ大抽選会！',
      baseRound: 1134,
      baseYear: 2026,
      baseMonth: 12,
      baseDay: 31,
      price: 300,
      unitSize: 20000000,
      groups: 200,
      numMin: 100000,
      numMax: 199999,
      numSpan: 100000,
      theoreticalRTP: 2999900000 / 6000000000,
      realisticRTP: 0.30,
      expectedValuePerTicket: 149.995,
      realisticValuePerTicket: 90.0,
      jackpotGradeId: 't1',
      adjGradeId: 't1_adj',
      diffGradeId: 't1_diff',
      description: '1等7億円・前後賞各1.5億円で夢の10億円！本物第1134回仕様（200組×10万通り）。',
      grades: [
        {
          id: 't1',
          rankLabel: '1等',
          prize: 700000000,
          prizeLabel: '7億円',
          countPerUnit: 1,
          ruleType: 'group_exact',
          category: 'upper',
          fxTier: 'jackpot',
          probLabel: '1 / 20,000,000',
          conditionDesc: '組・6桁番号完全一致'
        },
        {
          id: 't1_adj',
          rankLabel: '1等前後賞',
          shortLabel: '前後賞',
          prize: 150000000,
          prizeLabel: '1億5,000万円',
          shortPrizeLabel: '1.5億円',
          countPerUnit: 2,
          ruleType: 't1_adjacent',
          category: 'upper',
          fxTier: 'jackpot',
          probLabel: '1 / 10,000,000',
          conditionDesc: '1等と同組で番号が±1'
        },
        {
          id: 't1_diff',
          rankLabel: '1等組違い賞',
          shortLabel: '組違い賞',
          prize: 100000,
          prizeLabel: '10万円',
          shortPrizeLabel: '10万円',
          countPerUnit: 199,
          ruleType: 't1_diff_group',
          category: 'upper',
          fxTier: 'mid',
          probLabel: '約 1 / 100,503',
          conditionDesc: '1等と組違いで6桁番号一致'
        },
        {
          id: 't2',
          rankLabel: '2等',
          prize: 100000000,
          prizeLabel: '1億円',
          shortPrizeLabel: '1億円',
          countPerUnit: 1,
          ruleType: 'group_exact',
          category: 'upper',
          fxTier: 'jackpot',
          probLabel: '1 / 20,000,000',
          conditionDesc: '組・6桁番号完全一致'
        },
        {
          id: 't3',
          rankLabel: '3等',
          prize: 10000000,
          prizeLabel: '1,000万円',
          shortPrizeLabel: '1,000万円',
          countPerUnit: 2,
          ruleType: 'group_exact',
          category: 'upper',
          fxTier: 'jackpot',
          probLabel: '1 / 10,000,000',
          conditionDesc: '組・6桁番号完全一致'
        },
        {
          id: 't4',
          rankLabel: '4等',
          prize: 1000000,
          prizeLabel: '100万円',
          shortPrizeLabel: '100万円',
          countPerUnit: 60,
          ruleType: 'group_last1_and_6digit',
          groupMod: 10,
          groupLastDigitCount: 1,
          numberCount: 3,
          category: 'upper',
          fxTier: 'mid',
          probLabel: '約 1 / 333,333',
          conditionDesc: '組下1桁(1通り)×特定6桁(3通り)'
        },
        {
          id: 't5',
          rankLabel: '5等',
          prize: 10000,
          prizeLabel: '1万円',
          shortPrizeLabel: '1万円',
          countPerUnit: 60000,
          ruleType: 'last3',
          patternCount: 3,
          category: 'lower',
          fxTier: 'small',
          probLabel: '約 1 / 333',
          conditionDesc: '下3桁一致（3通り）'
        },
        {
          id: 't6',
          rankLabel: '6等',
          prize: 3000,
          prizeLabel: '3,000円',
          shortPrizeLabel: '3,000円',
          countPerUnit: 200000,
          ruleType: 'last2',
          patternCount: 1,
          category: 'lower',
          fxTier: 'none',
          probLabel: '1 / 100',
          conditionDesc: '下2桁一致（1通り）'
        },
        {
          id: 't7',
          rankLabel: '7等',
          prize: 300,
          prizeLabel: '300円',
          shortPrizeLabel: '300円',
          countPerUnit: 2000000,
          ruleType: 'last1',
          patternCount: 1,
          category: 'lower',
          fxTier: 'none',
          probLabel: '1 / 10',
          conditionDesc: '下1桁一致（1通り）'
        }
      ]
    },

    nenmatsu_mini_1135: {
      id: 'nenmatsu_mini_1135',
      name: '年末ジャンボミニ',
      shortName: 'ジャンボミニ',
      stageBanner: '年末ジャンボミニ抽選会！',
      baseRound: 1135,
      baseYear: 2026,
      baseMonth: 12,
      baseDay: 31,
      price: 300,
      unitSize: 10000000,
      groups: 100,
      numMin: 100000,
      numMax: 199999,
      numSpan: 100000,
      theoreticalRTP: 1500000000 / 3000000000,
      realisticRTP: 0.30,
      expectedValuePerTicket: 150.0,
      realisticValuePerTicket: 90.0,
      jackpotGradeId: 'm1',
      adjGradeId: 'm1_adj',
      diffGradeId: null,
      description: '1等3,000万円が10本/ユニット！当たりやすさと前後賞計5,000万円が魅力（100組×10万通り）。',
      grades: [
        {
          id: 'm1',
          rankLabel: '1等',
          prize: 30000000,
          prizeLabel: '3,000万円',
          shortPrizeLabel: '3,000万円',
          countPerUnit: 10,
          ruleType: 'group_last1_and_6digit',
          groupMod: 10,
          groupLastDigitCount: 1,
          numberCount: 1,
          category: 'upper',
          fxTier: 'jackpot',
          probLabel: '1 / 1,000,000',
          conditionDesc: '組下1桁(1通り)×6桁番号完全一致'
        },
        {
          id: 'm1_adj',
          rankLabel: '1等前後賞',
          shortLabel: '前後賞',
          prize: 10000000,
          prizeLabel: '1,000万円',
          shortPrizeLabel: '1,000万円',
          countPerUnit: 20,
          ruleType: 't1_adjacent',
          category: 'upper',
          fxTier: 'jackpot',
          probLabel: '1 / 500,000',
          conditionDesc: '1等と同組で番号が±1'
        },
        {
          id: 'm2',
          rankLabel: '2等',
          prize: 1000000,
          prizeLabel: '100万円',
          shortPrizeLabel: '100万円',
          countPerUnit: 100,
          ruleType: 'all_group_6digit',
          numberCount: 1,
          category: 'upper',
          fxTier: 'mid',
          probLabel: '1 / 100,000',
          conditionDesc: '各組共通 6桁番号一致'
        },
        {
          id: 'm3',
          rankLabel: '3等',
          prize: 10000,
          prizeLabel: '1万円',
          shortPrizeLabel: '1万円',
          countPerUnit: 30000,
          ruleType: 'last3',
          patternCount: 3,
          category: 'lower',
          fxTier: 'small',
          probLabel: '約 1 / 333',
          conditionDesc: '下3桁一致（3通り）'
        },
        {
          id: 'm4',
          rankLabel: '4等',
          prize: 3000,
          prizeLabel: '3,000円',
          shortPrizeLabel: '3,000円',
          countPerUnit: 100000,
          ruleType: 'last2',
          patternCount: 1,
          category: 'lower',
          fxTier: 'none',
          probLabel: '1 / 100',
          conditionDesc: '下2桁一致（1通り）'
        },
        {
          id: 'm5',
          rankLabel: '5等',
          prize: 300,
          prizeLabel: '300円',
          shortPrizeLabel: '300円',
          countPerUnit: 1000000,
          ruleType: 'last1',
          patternCount: 1,
          category: 'lower',
          fxTier: 'none',
          probLabel: '1 / 10',
          conditionDesc: '下1桁一致（1通り）'
        }
      ]
    }
  };

  const BUY_TYPES = [
    {
      id: 'renban',
      name: '連番',
      unitSize: 10,
      shortDesc: '同組連続10枚。1等＋前後賞＝10億円同時当選の王道！',
      detailDesc: '同じ組の連続番号10枚（下1桁0〜9）を購入。20枚以上は連続通し番号となり、ブロック境界の前後賞もカバー可能。7等300円は10枚に1本必ず当たります。'
    },
    {
      id: 'bara',
      name: 'バラ',
      unitSize: 10,
      shortDesc: '組も番号もランダム10枚（下1桁0〜9網羅）。組違いや分散狙い！',
      detailDesc: '10枚ごとに組と上位5桁をバラバラに抽出（下1桁0〜9は各1枚）。10億円同時当選はほぼ狙えませんが、7等は10枚に1本確定で開票時のドキドキが長持ちします。'
    },
    {
      id: 'sanren_bara',
      name: '3連バラ',
      unitSize: 30,
      shortDesc: '3枚連続×10組（30枚単位）。バラの楽しさと前後賞ロマンを両立！',
      detailDesc: '3枚連番のセットを10組異なる組で組み合わせた30枚セット（下1桁0〜9を各3枚網羅）。1等が真ん中に来れば前後賞も同時獲得できる通好みの買い方です。'
    },
    {
      id: 'fukuren_100',
      name: '福連100',
      unitSize: 100,
      shortDesc: '100枚で下2桁00〜99完全網羅！6等3,000円が必ず1本以上確定。',
      detailDesc: '10枚連番を異なる10の位で10セット（100枚）購入し、下2桁00〜99を全網羅。6等3,000円が確定1本・7等300円が確定10本で計6,000円以上が必ず戻ります。'
    },
    {
      id: 'single',
      name: '単発バラ',
      unitSize: 1,
      shortDesc: '1枚単位の運試し。残金300円からでも夢を買える！',
      detailDesc: '1枚ずつ完全にランダムな組・番号を購入。軍資金が3,000円未満になった際の最後の一発にも使えます。'
    }
  ];

  const SHOPS = [
    {
      id: 'ginza_dream',
      name: '銀座ドリームチャンス広場',
      badge: '1番窓口の名店',
      flavor: '毎年テレビ取材が来る伝説の大行列売り場。過去の高額当選ポスターが所狭しと貼られている。',
      stamp: '銀座一丁目'
    },
    {
      id: 'ekimae_box',
      name: '駅前レトロ宝くじ小屋',
      badge: '下町の人情',
      flavor: '長年同じお姉さんが笑顔で「当たりますように！」と手渡してくれる、地元の安心感あふれる窓口。',
      stamp: '駅前南口'
    },
    {
      id: 'onsen_dagashi',
      name: '招福温泉街の駄菓子屋',
      badge: '隠れた穴場',
      flavor: '看板猫がのんびり日向ぼっこする古びた売り場。なぜか常連客の間で「密かに出る」と噂されている。',
      stamp: '招福温泉'
    },
    {
      id: 'shrine_gate',
      name: '金運神社・参道特設ブース',
      badge: 'ご利益満点',
      flavor: '鳥居のすぐそばに年末だけ現れる黄金のブース。鐘の音を聞きながら購入できる。',
      stamp: '金運参道'
    },
    {
      id: 'net_direct',
      name: 'ドリームネット公式購入',
      badge: '24時間即購入',
      flavor: '自宅のこたつからワンクリック購入。大行列に並ばずマイペースに大量購入を検証できる。',
      stamp: 'ネット支店'
    }
  ];

  const JINXES = [
    {
      id: 'taian',
      name: '大安吉日・一粒万倍日',
      desc: '最強の吉日に購入！気合とロマンが最高潮に高まる（内部確率は本物と同一です）。'
    },
    {
      id: 'neko_pet',
      name: '招き猫を3回なでる',
      desc: '左の招き猫の頭をそっとなでてから発券ボタンを押す定番の願掛け。'
    },
    {
      id: 'west_yellow',
      name: '西側の黄色いハンカチ包み',
      desc: '買ったくじを黄色いハンカチに包んで西の方角に一晩寝かせる伝統儀式。'
    },
    {
      id: 'dream_fuji',
      name: '初夢・一富士二鷹三茄子',
      desc: '縁起の良い夢を見た直後の直感を信じて番号を託す！'
    },
    {
      id: 'none_pure',
      name: 'ジンクスなし（純粋確率派）',
      desc: 'オカルトを一切排し、2,000万分の1の冷徹な確率と真っ向勝負する。'
    }
  ];

  const BUDGET_PRESETS = [
    { amount: 3000, label: '3,000円（10枚）' },
    { amount: 30000, label: '3万円（100枚）' },
    { amount: 300000, label: '30万円（1,000枚）' },
    { amount: 3000000, label: '300万円（1万枚）' },
    { amount: 30000000, label: '3,000万円（10万枚）' },
    { amount: 100000000, label: '1億円（約33万枚）' },
    { amount: 6000000000, label: '60億円（1ユニット全買い）' }
  ];

  const BATCH_COUNT_PRESETS = [
    { count: 1, label: '1枚' },
    { count: 10, label: '10枚' },
    { count: 30, label: '30枚' },
    { count: 100, label: '100枚' },
    { count: 1000, label: '1,000枚' },
    { count: 10000, label: '1万枚' },
    { count: 100000, label: '10万枚' },
    { count: 1000000, label: '100万枚' },
    { count: 20000000, label: '2,000万枚' }
  ];

  const AUTO_SPEEDS = [
    { id: 'x1', label: '×1 基本（5枚/秒）', shortLabel: '×1', ticketsPerSec: 5, quickBar: true },
    { id: 'x2', label: '×2（10枚/秒）', shortLabel: '×2', ticketsPerSec: 10, quickBar: false },
    { id: 'x5', label: '×5（25枚/秒）', shortLabel: '×5', ticketsPerSec: 25, quickBar: true },
    { id: 'x10', label: '×10（50枚/秒）', shortLabel: '×10', ticketsPerSec: 50, quickBar: true },
    { id: 'x20', label: '×20（100枚/秒）', shortLabel: '×20', ticketsPerSec: 100, quickBar: false },
    { id: 'x50', label: '×50（250枚/秒）', shortLabel: '×50', ticketsPerSec: 250, quickBar: true },
    { id: 'x100', label: '×100（500枚/秒）', shortLabel: '×100', ticketsPerSec: 500, quickBar: true },
    { id: 'x1000', label: '×1,000（5,000枚/秒）', shortLabel: '×1000', ticketsPerSec: 5000, quickBar: true },
    { id: 'x10000', label: '×1万（5万枚/秒）', shortLabel: '×1万', ticketsPerSec: 50000, quickBar: true },
    { id: 'x100000', label: '×10万（50万枚/秒）', shortLabel: '×10万', ticketsPerSec: 500000, quickBar: false }
  ];

  const STOP_CONDITIONS = [
    { id: 'any_5', label: '5等（1万円）以上で停止', minRankLevel: 5 },
    { id: 'mid_4', label: '組違い・4等（10万円）以上で停止', minRankLevel: 4 },
    { id: 'high_3', label: '3等（1,000万円）以上で停止', minRankLevel: 3 },
    { id: 't1_only', label: '1等（7億 / 3,000万）が出るまで止まらない', minRankLevel: 1 },
    { id: 'never', label: '自動で停止しない（資金切れまで）', minRankLevel: 0 }
  ];

  const ACHIEVEMENTS = [
    { id: 'first_buy', icon: '🎫', title: '夢への第一歩', desc: 'はじめて宝くじを購入した', rarity: 'コモン' },
    { id: 'ten_thousand_win', icon: '💴', title: 'はじめての万札', desc: '5等（ミニは3等）1万円に当選した', rarity: 'コモン' },
    { id: 'diff_group_tragedy', icon: '😭', title: '惜しすぎる悲劇', desc: '1等組違い賞（10万円）に当選した', rarity: 'レア' },
    { id: 'grade4_win', icon: '✨', title: '帯封ゲット！', desc: '4等（ミニは2等）100万円に当選した', rarity: 'レア' },
    { id: 'miracle_profit', icon: '📈', title: '奇跡の黒字', desc: '累計100枚以上購入して回収率100%超を達成', rarity: 'レア' },
    { id: 'grade3_win', icon: '🎉', title: '大抽選会の主役', desc: '3等 1,000万円に当選した', rarity: 'Sレア' },
    { id: 'okuribito', icon: '👑', title: '億り人の仲間入り', desc: '2等 1億円以上（単発または合計）に当選した', rarity: 'SSレア' },
    { id: 'jackpot_700m', icon: '🏆', title: '2,000万分の1の奇跡', desc: '年末ジャンボ 1等 7億円に当選した', rarity: '伝説' },
    { id: 'legend_1billion', icon: '💎', title: '伝説の10億円', desc: '連番買いで1等＋前後賞の10億円同時当選を達成', rarity: '神話' },
    { id: 'fukuren_master', icon: '🧧', title: '福連100の知恵', desc: '福連100で6等・7等の確定配当を体験した', rarity: 'コモン' },
    { id: 'sanren_master', icon: '🎰', title: '通の3連バラ', desc: '3連バラで抽選を行った', rarity: 'コモン' },
    { id: 'law_of_large_numbers', icon: '📊', title: '大数の法則の目撃者', desc: '累計100,000枚以上購入し収束を体感した', rarity: 'レア' },
    { id: 'unit_buyer', icon: '🏦', title: '石油王の遊び', desc: '1度に1,000万枚以上を大人買いした', rarity: 'Sレア' },
    { id: 'century_wait', icon: '⏳', title: '百年目の大当たり', desc: 'タイムマシンで100年以上買い続けた', rarity: 'レア' },
    { id: 'debt_king', icon: '💸', title: '借金まみれの夢追い人', desc: '終われまテンで累計赤字が1億円を突破した', rarity: 'レア' },
    { id: 'debt_clear_t1', icon: '😅', title: '笑えない1等当選', desc: '終われまテンで1等に当選したが累計純収支が赤字だった', rarity: 'Sレア' }
  ];

  const ERA_EVENTS = [
    { minYear: 2026, text: '令和の年末。宝くじ売り場に行列ができています。' },
    { minYear: 2035, text: 'AIロボ販売員が「夢をお渡しします」と笑顔で発券中！' },
    { minYear: 2050, text: '自動運転タクシーで銀座の行列へ駆けつける時代になりました。' },
    { minYear: 2080, text: '軌道エレベーターの展望台に「宇宙売り場」がオープン！' },
    { minYear: 2150, text: '月面チャンスセンター開業！低重力で矢車ルーレットが回り続けます。' },
    { minYear: 2500, text: '火星テラフォーミング完了記念ジャンボが好評発売中です。' },
    { minYear: 3000, text: '西暦3000年突破！招き猫はホログラムになっても手招きしています。' },
    { minYear: 10000, text: '小氷河期到来！防寒スーツのお姉さんが震えながらくじを手渡します。' },
    { minYear: 50000, text: '人類は恒星間移民時代へ。それでも年末の楽しみは連番10枚です。' },
    { minYear: 200000, text: '新人類が発掘した古代の16bitマシンで年末ジャンボを回し続けています！' },
    { minYear: 1000000, text: '100万年経過！もはや宝くじを買うこと自体が宇宙の法則になりました。' }
  ];

  const MONEY_COMPARISONS = {
    loss: [
      { maxAbs: 3000, text: 'ちょっと豪華なランチ1回分が夢に変わりました。' },
      { maxAbs: 15000, text: 'うまい棒に換算すると約{umaibo}本分の夢を見ました。' },
      { maxAbs: 100000, text: '焼肉食べ放題に{yakiniku}回行ける金額が消えました。' },
      { maxAbs: 1500000, text: '最新ゲーム機や国内旅行どころか、ちょっとした中古車が買えました。' },
      { maxAbs: 5000000, text: '新車の軽自動車〜ファミリーカー約1台分が溶けました！' },
      { maxAbs: 50000000, text: '都内の中古マンション1戸分を宝くじに捧げました。' },
      { maxAbs: 200000000, text: '都心の高級タワーマンションが1戸買える大赤字です！' },
      { maxAbs: 2000000000, text: '小さな遊園地や豪華クルーザーが買える金額です…これぞ確率の壁！' },
      { maxAbs: 20000000000, text: '人工衛星打ち上げプロジェクトレベルの投資額に突入しました！' },
      { maxAbs: Infinity, text: '地方自治体の年間予算クラスが年末ジャンボに吸い込まれました！' }
    ],
    profit: [
      { maxAbs: 10000, text: 'お小遣いプラス！今夜はちょっといいお寿司が食べられます。' },
      { maxAbs: 100000, text: '焼肉食べ放題に{yakiniku}回行ってもお釣りが来る大勝利！' },
      { maxAbs: 1000000, text: '夢の豪華海外旅行＋最新家電フルセットが余裕で買えます！' },
      { maxAbs: 20000000, text: '高級外車をキャッシュで一括購入できるレベルの勝ち組です！' },
      { maxAbs: 200000000, text: '完全なる億り人！都心のマンションも一括購入できる大黒字です！' },
      { maxAbs: Infinity, text: '歴史的大勝！一生遊んで暮らせる伝説の大富豪が誕生しました！' }
    ],
    even: 'まさにプラスマイナスゼロ！お金は減らずにたっぷりワクワクだけ味わえました。'
  };

  const ANNOUNCER_LINES = {
    idle: [
      'いらっしゃいませ！夢の10億円、本日も絶賛発売中です！',
      '招き猫も応援しています！さあ、Aボタンで運命の抽選へ！',
      '連番で10億円狙いか、バラでドキドキするか…お好みでどうぞ！'
    ],
    spinning: [
      '矢車ルーレット回転中！幸運の番号はどれだ！？',
      'ドキドキ…！夢の番号が次々と照合されていきます！',
      'お姉さんも祈っています！大当たり来い来いっ！'
    ],
    lose: [
      '今回は残念…でも7等300円や次のチャンスが待っています！',
      'うぅ…確率の壁は厚いですね。めげずに次へ行きましょう！',
      '惜しくも高額ならず！お姉さんが応援の笑顔を送っています。'
    ],
    small: [
      'おっ！5等（1万円）当選です！ちょっと嬉しい臨時収入ですね！',
      'おめでとうございます！万札ゲットでテンションが上がってきました！'
    ],
    mid: [
      'おおおっ！！高額当選です！招き猫がキラリと光りました！',
      'やりましたね！{rank} {prize}のご当選、誠におめでとうございます！'
    ],
    nearmiss: [
      'うわぁぁ！お、惜しい〜っ！！あとほんの少しで超特大ホームランでした！',
      '組違い・超ニアミス発生！夢の10億円はすぐそこまで来ています！'
    ],
    jackpot: [
      'おめでとうございます！！{rank} {prize}が当選しました！！',
      '奇跡が起きました！！人生が変わる{rank} {prize}の大当選です！！'
    ],
    tenBillion: [
      '伝説達成！！1等＋前後賞の『夢の10億円』同時当選です！！歴史に名を刻みました！！'
    ],
    broke: [
      '軍資金が底をつきました…！「B: 売り場に戻る」から軍資金を補充できます。'
    ]
  };

  LotterySim.DATA = deepFreeze({
    LOTTERIES: LOTTERIES,
    BUY_TYPES: BUY_TYPES,
    SHOPS: SHOPS,
    JINXES: JINXES,
    BUDGET_PRESETS: BUDGET_PRESETS,
    BATCH_COUNT_PRESETS: BATCH_COUNT_PRESETS,
    AUTO_SPEEDS: AUTO_SPEEDS,
    STOP_CONDITIONS: STOP_CONDITIONS,
    ACHIEVEMENTS: ACHIEVEMENTS,
    ERA_EVENTS: ERA_EVENTS,
    MONEY_COMPARISONS: MONEY_COMPARISONS,
    ANNOUNCER_LINES: ANNOUNCER_LINES
  });
})(typeof window !== 'undefined' ? window : globalThis);

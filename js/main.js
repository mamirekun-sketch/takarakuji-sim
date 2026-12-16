/**
 * 宝くじシミュレーター ～夢の10億円～
 * メインUIコントローラー・リアルタイムカウントアップ抽選・連続買い・イベント統合
 */
(function (global) {
  'use strict';

  const LotterySim = (global.LotterySim = global.LotterySim || {});

  function formatYen(val) {
    const sign = val < 0 ? '-' : '';
    return `${sign}¥${Math.abs(Math.round(val)).toLocaleString('ja-JP')}`;
  }

  function formatSignedYen(val) {
    if (val > 0) return `+¥${Math.round(val).toLocaleString('ja-JP')}`;
    if (val < 0) return `-¥${Math.abs(Math.round(val)).toLocaleString('ja-JP')}`;
    return '¥0';
  }

  function formatInt(val) {
    return Math.round(val).toLocaleString('ja-JP');
  }

  function formatWinningPattern(grade, bg) {
    const pad2 = LotterySim.Engine.formatGroup;
    const pad6 = LotterySim.Engine.formatNumber6;
    const item = bg[grade.id];
    if (!item) return '-';

    switch (grade.ruleType) {
      case 'group_exact':
        if (Array.isArray(item)) {
          return item.map((x) => `${pad2(x.group)}組 ${pad6(x.number)}`).join(' / ');
        }
        return `${pad2(item.group)}組 ${pad6(item.number)}`;
      case 't1_adjacent':
        if (item.group !== undefined) {
          return `${pad2(item.group)}組 ${pad6(item.numbers[0])} / ${pad6(item.numbers[1])}`;
        }
        return `組下1桁 ${item.groupLast1} : ${pad6(item.numbers[0])} / ${pad6(item.numbers[1])}`;
      case 't1_diff_group':
        return `${pad2(item.excludeGroup)}組以外 ${pad6(item.number)}`;
      case 'group_last1_and_6digit':
        return `組下1桁 ${item.groupLast1} : ${item.numbers ? item.numbers.map(pad6).join(' / ') : pad6(item.number)}`;
      case 'all_group_6digit':
        return `各組共通 ${pad6(item.number)}`;
      case 'last3':
        return `下3桁 ${item.patterns.map((p) => String(p).padStart(3, '0')).join(' / ')}`;
      case 'last2':
        return `下2桁 ${String(item.patterns[0]).padStart(2, '0')}`;
      case 'last1':
        return `下1桁 ${item.patterns[0]}`;
      default:
        return '-';
    }
  }

  class AppController {
    constructor() {
      this.DATA = LotterySim.DATA;
      this.Engine = LotterySim.Engine;
      this.Audio = LotterySim.Audio;
      this.StageMod = LotterySim.Stage;

      this.state = this.Engine.loadState();
      this.activeModalId = null;
      this.activeHistoryTab = 'stats';
      this.toastTimer = null;

      // リアルタイム抽選ラン管理
      this.run = {
        active: false,
        paused: false,
        mode: this.state.settings.continuousMode ? 'continuous' : 'fixed',
        targetTickets: 0,
        boughtTickets: 0,
        accumulator: 0,
        lastSaveTs: 0,
        lastUiRenderTs: 0,
        hitFlashUntil: {} // gradeId -> timestamp(ms)
      };

      this.el = {};
      this.stage = null;
      this.lastFrameTime = performance.now();
    }

    init() {
      this._cacheElements();
      this._initSpeedGearButtons();
      this.stage = new this.StageMod.StageRenderer(this.el.stageCanvas);
      this.Audio.setEnabled(this.state.settings.soundEnabled);
      this.Audio.setVolume(this.state.settings.volume);

      this._bindEvents();
      this._renderAll();
      this._startAnimationLoop();
    }

    _cacheElements() {
      const ids = [
        'statusRoundName', 'statusDate', 'btnDateRulePill', 'statusMoney', 'statusNet',
        'btnSoundToggle', 'soundIcon', 'soundLabel',
        'stageCanvas', 'badgeBuyType', 'badgeShop', 'badgeMode', 'btnWarpJackpot',
        'stageMessageBox', 'stageMessageText',
        'winningBoard', 'boardTheoreticalRtp', 'boardRealisticRtp', 'resultGrid',
        'btnModeFixed', 'btnModeContinuous', 'btnFundLimit', 'btnFundUnlimited', 'speedGearGroup', 'runProgressWrap', 'runProgressText', 'btnSkipRun',
        'btnCmdA', 'btnCmdALabel', 'btnCmdStop', 'btnCmdB', 'btnCmdX', 'btnCmdY',
        'modalBackdrop', 'modalShop', 'modalSettings', 'modalHistory', 'modalBatchNumbers', 'modalJackpotResult',
        'lotterySelectGroup', 'shopSelectList', 'jinxSelectList', 'chkOwarematen',
        'budgetPresetList', 'inputCustomBudget', 'btnApplyBudgetKeep', 'btnResetAll',
        'buyTypeList', 'batchCountPresets', 'inputCustomBatchCount', 'btnApplyBatchCount',
        'chkAutoMode', 'chkReinvest', 'selectAutoSpeed', 'selectStopCond', 'inputYearlyTickets', 'rangeVolume',
        'historyKpiGrid', 'historyComparisonBox', 'convergenceChartCanvas', 'historyGradeSummary',
        'achSummaryText', 'achievementsGrid', 'shopStatsList', 'jinxStatsList',
        'ticketArchiveList', 'ticketCanvas', 'ticketCaption',
        'batchNumbersList', 'jackpotModalTitle', 'jackpotBannerText', 'jackpotTicketCanvas',
        'jackpotSummaryStats', 'jackpotHumorComment',
        'achievementToast', 'toastIcon', 'toastTitle'
      ];
      ids.forEach((id) => {
        this.el[id] = document.getElementById(id);
      });
    }

    _getSpeedObj() {
      return (
        this.DATA.AUTO_SPEEDS.find((s) => s.id === this.state.settings.autoSpeedId) ||
        this.DATA.AUTO_SPEEDS[0]
      );
    }

    _bindEvents() {
      const unlockAudioOnce = () => {
        this.Audio.unlock();
      };
      document.addEventListener('pointerdown', unlockAudioOnce, { once: true });
      document.addEventListener('keydown', unlockAudioOnce, { once: true });

      // サウンドトグル
      this.el.btnSoundToggle.addEventListener('click', () => {
        this.Audio.unlock();
        this.state.settings.soundEnabled = !this.state.settings.soundEnabled;
        this.Audio.setEnabled(this.state.settings.soundEnabled);
        this.Engine.saveState(this.state);
        this._renderSoundStatus();
        if (this.state.settings.soundEnabled) this.Audio.playSe('confirm');
      });

      // 日付進行ルール切替（毎年ペースで+1年 / 日付固定）
      this.el.btnDateRulePill.addEventListener('click', () => {
        this.Audio.unlock();
        const cur = this.state.settings.dateProgressMode || 'yearly';
        this.state.settings.dateProgressMode = cur === 'fixed' ? 'yearly' : 'fixed';
        this.Audio.playSe('cursor');
        this.Engine.saveState(this.state);
        this._renderStatusBar();
        if (this.state.settings.dateProgressMode === 'fixed') {
          this.setMessage('📅 日付固定モードにしました。何度購入しても西暦が進まず同じ回次で検証できます。');
        } else {
          const yt = Math.max(1, Number(this.state.settings.yearlyTickets) || 100);
          this.setMessage(
            `📅 タイムマシン進行にしました（借金OK時：${formatInt(yt)}枚購入ごとに+1年・次回次へ進みます）。`
          );
        }
      });

      // ライブ購入モード切替（指定枚数 / 連続買い）
      this.el.btnModeFixed.addEventListener('click', () => {
        this.Audio.unlock();
        if (this.state.settings.continuousMode) {
          this.stopRun(false);
          this.state.settings.continuousMode = false;
          this.Audio.playSe('cursor');
          this.Engine.saveState(this.state);
          this._renderLiveControls();
          this._renderCommandBar();
          this._renderHudBadges();
        }
      });

      this.el.btnModeContinuous.addEventListener('click', () => {
        this.Audio.unlock();
        if (!this.state.settings.continuousMode) {
          this.stopRun(false);
          this.state.settings.continuousMode = true;
          this.Audio.playSe('cursor');
          this.Engine.saveState(this.state);
          this._renderLiveControls();
          this._renderCommandBar();
          this._renderHudBadges();
        }
      });

      // 資金ルール切替（所持金まで / 借金OK・無限）※抽選中でも切替可能
      this.el.btnFundLimit.addEventListener('click', () => {
        this.Audio.unlock();
        if (this.state.settings.owarematen) {
          this.state.settings.owarematen = false;
          this.Audio.playSe('cursor');
          this.Engine.saveState(this.state);
          this.setMessage('💰「所持金まで」モードに切替ました。所持金が300円未満になると終了します。');
          this._renderLiveControls();
          this._renderHudBadges();
          this._renderStatusBar();
        }
      });

      this.el.btnFundUnlimited.addEventListener('click', () => {
        this.Audio.unlock();
        if (!this.state.settings.owarematen) {
          this.state.settings.owarematen = true;
          this.Audio.playSe('confirm');
          this.Engine.saveState(this.state);
          this.setMessage('🔥「借金OK(無限)」モードに切替ました！借金しても無限に回し続けられます！', 'glow');
          this._renderLiveControls();
          this._renderHudBadges();
          this._renderStatusBar();
        }
      });

      // 指定枚数ランの残り一括完了
      this.el.btnSkipRun.addEventListener('click', () => this.skipCurrentRun());

      // コマンドバーボタン
      this.el.btnCmdA.addEventListener('click', () => this.handleCmdA());
      this.el.btnCmdStop.addEventListener('click', () => this.stopRun(true));
      this.el.btnCmdB.addEventListener('click', () => this.openModal('modalShop'));
      this.el.btnCmdX.addEventListener('click', () => this.openModal('modalSettings'));
      this.el.btnCmdY.addEventListener('click', () => this.openModal('modalHistory'));

      // 一発ワープボタン
      this.el.btnWarpJackpot.addEventListener('click', () => this.handleWarpJackpot());

      // モーダル閉じるボタン＆バックドロップ
      document.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.Audio.playSe('cancel');
          this.closeModal();
        });
      });
      this.el.modalBackdrop.addEventListener('click', (e) => {
        if (e.target === this.el.modalBackdrop) {
          this.Audio.playSe('cancel');
          this.closeModal();
        }
      });

      // Bモーダルイベント
      this.el.chkOwarematen.addEventListener('change', (e) => {
        this.state.settings.owarematen = e.target.checked;
        if (this.state.settings.owarematen) {
          // 終われまテン時はそのまま連続買いで1等まで見続けやすくする
          this.state.settings.continuousMode = true;
          this.setMessage(
            '🔥 終われまテンモードON！Aボタンで1等が出るまで連続買い（または⚡ワープ）できます！',
            'glow'
          );
        } else {
          this.setMessage('通常モードに戻りました。所持金の範囲内で計画的に楽しみましょう。');
        }
        this.Audio.playSe('confirm');
        this.Engine.saveState(this.state);
        this._renderAll();
      });

      this.el.btnApplyBudgetKeep.addEventListener('click', () => {
        const val = Number(this.el.inputCustomBudget.value) || 3000000;
        this.stopRun(false);
        this.Engine.resetBudget(this.state, val, true);
        this.Audio.playSe('confirm');
        this.Engine.saveState(this.state);
        this._renderAll();
        this.setMessage(`軍資金を ${formatYen(this.state.initialBudget)} に設定してリセットしました（実績は保持）！`);
      });

      this.el.btnResetAll.addEventListener('click', () => {
        if (!global.confirm('実績・殿堂入り・売り場戦績も含めてすべてのデータを初期化しますか？')) {
          return;
        }
        this.stopRun(false);
        this.Engine.resetBudget(this.state, 3000000, false);
        this.Audio.playSe('cancel');
        this.Engine.saveState(this.state);
        this._renderAll();
        this._renderShopModal();
        this.setMessage('全データを初期化しました。さあ、新たな夢の10億円へ出発しましょう！');
      });

      // Xモーダルイベント
      this.el.btnApplyBatchCount.addEventListener('click', () => {
        const c = Math.max(1, Math.min(100000000, Math.floor(Number(this.el.inputCustomBatchCount.value) || 10)));
        this.state.settings.batchCount = c;
        this.Audio.playSe('confirm');
        this.Engine.saveState(this.state);
        this._renderSettingsModal();
        this._renderHudBadges();
        this._renderCommandBar();
      });

      this.el.chkAutoMode.addEventListener('change', (e) => {
        this.stopRun(false);
        this.state.settings.continuousMode = e.target.checked;
        this.Audio.playSe('confirm');
        this.Engine.saveState(this.state);
        this._renderLiveControls();
        this._renderCommandBar();
        this._renderHudBadges();
      });

      this.el.chkReinvest.addEventListener('change', (e) => {
        this.state.settings.reinvest = e.target.checked;
        this.Audio.playSe('confirm');
        this.Engine.saveState(this.state);
      });

      this.el.selectAutoSpeed.addEventListener('change', (e) => {
        this.state.settings.autoSpeedId = e.target.value;
        this.Audio.playSe('cursor');
        this.Engine.saveState(this.state);
        this._renderLiveControls();
      });

      this.el.selectStopCond.addEventListener('change', (e) => {
        this.state.settings.stopConditionId = e.target.value;
        this.Audio.playSe('cursor');
        this.Engine.saveState(this.state);
      });

      this.el.inputYearlyTickets.addEventListener('change', (e) => {
        const val = Math.max(1, Math.min(20000000, Math.floor(Number(e.target.value) || 100)));
        this.state.settings.yearlyTickets = val;
        e.target.value = val;
        this.Engine.saveState(this.state);
      });

      this.el.rangeVolume.addEventListener('input', (e) => {
        const vol = Number(e.target.value) / 100;
        this.state.settings.volume = vol;
        this.Audio.setVolume(vol);
        this.Engine.saveState(this.state);
      });

      // Yモーダルタブ切替
      document.querySelectorAll('[data-history-tab]').forEach((tab) => {
        tab.addEventListener('click', () => {
          this.Audio.playSe('cursor');
          this.activeHistoryTab = tab.getAttribute('data-history-tab');
          this._renderHistoryModal();
        });
      });

      // キーボード操作（SFCコントローラー風）
      document.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
          if (e.key === 'Escape') {
            this.closeModal();
          }
          return;
        }

        this.Audio.unlock();
        const k = e.key.toLowerCase();

        if (this.activeModalId) {
          if (k === 'escape' || k === 'x' || (k === 'enter' && this.activeModalId !== 'modalHistory')) {
            e.preventDefault();
            this.Audio.playSe('cancel');
            this.closeModal();
          }
          return;
        }

        if (k === 'z' || k === 'enter' || k === ' ') {
          e.preventDefault();
          this.handleCmdA();
        } else if (k === 'x') {
          e.preventDefault();
          this.openModal('modalShop');
        } else if (k === 'c' || k === 's') {
          e.preventDefault();
          this.openModal('modalSettings');
        } else if (k === 'v' || k === 'h') {
          e.preventDefault();
          this.openModal('modalHistory');
        } else if (k === 'm') {
          e.preventDefault();
          this.el.btnSoundToggle.click();
        }
      });
    }

    // ----------------------------------------------------------------------
    // リアルタイム・カウントアップ抽選ラン制御
    // ----------------------------------------------------------------------
    handleCmdA() {
      this.Audio.unlock();
      if (this.run.active && !this.run.paused) {
        this.pauseRun(true);
        return;
      }
      if (this.run.active && this.run.paused) {
        this.resumeRun();
        return;
      }

      if (this.state.settings.continuousMode) {
        this.startRun('continuous', 0);
      } else {
        this.startRun('fixed', this.state.settings.batchCount);
      }
    }

    startRun(mode, targetCount) {
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      if (!this.state.settings.owarematen && this.state.money < lottery.price) {
        this.Audio.playSe('cancel');
        this.stage.triggerOutcome('none', { isBroke: true });
        this.setMessage(this._pickRandom(this.DATA.ANNOUNCER_LINES.broke));
        return;
      }

      this.Engine.resetCurrentRun(this.state);
      this.run.active = true;
      this.run.paused = false;
      this.run.mode = mode;
      this.run.targetTickets = mode === 'fixed' ? Math.max(1, Math.floor(targetCount || 1)) : Infinity;
      this.run.boughtTickets = 0;
      this.run.accumulator = 1; // 最初の1枚を即座に発火して手応えを出す
      this.run.lastSaveTs = performance.now();
      this.run.hitFlashUntil = {};

      this.Audio.playSe('confirm');
      this.Audio.setBgmMode(mode === 'continuous' || this.run.targetTickets >= 100 ? 'fever' : 'main');
      this.stage.setAutoSpinning(true);

      const speedObj = this._getSpeedObj();
      if (mode === 'continuous') {
        this.setMessage(`連続購入スタート！（${speedObj.label}）当たりが出るたびにリアルタイムで反映されます！`);
      } else {
        this.setMessage(`${formatInt(this.run.targetTickets)}枚の抽選スタート！（${speedObj.label}）`);
      }

      this._renderAll();
    }

    pauseRun(playSe) {
      if (!this.run.active) return;
      this.run.paused = true;
      this.Audio.setBgmMode('main');
      this.stage.setAutoSpinning(false);
      this.Engine.saveState(this.state);
      if (playSe) {
        this.Audio.playSe('cancel');
        this.setMessage('抽選を一時停止しました。Aボタンで再開、■ボタンで終了できます。');
      }
      this._renderCommandBar();
      this._renderLiveControls();
    }

    resumeRun() {
      if (!this.run.active) return;
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      if (!this.state.settings.owarematen && this.state.money < lottery.price) {
        this.stopRun(false);
        this.Audio.playSe('cancel');
        this.setMessage(this._pickRandom(this.DATA.ANNOUNCER_LINES.broke));
        return;
      }
      this.run.paused = false;
      this.Audio.playSe('confirm');
      this.Audio.setBgmMode('fever');
      this.stage.setAutoSpinning(true);
      this.setMessage('抽選を再開しました！');
      this._renderCommandBar();
      this._renderLiveControls();
    }

    stopRun(playSe) {
      const wasActive = this.run.active;
      this.run.active = false;
      this.run.paused = false;
      this.run.accumulator = 0;
      this.Audio.setBgmMode('main');
      this.stage.setAutoSpinning(false);
      this.Engine.saveState(this.state);
      if (playSe && wasActive) {
        this.Audio.playSe('cancel');
        const b = this.state.lastBatch;
        const rtp = b.spent > 0 ? ((b.won / b.spent) * 100).toFixed(2) : '0.00';
        this.setMessage(
          `抽選を終了しました。累計 ${formatInt(b.tickets)}枚 / 当選金 ${formatYen(b.won)}（回収率 ${rtp}%）`
        );
      }
      this._renderAll();
    }

    skipCurrentRun() {
      if (!this.run.active || this.run.mode !== 'fixed') return;
      const remaining = Math.max(0, this.run.targetTickets - this.run.boughtTickets);
      if (remaining > 0) {
        this._executeRunStep(remaining, true);
      }
      if (this.run.active) {
        this._finishFixedRun();
      }
    }

    _finishFixedRun() {
      this.run.active = false;
      this.run.paused = false;
      this.Audio.setBgmMode('main');
      this.stage.setAutoSpinning(false);
      this.Engine.saveState(this.state);
      const b = this.state.lastBatch;
      const rtp = b.spent > 0 ? ((b.won / b.spent) * 100).toFixed(2) : '0.00';
      if (b.fxTier !== 'jackpot') {
        this.setMessage(
          `${formatInt(b.tickets)}枚の抽選完了！ 当選金合計 ${formatYen(b.won)}（回収率 ${rtp}%）`
        );
      }
      this._renderAll();
    }

    /**
     * フレームごとのカウントアップ抽選ステップ
     */
    _executeRunStep(stepCount, isSkip) {
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      const res = this.Engine.executePurchase(this.state, stepCount, { accumulateToBatch: true });

      if (!res.ok) {
        this.Audio.playSe('cancel');
        this.stage.triggerOutcome('none', { isBroke: true });
        this.setMessage(this._pickRandom(this.DATA.ANNOUNCER_LINES.broke));
        this.stopRun(false);
        return;
      }

      const step = res.stepBatch;
      const totalBatch = res.batch;
      this.run.boughtTickets += step.tickets;

      // 当たった等級の右ボード発光タイマーを更新
      const nowMs = performance.now();
      lottery.grades.forEach((g) => {
        if ((step.counts[g.id] || 0) > 0) {
          this.run.hitFlashUntil[g.id] = nowMs + (g.prize >= 10000 ? 2000 : 750);
        }
      });

      // その都度の当たりエフェクト・サウンド発火
      if (step.fxTier === 'jackpot') {
        this.Audio.playSe('jackpot');
      } else if (step.fxTier === 'mid') {
        this.Audio.playSe(step.nearMissDesc ? 'nearmiss' : 'midWin');
      } else if (step.fxTier === 'small') {
        this.Audio.playSe('smallWin');
      } else if (step.won > 0) {
        this.Audio.playSe('coin');
      } else if (step.tickets <= 5) {
        this.Audio.playSe('tick');
      }

      const headlineTicket = step.highWinTickets[0];
      if (step.fxTier !== 'none' || step.nearMissDesc) {
        this.stage.triggerOutcome(step.fxTier, {
          isTenBillion: step.isTenBillion,
          isNearMiss: Boolean(step.nearMissDesc) && step.fxTier !== 'jackpot',
          headline: headlineTicket ? `${headlineTicket.rankLabel} ${headlineTicket.prizeLabel}` : '高額当選！',
          subline: headlineTicket
            ? `${this.Engine.formatGroup(headlineTicket.group)}組 ${this.Engine.formatNumber6(headlineTicket.number)}`
            : ''
        });
      }

      // リアルタイム実況メッセージ更新
      if (step.isTenBillion) {
        this.setMessage(this.DATA.ANNOUNCER_LINES.tenBillion[0], 'glow');
      } else if (step.fxTier === 'jackpot' && headlineTicket) {
        const tmpl = this._pickRandom(this.DATA.ANNOUNCER_LINES.jackpot);
        this.setMessage(
          tmpl.replace('{rank}', headlineTicket.rankLabel).replace('{prize}', headlineTicket.prizeLabel),
          'glow'
        );
      } else if (step.fxTier === 'mid' && headlineTicket) {
        const tmpl = this._pickRandom(this.DATA.ANNOUNCER_LINES.mid);
        this.setMessage(
          tmpl.replace('{rank}', headlineTicket.rankLabel).replace('{prize}', headlineTicket.prizeLabel),
          'glow'
        );
      } else if (step.nearMissDesc) {
        this.setMessage(`惜しい〜っ！ ${step.nearMissDesc}`, 'glow');
      } else if (step.fxTier === 'small') {
        this.setMessage(this._pickRandom(this.DATA.ANNOUNCER_LINES.small), 'glow');
      } else if (step.eraEventText && this.state.settings.owarematen) {
        this.setMessage(`【西暦${formatInt(this.state.currentYear)}年】${step.eraEventText}`);
      }

      if (res.newAchievements.length > 0) {
        this._showAchievementToast(res.newAchievements[0]);
      }

      // セーブ間引き（1秒ごと）
      if (nowMs - this.run.lastSaveTs > 1000) {
        this.Engine.saveState(this.state);
        this.run.lastSaveTs = nowMs;
      }

      // 完了・停止判定
      const reachedFixedTarget =
        this.run.mode === 'fixed' && this.run.boughtTickets >= this.run.targetTickets;
      const outOfFunds = !this.state.settings.owarematen && this.state.money < lottery.price;

      if (step.fxTier === 'jackpot' && headlineTicket) {
        if (res.shouldStopAuto || res.hitJackpotT1 || reachedFixedTarget || isSkip) {
          if (reachedFixedTarget || res.hitJackpotT1) {
            this.run.active = false;
            this.run.paused = false;
            this.Audio.setBgmMode('main');
            this.stage.setAutoSpinning(false);
          } else {
            this.pauseRun(false);
          }
          this.Engine.saveState(this.state);
          this._renderAll();
          this._openJackpotModal(headlineTicket, totalBatch, res.hitJackpotT1);
          return;
        }
      }

      if (outOfFunds) {
        this.stopRun(false);
        this.setMessage(this._pickRandom(this.DATA.ANNOUNCER_LINES.broke));
        return;
      }

      if (reachedFixedTarget) {
        this._finishFixedRun();
        return;
      }

      if (res.shouldStopAuto && !isSkip) {
        this.pauseRun(false);
        this.setMessage('設定した自動停止条件に該当したため一時停止しました。Aボタンで続行できます！', 'glow');
      }

      this._renderAll();
    }

    handleWarpJackpot() {
      this.Audio.unlock();
      if (this.run.active) this.stopRun(false);
      this.Audio.playSe('warp');
      const res = this.Engine.warpToJackpot(this.state);
      this.Engine.saveState(this.state);

      setTimeout(() => {
        this.Audio.playSe('jackpot');
        const headline = res.batch.highWinTickets[0];
        this.stage.triggerOutcome('jackpot', {
          isTenBillion: res.batch.isTenBillion,
          headline: headline ? `${headline.rankLabel} ${headline.prizeLabel}` : '1等大当選！',
          subline: `${res.yearsToHit.toLocaleString('ja-JP')}年目に悲願達成！`
        });
        if (res.newAchievements.length > 0) {
          this._showAchievementToast(res.newAchievements[0]);
        }
        this._renderAll();
        if (headline) {
          this._openJackpotModal(headline, res.batch, true, res.yearsToHit);
        }
      }, 320);
    }

    // ----------------------------------------------------------------------
    // レンダリング
    // ----------------------------------------------------------------------
    _renderAll() {
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      this.stage.setBannerTitle(lottery.stageBanner);

      this._renderStatusBar();
      this._renderSoundStatus();
      this._renderHudBadges();
      this._renderWinningBoard();
      this._renderLiveControls();
      this._renderResultGrid();
      this._renderCommandBar();
    }

    _renderStatusBar() {
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      this.el.statusRoundName.textContent = `第${formatInt(this.state.currentRound)}回 ${lottery.name}`;
      this.el.statusDate.textContent = `${formatInt(this.state.currentYear)}年${this.state.currentMonth}月${this.state.currentDay}日`;

      const isFixedDate = this.state.settings.dateProgressMode === 'fixed';
      const isOware = Boolean(this.state.settings.owarematen);
      if (isFixedDate) {
        this.el.btnDateRulePill.textContent = '日付固定（変更可）';
        this.el.btnDateRulePill.classList.remove('is-yearly');
      } else if (isOware) {
        const yTickets = Math.max(1, Number(this.state.settings.yearlyTickets) || 100);
        const acc = this.state.owarematenYearTicketAcc || 0;
        const remain = Math.max(1, yTickets - acc);
        this.el.btnDateRulePill.textContent = `年${formatInt(yTickets)}枚で+1年 (あと${formatInt(remain)}枚)`;
        this.el.btnDateRulePill.classList.add('is-yearly');
      } else {
        this.el.btnDateRulePill.textContent = '同一年検証（2,000万枚で+1年）';
        this.el.btnDateRulePill.classList.remove('is-yearly');
      }

      this.el.statusMoney.textContent = formatYen(this.state.money);

      const net = this.state.totalWon - this.state.totalSpent;
      this.el.statusNet.textContent = formatSignedYen(net);
      this.el.statusNet.className = 'status-value ' + (net > 0 ? 'net-profit' : net < 0 ? 'net-loss' : 'net-even');
    }

    _renderSoundStatus() {
      const on = this.state.settings.soundEnabled;
      this.el.soundIcon.textContent = on ? '🔊' : '🔇';
      this.el.soundLabel.textContent = on ? 'ON' : 'OFF';
    }

    _renderHudBadges() {
      const buyObj = this.DATA.BUY_TYPES.find((b) => b.id === this.state.settings.buyType) || this.DATA.BUY_TYPES[0];
      const shopObj = this.DATA.SHOPS.find((s) => s.id === this.state.settings.shopId) || this.DATA.SHOPS[0];
      this.el.badgeBuyType.textContent = this.state.settings.continuousMode
        ? `${buyObj.name} ∞連続買い`
        : `${buyObj.name} ${formatInt(this.state.settings.batchCount)}枚`;
      this.el.badgeShop.textContent = shopObj.name;

      if (this.state.settings.owarematen) {
        this.el.badgeMode.classList.remove('hidden');
        this.el.btnWarpJackpot.classList.remove('hidden');
      } else {
        this.el.badgeMode.classList.add('hidden');
        this.el.btnWarpJackpot.classList.add('hidden');
      }
    }

    _initSpeedGearButtons() {
      const quickSpeeds = this.DATA.AUTO_SPEEDS.filter((s) => s.quickBar);
      this.el.speedGearGroup.innerHTML = quickSpeeds
        .map(
          (s) =>
            `<button type="button" class="speed-gear-btn" data-speed-gear="${s.id}" title="${s.label}">${s.shortLabel}</button>`
        )
        .join('');

      this.speedGearButtons = Array.from(
        this.el.speedGearGroup.querySelectorAll('[data-speed-gear]')
      );
      this.speedGearButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.Audio.unlock();
          const newId = btn.getAttribute('data-speed-gear');
          this.state.settings.autoSpeedId = newId;
          this.run.accumulator = Math.min(this.run.accumulator, 0.99);
          this.Audio.playSe('cursor');
          this.Engine.saveState(this.state);
          if (this.el.selectAutoSpeed) {
            this.el.selectAutoSpeed.value = newId;
          }
          const sp = this._getSpeedObj();
          if (this.run.active && !this.run.paused) {
            this.setMessage(`抽選スピードを ${sp.label} に変更しました！`);
          }
          this._renderLiveControls();
        });
      });
    }

    _renderLiveControls() {
      const isCont = Boolean(this.state.settings.continuousMode);
      const isDebt = Boolean(this.state.settings.owarematen);
      this.el.btnModeFixed.classList.toggle('active', !isCont);
      this.el.btnModeContinuous.classList.toggle('active', isCont);
      this.el.btnFundLimit.classList.toggle('active', !isDebt);
      this.el.btnFundUnlimited.classList.toggle('active', isDebt);

      // 速度ギアはDOMを再生成せず active クラスのみ更新（高速オート中でも確実にクリック反応する）
      const curSpeed = this.state.settings.autoSpeedId;
      if (this.speedGearButtons) {
        this.speedGearButtons.forEach((btn) => {
          btn.classList.toggle('active', btn.getAttribute('data-speed-gear') === curSpeed);
        });
      }

      if (this.run.active) {
        this.el.runProgressWrap.classList.remove('hidden');
        if (this.run.mode === 'fixed') {
          this.el.runProgressText.textContent = `${this.run.paused ? '一時停止' : '抽選中'} ${formatInt(
            this.run.boughtTickets
          )} / ${formatInt(this.run.targetTickets)}枚`;
          this.el.btnSkipRun.classList.remove('hidden');
        } else {
          this.el.runProgressText.textContent = `${this.run.paused ? '一時停止' : '連続購入中'} ${formatInt(
            this.run.boughtTickets
          )}枚`;
          this.el.btnSkipRun.classList.add('hidden');
        }
      } else {
        this.el.runProgressWrap.classList.add('hidden');
      }
    }

    _renderWinningBoard() {
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      const bg = this.state.winning.byGrade;
      const lastCounts = this.state.lastBatch ? this.state.lastBatch.counts : {};
      const nowMs = performance.now();

      this.el.winningBoard.innerHTML = lottery.grades
        .map((g) => {
          const isFlashing = (this.run.hitFlashUntil[g.id] || 0) > nowMs;
          const hitCount = lastCounts[g.id] || 0;
          const hitClass = isFlashing || (!this.run.active && hitCount > 0) ? ' row-hit' : '';
          const numStr = formatWinningPattern(g, bg);
          return `
            <div class="winning-row${hitClass}">
              <span class="win-rank">${g.rankLabel}:</span>
              <span class="win-number">${numStr}</span>
              <span class="win-prize">(${g.shortPrizeLabel || g.prizeLabel})</span>
            </div>
          `;
        })
        .join('');

      this.el.boardTheoreticalRtp.textContent = `${(lottery.theoreticalRTP * 100).toFixed(3)}%`;
      this.el.boardRealisticRtp.textContent = `${(lottery.realisticRTP * 100).toFixed(1)}%`;
    }

    _renderResultGrid() {
      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      const b = this.state.lastBatch || { tickets: 0, spent: 0, won: 0, counts: {}, highWinTickets: [] };
      const grades = lottery.grades;
      const splitIdx = Math.ceil(grades.length / 2);
      const leftGrades = grades.slice(0, splitIdx);
      const rightGrades = grades.slice(splitIdx);

      const renderGradeRow = (g) => {
        const cnt = b.counts[g.id] || 0;
        const isHigh = cnt > 0 && g.prize >= 100000;
        let starHtml = '';
        if (isHigh) {
          const matched = (b.highWinTickets || []).filter((t) => t.gradeId === g.id);
          if (matched.length > 0) {
            const first = matched[0];
            const extra = cnt > 1 ? ` 他${formatInt(cnt - 1)}件` : '';
            starHtml = `<button type="button" class="hit-star-btn" data-open-batch-nums="1">★当選！ (${this.Engine.formatGroup(
              first.group
            )}組 ${this.Engine.formatNumber6(first.number)}${extra})</button>`;
          } else {
            starHtml = `<span class="hit-star-btn">★当選！</span>`;
          }
        }
        return `
          <div class="result-row${isHigh ? ' row-high-hit' : ''}">
            <span class="result-label">・${g.shortLabel || g.rankLabel} (${g.shortPrizeLabel || g.prizeLabel}):</span>
            <span class="result-value">${formatInt(cnt)}本${starHtml}</span>
          </div>
        `;
      };

      const batchNet = b.won - b.spent;
      const batchRtp = b.spent > 0 ? ((b.won / b.spent) * 100).toFixed(2) : '0.00';
      const netCls = batchNet > 0 ? 'net-profit' : batchNet < 0 ? 'net-loss' : 'net-even';

      this.el.resultGrid.innerHTML = `
        <div class="result-col">
          <div class="result-row">
            <span class="result-label">・購入枚数:</span>
            <span class="result-value">${formatInt(b.tickets)}枚（費用: ${formatYen(b.spent)}）</span>
          </div>
          ${leftGrades.map(renderGradeRow).join('')}
        </div>
        <div class="result-col">
          ${rightGrades.map(renderGradeRow).join('')}
          <div class="result-row result-summary-divider">
            <span class="result-label">当選金合計:</span>
            <span class="result-value money-val">${formatYen(b.won)}</span>
          </div>
          <div class="result-row">
            <span class="result-label">今回純収支:</span>
            <span class="result-value ${netCls}">${formatSignedYen(batchNet)}（回収率 ${batchRtp}%）</span>
          </div>
        </div>
      `;

      this.el.resultGrid.querySelectorAll('[data-open-batch-nums]').forEach((btn) => {
        btn.addEventListener('click', () => this.openModal('modalBatchNumbers'));
      });
    }

    _renderCommandBar() {
      if (this.run.active && !this.run.paused) {
        this.el.btnCmdALabel.textContent = '一時停止';
        this.el.btnCmdStop.classList.remove('hidden');
      } else if (this.run.active && this.run.paused) {
        this.el.btnCmdALabel.textContent = '抽選を再開';
        this.el.btnCmdStop.classList.remove('hidden');
      } else if (this.state.settings.continuousMode) {
        this.el.btnCmdALabel.textContent = '∞ 連続買い開始';
        this.el.btnCmdStop.classList.add('hidden');
      } else {
        this.el.btnCmdALabel.textContent = `購入 (${formatInt(this.state.settings.batchCount)}枚)`;
        this.el.btnCmdStop.classList.add('hidden');
      }
    }

    setMessage(text, mode) {
      this.el.stageMessageText.textContent = text;
      if (mode === 'glow') {
        this.el.stageMessageBox.classList.add('speech-glow');
        setTimeout(() => {
          this.el.stageMessageBox.classList.remove('speech-glow');
        }, 1200);
      } else {
        this.el.stageMessageBox.classList.remove('speech-glow');
      }
    }

    _pickRandom(arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    }

    _showAchievementToast(achId) {
      const ach = this.DATA.ACHIEVEMENTS.find((a) => a.id === achId);
      if (!ach) return;
      this.el.toastIcon.textContent = ach.icon;
      this.el.toastTitle.textContent = `${ach.title}（${ach.rarity}）`;
      this.el.achievementToast.classList.remove('hidden');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.el.achievementToast.classList.add('hidden');
      }, 3600);
    }

    // ----------------------------------------------------------------------
    // モーダル制御・レンダリング
    // ----------------------------------------------------------------------
    openModal(modalId) {
      this.Audio.playSe('confirm');
      this.activeModalId = modalId;
      this.el.modalBackdrop.classList.remove('hidden');
      ['modalShop', 'modalSettings', 'modalHistory', 'modalBatchNumbers', 'modalJackpotResult'].forEach(
        (id) => {
          this.el[id].classList.toggle('hidden', id !== modalId);
        }
      );

      if (modalId === 'modalShop') this._renderShopModal();
      else if (modalId === 'modalSettings') this._renderSettingsModal();
      else if (modalId === 'modalHistory') this._renderHistoryModal();
      else if (modalId === 'modalBatchNumbers') this._renderBatchNumbersModal();
    }

    closeModal() {
      this.activeModalId = null;
      this.el.modalBackdrop.classList.add('hidden');
      ['modalShop', 'modalSettings', 'modalHistory', 'modalBatchNumbers', 'modalJackpotResult'].forEach(
        (id) => this.el[id].classList.add('hidden')
      );
    }

    _renderShopModal() {
      const lotteries = Object.values(this.DATA.LOTTERIES);
      this.el.lotterySelectGroup.innerHTML = lotteries
        .map((lot) => {
          const sel = lot.id === this.state.lotteryId ? ' selected' : '';
          return `
            <button type="button" class="radio-card${sel}" data-select-lottery="${lot.id}">
              <div class="radio-card-top">
                <span>${lot.name}</span>
                <span class="radio-card-badge">1枚 ${lot.price}円</span>
              </div>
              <div class="radio-card-desc">${lot.description}</div>
            </button>
          `;
        })
        .join('');

      this.el.lotterySelectGroup.querySelectorAll('[data-select-lottery]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lid = btn.getAttribute('data-select-lottery');
          if (lid !== this.state.lotteryId) {
            this.stopRun(false);
            this.Engine.switchLottery(this.state, lid);
            this.Audio.playSe('confirm');
            this.Engine.saveState(this.state);
            this._renderShopModal();
            this._renderAll();
          }
        });
      });

      this.el.shopSelectList.innerHTML = this.DATA.SHOPS.map((s) => {
        const sel = s.id === this.state.settings.shopId ? ' selected' : '';
        return `
          <button type="button" class="radio-card${sel}" data-select-shop="${s.id}">
            <div class="radio-card-top">
              <span>${s.name}</span>
              <span class="radio-card-badge">${s.badge}</span>
            </div>
            <div class="radio-card-desc">${s.flavor}</div>
          </button>
        `;
      }).join('');

      this.el.shopSelectList.querySelectorAll('[data-select-shop]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.settings.shopId = btn.getAttribute('data-select-shop');
          this.Audio.playSe('confirm');
          this.Engine.saveState(this.state);
          this._renderShopModal();
          this._renderHudBadges();
        });
      });

      this.el.jinxSelectList.innerHTML = this.DATA.JINXES.map((j) => {
        const sel = j.id === this.state.settings.jinxId ? ' selected' : '';
        return `
          <button type="button" class="radio-card${sel}" data-select-jinx="${j.id}">
            <div class="radio-card-top"><span>${j.name}</span></div>
            <div class="radio-card-desc">${j.desc}</div>
          </button>
        `;
      }).join('');

      this.el.jinxSelectList.querySelectorAll('[data-select-jinx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.settings.jinxId = btn.getAttribute('data-select-jinx');
          this.Audio.playSe('confirm');
          this.Engine.saveState(this.state);
          this._renderShopModal();
        });
      });

      this.el.chkOwarematen.checked = Boolean(this.state.settings.owarematen);

      this.el.budgetPresetList.innerHTML = this.DATA.BUDGET_PRESETS.map((p) => {
        const sel = this.state.initialBudget === p.amount ? ' selected' : '';
        return `<button type="button" class="sfc-chip${sel}" data-preset-budget="${p.amount}">${p.label}</button>`;
      }).join('');

      this.el.inputCustomBudget.value = this.state.initialBudget;
      this.el.budgetPresetList.querySelectorAll('[data-preset-budget]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const amt = Number(btn.getAttribute('data-preset-budget'));
          this.el.inputCustomBudget.value = amt;
          this.Audio.playSe('cursor');
        });
      });
    }

    _renderSettingsModal() {
      this.el.buyTypeList.innerHTML = this.DATA.BUY_TYPES.map((b) => {
        const sel = b.id === this.state.settings.buyType ? ' selected' : '';
        return `
          <button type="button" class="radio-card${sel}" data-select-buytype="${b.id}">
            <div class="radio-card-top">
              <span>${b.name}</span>
              <span class="radio-card-badge">${b.unitSize}枚単位</span>
            </div>
            <div class="radio-card-desc">${b.detailDesc}</div>
          </button>
        `;
      }).join('');

      this.el.buyTypeList.querySelectorAll('[data-select-buytype]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bId = btn.getAttribute('data-select-buytype');
          this.state.settings.buyType = bId;
          const buyObj = this.DATA.BUY_TYPES.find((x) => x.id === bId);
          if (buyObj && this.state.settings.batchCount < buyObj.unitSize) {
            this.state.settings.batchCount = buyObj.unitSize;
          }
          this.Audio.playSe('confirm');
          this.Engine.saveState(this.state);
          this._renderSettingsModal();
          this._renderAll();
        });
      });

      this.el.batchCountPresets.innerHTML = this.DATA.BATCH_COUNT_PRESETS.map((p) => {
        const sel = this.state.settings.batchCount === p.count ? ' selected' : '';
        return `<button type="button" class="sfc-chip${sel}" data-batch-preset="${p.count}">${p.label}</button>`;
      }).join('');

      this.el.inputCustomBatchCount.value = this.state.settings.batchCount;
      this.el.batchCountPresets.querySelectorAll('[data-batch-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.settings.batchCount = Number(btn.getAttribute('data-batch-preset'));
          this.Audio.playSe('confirm');
          this.Engine.saveState(this.state);
          this._renderSettingsModal();
          this._renderAll();
        });
      });

      this.el.chkAutoMode.checked = Boolean(this.state.settings.continuousMode);
      this.el.chkReinvest.checked = Boolean(this.state.settings.reinvest);

      this.el.selectAutoSpeed.innerHTML = this.DATA.AUTO_SPEEDS.map(
        (s) =>
          `<option value="${s.id}" ${s.id === this.state.settings.autoSpeedId ? 'selected' : ''}>${
            s.label
          }</option>`
      ).join('');

      this.el.selectStopCond.innerHTML = this.DATA.STOP_CONDITIONS.map(
        (c) =>
          `<option value="${c.id}" ${c.id === this.state.settings.stopConditionId ? 'selected' : ''}>${
            c.label
          }</option>`
      ).join('');

      this.el.inputYearlyTickets.value = this.state.settings.yearlyTickets;
      this.el.rangeVolume.value = Math.round(this.state.settings.volume * 100);
    }

    _renderHistoryModal() {
      document.querySelectorAll('[data-history-tab]').forEach((tab) => {
        tab.classList.toggle('active', tab.getAttribute('data-history-tab') === this.activeHistoryTab);
      });
      const panes = {
        stats: 'tabStats',
        achievements: 'tabAchievements',
        shops: 'tabShops',
        tickets: 'tabTickets'
      };
      Object.keys(panes).forEach((k) => {
        document.getElementById(panes[k]).classList.toggle('hidden', k !== this.activeHistoryTab);
      });

      const lottery = this.DATA.LOTTERIES[this.state.lotteryId];
      const actualRtp = this.state.totalSpent > 0 ? (this.state.totalWon / this.state.totalSpent) * 100 : 0;
      const net = this.state.totalWon - this.state.totalSpent;

      if (this.activeHistoryTab === 'stats') {
        this.el.historyKpiGrid.innerHTML = `
          <div class="kpi-card">
            <div class="kpi-label">累計購入枚数 / 投資額</div>
            <div class="kpi-val">${formatInt(this.state.totalTickets)}枚<br>${formatYen(this.state.totalSpent)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">累計当選金 / 純収支</div>
            <div class="kpi-val">${formatYen(this.state.totalWon)}<br><span class="${
          net >= 0 ? 'net-profit' : 'net-loss'
        }">${formatSignedYen(net)}</span></div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">実測回収率 vs 理論還元率</div>
            <div class="kpi-val">${actualRtp.toFixed(2)}% <small>(理論 ${(
          lottery.theoreticalRTP * 100
        ).toFixed(2)}%)</small></div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">歴代最高単発 / 経過年数</div>
            <div class="kpi-val">${formatYen(this.state.stats.maxSingleWin)}<br>${formatInt(
          this.state.stats.yearsElapsed
        )}年経過</div>
          </div>
        `;

        const compText = this.Engine.getMoneyComparisonText(net);
        this.el.historyComparisonBox.innerHTML = `<strong>💬 収支の現実換算：</strong>${compText}`;

        this.StageMod.renderConvergenceChart(
          this.el.convergenceChartCanvas,
          this.state.stats.convergenceHistory,
          lottery
        );

        this.el.historyGradeSummary.innerHTML = lottery.grades
          .map((g) => {
            const c = this.state.stats.countsByGrade[g.id] || 0;
            return `<div class="hist-grade-item"><span>${g.rankLabel} (${g.shortPrizeLabel || g.prizeLabel})</span><strong>${formatInt(c)}本</strong></div>`;
          })
          .join('');
      } else if (this.activeHistoryTab === 'achievements') {
        const unlockedCount = Object.keys(this.state.achievements).length;
        this.el.achSummaryText.textContent = `トロフィー獲得状況： ${unlockedCount} / ${this.DATA.ACHIEVEMENTS.length} 個達成`;
        this.el.achievementsGrid.innerHTML = this.DATA.ACHIEVEMENTS.map((a) => {
          const isUnlocked = Boolean(this.state.achievements[a.id]);
          return `
            <div class="ach-card${isUnlocked ? ' unlocked' : ''}">
              <span class="ach-icon">${isUnlocked ? a.icon : '🔒'}</span>
              <div>
                <div class="ach-title">${a.title} <span class="ach-rarity">[${a.rarity}]</span></div>
                <div class="ach-desc">${a.desc}</div>
              </div>
            </div>
          `;
        }).join('');
      } else if (this.activeHistoryTab === 'shops') {
        const renderStatList = (items, statsMap) =>
          items
            .map((item) => {
              const st = statsMap[item.id] || { tickets: 0, spent: 0, won: 0 };
              const rtp = st.spent > 0 ? ((st.won / st.spent) * 100).toFixed(2) : '-';
              return `
                <div class="stat-row-card">
                  <div class="stat-row-top">
                    <span>${item.name}</span>
                    <span>回収率: ${rtp}${rtp === '-' ? '' : '%'}</span>
                  </div>
                  <div class="stat-row-sub">
                    <span>購入 ${formatInt(st.tickets)}枚 (${formatYen(st.spent)})</span>
                    <span>当選 ${formatYen(st.won)}</span>
                  </div>
                </div>
              `;
            })
            .join('');

        this.el.shopStatsList.innerHTML = renderStatList(this.DATA.SHOPS, this.state.stats.byShop);
        this.el.jinxStatsList.innerHTML = renderStatList(this.DATA.JINXES, this.state.stats.byJinx);
      } else if (this.activeHistoryTab === 'tickets') {
        const list = this.state.stats.highWinTickets || [];
        if (list.length === 0) {
          this.el.ticketArchiveList.innerHTML =
            '<p class="radio-card-desc">まだ組違い賞（10万円）以上の記念くじ券がありません。</p>';
        } else {
          this.el.ticketArchiveList.innerHTML = list
            .map((t, idx) => {
              return `
                <button type="button" class="ticket-item-btn${idx === 0 ? ' selected' : ''}" data-ticket-idx="${idx}">
                  <span><strong>${t.rankLabel}</strong> (${t.prizeLabel})</span>
                  <span>${this.Engine.formatGroup(t.group)}組 ${this.Engine.formatNumber6(t.number)} / ${t.year}年</span>
                </button>
              `;
            })
            .join('');

          const showTicket = (idx) => {
            const tk = list[idx];
            if (!tk) return;
            const shop = this.DATA.SHOPS.find((s) => s.id === tk.shopId);
            this.StageMod.renderMemorialTicket(this.el.ticketCanvas, tk, shop ? shop.stamp : '銀座一丁目');
            this.el.ticketCaption.textContent = `第${tk.round}回 (${tk.year}年) ${tk.rankLabel} ${tk.prizeLabel} 当選記念券`;
            this.el.ticketArchiveList.querySelectorAll('.ticket-item-btn').forEach((b, i) => {
              b.classList.toggle('selected', i === idx);
            });
          };

          showTicket(0);
          this.el.ticketArchiveList.querySelectorAll('[data-ticket-idx]').forEach((btn) => {
            btn.addEventListener('click', () => {
              this.Audio.playSe('cursor');
              showTicket(Number(btn.getAttribute('data-ticket-idx')));
            });
          });
        }
      }
    }

    _renderBatchNumbersModal() {
      const list = (this.state.lastBatch && this.state.lastBatch.highWinTickets) || [];
      if (list.length === 0) {
        this.el.batchNumbersList.innerHTML = '<p>今回の高額当選番号はありません。</p>';
        return;
      }
      this.el.batchNumbersList.innerHTML = list
        .map(
          (t) => `
          <div class="batch-num-chip">
            <strong>${t.rankLabel} (${t.prizeLabel})</strong><br>
            ${this.Engine.formatGroup(t.group)}組 ${this.Engine.formatNumber6(t.number)} (${t.year}年)
          </div>
        `
        )
        .join('');
    }

    _openJackpotModal(ticket, batch, isT1, yearsToHit) {
      const net = this.state.totalWon - this.state.totalSpent;
      const isDebtClear = Boolean(this.state.settings.owarematen) && isT1 && net < 0;

      if (batch.isTenBillion) {
        this.el.jackpotModalTitle.textContent = '💎 伝説達成！！ 夢の10億円同時当選！！';
        this.el.jackpotBannerText.textContent = '1等7億円＋前後賞3億円の完全制覇を成し遂げました！';
      } else if (isDebtClear) {
        this.el.jackpotModalTitle.textContent = '😅 悲願の1等当選！……しかし借金生活！？';
        this.el.jackpotBannerText.textContent = `1等 ${ticket.prizeLabel} 当選！ ……でも累計純収支は ${formatSignedYen(net)} の赤字です！`;
      } else {
        this.el.jackpotModalTitle.textContent = `🏆 ${ticket.rankLabel} ${ticket.prizeLabel} 大当選！！`;
        this.el.jackpotBannerText.textContent = yearsToHit
          ? `${yearsToHit.toLocaleString('ja-JP')}年目の年末に奇跡が起きました！`
          : `おめでとうございます！${ticket.rankLabel}を引き当てました！`;
      }

      const shop = this.DATA.SHOPS.find((s) => s.id === ticket.shopId);
      this.StageMod.renderMemorialTicket(this.el.jackpotTicketCanvas, ticket, shop ? shop.stamp : '銀座一丁目');

      this.el.jackpotSummaryStats.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">今回ラン当選金</div>
          <div class="kpi-val money-val">${formatYen(batch.won)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">累計購入 / 年数</div>
          <div class="kpi-val">${formatInt(this.state.totalTickets)}枚<br>${formatInt(this.state.stats.yearsElapsed)}年</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">累計純収支</div>
          <div class="kpi-val ${net >= 0 ? 'net-profit' : 'net-loss'}">${formatSignedYen(net)}</div>
        </div>
      `;

      this.el.jackpotHumorComment.innerHTML = `<strong>💬 収支コメント：</strong>${this.Engine.getMoneyComparisonText(
        net
      )}`;

      this.openModal('modalJackpotResult');
    }

    // ----------------------------------------------------------------------
    // 60fps メインループ（ステージ描画 ＋ カウントアップ抽選進行）
    // ----------------------------------------------------------------------
    _startAnimationLoop() {
      const step = (now) => {
        const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
        this.lastFrameTime = now;

        if (this.run.active && !this.run.paused && !this.activeModalId) {
          const speedObj = this._getSpeedObj();
          this.run.accumulator += speedObj.ticketsPerSec * dt;
          if (this.run.accumulator >= 1) {
            let toBuy = Math.floor(this.run.accumulator);
            this.run.accumulator -= toBuy;

            if (this.run.mode === 'fixed') {
              const rem = Math.max(0, this.run.targetTickets - this.run.boughtTickets);
              toBuy = Math.min(toBuy, rem);
            }

            if (toBuy > 0) {
              this._executeRunStep(toBuy, false);
            }
          }
        }

        this.stage.update(dt);
        this.stage.render();
        global.requestAnimationFrame(step);
      };
      global.requestAnimationFrame(step);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    const app = new AppController();
    LotterySim.Main = app;
    app.init();
  });
})(typeof window !== 'undefined' ? window : globalThis);

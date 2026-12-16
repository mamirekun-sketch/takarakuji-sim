/**
 * 宝くじシミュレーター ～夢の10億円～
 * SPC700風 Web Audio API 音楽・効果音エンジン
 * （bgm-composer の楽曲設計に基づくプロシージャル16bit音源 + 外部音声オプション対応）
 */
(function (global) {
  'use strict';

  const LotterySim = (global.LotterySim = global.LotterySim || {});

  // MIDIノート番号 -> 周波数(Hz)
  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // 音名ヘルパー（例: C4=60, F5=77）
  const NOTE_MAP = {
    C2: 36, D2: 38, E2: 40, F2: 41, G2: 43, A2: 45, Bb2: 46, B2: 47,
    C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, Bb3: 58, B3: 59,
    C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70, B4: 71,
    C5: 72, 'C#5': 73, D5: 74, Eb5: 75, E5: 76, F5: 77, G5: 79, A5: 81, Bb5: 82, B5: 83,
    C6: 84, 'C#6': 85, D6: 86, Eb6: 87, E6: 88, F6: 89, G6: 91, A6: 93, Bb6: 94
  };

  function n(name) {
    return NOTE_MAP[name] || 60;
  }

  class SfcAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.bgmGain = null;
      this.seGain = null;
      this.echoInput = null;
      this.enabled = true;
      this.volume = 0.7;
      this.unlocked = false;

      this.currentBgmMode = 'none'; // 'none' | 'main' | 'fever'
      this.bgmTimer = null;
      this.stepIndex = 0;
      this.nextNoteTime = 0;
      this.duckingUntil = 0;
      this.lastSeTimes = {};
      this.noiseBuffer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? this.volume : 0;
        this.masterGain.connect(this.ctx.destination);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = 0.42;
        this.bgmGain.connect(this.masterGain);

        this.seGain = this.ctx.createGain();
        this.seGain.gain.value = 0.78;
        this.seGain.connect(this.masterGain);

        // SPC700風 FIRディレイエコー (0.17s + Lowpass 2400Hz + Feedback 0.22)
        const delay = this.ctx.createDelay(1.0);
        delay.delayTime.value = 0.17;
        const echoFilter = this.ctx.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.value = 2400;
        const echoFeedback = this.ctx.createGain();
        echoFeedback.gain.value = 0.22;
        const echoWet = this.ctx.createGain();
        echoWet.gain.value = 0.28;

        this.echoInput = this.ctx.createGain();
        this.echoInput.connect(delay);
        delay.connect(echoFilter);
        echoFilter.connect(echoFeedback);
        echoFeedback.connect(delay);
        echoFilter.connect(echoWet);
        echoWet.connect(this.bgmGain);

        // ノイズバッファ生成（パーカッション用）
        const sampleRate = this.ctx.sampleRate;
        const len = Math.floor(sampleRate * 0.6);
        this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
      this.unlocked = true;
      return true;
    }

    unlock() {
      if (!this.ensureContext()) return;
      if (this.currentBgmMode === 'none' && this.enabled) {
        this.setBgmMode('main');
      }
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(
          this.enabled ? this.volume : 0,
          this.ctx.currentTime,
          0.03
        );
      }
      if (this.enabled && this.unlocked && this.currentBgmMode === 'none') {
        this.setBgmMode('main');
      }
    }

    setVolume(vol) {
      this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
      if (this.masterGain && this.ctx && this.enabled) {
        this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
      }
    }

    setBgmMode(mode) {
      if (this.currentBgmMode === mode) return;
      this.currentBgmMode = mode;
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
      if (mode === 'none' || !this.ctx || !this.unlocked) return;

      this.stepIndex = 0;
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      const self = this;
      this.bgmTimer = setInterval(function () {
        self._scheduleBgm();
      }, 45);
    }

    _scheduleBgm() {
      if (!this.ctx || !this.enabled || this.currentBgmMode === 'none') return;
      const now = this.ctx.currentTime;

      // ダッキング制御（ファンファーレ再生中はBGMを絞る）
      const targetBgmLevel = now < this.duckingUntil ? 0.05 : 0.42;
      this.bgmGain.gain.setTargetAtTime(targetBgmLevel, now, 0.06);

      const lookAhead = 0.14;
      while (this.nextNoteTime < now + lookAhead) {
        if (this.currentBgmMode === 'main') {
          this._playMainStep(this.stepIndex, this.nextNoteTime);
          // 118 BPM の 8分音符
          this.nextNoteTime += 60 / 118 / 2;
          this.stepIndex = (this.stepIndex + 1) % 64;
        } else {
          this._playFeverStep(this.stepIndex, this.nextNoteTime);
          // 144 BPM の 16分音符
          this.nextNoteTime += 60 / 144 / 4;
          this.stepIndex = (this.stepIndex + 1) % 128;
        }
      }
    }

    // ----------------------------------------------------------------------
    // SPC700風 楽器シンセプリミティブ
    // ----------------------------------------------------------------------
    _playMarimba(midi, time, dur, gainVal, dest) {
      const ctx = this.ctx;
      const freq = mtof(midi);
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, time);
      o2.frequency.setValueAtTime(freq * 2, time);

      const g2 = ctx.createGain();
      g2.gain.value = 0.22;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3400, time);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gainVal, time + 0.006);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainVal * 0.08), time + dur);
      env.gain.linearRampToValueAtTime(0.0001, time + dur + 0.05);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);
      filter.connect(env);
      env.connect(dest || this.bgmGain);
      if (this.echoInput && !dest) env.connect(this.echoInput);

      o1.start(time);
      o2.start(time);
      o1.stop(time + dur + 0.08);
      o2.stop(time + dur + 0.08);
    }

    _playBrass(midi, time, dur, gainVal, dest) {
      const ctx = this.ctx;
      const freq = mtof(midi);
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, time);
      o2.frequency.setValueAtTime(freq, time);
      o1.detune.value = -6;
      o2.detune.value = 6;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, time);
      filter.frequency.linearRampToValueAtTime(2800, time + 0.05);
      filter.frequency.linearRampToValueAtTime(1600, time + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gainVal, time + 0.025);
      env.gain.setValueAtTime(gainVal * 0.72, time + Math.min(dur, 0.14));
      env.gain.linearRampToValueAtTime(0.0001, time + dur + 0.07);

      o1.connect(filter);
      o2.connect(filter);
      filter.connect(env);
      env.connect(dest || this.bgmGain);
      if (this.echoInput && !dest) env.connect(this.echoInput);

      o1.start(time);
      o2.start(time);
      o1.stop(time + dur + 0.1);
      o2.stop(time + dur + 0.1);
    }

    _playBass(midi, time, dur, gainVal, slap) {
      const ctx = this.ctx;
      const freq = mtof(midi);
      const o1 = ctx.createOscillator();
      o1.type = slap ? 'sawtooth' : 'triangle';
      if (slap) {
        o1.frequency.setValueAtTime(freq * 1.45, time);
        o1.frequency.exponentialRampToValueAtTime(freq, time + 0.025);
      } else {
        o1.frequency.setValueAtTime(freq, time);
      }

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(slap ? 2800 : 850, time);
      if (slap) filter.frequency.exponentialRampToValueAtTime(650, time + 0.09);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gainVal, time + 0.005);
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, gainVal * 0.4), time + dur);
      env.gain.linearRampToValueAtTime(0.0001, time + dur + 0.04);

      o1.connect(filter);
      filter.connect(env);
      env.connect(this.bgmGain);

      o1.start(time);
      o1.stop(time + dur + 0.06);
    }

    _playPluck(midi, time, dur, gainVal) {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(mtof(midi), time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, time);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gainVal, time + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      o.connect(filter);
      filter.connect(env);
      env.connect(this.bgmGain);
      if (this.echoInput) env.connect(this.echoInput);

      o.start(time);
      o.stop(time + dur + 0.02);
    }

    _playDrum(type, time, gainVal) {
      const ctx = this.ctx;
      if (type === 'kick') {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(145, time);
        o.frequency.exponentialRampToValueAtTime(44, time + 0.08);
        const env = ctx.createGain();
        env.gain.setValueAtTime(gainVal, time);
        env.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
        o.connect(env);
        env.connect(this.bgmGain);
        o.start(time);
        o.stop(time + 0.12);
      } else if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = type === 'hat' ? 'highpass' : 'bandpass';
        filter.frequency.value = type === 'hat' ? 7200 : 1800;
        const env = ctx.createGain();
        env.gain.setValueAtTime(gainVal, time);
        env.gain.exponentialRampToValueAtTime(0.001, time + (type === 'hat' ? 0.04 : 0.1));
        src.connect(filter);
        filter.connect(env);
        env.connect(this.bgmGain);
        src.start(time);
        src.stop(time + 0.12);
      }
    }

    // ----------------------------------------------------------------------
    // 楽曲1：通常時「商店街の大抽選会」(118 BPM / 8小節×8ステップ = 64)
    // ----------------------------------------------------------------------
    _playMainStep(step, time) {
      const leadPattern = [
        'G5', 'E5', 'G5', 'C6', 'B5', 'A5', 'G5', 'E5',
        'F5', 'D5', 'F5', 'A5', 'G5', null, 'D5', 'G5',
        'G5', 'B5', 'D6', 'B5', 'C#6', 'A5', 'E5', 'A5',
        'F5', 'G5', 'A5', 'F5', 'G5', 'A5', 'B5', 'G5',
        'A5', 'F5', 'A5', 'C6', 'G5', 'E5', 'G5', 'C6',
        'B5', 'G5', 'D5', 'G5', 'A5', 'E5', 'C5', 'E5',
        'F5', 'A5', 'D6', 'C6', 'B5', 'G5', 'A5', 'B5',
        'C6', null, 'G5', 'E5', 'C5', null, 'G5', null
      ];
      const bassRoots = [
        'C3', 'C3', 'G2', 'C3', 'A2', 'A2', 'E2', 'A2',
        'D3', 'D3', 'A2', 'D3', 'G2', 'G2', 'B2', 'G2',
        'E3', 'E3', 'B2', 'E3', 'A2', 'A2', 'E2', 'A2',
        'D3', 'D3', 'A2', 'D3', 'G2', 'A2', 'B2', 'G2',
        'F2', 'F2', 'C3', 'F2', 'G2', 'G2', 'D3', 'G2',
        'E2', 'E2', 'B2', 'E2', 'A2', 'A2', 'E2', 'A2',
        'D3', 'D3', 'A2', 'D3', 'G2', 'G2', 'D3', 'G2',
        'C3', 'G2', 'E2', 'C2', 'G2', 'B2', 'D3', 'G2'
      ];

      const lead = leadPattern[step];
      if (lead) {
        this._playMarimba(n(lead), time, 0.22, 0.24);
      }

      if (step % 2 === 0) {
        this._playBass(n(bassRoots[step]), time, 0.28, 0.28, false);
      }

      // 2拍・4拍裏で軽快ブラスヒット＆タンバリン
      if (step % 8 === 2 || step % 8 === 6) {
        this._playBrass(n(lead || 'G4') - 12, time, 0.14, 0.11);
        this._playDrum('snare', time, 0.08);
      }
      if (step % 4 === 0) {
        this._playDrum('kick', time, 0.16);
      }
      if (step % 2 === 1) {
        this._playDrum('hat', time, 0.035);
      }
    }

    // ----------------------------------------------------------------------
    // 楽曲2：フィーバー時「ボーナスステージ」(144 BPM / 16分音符×128)
    // ----------------------------------------------------------------------
    _playFeverStep(step, time) {
      const lead16 = [
        'F5', null, 'A5', null, 'C6', null, 'D6', null, null, null, 'C6', null, 'G5', null, null, null,
        'G5', null, 'A5', null, 'Bb5', null, 'C6', null, 'E6', null, 'D6', null, 'C6', null, null, null,
        'C6', null, 'A5', null, 'E5', null, 'A5', null, 'C6', null, 'E6', null, null, null, null, null,
        'D6', null, 'A5', null, 'F5', null, 'D5', null, 'F5', null, 'A5', null, null, null, null, null,
        'Bb5', null, 'D6', null, 'F6', null, 'D6', null, 'C6', null, 'A5', null, 'F5', null, null, null,
        'G5', null, 'Bb5', null, 'D6', null, 'C6', null, 'A5', null, 'F5', null, 'C5', null, null, null,
        'Bb5', null, 'C6', null, 'D6', null, 'E6', null, 'F6', null, 'E6', null, 'D6', null, 'C6', null,
        'F5', null, 'A5', null, 'C6', null, 'F6', null, null, null, 'C6', null, 'A5', null, 'G5', null
      ];
      const arpChords = [
        ['Bb4', 'D5', 'F5', 'A5'],
        ['C4', 'E4', 'G4', 'Bb4'],
        ['A4', 'C5', 'E5', 'G5'],
        ['D4', 'F4', 'A4', 'C5'],
        ['G4', 'Bb4', 'D5', 'F5'],
        ['C4', 'E4', 'G4', 'Bb4'],
        ['F4', 'A4', 'C5', 'E5'],
        ['F4', 'A4', 'C5', 'Eb5']
      ];
      const bassRoots = ['Bb2', 'C3', 'A2', 'D3', 'G2', 'C3', 'F2', 'F2'];
      const bar = Math.floor(step / 16);
      const sub = step % 16;

      const lead = lead16[step];
      if (lead) {
        this._playBrass(n(lead), time, 0.16, 0.22);
      }

      // 16分高速アルペジオ
      const chord = arpChords[bar];
      this._playPluck(n(chord[sub % 4]), time, 0.08, 0.085);

      // スラップベース（シンコペーション）
      if (sub === 0 || sub === 3 || sub === 6 || sub === 8 || sub === 11 || sub === 14) {
        const oct = sub === 3 || sub === 11 ? 12 : 0;
        this._playBass(n(bassRoots[bar]) + oct, time, 0.11, 0.27, true);
      }

      // タイトな4つ打ち＋16分ハット
      if (sub % 4 === 0) this._playDrum('kick', time, 0.22);
      if (sub === 4 || sub === 12) this._playDrum('snare', time, 0.14);
      if (sub % 2 === 1) this._playDrum('hat', time, 0.045);
    }

    // ----------------------------------------------------------------------
    // 効果音 & ファンファーレ
    // ----------------------------------------------------------------------
    playSe(type) {
      if (!this.enabled || !this.ensureContext()) return;
      const now = this.ctx.currentTime;

      // 爆速オート時の耳疲れ防止スロットリング
      const throttleMs = {
        tick: 65,
        coin: 75,
        cursor: 45,
        confirm: 60,
        smallWin: 120,
        midWin: 350,
        nearmiss: 350,
        jackpot: 1000,
        warp: 300
      };
      const minGap = (throttleMs[type] || 60) / 1000;
      if (this.lastSeTimes[type] && now - this.lastSeTimes[type] < minGap) {
        return;
      }
      this.lastSeTimes[type] = now;

      if (type === 'cursor') {
        this._tone('triangle', 740, 880, now, 0.045, 0.16);
      } else if (type === 'confirm') {
        this._tone('triangle', 523.25, 659.25, now, 0.06, 0.22);
        this._tone('triangle', 783.99, 1046.5, now + 0.045, 0.09, 0.2);
      } else if (type === 'cancel') {
        this._tone('triangle', 440, 293.66, now, 0.08, 0.2);
      } else if (type === 'tick') {
        this._tone('square', 980, 720, now, 0.025, 0.07);
      } else if (type === 'coin') {
        // 7等/6等の軽快なコインSE
        this._tone('sine', 987.77, 987.77, now, 0.05, 0.18);
        this._tone('sine', 1318.51, 1318.51, now + 0.045, 0.12, 0.18);
      } else if (type === 'smallWin') {
        // 5等 1万円 プチジングル
        const seq = [523.25, 659.25, 783.99, 1046.5];
        seq.forEach((f, idx) => {
          this._tone('triangle', f, f, now + idx * 0.065, 0.14, 0.26);
        });
      } else if (type === 'nearmiss') {
        // ニアミス「うわっ！」
        this._tone('sawtooth', 587.33, 392.0, now, 0.16, 0.18);
        this._tone('sawtooth', 392.0, 293.66, now + 0.14, 0.22, 0.16);
      } else if (type === 'midWin') {
        // 組違い・4等ファンファーレ（小）
        this.duckingUntil = now + 1.8;
        const notes = [587.33, 739.99, 880.0, 1174.66];
        notes.forEach((f, idx) => {
          this._playBrass(62 + idx * 4, now + idx * 0.09, 0.28, 0.24, this.seGain);
          this._tone('sine', f * 2, f * 2, now + idx * 0.09, 0.24, 0.14);
        });
      } else if (type === 'warp') {
        // タイムマシンワープ音
        for (let i = 0; i < 12; i++) {
          this._tone('sine', 300 + i * 95, 360 + i * 100, now + i * 0.035, 0.07, 0.18);
        }
      } else if (type === 'jackpot') {
        this._playJackpotFanfare(now);
      }
    }

    _tone(wave, fStart, fEnd, time, dur, gainVal) {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      o.type = wave;
      o.frequency.setValueAtTime(fStart, time);
      if (fEnd !== fStart) {
        o.frequency.exponentialRampToValueAtTime(Math.max(30, fEnd), time + dur);
      }
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gainVal, time + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      o.connect(env);
      env.connect(this.seGain);
      o.start(time);
      o.stop(time + dur + 0.02);
    }

    /**
     * 楽曲3：3等以上・1等・10億円「豪華ロイヤルファンファーレ」(Bb Major)
     */
    _playJackpotFanfare(now) {
      this.duckingUntil = now + 5.2;

      // 1) ハープ上昇グリッサンド
      const harpNotes = ['Bb3', 'C4', 'D4', 'F4', 'G4', 'Bb4', 'C5', 'D5', 'F5', 'G5', 'Bb5'];
      harpNotes.forEach((nm, idx) => {
        this._playMarimba(n(nm), now + idx * 0.035, 0.35, 0.22, this.seGain);
      });

      // 2) ティンパニロール導入
      for (let i = 0; i < 7; i++) {
        this._tone('sine', 110, 72, now + i * 0.09, 0.1, 0.24);
      }

      // 3) 3声トランペットファンファーレ (0.65s〜)
      const t0 = now + 0.65;
      const melody = [
        { note: 'F5', at: 0.0, dur: 0.24 },
        { note: 'F5', at: 0.26, dur: 0.12 },
        { note: 'F5', at: 0.4, dur: 0.18 },
        { note: 'Bb5', at: 0.6, dur: 0.44 },
        { note: 'G5', at: 1.08, dur: 0.22 },
        { note: 'A5', at: 1.32, dur: 0.22 },
        { note: 'Bb5', at: 1.56, dur: 0.44 },
        { note: 'C6', at: 2.04, dur: 0.22 },
        { note: 'D6', at: 2.28, dur: 0.22 },
        { note: 'Eb6', at: 2.52, dur: 0.24 },
        { note: 'F6', at: 2.8, dur: 1.5 }
      ];
      melody.forEach((m) => {
        const midi = n(m.note);
        this._playBrass(midi, t0 + m.at, m.dur, 0.26, this.seGain);
        this._playBrass(midi - 5, t0 + m.at, m.dur, 0.15, this.seGain);
        this._playBrass(midi - 12, t0 + m.at, m.dur, 0.15, this.seGain);
      });

      // 4) 解決点の黄金FMチャイム＆シンバル
      const tPeak = t0 + 2.8;
      this._playGoldChime(mtof(n('Bb5')), tPeak, 2.0);
      this._playGoldChime(mtof(n('F6')), tPeak + 0.08, 2.0);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 5200;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.32, tPeak);
        env.gain.exponentialRampToValueAtTime(0.001, tPeak + 1.4);
        src.connect(bp);
        bp.connect(env);
        env.connect(this.seGain);
        src.start(tPeak);
        src.stop(tPeak + 1.5);
      }
    }

    _playGoldChime(freq, time, dur) {
      const ctx = this.ctx;
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      car.type = 'sine';
      mod.type = 'sine';
      car.frequency.setValueAtTime(freq, time);
      mod.frequency.setValueAtTime(freq * 2.756, time);
      modGain.gain.setValueAtTime(freq * 1.4, time);
      modGain.gain.exponentialRampToValueAtTime(1, time + dur * 0.6);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.28, time + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      mod.connect(modGain);
      modGain.connect(car.frequency);
      car.connect(env);
      env.connect(this.seGain);
      car.start(time);
      mod.start(time);
      car.stop(time + dur + 0.05);
      mod.stop(time + dur + 0.05);
    }
  }

  LotterySim.Audio = new SfcAudioEngine();
})(typeof window !== 'undefined' ? window : globalThis);

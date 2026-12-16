/**
 * 宝くじシミュレーター ～夢の10億円～
 * 16bit SFC風 Canvas大抽選会ステージ・収束グラフ・ドット絵宝くじ券描画
 */
(function (global) {
  'use strict';

  const LotterySim = (global.LotterySim = global.LotterySim || {});

  function pad2(v) {
    return String(v).padStart(2, '0');
  }

  function pad6(v) {
    return String(v).padStart(6, '0');
  }

  function formatYenShort(val) {
    if (val >= 100000000) {
      const oku = val / 100000000;
      return `${Number.isInteger(oku) ? oku : oku.toFixed(1)}億円`;
    }
    if (val >= 10000) {
      return `${Math.round(val / 10000).toLocaleString('ja-JP')}万円`;
    }
    return `${val.toLocaleString('ja-JP')}円`;
  }

  class StageRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.time = 0;
      this.wheelAngle = 0;
      this.wheelSpeed = 0.012;
      this.targetWheelSpeed = 0.012;

      this.mood = 'idle'; // 'idle' | 'spinning' | 'win_small' | 'win_mid' | 'win_jackpot' | 'nearmiss' | 'broke'
      this.moodTimer = 0;
      this.cutInTimer = 0;
      this.cutInLabel = '';
      this.cutInSub = '';
      this.bannerTitle = '年末ジャンボ大抽選会！';

      this.confetti = [];
      this._initAmbientConfetti();

      // Nano Banana 生成16bit SFCアセットの非同期プリロード
      this.sprites = {};
      this._loadSprites();
    }

    _loadSprites() {
      const assets = {
        bg: './assets/images/stage_bg.png',
        salesLady: './assets/images/sales_lady.png',
        manekiNeko: './assets/images/maneki_neko.png',
        buyerHappy: './assets/images/buyer_happy.png',
        buyerSad: './assets/images/buyer_sad.png'
      };
      Object.keys(assets).forEach((key) => {
        const img = new Image();
        img.src = assets[key];
        this.sprites[key] = img;
      });
    }

    _isReady(img) {
      return Boolean(img && img.complete && img.naturalWidth > 0);
    }

    _initAmbientConfetti() {
      const colors = ['#ff5f7e', '#ffd93d', '#6bcB77', '#4d96ff', '#ffffff', '#ff9f43'];
      for (let i = 0; i < 36; i++) {
        this.confetti.push({
          x: Math.random() * 560,
          y: Math.random() * 240,
          vx: (Math.random() - 0.5) * 0.4,
          vy: 0.35 + Math.random() * 0.65,
          size: 3 + Math.floor(Math.random() * 4),
          color: colors[i % colors.length],
          rot: Math.random() * Math.PI * 2,
          burst: false
        });
      }
    }

    spawnBurstConfetti(count) {
      const colors = ['#ffe066', '#ff5f7e', '#6bcB77', '#4d96ff', '#ff9f43', '#ffffff'];
      for (let i = 0; i < count; i++) {
        this.confetti.push({
          x: 100 + Math.random() * 360,
          y: 20 + Math.random() * 80,
          vx: (Math.random() - 0.5) * 3.8,
          vy: -1.5 + Math.random() * 3.5,
          size: 4 + Math.floor(Math.random() * 5),
          color: colors[i % colors.length],
          rot: Math.random() * Math.PI * 2,
          burst: true
        });
      }
      if (this.confetti.length > 220) {
        this.confetti = this.confetti.slice(this.confetti.length - 220);
      }
    }

    setBannerTitle(title) {
      this.bannerTitle = title || '年末ジャンボ大抽選会！';
    }

    setAutoSpinning(isSpinning) {
      if (isSpinning) {
        this.targetWheelSpeed = 0.28;
        if (this.mood !== 'win_jackpot') {
          this.mood = 'spinning';
        }
      } else {
        this.targetWheelSpeed = 0.012;
        if (this.mood === 'spinning') {
          this.mood = 'idle';
        }
      }
    }

    triggerOutcome(fxTier, options) {
      const opts = options || {};
      this.wheelSpeed = Math.max(this.wheelSpeed, 0.24);

      if (fxTier === 'jackpot') {
        this.mood = 'win_jackpot';
        this.moodTimer = 5.0;
        this.cutInTimer = 2.6;
        this.cutInLabel = opts.isTenBillion
          ? '★ 夢の10億円 同時当選！！ ★'
          : `★ ${opts.headline || '超高額当選！！'} ★`;
        this.cutInSub = opts.subline || '伝説の大当たり達成！';
        this.spawnBurstConfetti(140);
      } else if (fxTier === 'mid') {
        this.mood = opts.isNearMiss ? 'nearmiss' : 'win_mid';
        this.moodTimer = 3.2;
        this.spawnBurstConfetti(65);
      } else if (fxTier === 'small') {
        this.mood = 'win_small';
        this.moodTimer = 2.2;
        this.spawnBurstConfetti(22);
      } else if (opts.isNearMiss) {
        this.mood = 'nearmiss';
        this.moodTimer = 2.6;
      } else if (opts.isBroke) {
        this.mood = 'broke';
        this.moodTimer = 3.5;
      }
    }

    update(dt) {
      this.time += dt;
      if (this.moodTimer > 0) {
        this.moodTimer -= dt;
        if (this.moodTimer <= 0 && this.targetWheelSpeed < 0.05) {
          this.mood = 'idle';
        }
      }
      if (this.cutInTimer > 0) {
        this.cutInTimer = Math.max(0, this.cutInTimer - dt);
      }

      this.wheelSpeed += (this.targetWheelSpeed - this.wheelSpeed) * Math.min(1, dt * 6);
      this.wheelAngle = (this.wheelAngle + this.wheelSpeed * (dt * 60)) % (Math.PI * 2);

      // 紙吹雪更新
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const p = this.confetti[i];
        p.x += p.vx * (dt * 60);
        p.y += p.vy * (dt * 60);
        p.rot += 0.08 * (dt * 60);
        if (p.burst) {
          p.vy += 0.04 * (dt * 60);
        }
        if (p.y > 260) {
          if (p.burst) {
            this.confetti.splice(i, 1);
          } else {
            p.y = -8;
            p.x = Math.random() * 560;
          }
        }
      }
    }

    render() {
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = true;

      // 1) 背景ステージ（Nano Banana 16bit SFC背景 / ロード前はコード背景）
      if (this._isReady(this.sprites.bg)) {
        ctx.drawImage(this.sprites.bg, 0, 0, W, H);
        this._drawBannerTextOnly(ctx, W);
      } else {
        const wallGrad = ctx.createLinearGradient(0, 0, 0, 235);
        wallGrad.addColorStop(0, '#f3dfa8');
        wallGrad.addColorStop(0.55, '#e8ca85');
        wallGrad.addColorStop(1, '#cfa45a');
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, W, H);
        this._drawGarland(ctx, W);
        this._drawBalloon(ctx, 78, 72 + Math.sin(this.time * 2.1) * 4, '#6bd17c', 20);
        this._drawBalloon(ctx, 102, 86 + Math.cos(this.time * 1.9) * 3, '#ff7796', 18);
        this._drawBalloon(ctx, 470, 86 + Math.sin(this.time * 1.8) * 3, '#57b8ff', 18);
        this._drawBalloon(ctx, 492, 68 + Math.cos(this.time * 2.3) * 4, '#ffd94a', 20);
        this._drawCurtains(ctx, W, H);
        this._drawHeaderSign(ctx, W);
        this._drawCounter(ctx, W, H);
        this._drawRegister(ctx, 478, 208);
      }

      // 2) 紙吹雪パーティクル
      this._drawConfetti(ctx);

      // 3) 右：販売員のお姉さん（カウンター奥に配置）
      if (this._isReady(this.sprites.salesLady)) {
        this._drawSalesLadySprite(ctx);
      } else {
        this._drawSalesLady(ctx, 408, 178);
      }

      // 4) 中央：0〜9矢車風ルーレット（60fps回転）
      this._drawRoulette(ctx, 240, 158);

      // 5) 左：招き猫（カウンター左上に配置）
      if (this._isReady(this.sprites.manekiNeko)) {
        this._drawManekiNekoSprite(ctx);
      } else {
        this._drawManekiNeko(ctx, 92, 208);
      }

      // 6) 右下手前：サラリーマン購入者（感情連動スプライト切替）
      if (this._isReady(this.sprites.buyerHappy) && this._isReady(this.sprites.buyerSad)) {
        this._drawBuyerSprite(ctx);
      } else {
        this._drawBuyer(ctx, 488, 278);
      }

      // 7) 超特別演出：暗転＆集中線＆黄金カットイン
      if (this.cutInTimer > 0) {
        this._drawJackpotCutIn(ctx, W, H);
      }
    }

    _drawBannerTextOnly(ctx, W) {
      ctx.save();
      ctx.font = 'bold 21px "DotGothic16", "MS Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const y = 43;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#3b0b0d';
      ctx.strokeText(this.bannerTitle, W / 2, y);
      ctx.fillStyle = '#fff5bd';
      ctx.fillText(this.bannerTitle, W / 2, y);
      ctx.restore();
    }

    _drawSalesLadySprite(ctx) {
      const img = this.sprites.salesLady;
      const isHappy =
        this.mood === 'win_small' || this.mood === 'win_mid' || this.mood === 'win_jackpot';
      const bounce = isHappy
        ? -Math.abs(Math.sin(this.time * 10)) * 7
        : Math.sin(this.time * 2.6) * 1.4;

      const drawH = 152;
      const drawW = Math.round(drawH * (img.naturalWidth / img.naturalHeight));
      const dx = 398 - drawW / 2;
      const dy = 247 - drawH + bounce;

      ctx.save();
      // カウンター天板ラインで下端をクリップして「カウンターの向こうに立っている」奥行きを演出
      ctx.beginPath();
      ctx.rect(0, 0, this.canvas.width, 247);
      ctx.clip();
      if (this.mood === 'win_jackpot') {
        ctx.shadowColor = '#ffe066';
        ctx.shadowBlur = 14;
      }
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    }

    _drawManekiNekoSprite(ctx) {
      const img = this.sprites.manekiNeko;
      const isGold = this.mood === 'win_mid' || this.mood === 'win_jackpot';
      const isSpin = this.mood === 'spinning';
      const tilt = isGold
        ? Math.sin(this.time * 9) * 0.06
        : isSpin
          ? Math.sin(this.time * 6) * 0.035
          : Math.sin(this.time * 2.2) * 0.015;

      const drawH = 104;
      const drawW = Math.round(drawH * (img.naturalWidth / img.naturalHeight));
      const cx = 102;
      const bottomY = 264;

      ctx.save();
      ctx.translate(cx, bottomY);
      ctx.rotate(tilt);
      if (isGold) {
        ctx.shadowColor = '#ffd94a';
        ctx.shadowBlur = 20;
      }
      ctx.drawImage(img, -drawW / 2, -drawH, drawW, drawH);
      ctx.restore();
    }

    _drawBuyerSprite(ctx) {
      const isSad = this.mood === 'nearmiss' || this.mood === 'broke';
      const img = isSad ? this.sprites.buyerSad : this.sprites.buyerHappy;

      let jumpY = 0;
      let shakeX = 0;
      let tilt = 0;
      if (this.mood === 'win_jackpot') {
        jumpY = -Math.abs(Math.sin(this.time * 10)) * 22;
        tilt = Math.sin(this.time * 8) * 0.12;
      } else if (this.mood === 'win_mid' || this.mood === 'win_small') {
        jumpY = -Math.abs(Math.sin(this.time * 8)) * 12;
      } else if (isSad) {
        shakeX = Math.sin(this.time * 26) * 1.8;
      } else if (this.mood === 'spinning') {
        jumpY = -Math.abs(Math.sin(this.time * 5)) * 4;
      } else {
        jumpY = Math.sin(this.time * 2.5) * 1.5;
      }

      const drawH = isSad ? 84 : 92;
      const drawW = Math.round(drawH * (img.naturalWidth / img.naturalHeight));
      const cx = 492 + shakeX;
      const bottomY = 318 + jumpY;

      ctx.save();
      ctx.translate(cx, bottomY);
      ctx.rotate(tilt);
      if (this.mood === 'win_jackpot') {
        ctx.shadowColor = '#ffe066';
        ctx.shadowBlur = 14;
      }
      ctx.drawImage(img, -drawW / 2, -drawH, drawW, drawH);
      ctx.restore();
    }

    _drawGarland(ctx, W) {
      const colors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#ffffff'];
      ctx.strokeStyle = '#6c3f1d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, 26);
      ctx.quadraticCurveTo(W / 2, 54, W - 40, 26);
      ctx.stroke();

      for (let i = 0; i < 15; i++) {
        const t = (i + 1) / 16;
        const x = 40 + (W - 80) * t;
        const y = 26 + 4 * t * (1 - t) * 28;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.moveTo(x - 10, y);
        ctx.lineTo(x + 10, y);
        ctx.lineTo(x, y + 18);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    _drawBalloon(ctx, x, y, color, r) {
      ctx.save();
      ctx.strokeStyle = '#8b6e4e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + r);
      ctx.quadraticCurveTo(x - 4, y + r + 24, x + 2, y + r + 52);
      ctx.stroke();

      const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 2, x, y, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, color);
      grad.addColorStop(1, '#333344');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawConfetti(ctx) {
      for (let i = 0; i < this.confetti.length; i++) {
        const p = this.confetti[i];
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
    }

    _drawCurtains(ctx, W, H) {
      function drawSide(isRight) {
        const dir = isRight ? -1 : 1;
        const edgeX = isRight ? W : 0;
        const grad = ctx.createLinearGradient(edgeX, 0, edgeX + dir * 70, 0);
        grad.addColorStop(0, '#6a0f18');
        grad.addColorStop(0.5, '#a81c28');
        grad.addColorStop(1, '#5d0d14');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(edgeX, 0);
        ctx.lineTo(edgeX + dir * 68, 0);
        ctx.quadraticCurveTo(edgeX + dir * 48, 125, edgeX + dir * 32, 175);
        ctx.lineTo(edgeX + dir * 56, H);
        ctx.lineTo(edgeX, H);
        ctx.closePath();
        ctx.fill();

        // ドレープ縦線
        ctx.strokeStyle = 'rgba(40, 4, 8, 0.55)';
        ctx.lineWidth = 3;
        for (let k = 1; k <= 3; k++) {
          ctx.beginPath();
          ctx.moveTo(edgeX + dir * k * 14, 0);
          ctx.quadraticCurveTo(edgeX + dir * (k * 12), 130, edgeX + dir * (k * 11), H);
          ctx.stroke();
        }

        // 金のタッセル紐
        ctx.strokeStyle = '#ffd55a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(edgeX, 170);
        ctx.quadraticCurveTo(edgeX + dir * 24, 182, edgeX + dir * 36, 175);
        ctx.stroke();
      }

      drawSide(false);
      drawSide(true);
    }

    _drawHeaderSign(ctx, W) {
      const boxW = 318;
      const boxH = 38;
      const bx = (W - boxW) / 2;
      const by = 8;

      // 木枠外縁
      ctx.fillStyle = '#5c3416';
      ctx.fillRect(bx - 4, by - 4, boxW + 8, boxH + 8);
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx - 2, by - 2, boxW + 4, boxH + 4);

      const bg = ctx.createLinearGradient(0, by, 0, by + boxH);
      bg.addColorStop(0, '#c4242b');
      bg.addColorStop(1, '#821118');
      ctx.fillStyle = bg;
      ctx.fillRect(bx, by, boxW, boxH);

      ctx.font = 'bold 21px "DotGothic16", "MS Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#240507';
      ctx.fillText(this.bannerTitle, W / 2 + 2, by + boxH / 2 + 2);
      ctx.fillStyle = '#fff5bd';
      ctx.fillText(this.bannerTitle, W / 2, by + boxH / 2);
    }

    _drawCounter(ctx, W, H) {
      // カウンター天板
      const topY = 232;
      const deskGrad = ctx.createLinearGradient(0, topY, 0, topY + 24);
      deskGrad.addColorStop(0, '#d89b56');
      deskGrad.addColorStop(0.5, '#b87635');
      deskGrad.addColorStop(1, '#8a5220');
      ctx.fillStyle = deskGrad;
      ctx.fillRect(36, topY, W - 72, 22);
      ctx.strokeStyle = '#4e2a0c';
      ctx.lineWidth = 2;
      ctx.strokeRect(36, topY, W - 72, 22);

      // 紅白幕（カウンター下部）
      const stripeCount = 14;
      const areaW = W - 84;
      const sw = areaW / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#c92a2a' : '#f4efe6';
        ctx.fillRect(42 + i * sw, topY + 22, sw + 0.5, H - (topY + 22));
      }
      // 紅白幕上縁の影
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(42, topY + 22, areaW, 6);
    }

    _drawManekiNeko(ctx, cx, baseY) {
      ctx.save();
      const isGold = this.mood === 'win_mid' || this.mood === 'win_jackpot';
      const isBroke = this.mood === 'broke';

      if (isGold) {
        ctx.shadowColor = '#ffe066';
        ctx.shadowBlur = 18;
      }

      // 赤い座布団
      ctx.fillStyle = '#b91c28';
      ctx.strokeStyle = '#ffd55a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 34, baseY + 10, 68, 18, 6);
      ctx.fill();
      ctx.stroke();

      // 体
      ctx.fillStyle = isGold ? '#ffe375' : '#fffdf7';
      ctx.strokeStyle = '#2d241c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 12, 22, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 頭
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 44, 21, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 耳（左・右）
      ctx.beginPath();
      ctx.moveTo(cx - 18, baseY - 54);
      ctx.lineTo(cx - 19, baseY - 69);
      ctx.lineTo(cx - 6, baseY - 59);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx + 18, baseY - 54);
      ctx.lineTo(cx + 19, baseY - 69);
      ctx.lineTo(cx + 6, baseY - 59);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 耳の内側ピンク
      ctx.fillStyle = '#ff92a5';
      ctx.beginPath();
      ctx.moveTo(cx - 15, baseY - 56);
      ctx.lineTo(cx - 16, baseY - 64);
      ctx.lineTo(cx - 9, baseY - 58);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 15, baseY - 56);
      ctx.lineTo(cx + 16, baseY - 64);
      ctx.lineTo(cx + 9, baseY - 58);
      ctx.fill();

      // 三毛模様（額）
      ctx.fillStyle = '#d97736';
      ctx.beginPath();
      ctx.ellipse(cx - 10, baseY - 56, 6, 4, -0.3, 0, Math.PI * 2);
      ctx.fill();

      // 目・口
      ctx.strokeStyle = '#2d241c';
      ctx.lineWidth = 2;
      const eyeOffset = isBroke ? -4 : 0;
      if (isGold) {
        // にっこりアーチ目
        ctx.beginPath();
        ctx.arc(cx - 8, baseY - 44, 4, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 8, baseY - 44, 4, Math.PI, 0);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#2d241c';
        ctx.beginPath();
        ctx.arc(cx - 8 + eyeOffset, baseY - 45, 2.5, 0, Math.PI * 2);
        ctx.arc(cx + 8 + eyeOffset, baseY - 45, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // 鼻＆ω口
      ctx.fillStyle = '#e04f5f';
      ctx.beginPath();
      ctx.arc(cx + eyeOffset, baseY - 41, 2, 0, Math.PI * 2);
      ctx.fill();

      // 赤い首輪＆金の鈴
      ctx.fillStyle = '#d92638';
      ctx.fillRect(cx - 15, baseY - 28, 30, 5);
      ctx.fillStyle = '#ffd54a';
      ctx.beginPath();
      ctx.arc(cx, baseY - 23, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 招き手（左前足：手招きアニメ）
      const pawWave = this.mood === 'spinning' || isGold ? Math.sin(this.time * 10) * 6 : Math.sin(this.time * 3) * 2.5;
      ctx.fillStyle = isGold ? '#ffe375' : '#fffdf7';
      ctx.beginPath();
      ctx.ellipse(cx - 21, baseY - 26 + pawWave, 7, 11, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 「招福」小判
      ctx.fillStyle = '#ffcf33';
      ctx.beginPath();
      ctx.ellipse(cx + 5, baseY - 4, 11, 15, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5c3b00';
      ctx.font = 'bold 9px "DotGothic16", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('招福', cx + 5, baseY - 3);

      ctx.restore();
    }

    _drawRoulette(ctx, cx, cy) {
      ctx.save();
      const R = 74;

      // 木製＆金属のA字スタンド
      ctx.strokeStyle = '#4e5d73';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 52, cy + 88);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 52, cy + 88);
      ctx.stroke();

      // 操作台座
      ctx.fillStyle = '#8b9bb4';
      ctx.strokeStyle = '#2d3748';
      ctx.lineWidth = 2;
      ctx.fillRect(cx + 54, cy + 72, 44, 14);
      ctx.strokeRect(cx + 54, cy + 72, 44, 14);
      ctx.fillStyle = this.mood === 'spinning' ? '#ff4d4d' : '#ffd54a';
      ctx.fillRect(cx + 62, cy + 68, 12, 4);

      // 回転円盤（10セクター: 0〜9）
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.wheelAngle);

      const segAngle = (Math.PI * 2) / 10;
      for (let i = 0; i < 10; i++) {
        const a0 = -Math.PI / 2 + i * segAngle - segAngle / 2;
        const a1 = a0 + segAngle;
        ctx.fillStyle = i % 2 === 0 ? '#ffda66' : '#d63434';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, a0, a1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5c3416';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // 数字 0..9
        const midA = (a0 + a1) / 2;
        const tx = Math.cos(midA) * (R * 0.72);
        const ty = Math.sin(midA) * (R * 0.72);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(midA + Math.PI / 2);
        ctx.fillStyle = i % 2 === 0 ? '#4a1b0d' : '#fff8dc';
        ctx.font = 'bold 16px "DotGothic16", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i), 0, 0);
        ctx.restore();
      }

      // 外周リング（ピン飾り）
      ctx.strokeStyle = '#9e6224';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 10; i++) {
        const pa = i * segAngle;
        ctx.fillStyle = '#ffe97d';
        ctx.beginPath();
        ctx.arc(Math.cos(pa) * R, Math.sin(pa) * R, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 中央の固定ハブ
      ctx.fillStyle = '#c0cad8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 上部の当選矢印ポインター
      ctx.fillStyle = '#ffe066';
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - R - 11);
      ctx.lineTo(cx + 10, cy - R - 11);
      ctx.lineTo(cx, cy - R + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    _drawRegister(ctx, x, y) {
      ctx.save();
      ctx.fillStyle = '#cdd6e4';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.fillRect(x, y, 42, 24);
      ctx.strokeRect(x, y, 42, 24);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x + 6, y - 16, 30, 16);
      ctx.strokeRect(x + 6, y - 16, 30, 16);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 10, y - 13, 22, 8);
      ctx.fillStyle = '#5bf07a';
      ctx.font = 'bold 7px monospace';
      ctx.fillText('777', x + 13, y - 7);
      ctx.restore();
    }

    _drawSalesLady(ctx, cx, baseY) {
      ctx.save();
      const bounce =
        this.mood === 'win_small' || this.mood === 'win_mid' || this.mood === 'win_jackpot'
          ? Math.abs(Math.sin(this.time * 9)) * -6
          : Math.sin(this.time * 2.5) * 1.2;
      ctx.translate(0, bounce);

      // 髪（後ろ）
      ctx.fillStyle = '#5c3318';
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 26, 22, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      // 赤い制服ジャケット
      ctx.fillStyle = '#cf2a37';
      ctx.strokeStyle = '#3a0d12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 22, baseY - 2, 44, 56, 8);
      ctx.fill();
      ctx.stroke();

      // 白い襟＆リボン
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx - 12, baseY - 2);
      ctx.lineTo(cx, baseY + 14);
      ctx.lineTo(cx + 12, baseY - 2);
      ctx.closePath();
      ctx.fill();

      // 金ボタン
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(cx, baseY + 24, 2.5, 0, Math.PI * 2);
      ctx.arc(cx, baseY + 36, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // 顔
      ctx.fillStyle = '#ffdfc4';
      ctx.strokeStyle = '#5c3318';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 24, 17, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 前髪
      ctx.fillStyle = '#5c3318';
      ctx.beginPath();
      ctx.arc(cx, baseY - 29, 17, Math.PI, 0);
      ctx.fill();

      // 赤い帽子
      ctx.fillStyle = '#d92638';
      ctx.strokeStyle = '#3a0d12';
      ctx.beginPath();
      ctx.roundRect(cx - 16, baseY - 54, 32, 16, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(cx - 15, baseY - 41, 30, 3);

      // 表情（目・頬・口）
      ctx.fillStyle = '#ff98a8';
      ctx.beginPath();
      ctx.ellipse(cx - 9, baseY - 19, 3.5, 2, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 9, baseY - 19, 3.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#3d1e0d';
      ctx.lineWidth = 2;
      if (this.mood === 'nearmiss' || this.mood === 'broke') {
        // 驚き目
        ctx.beginPath();
        ctx.arc(cx - 6, baseY - 24, 2.5, 0, Math.PI * 2);
        ctx.arc(cx + 6, baseY - 24, 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, baseY - 14, 3, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // にっこり笑顔
        ctx.beginPath();
        ctx.arc(cx - 6, baseY - 23, 3.5, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 6, baseY - 23, 3.5, Math.PI, 0);
        ctx.stroke();
        ctx.fillStyle = '#e85d75';
        ctx.beginPath();
        ctx.arc(cx, baseY - 16, 4.5, 0, Math.PI);
        ctx.fill();
      }

      // 拍手する両手
      const clap =
        this.mood === 'win_small' || this.mood === 'win_mid' || this.mood === 'win_jackpot'
          ? Math.abs(Math.sin(this.time * 14)) * 5
          : 0;
      ctx.fillStyle = '#ffdfc4';
      ctx.strokeStyle = '#5c3318';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cx - 5 - clap, baseY + 19, 5, 7, 0.3, 0, Math.PI * 2);
      ctx.ellipse(cx + 5 + clap, baseY + 19, 5, 7, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    _drawBuyer(ctx, cx, baseY) {
      ctx.save();
      let jumpY = 0;
      let tilt = 0;
      if (this.mood === 'win_jackpot') {
        jumpY = -Math.abs(Math.sin(this.time * 9)) * 18;
        tilt = Math.sin(this.time * 7) * 0.14;
      } else if (this.mood === 'win_mid' || this.mood === 'win_small') {
        jumpY = -Math.abs(Math.sin(this.time * 7)) * 10;
      } else if (this.mood === 'nearmiss' || this.mood === 'broke') {
        jumpY = 8; // 膝落ち
      }

      ctx.translate(cx, baseY + jumpY);
      ctx.rotate(tilt);

      // 紺スーツ体
      ctx.fillStyle = '#254275';
      ctx.strokeStyle = '#0d1930';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -10, 28, 30, 5);
      ctx.fill();
      ctx.stroke();

      // 白シャツ＆ネクタイ
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-4, -9, 8, 12);
      ctx.fillStyle = '#d93636';
      ctx.fillRect(-1.5, -7, 3, 12);

      // 両腕（喜び時はバンザイ）
      const armUp =
        this.mood === 'win_small' || this.mood === 'win_mid' || this.mood === 'win_jackpot';
      ctx.strokeStyle = '#254275';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-13, -4);
      ctx.lineTo(-22, armUp ? -22 : 6);
      ctx.moveTo(13, -4);
      ctx.lineTo(22, armUp ? -22 : 6);
      ctx.stroke();

      // 宝くじ券（左手）
      ctx.fillStyle = '#fff3b0';
      ctx.strokeStyle = '#a67614';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-30, armUp ? -32 : -2, 12, 16);
      ctx.strokeRect(-30, armUp ? -32 : -2, 12, 16);

      // 頭
      ctx.fillStyle = this.mood === 'broke' ? '#d7e3f4' : '#ffdfc4';
      ctx.strokeStyle = '#2d1c10';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -24, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 黒髪
      ctx.fillStyle = '#1e2430';
      ctx.beginPath();
      ctx.arc(0, -28, 14, Math.PI, 0);
      ctx.fill();

      // 表情
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 2;
      if (this.mood === 'nearmiss' || this.mood === 'broke') {
        // ＞＜ 目と滝汗
        ctx.beginPath();
        ctx.moveTo(-8, -26);
        ctx.lineTo(-3, -24);
        ctx.lineTo(-8, -22);
        ctx.moveTo(8, -26);
        ctx.lineTo(3, -24);
        ctx.lineTo(8, -22);
        ctx.stroke();

        // 青い汗
        ctx.fillStyle = '#60a5fa';
        ctx.beginPath();
        ctx.ellipse(12, -26, 2.5, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#1e2430';
        ctx.beginPath();
        ctx.arc(-5, -24, 1.8, 0, Math.PI * 2);
        ctx.arc(5, -24, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e04f5f';
        ctx.beginPath();
        ctx.arc(0, -18, 4, 0, Math.PI);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawJackpotCutIn(ctx, W, H) {
      ctx.save();
      const alpha = Math.min(0.82, this.cutInTimer * 0.6);
      ctx.fillStyle = `rgba(6, 10, 24, ${alpha})`;
      ctx.fillRect(0, 0, W, H);

      // SFC必殺技風の回転集中線
      const cx = W / 2;
      const cy = H / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.time * 2.2);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 224, 102, 0.36)' : 'rgba(255, 110, 160, 0.22)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 360, a, a + 0.08);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 中央のゴールドバナー
      const boxH = 86;
      const boxY = cy - boxH / 2;
      const grad = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
      grad.addColorStop(0, '#4f2400');
      grad.addColorStop(0.5, '#995c00');
      grad.addColorStop(1, '#3b1800');
      ctx.fillStyle = grad;
      ctx.fillRect(16, boxY, W - 32, boxH);
      ctx.strokeStyle = '#ffe666';
      ctx.lineWidth = 4;
      ctx.strokeRect(16, boxY, W - 32, boxH);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#ffe066';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#fff8bd';
      ctx.font = 'bold 26px "DotGothic16", "MS Gothic", sans-serif';
      ctx.fillText(this.cutInLabel, cx, cy - 12);

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#8ef5a8';
      ctx.font = 'bold 15px "DotGothic16", "MS Gothic", sans-serif';
      ctx.fillText(this.cutInSub, cx, cy + 20);

      ctx.restore();
    }
  }

  /**
   * Y画面用：大数の法則・実測回収率収束グラフ描画
   */
  function renderConvergenceChart(canvas, history, lottery) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = '#071226';
    ctx.fillRect(0, 0, W, H);

    const padL = 54;
    const padR = 20;
    const padT = 18;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const theoPct = lottery.theoreticalRTP * 100;
    const realPct = lottery.realisticRTP * 100;

    // Y軸最大値の自動調整（通常 0〜120%、大勝ち時はスケール拡大）
    let maxY = 120;
    if (history && history.length > 0) {
      const peak = Math.max.apply(
        null,
        history.map((p) => p.rtp)
      );
      if (peak > 110) {
        maxY = Math.min(2000, Math.ceil(peak / 50) * 50);
      }
    }

    const toY = (pct) => padT + plotH - (Math.min(maxY, Math.max(0, pct)) / maxY) * plotH;

    // グリッド線
    ctx.strokeStyle = 'rgba(92, 132, 199, 0.25)';
    ctx.lineWidth = 1;
    ctx.font = '11px "DotGothic16", monospace';
    ctx.fillStyle = '#9bb5e0';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const ticks = [0, 30, 50, 100];
    if (maxY > 120) ticks.push(maxY);
    ticks.forEach((v) => {
      const y = toY(v);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      ctx.fillText(`${v}%`, padL - 6, y);
    });

    // 30%（5〜7等のみの現実期待値）基準線
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#6bb2ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, toY(realPct));
    ctx.lineTo(W - padR, toY(realPct));
    ctx.stroke();

    // 50%（理論還元率）基準線
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padL, toY(theoPct));
    ctx.lineTo(W - padR, toY(theoPct));
    ctx.stroke();
    ctx.restore();

    if (!history || history.length === 0) {
      ctx.fillStyle = '#b8c9e8';
      ctx.textAlign = 'center';
      ctx.font = '13px "DotGothic16", sans-serif';
      ctx.fillText('購入を実行すると、実測回収率の推移グラフが表示されます', W / 2, H / 2);
      return;
    }

    // 実測回収率ライン
    ctx.strokeStyle = '#5bf07a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x =
        history.length === 1
          ? padL + plotW / 2
          : padL + (idx / (history.length - 1)) * plotW;
      const y = toY(pt.rtp);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 最新点の強調丸
    const last = history[history.length - 1];
    const lx = history.length === 1 ? padL + plotW / 2 : W - padR;
    const ly = toY(last.rtp);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fill();

    // X軸ラベル
    ctx.fillStyle = '#9bb5e0';
    ctx.textAlign = 'left';
    ctx.fillText(`${history[0].tickets.toLocaleString('ja-JP')}枚`, padL, H - 10);
    ctx.textAlign = 'right';
    ctx.fillText(`累計 ${last.tickets.toLocaleString('ja-JP')}枚`, W - padR, H - 10);
  }

  /**
   * ドット絵風・高額当選記念宝くじ券面プレビュー描画
   */
  function renderMemorialTicket(canvas, ticket, shopName) {
    if (!canvas || !ticket) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // 和紙＆黄金グラデーション券面
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fff7d6');
    bg.addColorStop(0.55, '#ffe794');
    bg.addColorStop(1, '#f7cd63');
    ctx.fillStyle = bg;
    ctx.fillRect(4, 4, W - 8, H - 8);

    // SFC風ドット縁取り
    ctx.strokeStyle = '#8b1e24';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.strokeStyle = '#b7791f';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // 左端の切り取りミシン目＆赤帯
    ctx.fillStyle = '#b91c28';
    ctx.fillRect(16, 16, 36, H - 32);
    ctx.fillStyle = '#fff5bd';
    ctx.font = 'bold 13px "DotGothic16", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('宝', 34, 62);
    ctx.fillText('く', 34, 92);
    ctx.fillText('じ', 34, 122);
    ctx.fillText('夢', 34, 152);

    // 上部ヘッダー
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b1218';
    ctx.font = 'bold 15px "DotGothic16", sans-serif';
    ctx.fillText(`第${ticket.round}回 ${ticket.lotteryName || '年末ジャンボ宝くじ'}`, 66, 38);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#4a3208';
    ctx.font = '12px "DotGothic16", sans-serif';
    ctx.fillText(`${ticket.year}年12月31日`, W - 26, 38);

    // 組・番号ボックス
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#332200';
    ctx.lineWidth = 2;
    ctx.fillRect(66, 56, W - 92, 54);
    ctx.strokeRect(66, 56, W - 92, 54);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 28px "DotGothic16", monospace';
    ctx.fillText(`${pad2(ticket.group)}組  ${pad6(ticket.number)}`, (66 + W - 26) / 2, 92);

    // 当選スタンプ
    ctx.save();
    ctx.translate(W - 88, H - 48);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#d91c2b';
    ctx.lineWidth = 3;
    ctx.strokeRect(-54, -20, 108, 40);
    ctx.fillStyle = 'rgba(217, 28, 43, 0.12)';
    ctx.fillRect(-54, -20, 108, 40);
    ctx.fillStyle = '#c81020';
    ctx.font = 'bold 13px "DotGothic16", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${ticket.rankLabel} ${formatYenShort(ticket.prize)}`, 0, 5);
    ctx.restore();

    // 売り場印字
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5c4010';
    ctx.font = '12px "DotGothic16", sans-serif';
    ctx.fillText(`発行: ${shopName || '銀座一丁目'}`, 66, H - 30);
  }

  LotterySim.Stage = {
    StageRenderer: StageRenderer,
    renderConvergenceChart: renderConvergenceChart,
    renderMemorialTicket: renderMemorialTicket
  };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * 赛博像素虚空竞技场背景（极简黑曜石微光网格 + 柔和径向雾气 + 中央能量环）
 * - 静态黑曜石底色、细密像素网格与径向雾气采用离屏缓存，单帧零额外开销。
 * - 动态层：极简中央能量环随连击渐亮缓慢旋转；击杀荡开细微霓虹波纹；卡壳闪过极淡猩红脉冲。
 */

import type { WeaponStage } from './types';

const FLOW_COLORS = ['#38bdf8', '#2dd4bf', '#c084fc', '#facc15'] as const;

interface ArenaPulseRing {
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export class DungeonBackground {
  private cacheCanvas: HTMLCanvasElement | null = null;
  private cachedWidth = 0;
  private cachedHeight = 0;

  private time = 0;
  private ringAngle = 0;
  private jamFlash = 0;
  private evolutionPulse = 0;
  private readonly pulses: ArenaPulseRing[] = [];

  /** 重建静态黑曜石微光网格离屏缓存 */
  private rebuildCache(width: number, height: number): void {
    if (!this.cacheCanvas) {
      this.cacheCanvas = document.createElement('canvas');
    }
    this.cacheCanvas.width = width;
    this.cacheCanvas.height = height;
    this.cachedWidth = width;
    this.cachedHeight = height;

    const c = this.cacheCanvas.getContext('2d');
    if (!c) return;
    c.imageSmoothingEnabled = false;

    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(cx, cy);

    // 1. 深邃黑曜石蓝黑径向渐变底色
    const bgGrad = c.createRadialGradient(cx, cy, 20, cx, cy, maxR);
    bgGrad.addColorStop(0, '#0b1120');
    bgGrad.addColorStop(0.55, '#080c16');
    bgGrad.addColorStop(1, '#050810');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

    // 2. 极柔和冷靛蓝径向雾气（增加空间景深，不抢文字视线）
    const mist = c.createRadialGradient(cx, cy, 30, cx, cy, maxR * 0.72);
    mist.addColorStop(0, 'rgba(56, 189, 248, 0.055)');
    mist.addColorStop(0.5, 'rgba(30, 58, 138, 0.04)');
    mist.addColorStop(1, 'rgba(5, 8, 16, 0)');
    c.fillStyle = mist;
    c.fillRect(0, 0, width, height);

    // 3. 细密暗蓝像素微光网格（32px 像素步进 + 交点微粒）
    const step = 32;
    const offsetX = Math.floor((width % step) / 2);
    const offsetY = Math.floor((height % step) / 2);

    c.strokeStyle = 'rgba(56, 189, 248, 0.026)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = offsetX; x <= width; x += step) {
      c.moveTo(x + 0.5, 0);
      c.lineTo(x + 0.5, height);
    }
    for (let y = offsetY; y <= height; y += step) {
      c.moveTo(0, y + 0.5);
      c.lineTo(width, y + 0.5);
    }
    c.stroke();

    // 网格交点 2x2 微光像素点（仅在中心区域附近略亮，向外自然淡出）
    for (let y = offsetY; y <= height; y += step) {
      for (let x = offsetX; x <= width; x += step) {
        const d = Math.hypot(x - cx, y - cy) / maxR;
        const alpha = Math.max(0.015, (1 - d) * 0.09);
        c.fillStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
        c.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  /** 击杀敌人时从中心向外荡开一圈细微霓虹波纹 */
  public triggerKillRipple(isElite: boolean): void {
    this.pulses.push({
      radius: 54,
      maxRadius: isElite ? 340 : 220,
      life: isElite ? 0.65 : 0.48,
      maxLife: isElite ? 0.65 : 0.48,
      color: isElite ? '#fde047' : '#38bdf8',
    });
    if (this.pulses.length > 8) {
      this.pulses.shift();
    }
  }

  public triggerEvolutionPulse(): void {
    this.evolutionPulse = 1;
  }

  /** 武器卡壳时触发极淡猩红脉冲 */
  public triggerJamPulse(): void {
    this.jamFlash = 1;
  }

  /** 每帧推进动态呼吸与波纹 */
  public update(dt: number, combo: number): void {
    this.time += dt;
    this.evolutionPulse = Math.max(0, this.evolutionPulse - dt * 1.8);
    const spinSpeed = 0.18 + Math.min(combo, 40) * 0.012;
    this.ringAngle += dt * spinSpeed;

    if (this.jamFlash > 0) {
      this.jamFlash = Math.max(0, this.jamFlash - dt * 3.4);
    }

    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.pulses.splice(i, 1);
      } else {
        const t = 1 - p.life / p.maxLife;
        p.radius = 54 + (p.maxRadius - 54) * (1 - Math.pow(1 - t, 3));
      }
    }
  }

  /** 清空动态脉冲（重开一局时调用） */
  public reset(): void {
    this.pulses.length = 0;
    this.evolutionPulse = 0;
    this.jamFlash = 0;
  }

  /** 渲染黑曜石静态底面 + 动态能量环与波纹 */
  public draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    combo: number,
    stage: WeaponStage,
    flowRatio: number
  ): void {
    if (
      !this.cacheCanvas ||
      this.cachedWidth !== width ||
      this.cachedHeight !== height
    ) {
      this.rebuildCache(width, height);
    }

    if (this.cacheCanvas) {
      ctx.drawImage(this.cacheCanvas, 0, 0);
    }

    const cx = Math.round(width / 2);
    const cy = Math.round(height / 2);
    const comboRatio = Math.min(1, combo / 30);
    const breathe = 0.5 + 0.5 * Math.sin(this.time * 2.2);

    ctx.save();

    // 1. 击杀荡开的细微霓虹波纹
    for (const p of this.pulses) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = alpha * 0.24;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 内环顺时针显示心流，进化时用新阶段的颜色向外扩散。
    const color = FLOW_COLORS[stage];
    ctx.save();
    ctx.strokeStyle = this.jamFlash > 0.05 ? '#fb7185' : color;
    ctx.globalAlpha = 0.2 + breathe * 0.05 + this.jamFlash * 0.35;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.stroke();

    const progress = stage === 3 ? 1 : Math.min(1, flowRatio);
    if (progress > 0) {
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, 56, -Math.PI / 2, Math.PI * (2 * progress - 0.5));
      ctx.stroke();
    }
    if (this.evolutionPulse > 0) {
      ctx.globalAlpha = this.evolutionPulse;
      ctx.lineWidth = 4 * this.evolutionPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, 56 + 32 * (1 - this.evolutionPulse), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // 外层缓慢旋转的极简虚线刻度环
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.ringAngle);
    ctx.strokeStyle =
      this.jamFlash > 0.05
        ? `rgba(251, 113, 133, ${(0.16 + this.jamFlash * 0.28).toFixed(3)})`
        : comboRatio > 0.6
        ? `rgba(250, 204, 21, ${(0.16 + comboRatio * 0.2).toFixed(3)})`
        : `rgba(125, 211, 252, ${(0.09 + comboRatio * 0.18).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([8, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. 卡壳时从中心泛起的极淡猩红脉冲
    if (this.jamFlash > 0.02) {
      const jamGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
      jamGrad.addColorStop(0, `rgba(244, 63, 94, ${(this.jamFlash * 0.16).toFixed(3)})`);
      jamGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = jamGrad;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.restore();
  }
}

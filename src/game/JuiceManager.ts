import { ObjectPool } from './ObjectPool';
import {
  FloatingText,
  GroundDecal,
  LightningArc,
  Particle,
  ShockwaveRing,
  SlashEffect,
} from './types';

/**
 * 打击感系统（JuiceManager - 对标《死亡细胞》手感）
 * - 单字轻击：受击闪白 + 微小击退 + 3 颗火花（严禁顿帧）
 * - 单词处决：35~50ms Hitstop（仅暂停世界物理，绝不阻塞键盘输入）
 *             + 定向屏震 + 挤压拉伸 + 15~25 条状高速粒子 + lighter 刀光残影
 */
export class JuiceManager {
  /** 顿帧剩余时间（秒），仅在处决/精英破盾时触发 */
  private hitstopTimer = 0;

  /** 定向屏震偏移与衰减 */
  private shakeX = 0;
  private shakeY = 0;
  private shakeMag = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;

  /** 对象池：复用粒子与浮动文字 */
  public readonly particlePool: ObjectPool<Particle>;
  public readonly floatingTextPool: ObjectPool<FloatingText>;

  /** 刀光残影、受击星芒、闪电链、EMP 震荡波与地面残痕 */
  public readonly slashes: SlashEffect[] = [];
  private readonly impactFlashes: Array<{
    x: number;
    y: number;
    angle: number;
    radius: number;
    color: string;
    life: number;
    maxLife: number;
  }> = [];
  public readonly lightnings: LightningArc[] = [];
  public readonly shockwaves: ShockwaveRing[] = [];
  public readonly groundDecals: GroundDecal[] = [];

  /** 真实手绘像素斩击图（200×100） */
  private slashImg: HTMLImageElement | null = null;
  private slashReady = false;
  /** 真实冲击波发光环（256×256） */
  private ringImg: HTMLImageElement | null = null;
  private ringReady = false;
  /** 真实 12 帧复古像素爆炸序列帧（192×64，6 列 × 2 行，单帧 32×32） */
  private explosionImg: HTMLImageElement | null = null;
  private explosionReady = false;
  /** 真实像素闪电长条（41×1062） */
  private lightningImg: HTMLImageElement | null = null;
  private lightningReady = false;

  constructor() {
    const img1 = new Image();
    img1.onload = () => {
      this.slashImg = img1;
      this.slashReady = true;
    };
    img1.src = '/sprites/fx_whip_slash.png';

    const img2 = new Image();
    img2.onload = () => {
      this.ringImg = img2;
      this.ringReady = true;
    };
    img2.src = '/sprites/fx_ring.png';

    const img3 = new Image();
    img3.onload = () => {
      this.explosionImg = img3;
      this.explosionReady = true;
    };
    img3.src = '/sprites/fx_explosion.png';

    const img4 = new Image();
    img4.onload = () => {
      this.lightningImg = img4;
      this.lightningReady = true;
    };
    img4.src = '/sprites/fx_lightning.png';
    this.particlePool = new ObjectPool<Particle>(
      () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        length: 8,
        color: '#ffffff',
        life: 0,
        maxLife: 0.3,
        gravity: 0,
        drag: 0.94,
        elongated: false,
      }),
      260
    );

    this.floatingTextPool = new ObjectPool<FloatingText>(
      () => ({
        active: false,
        x: 0,
        y: 0,
        vy: -40,
        text: '',
        color: '#ffffff',
        life: 0,
        maxLife: 0.6,
        scale: 1,
      }),
      48
    );
  }

  /** 当前是否处于逻辑顿帧（仅用于暂停实体移动，不可阻塞键盘事件） */
  public isHitstopped(): boolean {
    return this.hitstopTimer > 0;
  }

  /** 获取当前相机屏震偏移 */
  public getCameraOffset(): { x: number; y: number } {
    return { x: this.shakeX, y: this.shakeY };
  }

  /**
   * 单字劈砍命中：斜向刀光斩痕 + 受击星芒 + 高速飞溅火花 + 扎实定向微震（绝不加顿帧）
   */
  public triggerLightSlash(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    color = '#38bdf8',
    variant: 1 | 2 = 1,
    intensity = 1
  ): void {
    const baseAngle = Math.atan2(dirY, dirX);
    const clamped = Math.max(0.8, Math.min(1.6, intensity));
    const slashAngle = baseAngle + (variant === 1 ? -0.58 : 0.58);

    // 1. 每刀都在敌人身上画出利落的斜向斩痕（左右交替连斩）
    this.slashes.push({
      x,
      y,
      angle: slashAngle,
      radius: Math.round(30 * clamped),
      color,
      isElite: clamped >= 1.25,
      life: 0.14,
      maxLife: 0.14,
    });
    if (this.slashes.length > 24) {
      this.slashes.shift();
    }

    // 2. 命中点高光星芒
    this.impactFlashes.push({
      x,
      y,
      angle: slashAngle,
      radius: 17 * clamped,
      color,
      life: 0.09,
      maxLife: 0.09,
    });
    if (this.impactFlashes.length > 28) {
      this.impactFlashes.shift();
    }

    // 3. 沿斩击方向喷射高速细长火花（刀锋切裂飞溅感）
    const sparkCount = clamped >= 1.2 ? 8 : 6;
    for (let i = 0; i < sparkCount; i++) {
      const p = this.particlePool.acquire();
      const spread = (Math.random() - 0.5) * 1.05;
      const speed = (200 + Math.random() * 210) * clamped;
      p.x = x + (Math.random() - 0.5) * 6;
      p.y = y + (Math.random() - 0.5) * 6;
      p.vx = Math.cos(baseAngle + spread) * speed;
      p.vy = Math.sin(baseAngle + spread) * speed;
      p.size = i < 2 ? 2.8 : 2.2;
      p.length = 11 + Math.random() * 9;
      p.color = i === 0 ? '#ffffff' : i === 1 ? '#fde047' : color;
      p.life = 0.17 + Math.random() * 0.1;
      p.maxLife = p.life;
      p.gravity = 240;
      p.drag = 0.89;
      p.elongated = i < 4;
    }

    // 4. 扎实定向相机冲击（沿挥砍方向推震，不晃晕眼）
    this.addDirectionalShake(dirX, dirY, Math.min(3.6, 2.35 * clamped));
  }

  /**
   * 轻击火花（用于回声副击、圣环、召唤等辅助反馈）
   */
  public triggerLightHit(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    color = '#38bdf8',
    intensity = 1
  ): void {
    const baseAngle = Math.atan2(dirY, dirX);
    const clamped = Math.max(0.7, Math.min(1.6, intensity));

    // 受击十字星芒（极短高光锚定命中点，清爽不遮词）
    this.impactFlashes.push({
      x,
      y,
      angle: baseAngle + (Math.random() - 0.5) * 0.45,
      radius: 13 * clamped,
      color,
      life: 0.08,
      maxLife: 0.08,
    });
    if (this.impactFlashes.length > 28) {
      this.impactFlashes.shift();
    }

    const sparkCount = clamped >= 1.25 ? 6 : 4;
    for (let i = 0; i < sparkCount; i++) {
      const p = this.particlePool.acquire();
      const spread = (Math.random() - 0.5) * 1.15;
      const speed = (155 + Math.random() * 145) * clamped;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(baseAngle + spread) * speed;
      p.vy = Math.sin(baseAngle + spread) * speed;
      p.size = i === 0 ? 2.6 : 2.1;
      p.length = 8 + Math.random() * 6;
      p.color = i === 0 ? '#ffffff' : color;
      p.life = 0.14 + Math.random() * 0.08;
      p.maxLife = p.life;
      p.gravity = 190;
      p.drag = 0.89;
      p.elongated = i < 2;
    }

    // 极轻定向微震，让每一下击键更有“打实”手感而不晃眼
    if (clamped >= 1) {
      this.addDirectionalShake(dirX, dirY, Math.min(2.0, 1.05 * clamped));
    }
  }

  /** Boss 词间空格衔接命中：紧凑星芒 + 小脉冲环 */
  public triggerSpaceLinkHit(x: number, y: number, color = '#fde047'): void {
    this.impactFlashes.push({
      x,
      y,
      angle: Math.PI / 4,
      radius: 20,
      color,
      life: 0.11,
      maxLife: 0.11,
    });
    this.spawnShockwave(x, y, 36, color);
  }

  /**
   * 单词敲完（击杀/处决）：
   * - 35~50ms 顿帧（Hitstop）
   * - 沿攻击向量的定向屏震
   * - 15~25 个细长条状高速定向粒子（带重力与空气摩擦）
   * - lighter 刀光残影
   */
  public triggerKillExecution(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    isElite: boolean
  ): void {
    // 1. 顿帧 48ms（精英/Boss 68ms，拉出真正的斩断停顿感）
    this.hitstopTimer = Math.max(this.hitstopTimer, isElite ? 0.068 : 0.048);

    // 2. 定向屏震（更强劲的处决冲击）
    this.addDirectionalShake(dirX, dirY, isElite ? 14 : 9.2);

    // 3. 24~36 个细长条状高速粒子（强化爆裂冲击感）
    const count = isElite ? 36 : 24;
    const baseAngle = Math.atan2(dirY, dirX);
    const palette = isElite
      ? ['#fde047', '#fb923c', '#f43f5e', '#ffffff']
      : ['#38bdf8', '#22d3ee', '#f43f5e', '#ffffff'];

    for (let i = 0; i < count; i++) {
      const p = this.particlePool.acquire();
      const spread = (Math.random() - 0.5) * 1.4;
      const speed = (isElite ? 280 : 230) + Math.random() * 310;
      p.x = x + (Math.random() - 0.5) * 8;
      p.y = y + (Math.random() - 0.5) * 8;
      p.vx = Math.cos(baseAngle + spread) * speed;
      p.vy = Math.sin(baseAngle + spread) * speed;
      p.size = isElite ? 3.0 : 2.4;
      p.length = 14 + Math.random() * 16;
      p.color = palette[i % palette.length];
      p.life = 0.3 + Math.random() * 0.24;
      p.maxLife = p.life;
      p.gravity = 420;
      p.drag = 0.93;
      p.elongated = true;
    }

    // 4. 放大像素斩击序列帧 + 二次交叉细刃残影（无全屏闪光，纯局部高爆感）
    this.slashes.push({
      x,
      y,
      angle: baseAngle,
      radius: isElite ? 78 : 58,
      color: isElite ? '#fde047' : '#38bdf8',
      isElite,
      life: 0.25,
      maxLife: 0.25,
    });
    this.slashes.push({
      x,
      y,
      angle: baseAngle + (isElite ? 0.72 : -0.62),
      radius: isElite ? 58 : 42,
      color: isElite ? '#fb7185' : '#bae6fd',
      isElite,
      life: 0.19,
      maxLife: 0.19,
    });

    // 局部爆裂微环 + 核心白闪星芒
    this.impactFlashes.push({
      x,
      y,
      angle: baseAngle,
      radius: isElite ? 34 : 24,
      color: isElite ? '#fde047' : '#38bdf8',
      life: 0.12,
      maxLife: 0.12,
    });
    this.spawnShockwave(x, y, isElite ? 76 : 48, isElite ? '#fde047' : '#38bdf8');

    // 5. 地面像素溅射残痕（沿击飞方向散布，停留 2.5s 随尸体渐隐）
    this.spawnGroundDecal(x, y, dirX, dirY, isElite);
  }

  /** 精英破盾触发专属金色像素刀光 */
  public triggerShieldBreakSlash(x: number, y: number, angle: number): void {
    this.slashes.push({
      x,
      y,
      angle,
      radius: 46,
      color: '#fde047',
      isElite: true,
      life: 0.2,
      maxLife: 0.2,
    });
  }

  /** 在地面层生成像素溅射残痕 */
  private spawnGroundDecal(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    isElite: boolean
  ): void {
    const dots: Array<{ dx: number; dy: number; size: number }> = [];
    const count = isElite ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const forward = 4 + Math.random() * 24;
      const lateral = (Math.random() - 0.5) * 22;
      dots.push({
        dx: Math.round(dirX * forward - dirY * lateral),
        dy: Math.round(dirY * forward + dirX * lateral),
        size: Math.random() > 0.5 ? 4 : 3,
      });
    }
    this.groundDecals.push({
      x: Math.round(x),
      y: Math.round(y + 10),
      color: isElite ? 'rgba(250, 204, 21, 0.42)' : 'rgba(159, 18, 57, 0.52)',
      life: 2.5,
      maxLife: 2.5,
      dots,
    });
    if (this.groundDecals.length > 60) {
      this.groundDecals.shift();
    }
  }

  /** 添加定向屏震 */
  public addDirectionalShake(dirX: number, dirY: number, magnitude: number): void {
    const len = Math.hypot(dirX, dirY) || 1;
    this.shakeDirX = dirX / len;
    this.shakeDirY = dirY / len;
    this.shakeMag = Math.max(this.shakeMag, magnitude);
  }

  /** 添加震荡波圆环 */
  public spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color = '#38bdf8'
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 16,
      maxRadius,
      life: 0.36,
      maxLife: 0.36,
      color,
    });
  }

  /** 添加连锁闪电弧线 */
  public spawnLightning(x1: number, y1: number, x2: number, y2: number): void {
    this.lightnings.push({
      x1,
      y1,
      x2,
      y2,
      life: 0.2,
      maxLife: 0.2,
    });
  }

  /** 添加浮动文字（如 +XP、JAMMED、SHIELD BREAK） */
  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1
  ): void {
    const ft = this.floatingTextPool.acquire();
    ft.x = x;
    ft.y = y;
    ft.vy = -48;
    ft.text = text;
    ft.color = color;
    ft.life = 0.65;
    ft.maxLife = 0.65;
    ft.scale = scale;
  }

  /** 每帧更新（独立于顿帧，保证顿帧结束与屏震衰减丝滑） */
  public update(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }

    // 定向屏震衰减
    if (this.shakeMag > 0.1) {
      const jitter = (Math.random() - 0.5) * 0.6;
      const sign = Math.random() > 0.35 ? 1 : -0.65;
      this.shakeX = (this.shakeDirX * sign + jitter) * this.shakeMag;
      this.shakeY = (this.shakeDirY * sign + jitter) * this.shakeMag;
      this.shakeMag *= Math.pow(0.001, dt);
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    // 粒子物理更新
    this.particlePool.forEachActive((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        return;
      }
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy = p.vy * dragPow + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    });

    // 浮动文字更新
    this.floatingTextPool.forEachActive((ft) => {
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        return;
      }
      ft.y += ft.vy * dt;
      ft.vy *= 0.94;
    });

    // 刀光残影更新
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) {
        this.slashes.splice(i, 1);
      }
    }

    // 受击星芒更新
    for (let i = this.impactFlashes.length - 1; i >= 0; i--) {
      this.impactFlashes[i].life -= dt;
      if (this.impactFlashes[i].life <= 0) {
        this.impactFlashes.splice(i, 1);
      }
    }

    // 连锁闪电更新
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      this.lightnings[i].life -= dt;
      if (this.lightnings[i].life <= 0) {
        this.lightnings.splice(i, 1);
      }
    }

    // 震荡波更新
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
      } else {
        const progress = 1 - sw.life / sw.maxLife;
        sw.radius = 16 + (sw.maxRadius - 16) * (1 - Math.pow(1 - progress, 3));
      }
    }

    // 地面残痕更新
    for (let i = this.groundDecals.length - 1; i >= 0; i--) {
      this.groundDecals[i].life -= dt;
      if (this.groundDecals[i].life <= 0) {
        this.groundDecals.splice(i, 1);
      }
    }
  }

  /** 渲染地面像素溅射残痕（绘制在瓦片之上、活怪与尸体之下） */
  public renderGroundDecals(ctx: CanvasRenderingContext2D): void {
    if (this.groundDecals.length === 0) return;
    ctx.save();
    for (const d of this.groundDecals) {
      const alpha = Math.min(1, d.life / 0.8);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = d.color;
      for (const dot of d.dots) {
        ctx.fillRect(d.x + dot.dx, d.y + dot.dy, dot.size, dot.size);
      }
    }
    ctx.restore();
  }

  /** 根据特效主色返回对应的 CSS 滤镜着色，保留真实素材纹理细节 */
  private getRingTintFilter(color: string): string {
    const c = color.toLowerCase();
    if (c.includes('fb923c') || c.includes('ef4444') || c.includes('f97316')) {
      return 'sepia(1) saturate(5) hue-rotate(-20deg) brightness(1.15)';
    }
    if (c.includes('f43f5e') || c.includes('fb7185')) {
      return 'sepia(1) saturate(5) hue-rotate(-45deg) brightness(1.1)';
    }
    if (c.includes('fde047') || c.includes('facc15')) {
      return 'sepia(1) saturate(4.5) hue-rotate(10deg) brightness(1.2)';
    }
    if (c.includes('f472b6')) {
      return 'sepia(1) saturate(4) hue-rotate(285deg) brightness(1.15)';
    }
    if (c.includes('4ade80') || c.includes('34d399')) {
      return 'sepia(1) saturate(4) hue-rotate(75deg) brightness(1.15)';
    }
    // 默认冰蓝 / 青蓝冲击波
    return 'sepia(1) saturate(4) hue-rotate(165deg) brightness(1.2)';
  }

  /** 判断该震荡波是否属于爆破类（叠加 12 帧真实像素爆炸序列帧） */
  private isExplosionColor(color: string): boolean {
    const c = color.toLowerCase();
    return (
      c.includes('fb923c') ||
      c.includes('f43f5e') ||
      c.includes('ef4444') ||
      c.includes('fb7185')
    );
  }

  /** 渲染所有特效（粒子、lighter 刀光、像素闪电、像素冲击波与爆炸序列帧、浮动文字） */
  public render(ctx: CanvasRenderingContext2D): void {
    // 1. 震荡波（真实 fx_ring.png 发光圆环 + 爆破类叠加 12 帧 fx_explosion.png）
    for (const sw of this.shockwaves) {
      const progress = Math.max(0, Math.min(1, 1 - sw.life / sw.maxLife));
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = false;

      if (this.ringReady && this.ringImg) {
        const size = sw.radius * 2.15;
        ctx.globalAlpha = Math.min(1, alpha * 0.95);
        ctx.filter = this.getRingTintFilter(sw.color);
        ctx.drawImage(
          this.ringImg,
          Math.round(sw.x - size / 2),
          Math.round(sw.y - size / 2),
          Math.round(size),
          Math.round(size)
        );
      }

      // 爆破类冲击波（火箭筒/炎核/炸药桶/尸爆/Boss破防）叠加 12 帧复古像素爆炸动画
      if (this.explosionReady && this.explosionImg && this.isExplosionColor(sw.color)) {
        const frame = Math.min(11, Math.floor(progress * 12));
        const sx = (frame % 6) * 32;
        const sy = Math.floor(frame / 6) * 32;
        const expSize = Math.round(Math.max(72, Math.min(184, sw.maxRadius * 1.45)));
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(1, alpha * 1.35);
        ctx.drawImage(
          this.explosionImg,
          sx,
          sy,
          32,
          32,
          Math.round(sw.x - expSize / 2),
          Math.round(sw.y - expSize / 2),
          expSize,
          expSize
        );
      }
      ctx.restore();
    }

    // 2. 真实手绘像素斩击图（lighter 叠加发光 + 动态缩放扫过）
    for (const s of this.slashes) {
      const progress = Math.max(0, Math.min(1, 1 - s.life / s.maxLife));
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(s.x), Math.round(s.y));
      ctx.rotate(s.angle);

      if (this.slashReady && this.slashImg) {
        const scale = 0.7 + progress * 0.55;
        const drawW = s.radius * 2.5 * scale;
        const drawH = s.radius * 1.25 * scale;
        ctx.globalAlpha = Math.min(1, alpha * 1.35);
        if (s.isElite) {
          ctx.filter = 'sepia(1) saturate(4) hue-rotate(-10deg) brightness(1.25)';
        }
        ctx.drawImage(this.slashImg, -drawW / 2, -drawH / 2, drawW, drawH);
      }

      // 叠加锐利居合白核斩线，让处决刀光更利落
      ctx.filter = 'none';
      const lineLen = s.radius * (1.55 + progress * 0.5);
      const lineHalfH = Math.max(1.2, (s.isElite ? 4.2 : 3.0) * alpha);
      ctx.globalAlpha = Math.min(1, alpha * 1.1);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(-lineLen, 0);
      ctx.lineTo(0, -lineHalfH * 1.5);
      ctx.lineTo(lineLen, 0);
      ctx.lineTo(0, lineHalfH * 1.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-lineLen * 0.85, 0);
      ctx.lineTo(0, -lineHalfH * 0.65);
      ctx.lineTo(lineLen * 0.85, 0);
      ctx.lineTo(0, lineHalfH * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2.5 受击十字星芒闪光（lighter 叠加，纯白核心 + 武器色锋芒）
    for (const f of this.impactFlashes) {
      const alpha = Math.max(0, f.life / f.maxLife);
      const progress = 1 - alpha;
      const r = f.radius * (0.75 + progress * 0.55);
      const thick = Math.max(1.2, 3.2 * alpha);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(f.x), Math.round(f.y));
      ctx.rotate(f.angle);

      ctx.globalAlpha = Math.min(1, alpha * 0.95);
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(0, -thick);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, thick);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(thick * 0.85, 0);
      ctx.lineTo(0, r * 0.65);
      ctx.lineTo(-thick * 0.85, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.5, 3.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. 真实像素闪电（fx_lightning.png 沿目标连线旋转拉伸绘制）
    for (const arc of this.lightnings) {
      const alpha = Math.max(0, arc.life / arc.maxLife);
      if (!this.lightningReady || !this.lightningImg) continue;
      const dx = arc.x2 - arc.x1;
      const dy = arc.y2 - arc.y1;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) continue;
      const angle = Math.atan2(dy, dx) - Math.PI / 2;
      const width = Math.round(24 + 14 * alpha);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = Math.min(1, alpha * 1.2);
      ctx.translate(arc.x1, arc.y1);
      ctx.rotate(angle);
      ctx.drawImage(this.lightningImg, -width / 2, 0, width, dist);
      ctx.restore();
    }

    // 4. 粒子（细长条状高速粒子 + 火花）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.particlePool.forEachActive((p) => {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;

      if (p.elongated) {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const nx = p.vx / speed;
        const ny = p.vy / speed;
        const tailLen = p.length * (0.5 + 0.5 * alpha);
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - nx * tailLen, p.y - ny * tailLen);
        ctx.stroke();
      } else {
        ctx.fillRect(
          Math.round(p.x - p.size / 2),
          Math.round(p.y - p.size / 2),
          p.size,
          p.size
        );
      }
    });
    ctx.restore();

    // 5. 浮动文字
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.floatingTextPool.forEachActive((ft) => {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(13 * ft.scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#090d16';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.restore();
  }

  public clear(): void {
    this.hitstopTimer = 0;
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.particlePool.clear();
    this.floatingTextPool.clear();
    this.slashes.length = 0;
    this.impactFlashes.length = 0;
    this.lightnings.length = 0;
    this.shockwaves.length = 0;
    this.groundDecals.length = 0;
  }
}

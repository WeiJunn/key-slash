/**
 * 序列帧播放器（SpriteAnimator）
 * 支持等宽等高网格 PNG 序列帧（例如 itch.io 暗黑像素风素材：
 * Martial Hero / Monsters Creatures Fantasy / Sword Slash Pixel FX）。
 * 在未加载外部 PNG 时，自动回退至高对比度像素几何矢量绘制。
 */

import {
  getTintedSpriteCanvas,
  getWhiteSilhouetteCanvas,
} from './spriteTintCache';

export interface SpriteSheetConfig {
  /** 图片路径或 DataURL */
  src: string;
  /** 单帧宽度（px） */
  frameWidth: number;
  /** 单帧高度（px） */
  frameHeight: number;
  /** 当前动画总帧数 */
  frameCount: number;
  /** 所在行号（默认 0） */
  row?: number;
  /** 起始列号（默认 0，便于多行图集切片） */
  startCol?: number;
  /** 播放帧率（默认 10 fps） */
  fps?: number;
  /** 是否循环播放（默认 true） */
  loop?: boolean;
}

export class SpriteAnimator {
  private image: HTMLImageElement | null = null;
  private loaded = false;
  private config: SpriteSheetConfig | null = null;
  private elapsed = 0;
  private currentFrame = 0;

  constructor(config?: SpriteSheetConfig) {
    if (config) {
      this.loadSheet(config);
    }
  }

  /** 动态挂载/替换等宽等高网格 PNG 序列帧 */
  public loadSheet(config: SpriteSheetConfig): void {
    this.config = config;
    this.loaded = false;
    this.elapsed = 0;
    this.currentFrame = 0;

    const img = new Image();
    img.onload = () => {
      this.image = img;
      this.loaded = true;
    };
    img.onerror = () => {
      this.loaded = false;
      this.image = null;
    };
    img.src = config.src;
  }

  /** 是否已成功加载序列帧 PNG */
  public isReady(): boolean {
    return this.loaded && this.image !== null && this.config !== null;
  }

  /** 推进动画帧 */
  public update(dt: number): void {
    if (!this.config) return;
    const fps = this.config.fps ?? 10;
    const loop = this.config.loop ?? true;
    this.elapsed += dt;
    const rawFrame = Math.floor(this.elapsed * fps);
    if (loop) {
      this.currentFrame = rawFrame % this.config.frameCount;
    } else {
      this.currentFrame = Math.min(rawFrame, this.config.frameCount - 1);
    }
  }

  /** 重置播放进度 */
  public reset(): void {
    this.elapsed = 0;
    this.currentFrame = 0;
  }

  /** 获取总帧数 */
  public getFrameCount(): number {
    return this.config?.frameCount ?? 1;
  }

  /**
   * 按指定帧索引绘制（供每个独立死亡尸体或受击怪按各自进度播放，不共享全局帧号）
   */
  public drawFrame(
    ctx: CanvasRenderingContext2D,
    frameIndex: number,
    x: number,
    y: number,
    drawWidth: number,
    drawHeight: number,
    flipX = false,
    alpha = 1,
    flashWhite = false
  ): void {
    if (!this.isReady() || !this.image || !this.config) return;
    const clamped = Math.max(0, Math.min(this.config.frameCount - 1, frameIndex));
    const sx = ((this.config.startCol ?? 0) + clamped) * this.config.frameWidth;
    const sy = (this.config.row ?? 0) * this.config.frameHeight;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    if (flipX) {
      ctx.scale(-1, 1);
    }
    const frameImage = flashWhite
      ? getWhiteSilhouetteCanvas(this.image) ?? this.image
      : this.image;
    ctx.drawImage(
      frameImage,
      sx,
      sy,
      this.config.frameWidth,
      this.config.frameHeight,
      -drawWidth / 2,
      -drawHeight / 2,
      drawWidth,
      drawHeight
    );
    ctx.restore();
  }

  /**
   * 按指定帧绘制纯色剪影（用于 Boss 空间瞬移的紫色残影）。
   * 染色结果由 spriteTintCache 烘焙缓存，主循环只做普通 drawImage。
   */
  public drawFrameTinted(
    ctx: CanvasRenderingContext2D,
    frameIndex: number,
    x: number,
    y: number,
    drawWidth: number,
    drawHeight: number,
    color: string,
    flipX = false,
    alpha = 1
  ): void {
    if (!this.isReady() || !this.image || !this.config) return;
    const clamped = Math.max(0, Math.min(this.config.frameCount - 1, frameIndex));
    const sx = ((this.config.startCol ?? 0) + clamped) * this.config.frameWidth;
    const sy = (this.config.row ?? 0) * this.config.frameHeight;
    const tinted = getTintedSpriteCanvas(this.image, color, 'solid') ?? this.image;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    if (flipX) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      tinted,
      sx,
      sy,
      this.config.frameWidth,
      this.config.frameHeight,
      -drawWidth / 2,
      -drawHeight / 2,
      drawWidth,
      drawHeight
    );
    ctx.restore();
  }

  /**
   * 渲染当前序列帧（严格关闭抗锯齿防止像素发糊）
   * 支持 flashWhite（1~2 帧受击纯白高亮），若尚未加载 PNG，则调用 fallbackDraw 渲染占位图。
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    drawWidth: number,
    drawHeight: number,
    flipX = false,
    fallbackDraw?: (ctx: CanvasRenderingContext2D) => void,
    flashWhite = false
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    if (flipX) {
      ctx.scale(-1, 1);
    }

    if (this.isReady() && this.image && this.config) {
      const sx = ((this.config.startCol ?? 0) + this.currentFrame) * this.config.frameWidth;
      const sy = (this.config.row ?? 0) * this.config.frameHeight;
      const frameImage = flashWhite
        ? getWhiteSilhouetteCanvas(this.image) ?? this.image
        : this.image;
      ctx.drawImage(
        frameImage,
        sx,
        sy,
        this.config.frameWidth,
        this.config.frameHeight,
        -drawWidth / 2,
        -drawHeight / 2,
        drawWidth,
        drawHeight
      );
    } else if (fallbackDraw) {
      fallbackDraw(ctx);
    }

    ctx.restore();
  }
}

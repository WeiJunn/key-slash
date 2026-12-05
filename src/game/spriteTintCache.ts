/**
 * 轻量离屏贴图染色 / 纯白剪影缓存
 *
 * Canvas 2D 的滤镜（brightness/sepia/hue-rotate 等）在部分浏览器与
 * 高分屏上会回退到软件渲染，是每帧渲染的主要瓶颈。这里改为首次需要时把
 * 染色结果烘焙到离屏 canvas，之后主循环只做一次普通的 `drawImage`。
 *
 * 缓存以源图片为弱引用键：图片对象被替换/释放后，对应离屏 canvas 会随
 * WeakMap 一并被垃圾回收，不会泄漏。
 */

type TintMode = 'tint' | 'solid';

const spriteCache = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();
const WHITE_SILHOUETTE_KEY = 'white-silhouette';

function getCacheBucket(img: HTMLImageElement): Map<string, HTMLCanvasElement> {
  let bucket = spriteCache.get(img);
  if (!bucket) {
    bucket = new Map<string, HTMLCanvasElement>();
    spriteCache.set(img, bucket);
  }
  return bucket;
}

/** 图片尚未解码完成（naturalWidth/naturalHeight 为 0）时安全返回 null */
function isImageReady(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return !!img && img.naturalWidth > 0 && img.naturalHeight > 0;
}

function createScratchCanvas(
  img: HTMLImageElement
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  return { canvas, ctx };
}

/**
 * 纯白剪影：保留原图 alpha，所有不透明像素变为纯白。
 * 用于受击闪白、互动机关受击高亮等，替代 brightness(8) contrast(2) saturate(0)。
 */
export function getWhiteSilhouetteCanvas(
  img: HTMLImageElement
): HTMLCanvasElement | null {
  if (!isImageReady(img)) return null;

  const bucket = getCacheBucket(img);
  const cached = bucket.get(WHITE_SILHOUETTE_KEY);
  if (cached) return cached;

  const scratch = createScratchCanvas(img);
  if (!scratch) return null;
  const { canvas, ctx } = scratch;

  // source-in：只在原图不透明像素上填充白色，透明区域保持透明。
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  bucket.set(WHITE_SILHOUETTE_KEY, canvas);
  return canvas;
}

/**
 * 染色贴图：
 * - `tint`（默认）：保留原图像素明暗纹理，用 `source-atop` 覆盖目标色；
 * - `solid`：纯色剪影，只保留 alpha 轮廓。
 * 用于冲击波、刀光、弹道、火焰/冰冻特效等，替代 sepia/hue-rotate 滤镜。
 */
export function getTintedSpriteCanvas(
  img: HTMLImageElement,
  color: string,
  mode: TintMode = 'tint'
): HTMLCanvasElement | null {
  if (!isImageReady(img)) return null;

  const key = `${mode}:${color.toLowerCase()}`;
  const bucket = getCacheBucket(img);
  const cached = bucket.get(key);
  if (cached) return cached;

  const scratch = createScratchCanvas(img);
  if (!scratch) return null;
  const { canvas, ctx } = scratch;

  if (mode === 'solid') {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  bucket.set(key, canvas);
  return canvas;
}

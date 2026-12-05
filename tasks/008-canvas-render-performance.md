# 008 · Canvas 2D 渲染性能优化（消除每帧滤镜与阴影瓶颈）

状态：已完成 / 已验证  
更新：2026-12-05  
关联：[005 · 敌人状态标记视觉收敛](./005-enemy-state-visual-refinement.md)、[007 · Boss 分裂技能、空格连词与打错减 CD 惩罚](./007-boss-split-skill-and-mistake-cd.md)

## 一、问题定位

线上（GitHub Pages）与高分屏实战中出现明显掉帧/卡顿，核心渲染热路径瓶颈如下：

1. **每帧大量切换 `ctx.filter`**（`SpriteAnimator.ts`、`JuiceManager.ts`、`RoguelikeGame.ts`）：
   - 敌人/主角受击闪白、冲击波着色、精英/连斩刀光、冰冻/黑洞/弹道染色均在每帧动态设置 `ctx.filter`，容易触发浏览器软渲染回退，连打与怪多时帧耗时飙升。
2. **每帧对所有词框开启 `ctx.shadowBlur`**（`RoguelikeGame.ts`）：
   - 同屏 15~20 个敌人单词框 + 锁定框每帧触发高斯模糊阴影计算，在 DPR=2 高分屏上填充开销成倍放大。
3. **高分屏 DPR 像素填充与特效队列上限**：
   - `dpr = Math.min(devicePixelRatio, 2)` 对像素风游戏带来 4 倍像素填充量；密集连击下冲击波/刀光数量未做紧凑上限保护。

## 二、优化方案

1. **零 `ctx.filter` 渲染热路径**：
   - 新增轻量离屏贴图缓存工具（如 `src/game/spriteTintCache.ts`），支持：
     - 纯白受击剪影离屏缓存（`source-in` + `#ffffff`），供 `SpriteAnimator`（`flashWhite`）与互动机关闪白直接 `drawImage` 复用，仅在首次需要时烘焙一次；
     - 彩色染色离屏缓存（`source-in` / `source-atop` 合成保留透明通道与像素轮廓），供 `JuiceManager`（冲击波 `fx_ring.png`、刀光 `fx_whip_slash.png`）与 `RoguelikeGame`（黑洞、冰块、弹道、火焰等）复用；
   - 渲染主循环中彻底移除所有 `ctx.filter` 调用。
2. **零 `ctx.shadowBlur` 渲染热路径**：
   - `drawEnemyWordTags` 中移除 `ctx.shadowBlur`，改用 1 层低成本圆角底影（`+0, +2` 半透明黑）+ 锁定目标外缘柔光描边；
   - `drawEnemyLockBrackets` 中移除 `ctx.shadowBlur`，改用双层描边（外层宽低透明 + 内层锐利高亮）保持相同视觉辨识度。
3. **高分屏与特效上限控制**：
   - 将 Canvas `dpr` 上限收紧至 `1.5`（像素风关闭抗锯齿下观感几乎无差异，像素填充量减少 ~44%）；
   - 对 `JuiceManager` 的 `shockwaves`（上限 18）和 `slashes`（上限 24）做队列裁剪，避免极端连击堆积。

## 三、验收标准

1. `src/game/` 下不再出现任何渲染热路径中的 `ctx.filter` 与 `ctx.shadowBlur` 调用。
2. 受击闪白、刀光、冲击波、锁定框、词框视觉效果与打击手感保持完整清晰。
3. `node --experimental-strip-types --test scripts/boss-mechanics.test.mjs`、`npx tsc --noEmit --noUnusedLocals --noUnusedParameters`、`npm run build` 全部通过。

## 四、实现记录

1. **新增 `src/game/spriteTintCache.ts`**
   - `WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>` 缓存，源图替换后自动回收；
   - `getWhiteSilhouetteCanvas(img)`：`naturalWidth × naturalHeight` 离屏画布 + `source-in` 纯白剪影，保留 alpha；
   - `getTintedSpriteCanvas(img, color, mode)`：默认 `tint` 使用 `source-atop`（0.7 alpha）保留像素明暗纹理，`solid` 使用 `source-in` 纯色剪影；
   - `naturalWidth / naturalHeight === 0` 时返回 `null`，调用处回退原图。
2. **`src/game/SpriteAnimator.ts`**
   - `drawFrame()` / `draw()` 的 `flashWhite` 改为绘制白色剪影离屏画布，移除每帧 `brightness(8) contrast(2) saturate(0)`。
3. **`src/game/JuiceManager.ts`**
   - `fx_ring.png` 冲击波改用按 `sw.color` 缓存的染色画布，删除 `getRingTintFilter()`；
   - `fx_whip_slash.png` 刀光改用金色（精英）/ 特效色染色画布；
   - `spawnShockwave()` 队列上限 18（超出时移除最旧一项）；
   - 删除爆破/斩线路径上用于复位滤镜的 `ctx.filter = 'none'`。
4. **`src/game/RoguelikeGame.ts`**
   - 黑洞、极寒霜火、全屏十字剑气、机关受击闪白、火箭弹、血镰、雷矢、冰刃/黄金剑气的滤镜全部替换为离屏染色或白色剪影；
   - `drawEnemyWordTags()`：移除阴影属性，改为 `by + 2` 半透明黑色圆角底影；锁定/机关标签增加 `lineWidth = 4` 低透明外缘柔光后再描清晰边框；
   - `drawEnemyLockBrackets()`：移除阴影，改为外层 `4.5px` 低透明 + 内层 `2.2px` 高亮双层描边；
   - `resize()`：`dpr` 上限由 `2` 收紧至 `1.5`。

## 五、验证记录

2026-12-05 本机验证：

1. `grep -rn "ctx\.filter\|ctx\.shadowBlur" src/game` → **0 处命中**（源码注释亦不再包含这两个字面量）。
2. `node --experimental-strip-types --test scripts/boss-mechanics.test.mjs` → **7 pass / 0 fail**。
3. `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` → **0 errors**。
4. `npm run build` → 成功完成 `tsc -b` + `vite build`（53 modules transformed，产物 `dist/assets/index-_PBrC-4z.js` 366.91 kB / gzip 116.79 kB）+ 相对路径重写成功。

未改动本轮无关的 `scripts/rewrite-public-paths.mjs` / `scripts/rewrite-public-paths.test.mjs` 既有变更。

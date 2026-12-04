# 005 · 敌人状态标记视觉收敛

状态：已实现 / 已自测  
更新：2026-12-04  
关联：[003 · 敌人多样性、血条与素材接入](./003-enemy-diversity-and-health-bars.md)

## 一、问题

敌人身上的锁定框、Boss 光环、精英护盾和冲刺警示圈都直接按碰撞半径 `e.radius` 绘制：

- 碰撞半径通常只有 13～20px；
- 精灵实际绘制尺寸是 64～300px；
- 方框和圆环因此落在怪物身体内部，看起来像贴图上的调试框。

此外，完整方框和完整圆环本身辨识度低，容易和命中框、素材边框混淆。

## 二、调整

- 新增 `ENEMY_VISUAL_PROFILES`：从各序列帧的 alpha 包围盒测得真实可见范围，只服务视觉绘制。
- 新增 `getEnemyVisualBounds()`：按种类、精英/Boss 绘制尺寸和精灵偏移计算视觉边界。
- 锁定目标：完整蓝方框改为精灵外侧的四角括号，保留呼吸发光。
- Boss：完整红圆环改为脚底红金光晕与余烬，不再在身体周围套环形框。
- 精英霸体：不再画任何环形或线框，改为贴身金色柔光、环绕粒子，并在单词框左侧显示实心盾牌徽记。
- 冲刺：细圆警示圈改为身后三道速度拖影和脚底扩散尘环。
- 狂暴：圆环改为低矮红色地面光与上浮余烬。
- 飞行单位：固定尺寸黑影改为按精灵宽度计算的柔边椭圆投影。
- 冻结：冰块贴图裁进贴身六边晶体，避免直接出现大方块。

## 三、保留

- 碰撞半径、伤害、击退、冰冻、刷怪与单词逻辑全部不变。
- 单词框和红色血条仍是最高层级，不参与怪物状态特效竞争。
- 锁定、霸体、Boss、冲刺、狂暴仍保留形状和颜色双重区分。
- 不增加局前选择、局内打断或新按钮。

## 四、实现位置

- `src/game/RoguelikeGame.ts`
  - `ENEMY_VISUAL_PROFILES`
  - `getEnemyVisualBounds()`
  - `drawEnemyLockBrackets()`
  - `drawEnemyBossAura()`
  - `drawEnemyArmorAura()`
  - `drawArmorShieldIcon()`
  - `drawEnemyDashTrail()`
  - `drawEnemyEnragedAura()`
  - `drawEnemyFlyingShadow()`
  - 冻结覆盖层

## 五、自检记录

2026-12-04：

- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` 通过。
- `npm run build` 通过。
- 960×900：12 种普通/精英/Boss 状态同屏截图，锁定为四角括号；霸体只显示金色柔光、粒子与单词框盾牌徽记，无任何环形或线框。
- 800×900：HUD 774×48、Canvas 774×780，无横向溢出。
- 冻结宝箱怪使用六边冰晶裁切，不再显示整块矩形冰框。
- 30 怪实战场景连续 2.5 秒：平均 16.89ms/帧，P95 16.8ms，最高 33.4ms。
- 11 个敌人主动画 `isReady()` 全部为 true，资源探测无 4xx/5xx。
- 无新增 JavaScript 运行异常，临时测试入口已移除。

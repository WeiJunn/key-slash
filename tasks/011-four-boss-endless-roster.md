# 011 · 四大 Boss 无尽轮换阵容（石魔 / 亡灵处刑者 / 死亡使者 / 暗夜魔剑士）

状态：已完成 / 已验证  
更新：2026-12-07  
关联：[010 · 魔兽双阶段巨型机甲石魔 Boss、最外圈四角巡航与出怪缓冲](./010-wow-golem-boss-and-perimeter-orbit.md)

## 一、目标

将无尽波次升级为 **4 大巨型 Boss 轮换出场**，每只 Boss 均拥有完整独立序列帧、专属称号、专属出场/血条命名与差异化技能倾向，同时全部继承 Task 010 的最外圈顺时针巡航、0.8s 出怪缓冲与高难魔兽双阶段转阶段（4 颗 5~6 字母水晶 + 护盾骚扰飞弹 + 超时自爆回血）：

1. **Wave 1（及 5, 9…）· 远古机甲石魔（`boss_golem`）**：现有 8 动作石魔，激光蓄力 / 分裂 / 飞弹 / 护盾。
2. **Wave 2（及 6, 10…）· 亡灵处刑者（`boss_executioner`）**：Kronovi- `Undead Executioner`（`idle` / `idle2` / `attacking` / `skill1` / `summon` / `death`），主打「幽灵分裂召唤 + 死神镰刀飞弹 + 星渊致盲」。
3. **Wave 3（及 7, 11…）· 死亡使者（`boss_bringer`）**：Clembod `Bringer Of Death`（`idle` / `walk` / `attack` / `cast` / `hurt` / `death`，140×93 宽幅），主打「暗影咏唱光束 + 致盲 + 分裂召唤」。
4. **Wave 4（及 8, 12…）· 暗夜魔剑士（`boss_nightborne`）**：CreativeKind `NightBorne Warrior`（`idle` / `run` / `attack` / `hurt` / `23帧虚空自爆 death`，80×80），主打「高频空间瞬移 + 暗影飞弹 + 致盲突袭」，巡航速度略快（`1.25×`）且每次施法前自动瞬移换位！

## 二、验收标准

1. `getWaveBossKind(wave)` 纯函数稳定按 `Wave 1→boss_golem, 2→boss_executioner, 3→boss_bringer, 4→boss_nightborne` 循环轮换，并有对应单元测试。
2. 4 只 Boss 均具备正确的朝向（`boss_bringer` 默认朝左纳入 `DEFAULT_FACING_LEFT`）、正确的绘制尺寸（`boss_bringer` 保持 `140:93` 宽高比不拉伸变形）、专属登场横幅与顶部血条称号。
3. 4 只 Boss 全部复用外圈顺时针巡航、0.8s 出怪缓冲与半血 4 水晶魔兽转阶段，且 `boss_nightborne` 每次施法自带空间瞬移残影。
4. 严格保持 `src/game/` 中 `ctx.filter` 与 `ctx.shadowBlur` 为 **0 处**；`boss-mechanics.test.mjs`、`tsc --noEmit --noUnusedLocals --noUnusedParameters`、`npm run build` 全部通过。

## 三、实现记录

- `src/game/bossMechanics.ts`：新增 `WaveBossKind`、`WAVE_BOSS_ROTATION`、`getWaveBossKind`、`getWaveBossName`，按 1→石魔、2→亡灵处刑者、3→死亡使者、4→暗夜魔剑士稳定循环。
- `src/game/types.ts`：`EnemyKind` 扩展 `boss_executioner` / `boss_bringer` / `boss_nightborne`。
- `src/game/RoguelikeGame.ts`：
  - 接入亡灵处刑者 6 套、死亡使者 6 套、暗夜魔剑士 5 行序列帧，并在 `update()` 中统一推进所有 `SpriteAnimator`。
  - 新增 `getEnemyDrawDimensions`：死亡使者存活与尸体均按 `310×206` 绘制，保持 `140:93` 宽高比；其余 Boss 保持方形绘制。
  - `spawnBoss()` 按波次选择 Boss、专属称号、开场技能与巡航速度（暗夜魔剑士 `1.25×`）。
  - 4 只波次 Boss 全部沿最外圈顺时针巡航，并全部触发半血 4 水晶转阶段；死亡使者纳入 `DEFAULT_FACING_LEFT`。
  - 暗夜魔剑士每次施法前调用 `performBossPhaseBlink`，沿外圈闪现实体并留下紫色半透明残影；`SpriteAnimator.drawFrameTinted` 使用染色缓存渲染残影剪影。
  - 登场 WARNING 横幅、顶部 Boss 血条与转阶段文案均改为动态称号。
- `scripts/boss-mechanics.test.mjs`：新增轮换顺序、非法波次归一化与四 Boss 称号单测。
- 验证结果：16/16 单测通过；`tsc --noEmit --noUnusedLocals --noUnusedParameters` 零错误；`npm run build` 成功；`src/game/` 中 `ctx.filter` / `ctx.shadowBlur` 均为 0 处；`dist/assets/third-party/` 包含 3 个新 Boss 素材目录。

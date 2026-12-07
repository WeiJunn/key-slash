# 010 · 魔兽双阶段巨型机甲石魔 Boss、最外圈四角巡航与出怪缓冲

状态：已完成 / 已验证  
更新：2026-12-07  
关联：[008 · Canvas 2D 渲染性能优化](./008-canvas-render-performance.md)、[009 · 植物大战僵尸式无尽波次、巨型新 Boss 素材、登场演出与暗影飞弹技能](./009-wave-boss-overhaul.md)

## 一、目标

1. **更换高压迫感多动作 Boss 形象（Mecha-Stone Golem）**：接入 Kronovi- 的 `Boss: Mecha-Stone Golem [FREE]`（100×100 单帧网格，含待机、符文狂暴、远程发射、护盾格挡、重击召唤、激光蓄力、护甲强化、死亡 8 套独立像素动画），放大至 `drawSize = 270`（可见约 130×127px 巨型石魔），每个技能都对应专属动作。
2. **彻底解决贴脸出怪无反应时间**：
   - Boss 改为沿战场**最外圈四角/边缘顺时针大范围巡航**（远离中心主角，避开顶部血条），本体不攻击玩家；
   - Boss 分裂出的 3 字母小怪与发射的追踪飞弹在前 **`0.8s`** 移速减半（`0.5×`），保证玩家看清单词并有充足反应时间。
3. **精简魔兽团本双阶段难度升级（无硬狂暴倒计时）**：
   - **血量加厚**：第 1 波 Boss 为 **5 段**多词空格短语（高波次最高 7 段）。
   - **P1（前半血）**：顺时针外圈巡航，交替施放「激光蓄力打断」「分裂 3 字母小怪」「追踪飞弹」。
   - **半血转阶段（Intermission · 无敌护盾打水晶）**：
     - 当 Boss 剩下一半阶段数时触发转阶段：瞬移至正上方外缘、播放 `block` 护盾蜷缩动画并进入**无敌状态**（免疫锁定与打字输入，顶部血条切换为 `🛡️ 转阶段 · 击碎星渊水晶破盾!`）；
     - 战场外围刷出 **3 颗「星渊水晶」**（每颗带 4 字母唯一首字母词 + 12 秒自爆倒计时环）；全部敲碎立即破盾并进入 P2；若任意水晶超时未碎则自爆对主角造成 `-1 HP`。
   - **P2（后半血 · 狂暴复合连招）**：
     - 破盾后 Boss 进入 `glowing` 狂暴形态（技能 CD `1.35×` 加速），施放复合连招：**「星渊致盲 + 追踪飞弹」** 与 **「激光蓄力打断 + 分裂 3 字母小怪」** 交替施压。

## 二、验收标准

1. Boss 使用 `boss_golem`（`Mecha-Stone Golem`），不同状态清晰切换 `idle` / `glowing` / `ranged` / `block` / `slam` / `laser_cast` / `armor_buff` / `death` 序列帧。
2. Boss 始终在战场最外圈顺时针巡航，绝不贴脸；所有 Boss 分裂小怪与追踪飞弹前 `0.8s` 为 `0.5×` 移速缓冲。
3. 半血必定触发无敌转阶段 + 3 颗带倒计时环的星渊水晶；击碎全部水晶破盾进入 P2 狂暴复合连招；水晶超时自爆扣血。
4. 保持 `008` 性能底线：`src/game/` 中 `ctx.filter` 与 `ctx.shadowBlur` 为 **0 处**；`boss-mechanics.test.mjs`、`tsc --noEmit --noUnusedLocals --noUnusedParameters`、`npm run build` 全部通过。

## 三、实现记录

- `src/game/types.ts`：新增 `boss_golem` 与转阶段/水晶/巡航/登场缓冲字段。
- `src/game/bossMechanics.ts`：新增 `getPerimeterPoint`、`BOSS_SPAWN_GRACE_SEC`、`BOSS_SPAWN_GRACE_SPEED_SCALE`，并更新波次配置（5 段起步、最高 7 段）。
- `src/game/RoguelikeGame.ts`：接入 8 套 Mecha-Stone Golem 序列帧；Boss 沿外圈顺时针巡航；P1 三技能轮换；半血无敌转阶段 + 3 颗 4 字母星渊水晶；P2 狂暴复合连招；小怪/飞弹 0.8s 半速缓冲；水晶倒计时环与无敌六边形护盾。
- `scripts/boss-mechanics.test.mjs`：覆盖 `getPerimeterPoint`、缓冲常量与更新后的 `getWaveConfig`。
- 验证结果：13/13 单测通过；`tsc --noEmit --noUnusedLocals --noUnusedParameters` 零错误；`npm run build` 成功；`src/game/` 中 `ctx.filter` / `ctx.shadowBlur` 均为 0 处；构建产物包含 `dist/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png`。

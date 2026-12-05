# 009 · 植物大战僵尸式无尽波次、巨型新 Boss 素材、登场演出与暗影飞弹技能

状态：已完成 / 已验证  
更新：2026-12-05  
关联：[007 · Boss 分裂技能、空格连词与打错减 CD 惩罚](./007-boss-split-skill-and-mistake-cd.md)、[008 · Canvas 2D 渲染性能优化](./008-canvas-render-performance.md)

## 一、目标

将单局战斗全面升级为**植物大战僵尸式清波 → Boss 战**的无尽街机循环，并全面强化 Boss 的存在感与战斗深度：

1. **清波出 Boss · 无尽波次制**：每波有固定配额的小怪（普通/精英），全部刷完并被玩家清零后，停止一切自然刷怪与大潮，触发 Boss 登场演出并进入纯净 Boss 战；击败 Boss 后全屏清屏、奖励 `[SPACE]` 清屏次数 +1 与战利品，随后自动推进至下一波（取消 4 分钟强行结束，改为无尽推进直到阵亡）。
2. **全新 CC0 巨型 Boss 素材（Evil Wizard 2）**：接入 LuizMelo 同画风 CC0 素材 `public/assets/third-party/luizmelo/evil-wizard-2/`（`idle.png` / `run.png` / `attack1.png` / `hit.png` / `death.png`，单帧 250×250），视觉体型放大至普通怪约 2.5 倍（`drawSize = 280`），施法时播放 `attack1` 动作。
3. **1.4 秒压迫感 Boss 登场演出**：清完当前波最后一只小怪瞬间触发，包含画面暗角压暗、红金 `WARNING · WAVE N BOSS 降临` 横幅、地面暗影召唤法阵展开，随后 Boss 从暗影裂隙震地现身（屏震 + 冲击波 + 专属低沉重音），演出结束立刻亮词开战。
4. **Boss 双技能体系（本体不攻击人，纯技能威胁）**：
   - **技能 1 · 分裂召唤**：径向召唤最多 3 只严格 3 字母、首字母唯一的小怪（同屏分裂小怪上限 6 只）。
   - **技能 2 · 暗影飞弹**：Boss 播放施法动作并向主角发射 1～3 颗带短字母词（2～3 字母、首字母唯一）的追踪暗影弹，必须在飞抵主角前敲词拦截击毁，否则击中主角扣 1 HP。
   - 两项技能交替释放，随无尽波次逐步缩短冷却并提升压力；保留 **多词空格衔接** 与 **打错减少 Boss 技能 CD（-1.5s）** 机制。

## 二、技术要点

- **新敌人类型 `boss_wizard`**（`src/game/types.ts` & `src/game/RoguelikeGame.ts`）：
  - `EnemyKind` 新增 `'boss_wizard'`，接入 `evil-wizard-2` 全部 5 套序列帧（`idle` 8帧、`run` 8帧、`attack1` 8帧、`hit` 3帧、`death` 7帧，均为 250×250）；
  - 实测 alpha 包围盒 `ENEMY_VISUAL_PROFILES.boss_wizard = { width: 0.228, height: 0.416, centerX: 0.046, centerY: -0.04 }`，默认朝右，绘制尺寸 `280`（可见高约 116px，为普通怪 ~2.5~3 倍）；
  - Boss 词框垂直偏移同步上移，确保不遮挡 Boss 头部且位于安全视口内。
- **波次状态机**（`wavePhase: 'spawning' | 'clearing' | 'boss_intro' | 'boss_fight'`）：
  - `spawning`：按当前波次配额（如 `waveQuota = 10 + (wave - 1) * 4`，精英占比随波次微升）刷新本波小怪；
  - `clearing`：配额刷完，等待场上剩余普通/精英怪全部清零（期间不刷自然怪、不触发大潮）；
  - `boss_intro`（`1.4s`）：清零瞬间触发暗角压暗 + `WARNING` 横幅 + 地面召唤法阵 + 专属低吼音效，期间不刷任何怪；倒计时结束震地刷出巨型 Boss 进入 `boss_fight`；
  - `boss_fight`：暂停一切自然刷怪与大潮，场上只有 Boss 本体及其技能产物（3 字母分裂怪 / 暗影飞弹）；击败 Boss 后触发全屏清屏、`screenClearCharges += 1`、回血/强化，并开启下一波 `wave += 1`。
  - HUD 计时改为展示**已坚持时长**（无尽模式不再 4 分钟强制结束）。
- **Boss 技能：暗影飞弹（`isBossProjectile`）**：
  - 复用 `Enemy` 索敌/词框/敲击管线（新增可选字段 `isBossProjectile?: boolean`、`bossCastAnimTimer?: number`、`bossNextSkill?: 'split' | 'missiles'`），或独立但统一参与 `collectActiveInitials` / `findNearestEnemyByInitial` / `drawEnemyWordTags`，确保零首字母冲突且敲完即凌空爆碎拦截；
  - 暗影飞弹以醒目的发光紫红能量球 + 尾焰轨迹绘制（零 `ctx.filter` / 零 `ctx.shadowBlur`，严格遵循 008 性能规范），飞抵主角碰撞扣 1 HP。

## 三、验收标准

1. 每波刷完固定数量小怪并清零后，场上无残余小怪，自动播放约 1.4 秒压迫感 Boss 登场演出，随后刷出巨型 Evil Wizard 2 Boss。
2. Boss 在场期间绝不刷自然小怪或大潮，Boss 本体不撞击扣血，只通过「分裂 3 字母小怪」与「追踪暗影飞弹」交替威胁玩家。
3. 暗影飞弹带短字母词且首字母全局唯一，敲完可在空中拦截爆碎，漏接撞到主角扣血。
4. 击败 Boss 后触发全屏清屏、奖励 `[SPACE]` 清屏 +1 并进入下一波（无尽推进）。
5. 严格遵守 `008` 性能规范：`src/game/` 中 `ctx.filter` 与 `ctx.shadowBlur` 保持 0 处；`boss-mechanics.test.mjs`、`tsc --noEmit --noUnusedLocals --noUnusedParameters`、`npm run build` 全部通过。

## 四、实现位置

- `src/game/bossMechanics.ts`
  - `getWaveConfig(wave)`：无尽波次配额、Boss 段数、技能冷却与飞弹数量的纯函数配置。
  - `pickShortMissileWord(options)`：2~3 字母、首字母全局唯一、仅用已解锁字母的暗影飞弹选词器。
- `src/game/types.ts`
  - `EnemyKind` 新增 `'boss_wizard'`；`Enemy` 新增 `isBossProjectile` / `bossCastAnimTimer` / `bossNextSkill`；新增 `WavePhase`。
- `src/game/RoguelikeGame.ts`
  - `wavePhase` 四态机：`spawning → clearing → boss_intro → boss_fight`，击败 Boss 后自动推进下一波。
  - `spawnWaveBoss()` / `spawnBoss()`：巨型 Evil Wizard 2 登场、震地冲击波、屏震与专属低音。
  - `drawBossIntroCinematic()`：1.4s 暗角、红金旋转召唤法阵、`WARNING` 脉冲横幅，全部纯 Canvas 绘制。
  - `castBossSkill()` / `castBossSplitSkill()` / `castBossMissileSkill()`：分裂 3 字母小怪与暗影飞弹交替释放。
  - `drawBossMissiles()`：紫红能量球、旋转符文环与尾焰火花（零滤镜 / 零阴影）。
  - 原有 4 分钟胜利倒计时、随机 Boss、终局 Boss 与 60 秒大潮逻辑已移除，改为无尽清波循环。
- `src/audio/AudioManager.ts`
  - `playBossEntrance()`：Boss 登场低频轰鸣 + 不谐和召唤和声。
  - `playBossMissileLaunch()`：暗影飞弹幽异呼啸 + 下坠 Zap。
- `src/components/RoguelikeArena.tsx`
  - 计时槽改为展示 `hud.elapsedSec` 已生存时长。
- `scripts/boss-mechanics.test.mjs`
  - 新增 `getWaveConfig` 与 `pickShortMissileWord` 单测。

## 五、验证记录（2026-12-05）

- `rg -n "ctx\\.filter|ctx\\.shadowBlur" src/game` → 0 处。
- `node --experimental-strip-types --test scripts/boss-mechanics.test.mjs`
  - 10 tests / 10 pass / 0 fail。
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`
  - 通过，零错误。
- `npm run build`
  - `tsc -b` + Vite 构建通过；`dist/assets/third-party/luizmelo/evil-wizard-2/` 已包含 `idle.png`、`run.png`、`attack1.png`、`hit.png`、`death.png`、`LICENSE.txt` 与 `SOURCE.md`。

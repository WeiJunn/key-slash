# 007 · Boss 分裂技能、空格连词与打错减 CD 惩罚

状态：已完成 / 已自测  
更新：2026-12-05  
关联：[003 · 敌人多样性、血条与素材接入](./003-enemy-diversity-and-health-bars.md)、[005 · 敌人状态标记视觉收敛](./005-enemy-state-visual-refinement.md)

## 一、目标

强化终局暗黑武士 Boss 战的盲打节奏与压力闭环：

1. **Boss 多词空格衔接**：Boss 每一阶段的词条由多个词组成，词与词之间必须通过空格键（`Space`）衔接输入，锻炼盲打中的词间空格节奏。
2. **Boss 分裂技能**：Boss 周期性施放分裂召唤技能，在自身周围分出若干只**严格 3 个字母**的小怪，制造多目标切词压力。
3. **打错惩罚减 Boss 技能 CD**：当场上有存活 Boss 时，玩家每次打错触发卡壳惩罚，都会直接减少 Boss 技能的剩余冷却时间，形成“越急越错 → Boss 越快召唤小怪”的风险反馈。

## 二、范围与设计方案

### 1. Boss 多词空格衔接
- **词条生成（`buildBossPhrase`）**：
  - Boss 每个阶段（`bossPhasesTotal = 3`）生成由 2~3 个词组成的空格分隔短语（例如 `"dark blade"` 或 `"ten net ire"`），总长度控制在 7~14 字符内，确保画布词框清晰不溢出。
  - 首词严格遵守 `excludeInitials`（同屏首字母唯一），并优先包含当前 `weakestKey`。
  - 破防进入下一阶段时同样使用 `buildBossPhrase` 生成新的空格连词。
- **空格键输入优先级（`handleKeyDown`）**：
  - 按下 `Space` 时优先检查：
    1. 若当前锁定敌人且其下一个待输入字符为 `' '`：消费空格推进打字进度（不触发 EMP）；卡壳期间按空格与字母一致拒绝输入并播放卡壳音效。
    2. 若当前未锁定任何目标，但场上有可见存活敌人（如中途 `Tab`/`Backspace` 取消锁定后停在空格位的 Boss）正等待 `' '`：重新锁定该目标并消费空格。
    3. 其他情况保持原有 `tryTriggerEmp()` 行为，不破坏 EMP 技能。
  - 当锁定 Boss 且当前期望字符为 `' '`、玩家误按英文字母时，按正常打错处理，触发 `triggerWeaponJam(' ', pressed, now)`，提示 `卡壳! 应敲 [SPACE]`，并触发 Boss 技能减 CD 惩罚。
  - 空格击键调用 `engine.recordKeystroke(' ', ' ', now)` 仅同步时间戳，不污染 26 个字母熟练度统计。
- **空格字符可视化（`drawEnemyTags`）**：
  - 在词框中为空格字符绘制清晰的像素底框记号（如 `fillRect` 绘制的 `␣` 凹槽），确保不依赖字体字形即可一眼分辨空格位置：
    - 已输入：压暗灰 + 绿色细删除线；
    - 当前待敲（锁定）：高亮黄底块 `#fde047` + 深色空格凹槽；
    - 未输入：柔和浅灰/青色凹槽标记。

### 2. Boss 技能：分出 3 字母小怪
- **实体字段（`src/game/types.ts`）**：
  - 在 `Enemy` 上新增可选字段：
    - `bossSkillCooldown?: number`（剩余冷却秒数）
    - `bossSkillCooldownMax?: number`（完整冷却秒数，默认 `9.0`s；Boss 刚刷出时初始冷却为 `5.5`s）
    - `bossSkillCdFlashTimer?: number`（被减 CD 或刚施放时的短促高亮计时）
    - `isBossMinion?: boolean`（标记由 Boss 分裂出的小怪）
- **技能冷却与施放（`update` + `castBossSplitSkill`）**：
  - 存活 Boss 在每帧推进 `bossSkillCooldown`（冰冻时按 `0.42` 倍速推进，与 Boss 冰冻减速一致）。
  - 冷却归零时重置为 `bossSkillCooldownMax`，并在 Boss 周围径向散开刷出 **3 只** 3 字母小怪（受同屏 Boss 小怪存活上限 `6` 只及可用唯一首字母约束；若达到上限或首字母占满则刷出可生成的数量）。
  - **严格 3 字母词条（`pickThreeLetterWord`）**：
    - 优先从 `KeybrEngine` 已解锁词库抽取 `length === 3` 且首字母未占用的单词；
    - 若词库中无满足唯一首字母的 3 字母词，则从已解锁字母中用未占用首字母兜底拼出 3 字母组合，确保 Boss 小怪词长严格等于 `3` 且不冲突。
  - 小怪生成时直接钳制在可视战斗区安全边界内且 `hasEnteredArena = true`，一出现即可被索敌击杀；选用轻快小型怪种类（如 `bat` / `rat` / `goblin`），附带召唤冲击波、粒子与浮字 `分裂召唤!`。
- **Boss 技能 CD 条渲染（`drawEnemyTags`）**：
  - 在 Boss 血条正下方增加一条紧凑的 `4px` 技能充能条（紫/琥珀色，从左向右充能，充满即施放），并同步计入 Boss 词框 `boxH` 参与防重叠排斥。

### 3. 打错惩罚：减少 Boss 技能 CD
- 在 `triggerWeaponJam(...)` 中统一处理（覆盖未锁定时按错、锁敌按错字母、期望空格时误按字母、锁机关按错）：
  - 若场上有存活 Boss，立即执行 `boss.bossSkillCooldown = Math.max(0, boss.bossSkillCooldown - 1.5)`；
  - 设置 `boss.bossSkillCdFlashTimer = 0.35`，在 Boss 处产生警示脉冲与浮字 `技能 CD -1.5s!`；
  - 若扣减后 `bossSkillCooldown <= 0`，在下一帧 `update` 立即触发分裂技能。

## 三、约束与保留

- 保持 `tasks/004-combat-hud-simplification.md` 的极简 HUD 约定，不新增弹窗、局前开关或多余顶部按钮。
- 保持 `tasks/005-enemy-state-visual-refinement.md` 的视觉收敛规范，不添加调试框或临时测试按钮。
- 不破坏现有主线盲打模式（`TypingTrainer`）与普通波次战斗逻辑。

## 四、验收标准

1. Boss 出场及破防换段时，词条均包含空格分隔的多词组合，且空格位置在词框中有清晰像素记号。
2. 锁定 Boss 敲到空格位时按 `Space` 可正确推进进度且不误触发 EMP；期望空格时按字母会触发卡壳并提示 `应敲 [SPACE]`。
3. Boss 技能冷却归零后会在周围分裂出小怪，且每只分裂小怪的单词长度严格为 `3`、首字母不与场上目标重复。
4. 任意打错触发卡壳时，存活 Boss 的技能剩余 CD 立即减少 `1.5s`，伴随 CD 条闪烁与浮字反馈；CD 归零立即触发分裂。
5. `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` 与 `npm run build` 全部通过，并附针对核心纯逻辑的自动化验证结果。

## 五、实现位置

- `src/game/bossMechanics.ts`：新增纯逻辑模块，集中实现 `buildBossPhrase`、`pickThreeLetterWord`、打错减 CD、CD 推进与空格键路由，便于脱离 Canvas 单测。
- `src/game/types.ts`：`Enemy` 新增 `bossSkillCooldown`、`bossSkillCooldownMax`、`bossSkillCdFlashTimer`、`isBossMinion` 字段。
- `src/engine/KeybrEngine.ts`：新增 `getUnlockedWords()`，供 Boss 小怪严格筛选 3 字母已解锁词。
- `src/game/RoguelikeGame.ts`：
  - `handleKeyDown` 空格优先消费 Boss 词间空格，未等待空格时才回落 EMP；`triggerWeaponJam` 对期望空格提示 `应敲 [SPACE]`。
  - `spawnBoss` 固定 3 阶段多词短语，并初始化 `9.0s` 满 CD / `5.5s` 初始 CD。
  - `onLetterHit` 破防换段使用 `buildBossPhrase`。
  - `update` 推进 Boss 技能 CD（冰冻 ×0.42），`castBossSplitSkill` 径向召唤严格 3 字母、首字母唯一的小怪并附带冲击波/粒子/音效/浮字。
  - `triggerWeaponJam` 统一扣减存活 Boss 技能 CD `1.5s`，设置 CD 条闪烁与浮字反馈。
  - `drawEnemyWordTags` 用 `fillRect` 绘制空格 U 形像素记号，并在 Boss HP 条下方增加 `4px` 技能充能条，计入 `boxH` 防重叠。
- `scripts/boss-mechanics.test.mjs`：Boss 短语、3 字母小怪、减 CD 与空格/EMP 路由的自动化测试。

## 六、验证记录

2026-12-05：

- `node --experimental-strip-types --test scripts/boss-mechanics.test.mjs`：7 项测试全部通过（0 fail）。
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`：退出码 0，无输出。
- `npm run build`：`tsc -b && vite build` 通过，52 个模块完成转换，产物正常生成。

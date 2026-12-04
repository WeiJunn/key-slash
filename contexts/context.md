# 项目核心上下文：KeySlash（自适应盲打教学 + 一次性打字街机）

## 1. 项目定位
- **主线模式（70% 权重）：** Clean-room 实现 keybr.com 风格的高频字母渐进式盲打教学系统。
- **实战模式（30% 权重）：** 原生 HTML5 Canvas 2D 暗黑像素风一次性打字街机。开局直接战斗，无局前构筑、无局内选择；武器按时间与心流自动进化，战后只做薄弱键诊断并支持一键特训。

## 2. 技术栈
- 前端：TypeScript + Vite + React 18
- 战斗渲染：原生 HTML5 Canvas 2D（DPR 适配、`imageSmoothingEnabled = false`、对象池、`SpriteAnimator`）
- 音效：纯 Web Audio API 合成器（`AudioManager`）
- 持久化：`localStorage`（免登录可用）

## 3. 目录结构
- `src/engine/`：`KeybrEngine`、高频词库、EMA 熟练度算法与本地存储
- `src/audio/`：`AudioManager` 合成音效、`ChiptuneBgm` 8-bit 背景音乐
- `src/game/`：`RoguelikeGame`、`JuiceManager`、`ObjectPool`、`SpriteAnimator`、技能系统
- `src/components/`：主线盲打 UI、顶部进度栏、虚拟指法键盘、单局战斗 HUD 与战后诊断

## 4. 单局规则
- 一局 4 分钟，3 分钟出现终局 Boss；击败 Boss 或撑到倒计时结束即结算。
- 玩家只输入字母，不打开升级、商店、换武器或刷新界面。
- 心流由正确击键、薄弱键命中、处决和机关互动推进；失误只扣少量心流。
- 武器在 40s / 100s / 170s 保底自动进化，熟练玩家可通过心流提前进化。
- 战斗成长不跨局保存；`localStorage` 只保存盲打档案，用于出词、薄弱键诊断和字母解锁。
- 第三方素材按 [素材来源与授权](../docs/asset-sourcing.md) 执行。

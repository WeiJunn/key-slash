# 素材来源与授权约定

本文件是项目约定，不是任务。适用于所有第三方素材的找取、下载、归档和发布。

更新：2026-12-04  
原则：优先风格一致、授权清楚的 CC0 素材，不做无目的的批量囤积。

## 一、核心结论

**首选 Kenney 作为主素材库。**

- 全站素材包统一为 CC0 1.0，可商用、可修改、无需署名。
- 2D、UI、音效、3D 都有，风格一致，适合先把一套视觉语言定下来。
- 最大优势不是单个素材多，而是角色、地块、道具、按钮、音效可以来自同一套体系。

**itch.io 作为补充来源，但必须逐包看授权。**

- Pixel Frog、Ansimuz、LuizMelo 等作者的旧包很多是 CC0。
- 不是作者全站统一 CC0，尤其是新包可能改成“可商用但不可单独再分发”的自定义许可。
- 下载前以素材包页面上的 `License` 字段为准，不看二手转载页。

**其他来源不要默认当成 CC0。**

- OpenGameArt：同一站内混有 CC0、CC-BY、CC-BY-SA、GPL。
- Freesound：必须筛选 CC0，并避开 NC 和 Sampling+。
- Pixabay：使用 Pixabay Content License，不是 CC0。
- Sonniss：Royalty Free，但仅限媒体制作，禁止单独再分发和 AI/ML 训练。
- Game-icons.net：主要是 CC BY 3.0，必须署名。
- Google Fonts：多数是 SIL OFL 或 Apache，不是 CC0。

## 二、首选素材包

### 主风格锚点（最终只选一套）

1. **Kenney Tiny Dungeon**
   - 16×16 地牢/肉鸽题材，含地块、角色、武器、道具和 Tiled 示例地图。
   - 授权：CC0 1.0。
   - 链接：https://kenney.nl/assets/tiny-dungeon
   - 适合：俯视角地牢、波次战斗、统一 UI 原型。

2. **Ansimuz Top Down Adventure Assets**
   - 四方向角色、NPC、两套地块、芯片音乐。
   - 授权：CC0。
   - 链接：https://opengameart.org/content/top-down-adventure-assets
   - 适合：希望整体偏《塞尔达》式俯视角时使用。

3. **Kenney Pixel Platformer / Tiny Battle**
   - 更偏平台或小型战斗场景，适合先做统一风格的原型。
   - 授权：CC0。
   - 链接：https://kenney.nl/assets
   - 注意：角色比例和视角必须先用一场战斗验证，不能直接混进当前 150×150/200×200 精灵。

### 角色补充

- **LuizMelo Hero Knight**：CC0，侧视骑士角色动画，适合替换或补充主角。
  - https://luizmelo.itch.io/hero-knight
- **LuizMelo Fantasy Warrior**：CC0，侧视战士角色动画。
  - https://luizmelo.itch.io/fantasy-warrior
- **LuizMelo Monsters Creatures Fantasy 2**：CC0，4 种怪物整套序列帧，已接入史莱姆、蝙蝠、鼠群、噬人宝箱。
  - https://luizmelo.itch.io/monsters-creatures-fantasy-2
- **Pixel Frog Pixel Adventure 1**：CC0，角色、地块、道具齐全。
  - https://pixelfrog-assets.itch.io/pixel-adventure-1
- **Pixel Frog Kings and Pigs**：CC0，角色和完整地块。
  - https://pixelfrog-assets.itch.io/kings-and-pigs

> Pixel Frog 新包不一定仍是 CC0。下载前必须重新打开该包的 itch.io 页面确认；不要因为作者旧包是 CC0 就默认新包也一样。

### 音效与音乐

- **Kenney RPG Audio / UI Audio / Impact Sounds / Interface Sounds**
  - 授权：CC0。
  - 优先用于按钮、命中、处决、拾取、升级等短音效。
  - https://kenney.nl/assets
- **Sonniss GameAudioGDC**
  - 授权：Royalty Free，可商用、无需署名。
  - 限制：仅限游戏、影视、互动媒体等制作；禁止把音效单独再分发，禁止用于 AI/ML 训练。
  - 适合一次性下载筛选，但不要整包直接塞进仓库。
  - https://sonniss.com/gameaudiogdc/
- **Freesound**
  - 必须使用 `Creative Commons 0` 过滤器。
  - 不使用 CC BY-NC；使用 CC BY 时要记录署名。
  - 下载后保留原始页面链接和作者信息，注意 Content ID 风险。
  - https://freesound.org

### 图标与字体

- **Kenney UI Pack / Pixel UI Pack**：CC0，优先使用。
- **Game-icons.net**：CC BY 3.0，必须署名；若要零署名，不选它。
  - 建议署名：`Icons made by [author]. Available on https://game-icons.net`
  - https://game-icons.net
- **Google Fonts**：多数为 SIL OFL/Apache；使用前看字体自己的授权。
  - https://fonts.google.com

## 三、授权速查

| 来源 | 授权口径 | 商用 | 署名 | 备注 |
| --- | --- | --- | --- | --- |
| Kenney | 全站 CC0 | 是 | 否 | 首选 |
| itch.io CC0 标签 | 逐包 CC0 | 是 | 否 | 以包页面为准 |
| Pixel Frog | 旧包 CC0，新包可能自定义 | 多为是 | 否 | 必须逐包确认 |
| Ansimuz | 多数 CC0 | 是 | 否 | 必须逐包确认 |
| LuizMelo | 多数 CC0 | 是 | 否 | 必须逐包确认 |
| OpenGameArt | 逐件授权 | 视授权 | 视授权 | 看清每一件 |
| Freesound | CC0/CC-BY/CC-BY-NC | 视授权 | 视授权 | 只筛 CC0 最稳 |
| Pixabay | Pixabay Content License | 是 | 否 | 不是 CC0；不可单独再分发 |
| Sonniss | Royalty Free | 是 | 否 | 仅媒体制作；禁止单独再分发和 AI 训练 |
| Game-icons.net | 主要 CC BY 3.0 | 是 | 是 | 部分作者 CC0，逐图标确认 |
| Google Fonts | OFL/Apache 等 | 是 | 视字体 | 不是 CC0 |

## 四、下载与归档规则

1. 只从作者官方页面或官方仓库下载，不用网盘转载包。
2. 每次下载同时保存：
   - 原始下载页 URL
   - 包名、作者、下载日期
   - 授权名称和授权文件
   - 是否要求署名
3. 素材目录建议：

```text
public/assets/third-party/<source>/<pack>/
public/assets/third-party/<source>/<pack>/LICENSE.txt
public/assets/ATTRIBUTIONS.md
```

4. 只把实际用到的文件复制进项目；Sonniss 这类大包不要整包提交。
5. CC0 也保留来源记录，方便以后审计和替换。
6. CC-BY 素材必须把作者、来源、授权写进 `public/assets/ATTRIBUTIONS.md`。

## 五、素材记录表

下载后逐项补充：

| 素材包 | 来源 URL | 作者 | 授权 | 商用 | 署名 | 下载日期 | 本地路径 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Monsters Creatures Fantasy 2 | https://luizmelo.itch.io/monsters-creatures-fantasy-2 | LuizMelo | CC0 1.0 | 是 | 否 | 2026-12-04 | `public/assets/third-party/luizmelo/monsters-creatures-fantasy-2/` |
| Evil Wizard 2 | https://luizmelo.itch.io/evil-wizard-2 | LuizMelo | CC0 1.0 | 是 | 否 | 2026-12-05 | `public/assets/third-party/luizmelo/evil-wizard-2/` |
| Boss: Mecha-Stone Golem [FREE] | https://darkpixel-kronovi.itch.io/mecha-golem-free | Kronovi- | Free Commercial | 是 | 建议 | 2026-12-07 | `public/assets/third-party/kronovi/mecha-stone-golem/` |
| Boss: Undead Executioner [FREE] | https://darkpixel-kronovi.itch.io/undead-executioner | Kronovi- | Free Commercial | 是 | 建议 | 2026-12-07 | `public/assets/third-party/kronovi/undead-executioner/` |
| Bringer Of Death (Free) | https://clembod.itch.io/bringer-of-death-free | Clembod | Free Commercial | 是 | 否 | 2026-12-07 | `public/assets/third-party/clembod/bringer-of-death/` |
| NightBorne Warrior (Free) | https://creativekind.itch.io/nightborne-warrior | CreativeKind | Free Commercial | 是 | 否 | 2026-12-07 | `public/assets/third-party/creativekind/nightborne-warrior/` |

## 六、执行流程

1. 先决定主视觉锚点：Kenney Tiny Dungeon 或 Ansimuz Top Down Adventure。
2. 只下载 1 套主地块 + 1 套角色 + 1 套 UI/音效，做一场战斗验证。
3. 在 960px 和 1440px 下检查角色、单词框、HUD 的比例。
4. 验证通过后，再补齐敌人、Boss、特效和音效。
5. 最终只保留一套主风格，不同风格的素材不要混用。

## 七、合规检查

- 所有进入项目的素材都有明确来源和授权记录。
- 首选方案全部为 CC0；若使用 CC-BY，署名完整。
- 没有 NC、GPL、CC-BY-SA 素材混入闭源发布包。
- 角色、场景、UI、音效在视觉和比例上不打架。
- 下载的包内有 License 文件或已保存授权页快照。

## 八、参考索引

- Kenney Assets：https://kenney.nl/assets
- itch.io CC0 素材：https://itch.io/game-assets/tag-cc0
- OpenGameArt：https://opengameart.org
- Free Game Dev Assets 索引：https://github.com/TMHSDigital/Free-Game-Dev-Assets
- Freesound：https://freesound.org
- Pixabay Music：https://pixabay.com/music/
- Sonniss GameAudioGDC：https://sonniss.com/gameaudiogdc/
- Game-icons.net：https://game-icons.net
- Google Fonts：https://fonts.google.com
- CC0 1.0 法律文本：https://creativecommons.org/publicdomain/zero/1.0/

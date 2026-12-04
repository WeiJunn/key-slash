# KeySlash

自适应盲打教学 + 一次性打字街机。实战模式开局直接战斗，无局前构筑、无局内选择，武器按时间与心流自动进化。

## 在线试玩

<https://weijunn.github.io/key-slash/>

## 本地开发

```bash
npm install
npm run dev
```

## 构建

```bash
npm run build
```

构建产物输出到 `dist/`。构建脚本会把公开素材路径改成相对路径，以支持 GitHub Pages 的仓库子路径。

## 部署

推送到 GitHub 的 `main` 后，GitHub Actions 会自动构建并发布到 GitHub Pages。工作流见 `.github/workflows/deploy-pages.yml`。

Gitee 仓库作为源码镜像保留。Gitee Pages 已停止服务，因此公网展示使用 GitHub Pages；Gitee 侧另有 `.workflow/build.yml`，在启用 Gitee Go 后可对 `master` 推送执行同样的构建与产物暂存。

## 核心规则

- 一局 4 分钟，3 分钟出现终局 Boss。
- 玩家只输入字母，不打开升级、商店或换武器界面。
- 武器在 40s / 100s / 170s 保底自动进化。
- 战斗成长不跨局保存，`localStorage` 只保存盲打档案。

第三方素材来源与授权见 [docs/asset-sourcing.md](docs/asset-sourcing.md)。

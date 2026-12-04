# 006 · GitHub Pages 自动构建与部署

状态：已实现 / 已上线  
更新：2026-12-04  
仓库：<https://github.com/WeiJunn/key-slash>  
展示地址：<https://weijunn.github.io/key-slash/>

## 一、目标

- 推送到 `main` 时自动安装依赖、构建静态站点并发布。
- 构建结果可以直接通过公网地址进入，不依赖本地开发服务器。
- Gitee 仓库继续保存源码，不修改其他项目仓库。

## 二、托管选择

Gitee Pages 已停止服务，无法再通过仓库自带 Pages 生成公网地址。因此：

- 公网展示使用独立的新仓库 `WeiJunn/key-slash` 和 GitHub Pages；
- Gitee 仓库 `WeiJunn/key-slash` 作为源码镜像；
- Gitee 侧增加 `.workflow/build.yml`，启用 Gitee Go 后可在推送时构建并暂存 `dist` 产物。

## 三、构建适配

- Vite 生产构建使用相对 base `./`，适配 `/key-slash/` 子路径。
- 新增 `scripts/rewrite-public-paths.mjs`，把运行时绝对素材路径改成相对路径。
- 构建后 `sprites/` 与 `assets/` 均从页面所在目录解析，不依赖域名根目录。

## 四、自动部署

工作流：`.github/workflows/deploy-pages.yml`

```text
push main
  → npm ci
  → npm run build
  → upload-pages-artifact
  → deploy-pages
```

GitHub Pages 构建类型为 `workflow`，地址为：

<https://weijunn.github.io/key-slash/>

## 五、自检记录

2026-12-04：

- `npm run build` 成功，公开素材路径重写 1 个构建文件。
- 本地把 `dist/` 放到 `/key-slash/` 子路径下实测：页面、字体、精灵、第三方敌人素材全部返回 200。
- 子路径模式下进入“实战挑战”，Canvas 与 HUD 正常渲染。
- GitHub Actions `Deploy GitHub Pages` 运行成功，build 与 deploy 两个 job 均通过。
- 公网地址 `https://weijunn.github.io/key-slash/` 返回 200。
- 公网页面 Playwright 实测：无 4xx/5xx 资源失败，无控制台错误，可正常进入战斗。

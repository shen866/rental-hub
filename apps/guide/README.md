# 设计系统与组件示例

在仓库根目录安装工作区依赖后，可单独启动任一站点。两个站点都不需要启动 API 或数据库。

| 入口                                      | 开发命令            | 内容                             |
| ----------------------------------------- | ------------------- | -------------------------------- |
| [Guide](http://localhost:5180/)           | `pnpm dev:guide`    | 设计语言、主题、通用组件与源码   |
| [Client 经营示例](http://localhost:5181/) | `pnpm dev:examples` | 经营组件、页面共享片段与组件组合 |

Guide 直接使用 [UI 包](../../packages/ui/README.md)的组件和主题，无需生成 API 客户端。按 `/` 聚焦组件总览的搜索框。查阅[组件目录](src/components/catalog.ts)和[用法示例](src/components/examples.ts)时可对照[源码索引](src/components/sources.ts)。添加组件时同步维护预览、目录、用法和[浏览器清单](test/browser.mjs)。

经营示例首次运行前执行 `pnpm --filter @rental-hub/api-client codegen`。模拟请求和公寓范围由 [Client 示例入口](../client/vite.examples.config.ts)隔离。经营示例的书签保留原来的哈希，例如 [分步抽屉](http://localhost:5181/#TaskDrawer)和[房态组合](http://localhost:5181/#pattern-room)。在 Guide 中打开旧经营书签，可通过总览链接带着原哈希进入经营示例。

## 构建与验证

```sh
pnpm --filter @rental-hub/guide build
pnpm --filter @rental-hub/guide preview
```

Guide 输出到 `apps/guide/dist/`，经营示例输出到 `apps/client/examples/build/`。两者包含组件源码，仅供内部查阅，均排除在生产 Web 镜像之外。构建产物通过 CSP 禁止网络连接和表单提交，开发模式仅为热更新放开同源连接。

安装 Playwright Chromium 后，在仓库根目录执行以下命令。单测 Guide 时省略经营示例构建和最后一行的路径参数。

```sh
pnpm --filter @rental-hub/guide exec playwright install --only-shell chromium
pnpm --filter @rental-hub/guide build
pnpm --filter @rental-hub/client examples:build
pnpm --filter @rental-hub/guide test:browser ../client/examples/build
```

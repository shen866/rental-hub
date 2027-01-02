# 客户端开发指南

首次准备环境见[仓库 README](../../README.md)。路由、会话与数据流见[前端架构](../../docs/architecture/frontend.md)。组件职责与依赖见[前端工程规则](AGENTS.md)。

- [设计系统](DESIGN-SYSTEM.md)涵盖设计语言、组件和公共样式。
- [页面组织与交互](PAGE-STRUCTURE.md)说明页面职责、导航、状态和验收要求。

## 启动与配置

在仓库根目录运行 `pnpm dev` 启动完整开发环境。已准备依赖和 API 客户端且后端可用时，用 `pnpm dev:client` 同时启动经营端和[管理端](../admin/README.md)。

[Vite 配置](vite.config.ts) 从仓库根目录读取环境变量，本地开发使用根目录的 `.env.local`。

| 变量              | 默认值                  | 用途                                                             |
| ----------------- | ----------------------- | ---------------------------------------------------------------- |
| `WEB_HTTP_PORT`   | `5178`                  | 开发服务器端口，默认访问 [localhost:5178](http://localhost:5178) |
| `VITE_API_TARGET` | `http://localhost:3006` | 开发代理目标。未指定时按 `API_PORT` 选择本地端口                 |
| `VITE_BASE_PATH`  | `/`                     | 应用部署路径前缀。部署到子路径时在构建前配置                     |

[前端功能开关](src/features.ts)在应用启动时读取。专项验证[预约带看](../../docs/domain/leasing.md#预约带看)时，在入口 HTML 的 `<html>` 上设置 `data-visits="enabled"`，默认关闭。前端开关不改变后端授权或已保存的数据。

## 公共工具

事件时间按[数据库时间约定](../api/README.md#数据库时间)展示。只显示日期时使用 [businessDay](src/lib/today.ts)，当前业务日使用同文件的 `today()`。

使用 [useRead](src/auth/useRead.ts) 绑定当前授权范围与请求取消信号。文本字段由 [read](../../packages/frontend/src/read.ts) 读取。

## 组件示例

经营示例放在 [examples](examples/)，使用独立的 Vite 入口。通用组件在 [Guide](../guide/README.md) 维护，启动与验证命令见该页。

## 定向验证

根据[仓库测试规则](../../AGENTS.md#agent-本地测试运行规则)选择相关检查。在仓库根目录运行 `pnpm --filter @rental-hub/client <脚本>`，脚本定义见 [package.json](package.json)。

| 脚本              | 验证内容                                                                              |
| ----------------- | ------------------------------------------------------------------------------------- |
| `typecheck`       | 客户端 TypeScript 类型                                                                |
| `lint:ci`         | 客户端源码 ESLint                                                                     |
| `build`           | 类型检查及 Vite 生产构建                                                              |
| `test:components` | [焦点、校验与弹层交互](test/modal.mjs)、[合伙人授权与查账](test/operating-review.mjs) |
| `test:browser`    | 先构建，再测[登录、审计和短信设置等](test/browser.mjs)                                |

跨端经营和公寓授权专项在仓库根目录运行 `pnpm test:operations`。

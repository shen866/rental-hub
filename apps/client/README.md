# 客户端开发指南

首次准备环境见[仓库 README](../../README.md)。组件职责与依赖见[前端工程规则](AGENTS.md)，页面、交互和样式见[设计系统](DESIGN-SYSTEM.md)。

## 启动与配置

在仓库根目录运行 `pnpm dev` 启动完整开发环境。已准备依赖和 API 客户端且后端可用时，用 `pnpm dev:client` 单独启动前端。

[Vite 配置](vite.config.ts) 从仓库根目录读取环境变量，本地开发使用根目录的 `.env.local`。

| 变量              | 默认值                  | 用途                                                             |
| ----------------- | ----------------------- | ---------------------------------------------------------------- |
| `WEB_HTTP_PORT`   | `5178`                  | 开发服务器端口，默认访问 [localhost:5178](http://localhost:5178) |
| `VITE_API_TARGET` | `http://localhost:3006` | 开发代理目标。未指定时按 `API_PORT` 选择本地端口                 |
| `VITE_BASE_PATH`  | `/`                     | 应用部署路径前缀。部署到子路径时在构建前配置                     |

## React 代码组织示例

[房间详情](src/pages/rooms/RoomDetails.tsx)按[任务类型](src/pages/rooms/detail/roomViews.ts)选择组件。[租住记录](src/pages/rooms/RoomRecords.tsx)只需公寓 ID、房间 ID 和打开租约的回调。[经营分析](src/pages/rooms/detail/RoomAnalysis.tsx)独立管理月份与查询。房间和招租入口通过 [ProspectTask](src/pages/leases/prospect/ProspectTask.tsx) 选择房源和预订组件。

预约带看默认隐藏，旧预约链接回到招租房源页。仅在专项验证时为入口 HTML 的 `<html>` 设置 `data-visits="enabled"`。该开关只控制前端展示和查询，后端权限与存量预约保持不变。

事件时间按[数据库时间约定](../api/README.md#数据库时间)展示。只显示日期时使用 [businessDay](src/lib/today.ts)，当前业务日使用同文件的 `today()`。

公寓读取使用 [useRead](src/auth/useRead.ts) 绑定当前授权范围与请求取消信号。文本字段由 [read](src/lib/read.ts) 读取，收付方式校验和收退款参数转换见 [payment](src/components/business/payment.ts)。租约任务的[标题](src/pages/leases/leasePanels.ts)与[返回路径](src/pages/leases/leaseTrail.ts)分别维护。

- 文件按外部依赖、项目依赖、同域依赖与样式、私有类型、常量、组件组织。类型使用 `import type` 或行内 `type`。
- 组件内部按数据依赖和操作顺序组织。先定义查询参数，再使用查询结果。依赖事件处理器的配置放在处理器之后。所有 Hook 调用完成后再按加载、错误和空态提前返回。
- 静态映射和阈值放在模块顶层，实例值留在组件内。多行事件逻辑移出 JSX，提交值在处理器或转换函数中构造。默认使用 `const`，缩小可变状态的作用域。

## 定向验证

根据[仓库测试规则](../../AGENTS.md#agent-本地测试运行规则)选择相关检查。在仓库根目录运行 `pnpm --filter @rental-hub/client <脚本>`，脚本定义见 [package.json](package.json)。

| 脚本              | 验证内容                                                 |
| ----------------- | -------------------------------------------------------- |
| `typecheck`       | 客户端 TypeScript 类型                                   |
| `lint:ci`         | 客户端源码 ESLint                                        |
| `build`           | 类型检查及 Vite 生产构建                                 |
| `test:components` | [焦点、校验与弹层交互](test/modal.mjs)                   |
| `test:browser`    | 先构建，再运行[登录与注册等浏览器回归](test/browser.mjs) |

跨端经营和公寓授权专项在仓库根目录运行 `pnpm test:operations`。仅在任务需要对应场景或明确要求时运行。

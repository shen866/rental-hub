# 平台管理端

在仓库根目录按[开发指南](../../docs/development.md)准备依赖和 API。运行 `pnpm dev:client` 启动两个前端，从 [管理端](http://localhost:5178/admin/) 进入。经营端 Vite 按同源路径代理管理端和 API。管理端内部监听 127.0.0.1，端口由 ADMIN_HTTP_PORT 指定，默认 5179。请从经营端端口访问以共享登录。

经营端和管理端各有独立首页。经营端在「全部功能」搜索框旁提供切换链接，管理端在顶栏提供切换链接，经营端仅对具备平台权限的账号显示切换入口。登录、注册、个人资料、公寓内角色与经营设置继续由经营端承载。管理端不选择公寓，授权由账号权限决定。登录失效时只传递已登记的目的地标识。

## 管理看板

首页按授权展示平台规模、配额达限、运行状态和最近五条操作。概览可以手动刷新，运行状态每 30 秒采集。仅有健康权限时只检查数据库就绪，系统管理员还可看到 API 状态和版本。审计摘要只显示操作类型、时间和失败标识，详情在系统审计查看。

桌面端通过侧栏打开管理功能，窄屏点击「管理功能」定位到分组菜单。仅有功能权限的账号直接显示菜单。

| 分组       | 管理端路径（相对 /admin/）                                          |
| ---------- | ------------------------------------------------------------------- |
| 账号与权限 | accounts/users、accounts/roles、accounts/handover、accounts/appeals |
| 公寓与配额 | apartments、quotas                                                  |
| 服务设置   | services/sms、services/ai、services/ai/models                       |
| 运维与审计 | ops、ops/events、audit                                              |

[异常事件管理](../../docs/domain/platform.md#异常事件管理)位于「运维与审计」，可按公寓、事件类型或编号搜索并提交重放。

仅系统管理员可查看[只读运维页](../../deploy/README.md#只读运维)。本地开发未挂载任务记录时仍可查看健康探针。

[路由表](../../packages/frontend/src/adminRoutes.ts) 同时用于旧链接、登录回跳和页面解析。菜单、直达页面和操作分别按授权校验。切换账号后重载当前页面并重新读取授权。

## 验证

- 运行 `pnpm --filter @rental-hub/admin test` 验证审计摘要。
- 依次运行 `pnpm --filter @rental-hub/client build` 和 `pnpm --filter @rental-hub/admin build`。Web 镜像将后者放到 admin 子目录。
- 安装 Playwright Chromium 后，运行 `pnpm --filter @rental-hub/admin test:browser`。浏览器测试加载两个构建产物并模拟接口，真实授权由 [HTTP E2E](../api/test/platform-account.e2e-spec.ts) 单独验证。
- 验证子路径时，在根目录依次运行以下命令。临时产物使用单独目录，保留根路径的构建结果。

  ```sh
  VITE_BASE_PATH=/rental-hub/ pnpm --filter @rental-hub/client exec vite build --outDir node_modules/.prefix-preview
  VITE_BASE_PATH=/rental-hub/ pnpm --filter @rental-hub/admin exec vite build --outDir node_modules/.prefix-preview
  VITE_BASE_PATH=/rental-hub/ pnpm --filter @rental-hub/admin test:browser node_modules/.prefix-preview
  ```

- [部署验证](../../deploy/README.md#双前端部署验证)使用临时管理员，通过真实 Web、API 和 PostgreSQL 验证登录回跳与两个入口。测试脚本只连接本机回环地址。

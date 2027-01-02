# 前端架构

[系统架构](overview.md) · [客户端开发指南](../../apps/client/README.md) · [前端工程规范](../../apps/client/AGENTS.md)

## 启动与路由

[main.tsx](../../apps/client/src/main.tsx) 绑定当前账号，创建 React Query 客户端，挂载浏览器路由和全局反馈组件。查询和写入默认关闭自动重试。其他标签页变更登录凭据时，当前页重新加载。

[Setup](../../apps/client/src/auth/Setup.tsx) 先检查初始化状态。初始化完成后，[App](../../apps/client/src/App.tsx) 根据凭据选择登录入口或受保护路由。切换账号时先清空内存查询，再绑定新凭据。

[ManagementShell](../../apps/client/src/layout/ManagementShell.tsx) 承载一级导航与范围选择。[OperatingView](../../apps/client/src/auth/OperatingView.tsx) 为经营视图提供上下文。路由决定当前页面，页面持有临时任务，表单持有草稿。返回和提交后的行为见[导航与状态管理](../../apps/client/PAGE-STRUCTURE.md#导航与状态管理)。

## 平台管理端

[Admin](../../apps/admin/README.md) 在同源 `/admin/` 下独立挂载路由与查询缓存。它只绑定账号凭据，按平台授权挂载[菜单和页面](../../apps/admin/src/access/Platform.tsx)，不创建经营视图。两端各自维护首页和导航，使用[顶栏切换入口](../../packages/frontend/src/SystemSwitch.tsx)进入另一端首页。Client 保留登录、个人中心、公寓角色及高级设置。旧系统设置链接与登录回跳按[目的地白名单](../../packages/frontend/src/adminRoutes.ts)整页跳转。管理端的 API 基路径与 Client 一致，静态资源使用 Admin 自己的基路径。账号失效时回经营端登录，成功后返回原管理功能。

管理端将账号授权查询和[操作区缓存](../../apps/admin/src/GrantScope.tsx)分开。管理请求被拒绝时重新读取授权。授权变化会重建操作区并关闭旧表单和确认弹窗。两端共用[会话清理](../../packages/frontend/src/session.ts)，换号、退出或登录失效时清除该标签页的经营选择、助手会话和旧版目录返回位置，保留待核对的收付款记录。

## 经营范围与查询缓存

[经营会话](../../packages/api-client/src/operating-session.ts)按视图创建。选择范围时保存选择快照，调用后端解析可访问公寓。账号、会话版本、组合版本、成员和权限等信息共同构成缓存分区。重新选择或关闭视图会使原绑定失效。

[useScope](../../apps/client/src/auth/useScope.ts) 优先使用任务上下文，否则读取路由上下文。访问单栋公寓时，`scope.enter(id)` 按需换取公寓凭据。同一视图内并发进入同一公寓会复用请求。

[useRead](../../apps/client/src/auth/useRead.ts) 将范围、目标公寓和查询条件组合成查询键，并把取消信号传给 API 客户端。[统一请求层](../../packages/api-client/src/custom-instance.ts)负责路径前缀、凭据绑定和结果解包。凭据不进入查询键。

## 写入与反馈

[useOperatingWrite](../../apps/client/src/components/business/OperatingAction/useOperatingWrite.ts) 在提交时进入目标公寓，把表单快照、请求选项和请求标识传给用例。成功后默认使当前范围的查询失效。只影响单栋数据的操作可缩小失效范围。

涉及收付的任务可通过[交易核对](../../packages/api-client/src/cash-recovery.ts)保留原请求信息。写入结果未确定时，先核对原交易。失败提示和表单反馈见[设计系统](../../apps/client/DESIGN-SYSTEM.md#提示与反馈)。

## 定位改动

- 页面入口和专用任务从 [pages](../../apps/client/src/pages/) 查找。
- [跨应用前端能力](../../packages/frontend/src/)包含平台路由映射、账号表单提交、请求反馈、字段读取和公寓重名展示。两个应用通过包入口复用，禁止互相导入应用源码。
- 通用控件在 [ui](../../packages/ui/README.md)，共享业务组件在 [business](../../apps/client/src/components/business/)。
- [Guide](../../apps/guide/README.md) 独立构建设计语言和通用组件文档，只依赖共享 UI 和前端基础库。[经营示例](../../apps/client/examples/)由 Client 独立构建，使用模拟数据。两个示例站均不参与生产 Web 发布。

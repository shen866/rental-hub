# 移动端项目规范

## 架构

- 本应用是独立 workspace，不与 `apps/web` 共享页面、路由或 UI 组件；仅共享 `@rental-hub/api-client`。
- 使用 React 19、Vite 8、react-router-dom 7、antd-mobile 5.43.0 与 TanStack Query。
- 主框架四栏为工作台、房源、账单、合同；设置与通知从顶部 Header 进入。
- 开发端口 5179；生产构建发布到桌面站点的 `/mobile/` 子路径。API 基路径由 `VITE_API_BASE_PATH` 独立注入。

## 实现规则

- 数据请求使用生成式 React Query hooks；生成层未提供 mutation hook 时，用 `useMutation` 调用生成的请求函数，不手写 URL。
- 优先使用 antd-mobile 组件；禁止重造已有交互组件、使用 `.adm-*` 内部选择器或 `!important`。
- 一个文件一个复杂组件，页面私有组件就近放置；通用组件放 `src/components`。
- 列表、详情与操作必须遵循后端状态约束，不用前端改状态或假按钮代替业务接口。
- 弹层表单提交期间禁用重复提交；失败保留输入，成功后关闭弹层并刷新相关查询。
- 构建：`pnpm --filter @rental-hub/mobile build`；静态检查：`lint:ci` 与 `typecheck`。

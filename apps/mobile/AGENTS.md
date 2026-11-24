# 移动端项目规范

## 架构

- 本应用是独立 workspace，不与 `apps/web` 共享页面、路由或 UI 组件；仅共享 `@rental-hub/api-client`。
- 使用 React 19、Vite 8、react-router-dom 7、antd-mobile 5.43.0 与 TanStack Query。
- 主框架五栏为工作台、房源、租务、账务、我的；账号、组织、设置和数据迁入集中在「我的」，业务档案与投资测算从工作台快捷入口进入。各页面根据类型自行渲染标题、返回和操作区，不使用全局统一 Header。
- 开发端口 5179；生产构建发布到桌面站点的 `/mobile/` 子路径。API 基路径由 `VITE_API_BASE_PATH` 独立注入。

## 实现规则

- 修改移动端页面与交互前，参阅[移动端 UI 规范](UI-GUIDELINES.md)。
- 数据请求使用生成式 React Query hooks；生成层未提供 mutation hook 时，用 `useMutation` 调用生成的请求函数，不手写 URL。
- 移动端卡片列表不使用页码、上一页/下一页分页组件；数据较多时使用滚动加载，切换筛选条件后重新加载；滚动列表通过通用 Hook 组合 TanStack Query 的 useInfiniteQuery 与生成的请求函数、缓存键。
- 优先使用 antd-mobile 组件；禁止重造已有交互组件、使用 `.adm-*` 内部选择器或 `!important`。
- 样式使用 Vite 原生 CSS Modules（`*.module.css`），组件与页面样式就近放置；跨页面复用的布局模式放 `src/styles`。`global.css` 只保留项目设计变量和基础重置，不定义业务类名；antd-mobile 使用库默认主题，项目样式通过其公开 CSS 变量取色，不覆盖全局 `--adm-*` 变量。
- CSS 类名使用 camelCase，通过 `styles.className` 引用；跨组件外观差异通过组件 props、修饰类或 CSS 变量表达，不依赖其他组件的类名、全局选择器或样式加载顺序。
- 一个文件一个复杂组件，页面私有组件就近放置；通用组件放 `src/components`。
- 同一页面有多个操作弹层时，将各自的字段、校验和提交参数转换放在对应表单旁。选择器返回数组、金额输入返回字符串时，在提交边界转换成接口要求的类型。多个表单复用转换前，先核对必填项、空值和备注处理规则是否一致。
- 列表、详情与操作必须遵循后端状态约束，不用前端改状态或假按钮代替业务接口。
- 弹层表单提交期间禁用重复提交；失败保留输入，成功后关闭弹层并刷新相关查询。
- 构建：`pnpm --filter @rental-hub/mobile build`；静态检查：`lint:ci` 与 `typecheck`。

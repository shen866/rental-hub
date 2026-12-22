# 前端工程规则

继承[仓库规则](../../AGENTS.md)。
每条规则只维护一处。
UI/UX 只写入 [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md)。
设计、开发、修改或评审客户端页面、弹窗、抽屉及交互前，必须阅读并遵守[页面职责与交互设计规范](DESIGN-SYSTEM.md#页面职责与交互设计规范)和[基础设计语言](DESIGN-SYSTEM.md#基础设计语言)。按任务另查[组件规范](DESIGN-SYSTEM.md#组件规范)、[页面组织](DESIGN-SYSTEM.md#页面组织)和[验收](DESIGN-SYSTEM.md#设计交付与验收)。

## 路由与状态

- 手机、桌面共用路由、页面和组件。`src/App.tsx` 注册页面，绑定账号后通过 `ManagementShell` 进入经营页。开发端口 5178，生产用 `VITE_BASE_PATH`。
- 一级页共用 `ManagementShell`，可刷新或直达的任务注册路由，临时任务由父页控制。存量链接集中在 `src/auth/Legacy.tsx` 解析。
- 布局只管结构与交互。列表页管筛选、分页与跨行操作，详情页管路由 ID 和查询。子组件接收所需字段，通过回调上报意图。
- 搜索、筛选、排序只改组件状态，禁止改 URL 或跳转；入页时按 query 初始化。跨页时按已生效条件构造目标 query。可刷新或直达的任务视图（`view` 等）保留在 query 中，切换用 replace 同步，不新增历史。

## 查询与写入

- 遵守后端状态限制，权限变化后重验，禁止模拟写入。
- 接口和类型取自 `@rental-hub/api-client`。使用生成的 hooks 或用 React Query 包装生成函数。公寓数据使用当前授权范围的请求上下文与缓存键，切换账号时清空缓存。
- 使用 `FormItem`、`TextInput`、`Choice` 等表单组件，条件必填和提交校验共用同一判断。经营写入优先使用 `Action`。
- 弹层表单自管字段类型、校验、空值、备注、DTO 转换和提交。用 `isPending` 防重，失败保留输入并反馈，成功刷新受影响查询、回传业务上下文。父页管目标与保存后联动。

## 归属与复用

- `src/pages/<域>/` 放首页和专用组件，`detail/` 按页签、子路由分层。业务复用留在所属域。查询、权限、字段、卡片配置、弹层和回调由用例组件持有。
- 仅共享无业务依赖的工具（`src/lib/`）、技术 Hook（`src/hooks/`）、指令、基础样式和纯 UI。禁止用业务模式开关拼装通用组件。
- 跨模块纯展示组件放 `src/components/ui`，经营操作与查询状态组件放 `src/components/business`，先检查已有组件。

## React 组织

- 一文件一组件，用同名 PascalCase 命名函数。页面按用途命名，新路由页默认导出，公共组件沿用现有入口。
- 文件顺序：外部依赖 → 项目依赖 → 同域依赖与样式 → 私有类型 → 常量 → 组件。类型用 `import type` 或行内 `type`。
- 组件顺序如下。省略空区和分区注释，同类集中，依赖在前，依赖处理器的配置后置。
  1. props → 路由 → 会话与权限 → UI 上下文 → QueryClient。
  2. 表单 → state → ref → id → 表单订阅 → 筛选分页 Hook。
  3. 查询（参数在使用前定义）→ mutation（回调写在配置内）。
  4. 展示数据 → 操作条件 → 视图配置（含 useMemo）。
  5. effect 与清理 → 按操作顺序排列事件处理器（含 useCallback）。多行逻辑移出 JSX。
  6. 所有 Hook 后处理加载、错误、空态，再返回正文。
- 静态映射和阈值放模块顶层，实例值放组件内，提交值放处理器或转换函数。默认 const，分支变量与 let 限最小作用域。

## 样式实现

- 使用带 `tw:` 前缀的 Tailwind v4 工具类。设计变量见 `src/styles/tokens.css`，全局样式入口是 `src/global.css`。优先用 `@theme inline` 暴露的语义工具类（`text-success-fg`、`gap-md`、`text-caption`）；深色变量用 `light-dark()` 写一次。
- 布局、间距、尺寸、颜色、字体和常规状态直接使用工具类。长组合用 `clsx` 按布局、尺寸与间距、视觉、交互、断点分组，同类变体使用静态映射，保留完整类名供 Tailwind 扫描。优先内置变体，例如 `hover:` 已包含悬停媒体查询。
- 元素自身的样式放在元素上。复杂关联选择器、伪元素和特殊动画使用就近的 CSS Modules，复用设计变量和断点，避免连续嵌套任意变体，不用 `@apply` 批量包装普通工具类。
- 重复 UI 结构优先封装 React 组件。仅布局等无结构的公共组合沿用设计系统的公开样式入口。以职责清晰为准，不按类名数量拆文件。
- 状态用 ARIA、变体或条件类，动态值用 CSS 变量。只用公开 API，禁用私有选择器、样式顺序依赖及 `!important`。页面专属抽屉布局通过 Drawer 的 `className`/`bodyClassName`/`footerClassName` 传入，不给通用组件加业务 variant。
- 优先本地字体，数字、日期、编号用 `tabular-nums`。图标按钮设 `aria-label`，装饰图标设 `aria-hidden="true"`，字段关联标签与错误，加载和结果用 `aria-live`。

## 验证与维护

- 根目录运行 `pnpm --filter @rental-hub/client <脚本>`。脚本有 `typecheck`、`lint:ci`、`build`、`test:browser`（含构建）、`test:components`（组件交互）。登录与注册回归见 [browser.mjs](test/browser.mjs)，组件焦点、校验与弹层回归见 [modal.mjs](test/modal.mjs)，跨端经营和公寓授权使用根目录的 `pnpm test:operations`。
- 评审追踪路由参数 → 查询键 → 加载、失败、空态 → 提交防重、错误与刷新范围。
- 设计变更说明原因和范围，核对变量、组件、页面、设计稿和测试。结构或核心语义变更升主版本，新增组件、模式或变量升次版本，细节修正升修订版本。

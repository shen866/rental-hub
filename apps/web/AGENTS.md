# 前端工程规则

继承[仓库规则](../../AGENTS.md)。
每条规则只维护一处。
UI/UX 只写入 [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md)。
改页面或交互前阅读[基础设计语言](DESIGN-SYSTEM.md#基础设计语言)，再按任务查[组件规范](DESIGN-SYSTEM.md#组件规范)、[页面组织](DESIGN-SYSTEM.md#页面组织)和[验收](DESIGN-SYSTEM.md#设计交付与验收)。

## 路由与状态

- 手机、桌面共用路由、页面和组件。`src/App.tsx` 注册页面，受保护业务页置于 `RequireAuth` → `ManagementShell`。开发端口 5178，生产用 `VITE_BASE_PATH`。
- 一级页用 `PrimaryPageLayout`，公寓、房间、租约详情用 `DetailPageLayout`。可刷新或直达的长任务注册路由，`FullPageTaskLayout` 设 `routePage`。临时任务由父页控制。
- 布局只管结构与交互。列表页管筛选、分页与跨行操作，详情页管路由 ID 和查询。子组件接收所需字段，通过回调上报意图。
- 搜索、筛选、排序、页签只改组件状态，禁止改 URL 或跳转。仅入页时校验 query 初始化。跨页时按已生效条件构造目标 query。

## 查询与写入

- 遵守后端状态限制，权限变化后重验，禁止模拟写入。
- 请求、类型、缓存键和 hooks 均取自 `@rental-hub/api-client`。优先生成的 hooks，缺写入 hook 时用 `useMutation` 包装生成函数。卡片列表用 `useCardList` 组合 `useInfiniteQuery`，规范化参数后构造查询键，筛选变化换键从第一页加载。
- `Form.Item` 配 `required: true`，条件必填共用同一判断，选填省略。用 `Form.Section` 分组，`footer` 传 `Form.Submit`，页框关联表单。
- 弹层表单自管字段类型、校验、空值、备注、DTO 转换和提交。用 `isPending` 防重，失败保留输入并反馈，成功刷新受影响查询、回传业务上下文。父页管目标与保存后联动。

## 归属与复用

- `src/pages/<域>/` 放首页和专用组件，`detail/` 按页签、子路由分层。业务复用留在所属域。查询、权限、字段、卡片配置、弹层和回调由用例组件持有。
- 仅共享无业务依赖的工具（`src/lib/`）、技术 Hook（`src/hooks/`）、指令、基础样式和纯 UI。禁止用业务模式开关拼装通用组件。
- 抽到 `src/components/` 必须同时满足：antd-mobile 无等价组件、纯展示值与回调、跨模块多处实际使用、各处被替代行数之和减新增组件行数 > 50。单文件直接放，多文件建同名目录。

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

- Tailwind v4 关闭 Preflight。简单样式用工具类，局部复杂样式用 `*.module.css`、`@reference` 和 `@layer components`。跨模块职责、断点和状态一致才抽取具名样式。
- 状态用 ARIA、变体或条件类，动态值用 CSS 变量。只用公开 API，禁用私有选择器、`.adm-*`、样式顺序依赖及 `!important`。
- 优先本地字体，数字、日期、编号用 `tabular-nums`。图标按钮设 `aria-label`，装饰图标设 `aria-hidden="true"`，字段关联标签与错误，加载和结果用 `aria-live`。

## 验证与维护

- 根目录运行 `pnpm --filter @rental-hub/web <脚本>`。脚本有 `typecheck`、`lint:ci`、`build`、`test:browser`（含构建）。公共控件回归见 [controls.mjs](test/controls.mjs)。
- 评审追踪路由参数 → 查询键 → 加载、失败、空态 → 提交防重、错误与刷新范围。
- 设计变更说明原因和范围，核对变量、组件、页面、设计稿和测试。结构或核心语义变更升主版本，新增组件、模式或变量升次版本，细节修正升修订版本。

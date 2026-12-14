# 前端统一规范

本文件规定前端代码如何组织、实现和验证。修改页面或交互前，同时阅读[页面设计规范](UI-GUIDELINES.md)。

| 需要决定的事项                                               | 维护位置                                                                                                                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由注册、组件选型、状态归属、接口调用、样式实现、自动化测试 | 本文件                                                                                                                                                   |
| 页面布局、视觉层级、组件行为、反馈文案、界面验收             | [页面设计规范](UI-GUIDELINES.md)                                                                                                                         |
| 业务条件、权限与计算口径                                     | [领域模型](https://app.notion.com/p/43405f375f058191807bf3b7024cb9c8)和[功能索引](https://app.notion.com/p/43405f375f058147a4c7f45d6d647566)中的业务分册 |

## 运行与路由

- 手机和桌面共用 React 19、Vite 8、react-router-dom 7、antd-mobile 5.43.0 与 TanStack Query，以及同一套路由、业务页面与 UI 组件。
- 每个页面对应一个正式路由，在 `src/App.tsx` 注册。受保护的常规业务页放在 `RequireAuth` 与 `ManagementShell` 下。
- 开发端口为 5178，生产使用 `VITE_BASE_PATH`。
- 一级页共用 `PrimaryPageLayout`，公寓、房间和租约详情使用 `DetailPageLayout`。公共布局只负责结构、响应式排版与交互，查询、权限、页签内容和提交由业务页面管理。
- 需要刷新或直接访问的长任务注册正式路由，使用 `FullPageTaskLayout` 时设置 `routePage`。临时子任务由当前页面管理打开状态。

## 数据与表单

### 查询与权限

- 请求函数、React Query hooks、缓存键与契约类型从 `@rental-hub/api-client` 引入。优先用生成的 hooks，缺少 mutation hook 时用 `useMutation` 调用生成的请求函数，禁止手写 URL。
- 卡片列表使用 `useCardList` 组合 TanStack Query 的 `useInfiniteQuery`、生成的请求函数与缓存键。先规范化路由及筛选参数，切换筛选时使用新查询键，从第一页加载。
- 页面内的搜索、筛选、排序和页签由组件状态管理，交互不得写入 query、修改地址或触发路由跳转。需要通过链接指定初始条件的页面，仅在进入页面时读取并校验 query，用于初始化组件状态。打开其他页面时，从当前生效的条件构造目标页所需的 query。
- 按业务分册核对术语、办理条件、流程和计算口径。列表、详情与操作遵循后端状态约束及写入接口。权限变化后重新校验，禁止用本地修改状态或假按钮替代接口调用。

### 表单与写入

- 使用项目的 [Form](src/components/Form.tsx) 接入 antd-mobile。字段使用 `Form.Item`，分组使用 `Form.Section`，通过 `footer` 传入 `Form.Submit`，由页框处理提交按钮与表单的关联。
- 必填字段在 `Form.Item` 校验规则中设置 `required: true`，由组件生成星号并校验。条件必填共用同一业务条件，选填项省略该规则。
- 表单值与接口字段不同时，表单类型就在组件文件内声明。各弹层表单就近维护自己的字段、必填校验、空值与备注处理。提交处理器将选择器数组、金额字符串等转换为 DTO 要求的类型。
- 表单用 mutation 的 `isPending` 禁用重复提交。失败回调保留输入并反馈错误，成功回调返回业务上下文并刷新受影响的查询。

## 文件归属与复用

- 新业务页面放在 `src/pages/<域>/`。查询编排、权限条件、表单校验、DTO 转换、列或卡片配置、弹层状态和操作回调保留在负责该用例的组件内部。相似页面分别表达自己的业务规则。
- 模块首页及其专用组件放在模块根目录。详情页放在 `detail/`，详情页签和子路由按实际入口继续分层。例如公寓概览位于 `apartments/detail/overview/`，批量建房位于 `apartments/detail/rooms/batch/`。跨页面复用的业务组件和辅助函数放在所属业务目录。
- `src/components/` 下，组件及其专用样式、子组件等多个实现文件放在以组件命名的目录内。单文件组件直接放在 `src/components/`。
- 可共享的实现仅限业务无关的工具类或方法（含技术性 Hook）、全局指令、全局基础样式、纯 UI 组件。通用工具放 `src/lib/`，技术性 Hook 放 `src/hooks/`，纯 UI 放 `src/components/`。纯 UI 通过 props 接收展示值与回调；需要理解领域状态、业务权限、接口 DTO 或失效哪些缓存的实现留在业务组件。
- 抽取到 `src/components/` 的组件必须同时满足四项条件：antd-mobile 没有行为等价的现成组件、与业务无关、已有多个实际调用点且跨模块、抽取后净减少超过 50 行代码。按 `实际复用次数 × 每处被替代的代码行数 − 抽取组件的代码行数 > 50` 判断；各处长度不同时，逐处累计。每处被替代的行数按等价原实现扣除抽取后调用代码计算。仅在一个模块复用的组件放在该模块内。
- 抽取前检查能否仅以技术或界面词汇描述输入、输出和行为。需要传入业务模式、堆叠布尔开关或注入整套页面流程才能共用时，保留局部实现。

## 组件库与无障碍实现

优先使用 antd-mobile 官方组件，禁止重造已有交互组件。按[页面模式](UI-GUIDELINES.md#页面模式)和[组件行为](UI-GUIDELINES.md#通用组件规范)确定用途，再选择实现。

### 组件选型

| 用途       | 实现与约束                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 导航与页签 | `NavBar` 通过 `--height` 设置高度。状态分类用 `Tabs`，设置 `activeLineMode="fixed"` 和 `--fixed-active-line-width`。互斥视图用 `Segmented`。                                              |
| 记录与列表 | 静态卡用 `Card`，整卡操作用 [ActionCard](src/components/ActionCard.tsx)。字段列表用 `List`，可点击的 `List.Item` 设置 `arrow`。保留默认纵向内边距，通过公开接口设置水平内边距和最小行高。 |
| 输入与筛选 | 使用 `Input`、`TextArea`、`SearchBar` 和 [FilterPanel](src/components/FilterPanel.tsx)。字段复用现有工具类。                                                                              |
| 选择       | 选项组统一从 [Selector](src/components/Selector.tsx) 引入，沿用组件库选择逻辑，键盘与指针共用回调。其他场景按需使用 `Picker`、`Checkbox`、`Switch`。                                      |
| 按钮       | 文字、图标、图文和跳转按钮均使用原生按钮语义，优先用 `Button`。标准、页面主操作和紧凑尺寸分别用 `small`、`middle`、`mini`。底部确认、重置与应用筛选用 `middle`。                          |
| 按钮状态   | 主操作用 `color="primary" fill="solid"`，描边用 `fill="outline"`，文字用 `fill="none"`，危险操作用 `color="danger"`。用 `loading` 和 `disabled` 表达提交中和不可用状态。                  |
| 颜色与热区 | 浅底按钮和 `Tag` 通过公开变量 `--background-color`、`--text-color` 接入语义色。用具名样式设置最小点击区域，避免相邻热区重叠。                                                             |
| 查询反馈   | 异步区域用 [AsyncContent](src/components/AsyncContent/AsyncContent.tsx) 处理加载、失败、空态和重试。独立空态用 `Empty`，加载用 `Skeleton` 或 `DotLoading`。                               |
| 任务与详情 | 按[弹层规则](UI-GUIDELINES.md#弹层)选择 `CompactTaskOverlay`、`FullPageTaskLayout` 或 `RecordDetailOverlay`。仅能完整展示正文与操作的短详情传入 `compact`。                               |
| 容器与反馈 | 底部和侧边面板用 `Popup`，居中模态用 `Modal`，短详情或确认用 `Dialog`，操作菜单用 `ActionSheet`，轻量提示用 `Toast`。                                                                     |

### 无障碍实现

图标按钮通过 `aria-label` 提供名称，装饰性图标设置 `aria-hidden="true"`。关联字段的标签与错误文本，加载与结果通过 `aria-live` 通知读屏用户。

## 样式实现

- 数字、日期和编号使用 `font-variant-numeric: tabular-nums`。生产环境优先使用本地字体或字体子集，避免外部字体加载影响首屏。
- [tokens.css](src/styles/tokens.css) 集中维护项目设计变量和 antd-mobile 公开主题变量，支持浅色和深色模式。[global.css](src/global.css) 是 Tailwind CSS v4 入口，统一维护基础重置、排版和 Tailwind 主题映射。Preflight 关闭，由项目基础样式与 antd-mobile 提供默认外观。
- 主操作填充使用 `--adm-color-primary`，品牌文字使用 `--brand-ink`，选中背景使用 `--brand-tint`，实心状态标签使用 `--status-*-solid`，分隔线使用 `--line`。
- 多个业务模块出现相同的界面结构时，先比对元素职责、断点和状态，再按用途抽取具名样式。页面分区、长表单、卡片网格和弹层布局放在 [layout.css](src/styles/layout.css)，卡片外观、记录行和指标排版放在 [records.css](src/styles/records.css)。例如列表容器使用 `card-grid`，卡片使用 `card-frame`。两者独立使用。
- 仅属于一个模块或组件的复杂布局、子元素和响应式规则就近放在 `*.module.css`。样式表通过 `@reference` 引用全局主题，在 `@layer components` 中组合 Tailwind 和 CSS。简单排版、间距和个别差异可以在 JSX 使用工具类。间距和断点沿用主题映射，`md`、`lg` 对应[响应式布局](UI-GUIDELINES.md#导航与响应式布局)中的平板与桌面起点。
- [shared-utilities.css](src/styles/shared-utilities.css) 定义可组合的 Tailwind `@utility`，包括字段、标签和页签。状态通过现有 ARIA 属性、具名变体或条件类表达，运行时计算值通过 CSS 变量传递。使用语义 Token 和 antd-mobile 公开属性、公开 CSS 变量。禁止依赖其他组件的私有类名、样式加载顺序、`.adm-*` 内部选择器或 `!important`。

## React 文件与组件体

文件依次写外部依赖、项目依赖、同域依赖与样式、私有类型、静态常量、主组件。类型引用用 `import type` 或导入项的 `type`。组件采用 PascalCase 命名函数，文件名与组件同名。页面按用途使用 `ListPage`、`DetailPage`、`EditPage` 等名称，状态命名表达清晰语义。新路由页默认导出，公共组件遵从本端现有导出入口。一个文件一个组件，超过十行的函数（含组件与 Hook）写 JSDoc，说明用途、输入约束或调用结果。

所有组件统一按声明类别分区，省略空区，各区内先声明依赖再声明使用方。无需添加分区注释。

| 顺序        | 内容                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. 环境     | 解构 props，依次读取路由、会话与权限、UI 上下文、QueryClient。                                                   |
| 2. 本地输入 | 依次声明表单实例、useState、useRef、useId、表单订阅及筛选分页 Hook。同类调用连续排列。                           |
| 3. 读请求   | 先规范化参数，再集中声明查询 Hook。依赖前一查询的参数在两次调用之间定义。                                        |
| 4. 写请求   | 集中声明 mutation。成功与失败回调写在对应配置内，共用的刷新或反馈函数在首次被依赖前定义。                        |
| 5. 派生值   | 依次定义显示数据、可操作条件、视图配置；需要缓存的计算在此调用 useMemo。后续处理器参与构造的配置放在处理器之后。 |
| 6. 外部同步 | 集中声明 useEffect，清理函数紧随订阅。effect 依赖稳定回调时先定义该回调。                                        |
| 7. 事件处理 | 按界面的操作顺序定义筛选、打开、关闭、提交等处理器。useCallback 包装的处理器与普通处理器放在同区。               |
| 8. 渲染     | 所有 Hook 之后处理加载、失败和空态，再返回正常 JSX。静态展示组件直接从 props、派生值进入 JSX。                   |

**变量位置按生命周期决定。** 与实例无关的枚举映射和阈值放模块顶层；依赖当前记录的值放组件体；提交时间、DTO、临时累加器放事件或纯转换函数内。默认用 const，只在确需重新赋值的最小作用域用 let。模块顶层不得持有某个页面实例的可变状态。一个值只在单个分支使用时，在该分支首次使用前定义。

**页面分工。** 列表页拥有筛选和跨行操作，表格或卡片接收记录与业务回调。详情页拥有路由 ID 与详情查询，子区块接收所需字段。弹层表单拥有字段、校验、转换和提交状态，父页负责打开目标及保存后的页面联动。展示组件通过 onOpen、onEdit 等 props 上报意图。多行事件逻辑移出 JSX；事件处理器放在所属组件内。

### 实现参考

- [租约列表](src/pages/leases/LeasesPage.tsx) 管理查询、筛选和分页，[租约卡片](src/pages/leases/LeaseListCard.tsx) 组合整卡操作。
- [我的页面](src/pages/settings/MyPage.tsx) 管理编辑入口，[资料编辑弹层](src/pages/settings/ProfileEditorPopup.tsx) 管理表单与提交。

## 验证与代码评审

在仓库根目录执行以下命令。

| 检查                 | 命令                                                                               |
| -------------------- | ---------------------------------------------------------------------------------- |
| 类型与静态规则       | `pnpm --filter @rental-hub/web typecheck`、`pnpm --filter @rental-hub/web lint:ci` |
| 生产构建             | `pnpm --filter @rental-hub/web build`                                              |
| 浏览器回归（含构建） | `pnpm --filter @rental-hub/web test:browser`                                       |

- 公共控件的交互回归见 [controls.mjs](test/controls.mjs)。界面效果按[设计交付与验收](UI-GUIDELINES.md#设计交付与验收)检查。
- 评审页面时，从路由参数追到查询键、首次加载与失败分支、无匹配与无记录分支，再核对提交后的刷新范围、重复提交保护与失败反馈。

## 规范维护

- 变更设计规范时说明原因与影响范围，评估受影响的组件和页面，同步相关 Token、组件、设计稿、代码与测试。
- 按[仓库文档约定](../../AGENTS.md#项目文档与进度跟踪)，经用户明确要求或事先确认后更新对应文档。涉及项目设计的变更记录在 Notion。
- 设计语言的结构或核心语义变化升级主版本，新增组件、模式或 Token 升级次版本，色值、文案与细节修正升级修订版本。

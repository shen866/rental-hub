# 响应式客户端工程规范

本文件约定 Web 端的代码组织、实现与交付流程。修改页面或交互前，阅读[响应式 UI/UX 规范](UI-GUIDELINES.md)和[移动端管理系统设计语言规范](../../docs/移动端管理系统设计语言规范.md)。

## 运行与路由

- 手机和桌面共用 React 19、Vite 8、react-router-dom 7、antd-mobile 5.43.0 与 TanStack Query，以及同一套路由、业务页面与 UI 组件。
- 每个页面对应一个正式路由，在 `src/App.tsx` 注册。受保护的常规业务页放在 `RequireAuth` 与 `ManagementShell` 下。
- 开发端口为 5178，生产使用 `VITE_BASE_PATH`。
- 构建运行 `pnpm --filter @rental-hub/web build`，静态检查运行同一包的 `lint:ci` 与 `typecheck`。

## 接口、查询与表单

- 请求函数、React Query hooks、缓存键与契约类型从 `@rental-hub/api-client` 引入。优先用生成的 hooks，缺少 mutation hook 时用 `useMutation` 调用生成的请求函数，禁止手写 URL。
- 卡片列表使用 `useCardList` 组合 TanStack Query 的 `useInfiniteQuery`、生成的请求函数与缓存键。先规范化路由及筛选参数，切换筛选时使用新查询键，从第一页加载。
- 页面内的搜索、筛选、排序和页签由组件状态管理，交互不得写入 query、修改地址或触发路由跳转。需要通过链接指定初始条件的页面，仅在进入页面时读取并校验 query，用于初始化组件状态。打开其他页面时，从当前生效的条件构造目标页所需的 query。
- 业务术语沿用[领域模型](https://app.notion.com/p/43405f375f058191807bf3b7024cb9c8)。从[功能索引](https://app.notion.com/p/43405f375f058147a4c7f45d6d647566)进入对应分册，核对办理条件、流程图和计算口径。列表、详情与操作遵循后端状态约束及写入接口。权限变化后重新校验，禁止用本地修改状态或假按钮替代接口调用。
- 必填字段在 `Form.Item` 校验规则中设置 `required: true`，由组件生成星号并校验。条件必填共用同一业务条件，选填项省略该规则。
- 表单值与接口字段不同时，表单类型就在组件文件内声明。各弹层表单就近维护自己的字段、必填校验、空值与备注处理。提交处理器将选择器数组、金额字符串等转换为 DTO 要求的类型。
- 表单用 mutation 的 `isPending` 禁用重复提交。失败回调保留输入并反馈错误，成功回调返回业务上下文并刷新受影响的查询。

### 表单容器与提交位置

- 使用 antd-mobile 的 `Form` 和 `Form.Item`，通过 `footer` 在最后一个字段之后放置 `type="submit"` 的按钮。标题区用于标题和返回或关闭。分组使用 `FormSection`，标签在控件上方，组内按留白排版。
- 选择容器前检查实际可用高度。标题、字段、说明、校验错误、安全区和底部操作在最小支持视口能同时显示，且软键盘打开时仍可操作，才适合短表单弹层。验收标准是无需滚动即可看到并操作完整内容。
- 多分组长表单、可增删明细、批量预览或条件展开后可能超出一屏的任务直接使用全屏页面。需要刷新或直接访问的任务使用业务路由；从当前任务临时进入的子任务可使用全屏任务视图。页面允许正常纵向滚动。临界弹层随视口和内容变化重新测量，超出可用空间时保留已填内容并切换到全屏。
- 验证小屏、横屏、软键盘、校验失败和动态加行状态，检查提交按钮可达、焦点、返回和未保存提醒。

## 页面文件归属

- 新业务页面放在 `src/pages/<域>/`。查询编排、权限条件、表单校验、DTO 转换、列或卡片配置、弹层状态和操作回调保留在负责该用例的组件内部。相似页面分别表达自己的业务规则。
- 模块首页及其专用组件放在模块根目录。详情页放在 `detail/`，详情页签和子路由按实际入口继续分层。例如公寓概览位于 `apartments/detail/overview/`，批量建房位于 `apartments/detail/rooms/batch/`。跨页面复用的业务组件和辅助函数放在所属业务目录。
- `src/components/` 下，组件及其专用样式、子组件等多个实现文件放在以组件命名的目录内。单文件组件直接放在 `src/components/`。
- 可共享的实现仅限业务无关的工具类或方法（含技术性 Hook）、全局指令、全局基础样式、纯 UI 组件。通用工具放 `src/lib/`，技术性 Hook 放 `src/hooks/`，纯 UI 放 `src/components/`。纯 UI 通过 props 接收展示值与回调；需要理解领域状态、业务权限、接口 DTO 或失效哪些缓存的实现留在业务组件。
- 抽取到 `src/components/` 的组件必须同时满足四项条件：antd-mobile 没有行为等价的现成组件、与业务无关、已有多个实际调用点且跨模块、抽取后净减少超过 50 行代码。按 `实际复用次数 × 每处被替代的代码行数 − 抽取组件的代码行数 > 50` 判断；各处长度不同时，逐处累计。每处被替代的行数按等价原实现扣除抽取后调用代码计算。仅在一个模块复用的组件放在该模块内。
- 抽取前检查能否仅以技术或界面词汇描述输入、输出和行为。需要传入业务模式、堆叠布尔开关或注入整套页面流程才能共用时，保留局部实现。

## 组件库与无障碍实现

优先使用 antd-mobile 官方组件，禁止重造已有交互组件。纯文字、纯图标、图标加文字及用于页面跳转的按钮均使用 `<button>` 元素，优先使用 `Button`。

| 用途        | 组件                      |
| ----------- | ------------------------- |
| 页面导航    | `NavBar`                  |
| 卡片        | `Card`                    |
| 按钮        | `Button`                  |
| 状态筛选    | `Tabs`                    |
| 搜索        | `SearchBar`               |
| 字段列表    | `List`                    |
| 状态标签    | `Tag`                     |
| 底部弹层    | `Popup`                   |
| 输入框      | `Input`                   |
| 提示        | `Toast`                   |
| 确认        | `Dialog`                  |
| 空状态      | `Empty`                   |
| 加载        | `DotLoading` / `Skeleton` |
| 勾选 / 开关 | `Checkbox` / `Switch`     |

图标按钮通过 `aria-label` 提供名称，装饰性图标设置 `aria-hidden="true"`。关联字段的标签与错误文本，加载与结果通过 `aria-live` 通知读屏用户。

## 样式实现

- 数字、日期和编号使用 `font-variant-numeric: tabular-nums`。生产环境优先使用本地字体或字体子集，避免外部字体加载影响首屏。
- [tokens.css](src/styles/tokens.css) 集中维护项目设计变量和 antd-mobile 公开主题变量，支持浅色和深色模式。[global.css](src/global.css) 是 Tailwind CSS v4 入口，统一维护基础重置、排版和 Tailwind 主题映射。Preflight 关闭，由项目基础样式与 antd-mobile 提供默认外观。
- 多个业务模块出现相同的界面结构时，先比对元素职责、断点和状态，再按用途抽取具名样式。页面分区、长表单、卡片网格和弹层布局放在 [layout.css](src/styles/layout.css)，卡片外观、记录行和指标排版放在 [records.css](src/styles/records.css)。例如列表容器使用 `card-grid`，卡片使用 `card-frame`。两者独立使用。
- 仅属于一个模块或组件的复杂布局、子元素和响应式规则就近放在 `*.module.css`。样式表通过 `@reference` 引用全局主题，在 `@layer components` 中组合 Tailwind 和 CSS。简单排版、间距和个别差异可以在 JSX 使用工具类。间距以 4px 为基数，`md` 和 `lg` 分别从 768px 和 1024px 起。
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

### 卡片列表与弹层表单骨架

页面持有查询、编辑目标和提交动作。滚动加载使用现有 useCardList。下例省略导入、字段、加载反馈与具体业务逻辑；需要外部同步时，在派生值和事件处理器之间声明 effect。

```tsx
/** 展示记录卡片，在弹层内编辑选中的记录。 */
export default function RecordListPage() {
  // 环境与上下文
  const [searchParams] = useSearchParams();

  // 本地输入与状态
  const [form] = Form.useForm<RecordFormValues>();
  const [keyword, setKeyword] = useState(
    () => searchParams.get('keyword') ?? '',
  );
  const [editing, setEditing] = useState<RecordListItemDto | null>(null);

  // 读请求 → 写请求
  const list = useCardList(
    recordsControllerList,
    getRecordsControllerListQueryKey,
    { keyword: keyword.trim() || undefined, pageSize: 20 },
  );
  const update = useRecordsControllerUpdate({
    mutation: {
      onSuccess: () => {
        /* 关闭弹层，刷新受影响的查询 */
      },
      onError: () => {
        /* 反馈失败，保留表单 */
      },
    },
  });

  // 派生值
  const rows = list.data?.data.items ?? [];

  // 事件处理
  function handleEdit(row: RecordListItemDto) {
    /* 回填表单，打开弹层 */
  }
  function handleClose() {
    /* 关闭弹层 */
  }
  function handleSubmit(values: RecordFormValues) {
    /* 转换 DTO，调用 update.mutate */
  }
  async function handleLoadMore() {
    await list.fetchNextPage();
  }

  // 渲染：卡片列表 → 滚动加载 → 编辑弹层
  return (
    <>
      <SearchBar value={keyword} onChange={setKeyword} />
      {rows.map((row) => (
        <Card key={row.id} title={row.name}>
          <Button size="small" onClick={() => handleEdit(row)}>
            编辑
          </Button>
        </Card>
      ))}
      <InfiniteScroll
        key={list.listKey}
        hasMore={Boolean(list.hasNextPage)}
        loadMore={handleLoadMore}
      />
      <Popup visible={editing !== null} onMaskClick={handleClose}>
        <Form form={form} onFinish={handleSubmit}>
          {/* 编辑字段 */}
          <Button
            size="small"
            type="submit"
            loading={update.isPending}
            disabled={update.isPending}
          >
            保存
          </Button>
        </Form>
      </Popup>
    </>
  );
}
```

## 交付与评审

- 核心页面的设计稿覆盖默认、加载、空态、错误、无权限、长文本与极值、操作成功与失败，并提供小屏适配版本。
- 设计稿的组件名称与代码一致，标注状态、尺寸、交互、边界值、最大长度及 Token 引用。交付可复用组件时保留组件本身。
- 界面验收时核对主题、语义 Token、状态文字与颜色、关键正文字号及触控热区。验证提交中、失败重试、危险操作和弹层开关，检查输入保留、操作确认与焦点行为。在小屏检查安全区，在桌面核对同一任务的状态与操作含义。
- 评审页面时，从路由参数追到查询键、首次加载与失败分支、无匹配与无记录分支，再核对提交后的刷新范围、重复提交保护与失败反馈。

## 规范变更

- 变更设计规范时说明原因与影响范围，评估受影响的组件和页面，同步相关 Token、组件、设计稿、代码与测试。按根目录 `AGENTS.md` 的文档变更要求，更新仓库中的对应规范，涉及项目设计的变更记录在 Notion。
- 设计语言的结构或核心语义变化升级主版本，新增组件、模式或 Token 升级次版本，色值、文案与细节修正升级修订版本。

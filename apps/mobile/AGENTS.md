# 移动端项目规范

## 架构

- 本应用是独立 workspace，不与 `apps/web` 共享页面、路由或 UI 组件；仅共享 `@rental-hub/api-client`。
- 使用 React 19、Vite 8、react-router-dom 7、antd-mobile 5.43.0 与 TanStack Query。
- 主框架五栏为工作台、房源、租务、账务、我的；账号、组织、设置和数据迁入集中在「我的」，业务档案从工作台快捷入口进入。各页面根据类型自行渲染标题、返回和操作区，不使用全局统一 Header。
- 开发端口 5179；生产构建发布到桌面站点的 `/mobile/` 子路径。API 基路径由 `VITE_API_BASE_PATH` 独立注入。

## 实现规则

- 修改移动端页面与交互前，参阅[移动端 UI 规范](UI-GUIDELINES.md)。
- 数据请求使用生成式 React Query hooks；生成层未提供 mutation hook 时，用 `useMutation` 调用生成的请求函数，不手写 URL。
- 移动端卡片列表不使用页码、上一页/下一页分页组件；数据较多时使用滚动加载，切换筛选条件后重新加载；滚动列表通过通用 Hook 组合 TanStack Query 的 useInfiniteQuery 与生成的请求函数、缓存键。
- 优先使用 antd-mobile 组件；禁止重造已有交互组件、使用 `.adm-*` 内部选择器或 `!important`。
- 样式使用 Vite 原生 CSS Modules（`*.module.css`），组件与页面样式就近放置；跨页面复用的布局模式放 `src/styles`。`global.css` 只保留项目设计变量和基础重置，不定义业务类名；antd-mobile 使用库默认主题，项目样式通过其公开 CSS 变量取色，不覆盖全局 `--adm-*` 变量。
- CSS 类名使用 camelCase，通过 `styles.className` 引用；跨组件外观差异通过组件 props、修饰类或 CSS 变量表达，不依赖其他组件的类名、全局选择器或样式加载顺序。
- 同一页面有多个操作弹层时，将各自的字段、校验和提交参数转换放在对应表单旁。选择器返回数组、金额输入返回字符串时，在提交边界转换成接口要求的类型。各业务表单自行处理必填项、空值和备注。
- 列表、详情与操作必须遵循后端状态约束，不用前端改状态或假按钮代替业务接口。
- 弹层表单提交期间禁用重复提交；失败保留输入，成功后关闭弹层并刷新相关查询。
- 构建：`pnpm --filter @rental-hub/mobile build`；静态检查：`lint:ci` 与 `typecheck`。

## 页面文件归属

- 在 `src/App.tsx` 注册路由，受保护的常规业务页放在 RequireAuth 与 AppShell 下。
- 新业务页面放在 `src/pages/<域>/`。查询编排、权限条件、表单校验、DTO 转换、列或卡片配置、弹层状态和操作回调保留在负责该用例的组件内部。相似页面分别表达自己的业务规则。
- 可共享的实现仅限业务无关的工具类或方法（含技术性 Hook）、全局指令、全局基础样式、纯 UI 组件。通用工具放 `src/lib/`，技术性 Hook 放 `src/hooks/`，纯 UI 放 `src/components/`。纯 UI 通过 props 接收展示值与回调；需要理解租约状态、业务权限、接口 DTO 或失效哪些缓存的实现留在业务组件。
- 抽取前检查能否仅以技术或界面词汇描述输入、输出和行为。需要传入业务模式、堆叠布尔开关或注入整套页面流程才能共用时，保留局部实现。
- 接口请求、缓存键与契约类型从 `@rental-hub/api-client` 引入。表单值与接口字段有差异时，表单类型放在组件文件内，提交转换放在组件的处理器内。

## React 文件与组件体

文件依次写外部依赖、项目依赖、同域依赖与样式、私有类型、静态常量、主组件。类型引用用 `import type` 或导入项的 `type`。组件采用 PascalCase 命名函数，文件名与组件同名。新路由页默认导出，公共组件遵从本端现有导出入口。一个文件一个组件，超过十行的函数（含组件与 Hook）写 JSDoc，说明用途、输入约束或调用结果。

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
/** 展示租客卡片，在弹层内编辑选中的记录。 */
export default function TenantListPage() {
  // 环境与上下文
  const [searchParams] = useSearchParams();

  // 本地输入与状态
  const [form] = Form.useForm<TenantFormValues>();
  const [editing, setEditing] = useState<TenantListItemDto | null>(null);

  // 读请求 → 写请求
  const keyword = searchParams.get('keyword') ?? undefined;
  const list = useCardList(
    tenantsControllerList,
    getTenantsControllerListQueryKey,
    { keyword, pageSize: 20 },
  );
  const update = useTenantsControllerUpdate({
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
  function handleEdit(row: TenantListItemDto) {
    /* 回填表单，打开弹层 */
  }
  function handleClose() {
    /* 关闭弹层 */
  }
  function handleSubmit(values: TenantFormValues) {
    /* 转换 DTO，调用 update.mutate */
  }
  async function handleLoadMore() {
    await list.fetchNextPage();
  }

  // 渲染：卡片列表 → 滚动加载 → 编辑弹层
  return (
    <>
      {rows.map((row) => (
        <Card key={row.id} title={row.name}>
          <Button onClick={() => handleEdit(row)}>编辑</Button>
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

## Hook 使用约定

所有常规 Hook 在组件或自定义 Hook 顶层无条件调用。参数无效时通过 enabled 控制请求，或由父组件决定是否挂载子组件。具体业务请求使用生成的方法名。

| Hook                                                 | 用途与边界                                                                                                                                                                             |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| useState                                             | 保存会变化且影响渲染的本地输入，如草稿搜索词、当前编辑对象。依赖旧值时用函数式更新。能从 props、URL、表单或 query 得出的值直接派生。                                                   |
| useRef、useId                                        | ref 保存 DOM 引用、计时器等跨渲染句柄；需要触发渲染的值用 state。useId 绑定控件与标签；列表 key 使用记录 ID。                                                                          |
| useEffect                                            | 同步浏览器事件、订阅、定时器等外部资源。列全响应式依赖，清理监听与计时器。点击提交放事件处理器，查询交给 Query Hook。                                                                  |
| useMemo、useCallback                                 | 前者缓存有成本的纯计算或需要稳定引用的值，后者供订阅或依赖稳定回调的子组件使用。列出全部依赖，正确性须与缓存命中无关。                                                                 |
| useContext、useAuth                                  | Context 在对应 Provider 内消费。页面从本端会话与权限 Hook 获取身份和按钮条件，业务操作条件在所属组件内派生；服务端独立验证权限。                                                       |
| useParams、useSearchParams、useLocation、useNavigate | 分别读取路径 ID、读写可分享筛选、读取当前位置、执行导航。解析缺失或无效参数后再查询。更新一项筛选保留其余 URL 参数。                                                                   |
| Form.useForm、useWatch                               | 表单所有者创建实例，需要联动的字段精确订阅。在提交边界处理选择器数组、金额字符串与空值。                                                                                               |
| 生成的查询 Hook、useQuery、useQueries                | 常规列表和详情调用生成 Hook；组合查询时复用生成的请求和键。动态数量的并行读取使用 useQueries。缓存键包含影响结果的筛选和分页参数。                                                     |
| 生成的写入 Hook、useMutation、useQueryClient         | 事件中触发 mutate，需要顺序等待时用 mutateAsync 并处理异常。移动端缺少生成 Hook 时以生成的请求函数组合 useMutation。成功后刷新受影响的列表、详情及汇总，失败保留输入；提交期间防重入。 |
| useCardList、useInfiniteQuery、useListStatusCounts   | 移动滚动列表通过 useCardList 组合无限查询；翻页沿用筛选及取消信号。计数随当前业务过滤范围变化，保留服务端总数语义。                                                                    |
| useScrolledPastHeader                                | 滚动阈值使用本端已有布局 Hook，在持有对应容器的组件调用。                                                                                                                              |
| useFlowList、useWorkOrderMutations                   | 已有调用沿用其契约；新增业务查询、转换和回调放在所属组件的对应分区。                                                                                                                   |

## 常规页面调用顺序

1. 解析路由与筛选输入，规范化查询参数。移动卡片列表切换筛选时使用新查询键，从第一页加载。
2. 调用查询 Hook，依次处理首次加载、失败、无匹配和无记录，再渲染业务数据。
3. 在事件处理器中确认操作目标、校验表单、提交 DTO。失败保留输入；成功关闭弹层并刷新受影响的查询。
4. 评审时从路由参数追到查询键、渲染分支及提交后的刷新范围，核对重复提交与失败反馈。

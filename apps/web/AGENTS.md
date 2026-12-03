# 响应式客户端项目规范

## 架构

- 手机和桌面共用本应用的路由、业务页面和 UI 组件。数据请求使用 `@rental-hub/api-client`。
- 使用 React 19、Vite 8、react-router-dom 7、antd-mobile 5.43.0 与 TanStack Query。
- 主框架五栏为工作台、房源、租约、账单、我的。应收账单也可从工作台待办统计进入，应付支出从工作台待办统计进入，收支流水从「我的」进入；账号、组织、设置和数据迁入集中在「我的」，业务档案从工作台快捷入口进入。各页面根据类型自行渲染标题、返回和操作区，不使用全局统一 Header。
- 开发端口 5178，生产使用 `VITE_BASE_PATH`。手机和桌面使用同一套正式路由，每个页面对应一个路由。

## 实现规则

- 修改客户端页面与交互前，参阅[响应式 UI 规范](UI-GUIDELINES.md)。
- 数据请求使用生成式 React Query hooks；生成层未提供 mutation hook 时，用 `useMutation` 调用生成的请求函数，不手写 URL。
- 卡片列表不使用页码、上一页/下一页分页组件；数据较多时使用滚动加载，切换筛选条件后重新加载；滚动列表通过通用 Hook 组合 TanStack Query 的 useInfiniteQuery 与生成的请求函数、缓存键。
- 表单必填项在 `Form.Item` 的校验规则中设置 `required: true`，由组件自动显示星号并校验。条件必填使用同一个业务条件控制 `required`。选填项省略该规则。标签、占位符和辅助说明均不写“必填”“选填”“可选”等提示。
- 优先使用 antd-mobile 组件；禁止重造已有交互组件、使用 `.adm-*` 内部选择器或 `!important`。
- 样式使用 Vite 原生 CSS Modules（`*.module.css`），归属见下文「样式抽取规则」。项目设计变量统一维护在 `src/styles/tokens.css`，由 `global.css` 引入。全局样式只负责基础重置与默认排版，不定义业务类名；antd-mobile 使用库默认主题，项目样式通过其公开 CSS 变量取色，不覆盖全局 `--adm-*` 变量。
- CSS 类名使用 camelCase，通过 `styles.className` 引用；跨组件外观差异通过组件 props、修饰类或 CSS 变量表达，不依赖其他组件的类名、全局选择器或样式加载顺序。
- 同一页面有多个操作弹层时，将各自的字段、校验和提交参数转换放在对应表单旁。选择器返回数组、金额输入返回字符串时，在提交边界转换成接口要求的类型。各业务表单自行处理必填项、空值和备注。
- 列表、详情与操作必须遵循后端状态约束，不用前端改状态或假按钮代替业务接口。
- 弹层表单提交期间禁用重复提交；失败保留输入，成功后关闭弹层并刷新相关查询。
- 构建：`pnpm --filter @rental-hub/web build`；静态检查：`lint:ci` 与 `typecheck`。

## 页面文件归属

- 在 `src/App.tsx` 注册路由，受保护的常规业务页放在 RequireAuth 与 AppShell 下。
- 新业务页面放在 `src/pages/<域>/`。查询编排、权限条件、表单校验、DTO 转换、列或卡片配置、弹层状态和操作回调保留在负责该用例的组件内部。相似页面分别表达自己的业务规则。
- 可共享的实现仅限业务无关的工具类或方法（含技术性 Hook）、全局指令、全局基础样式、纯 UI 组件。通用工具放 `src/lib/`，技术性 Hook 放 `src/hooks/`，纯 UI 放 `src/components/`。纯 UI 通过 props 接收展示值与回调；需要理解租约状态、业务权限、接口 DTO 或失效哪些缓存的实现留在业务组件。
- 抽取到 `src/components/` 的组件必须同时满足四项条件：antd-mobile 没有行为等价的现成组件、与业务无关、已有多个实际调用点且跨模块、抽取后净减少超过 50 行代码。按 `实际复用次数 × 每处被替代的代码行数 − 抽取组件的代码行数 > 50` 判断；各处长度不同时，逐处累计。每处被替代的行数按等价原实现扣除抽取后调用代码计算。仅在一个模块复用的组件放在该模块内。
- 抽取前检查能否仅以技术或界面词汇描述输入、输出和行为。需要传入业务模式、堆叠布尔开关或注入整套页面流程才能共用时，保留局部实现。
- 接口请求、缓存键与契约类型从 `@rental-hub/api-client` 引入。表单值与接口字段有差异时，表单类型放在组件文件内，提交转换放在组件的处理器内。

### 样式抽取规则

- **默认就近放置。** 页面或组件独有的样式放在其旁边的 `*.module.css`。同一业务模块内多个页面共用的样式留在该模块。公共组件由多个模块渲染时，仅由组件内部使用的样式仍归该组件。
- **进入 `src/styles/` 的条件。** 每组样式须同时满足四项条件：antd-mobile 的现成组件样式和项目已有样式均无法直接满足需求、能用布局或视觉词汇描述且与业务无关、已有至少两个不同模块独立使用、抽取后实际减少重复代码。复用点按 JSX 对类名的使用或 CSS Modules 的 `composes` 核对。同一模块的多个文件、同一组件的多个渲染位置均只算一个来源。
- **按完整的视觉用途判断。** 例如卡片边框、圆角和阴影可以作为一组。评估收益时，对照各调用处删去的重复规则与新增的共享规则、引用和局部覆盖。颜色或间距偶然相同不足以抽取。单个页面特有的网格列数、断点或修饰类留在使用方，即使基础样式已经共享。
- **随调用方变化复核。** 修改共享样式时逐组检查实际引用，包括状态和媒体查询。只剩一个归属模块的规则移回该模块，已无使用方的规则删除。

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

## 常规页面调用顺序

1. 解析路由与筛选输入，规范化查询参数。移动卡片列表切换筛选时使用新查询键，从第一页加载。
2. 调用查询 Hook，依次处理首次加载、失败、无匹配和无记录，再渲染业务数据。
3. 在事件处理器中确认操作目标、校验表单、提交 DTO。失败保留输入；成功关闭弹层并刷新受影响的查询。
4. 评审时从路由参数追到查询键、渲染分支及提交后的刷新范围，核对重复提交与失败反馈。

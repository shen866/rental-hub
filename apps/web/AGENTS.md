# 前端项目规范

修改 `apps/web` 中的代码前必须阅读并遵守本文档。

## 架构要点

- 路由使用 react-router-dom 7，`src/main.tsx` 直接加载桌面端应用；移动端是独立 workspace `apps/mobile`，不在本应用内。
- 桌面端位于 `src/desktop`，使用 antd 6 与 `layouts/AdminLayout.tsx` 左侧导航。
- 登录态在 `auth/AuthContext.tsx` 中维护；401 由 API 客户端统一跳转登录页。
- 数据请求一律使用 `@rental-hub/api-client` 生成的 React Query hooks，通过 antd `message` 展示错误。
- 样式规范见根目录 Prettier 配置：`singleQuote: true`、`trailingComma: 'all'`。
- 构建：`tsc --noEmit` + `vite build`（构建内含类型检查）。

## DOM 与组件实现规范

桌面端使用 antd 6。页面和组件必须优先使用组件库已有能力，并尽量保留组件的默认结构、交互和视觉风格。

### 组件选型顺序

实现界面元素时按以下顺序选择：

1. 直接使用 antd 组件。
2. 组合多个 antd 组件实现业务组件。
3. 仅在 antd 没有合适能力时使用原生语义化 HTML。
4. 只有在以上方式都无法满足需求时，才允许实现自定义交互组件。

常见映射包括但不限于：

| 场景             | 应优先使用                                             |
| ---------------- | ------------------------------------------------------ |
| 按钮与操作       | `Button`                                               |
| 输入与选择       | `Input`、`Select`、`DatePicker`、`Cascader`            |
| 单选、多选、开关 | `Radio`、`Checkbox`、`Switch`、`Select`                |
| 表单布局与校验   | `Form`、`Form.Item`                                    |
| 数据展示         | `Table`、`List`、`Card`、`Descriptions`、`Tag`         |
| 容器与分区       | `Card`、`Collapse`、`Tabs`、`Divider`、`Space`         |
| 状态与反馈       | `Tag`、`Badge`、`Alert`、`Empty`、`Result`、`Skeleton` |
| 弹层与确认       | `Modal`、`Drawer`、`Popconfirm`、`Popover`             |
| 导航与流程       | `Menu`、`Pagination`、`Steps`、`Breadcrumb`            |

### 禁止事项

- 禁止用 `div`、`span` 或原生 `button` 重造 antd 已有的按钮、标签、卡片、提示条、开关、步骤条、空状态等组件。
- 禁止复制 antd 的 DOM 结构或类名来模拟组件行为。
- 禁止通过 `.ant-*` 选择器、`!important` 或依赖 antd 内部 DOM 层级覆盖组件样式。
- 禁止仅为了改变圆角、高度、内边距、阴影、字号等外观而包装一套自定义组件。
- 通用界面元素优先使用现有纯 UI 组件。

### 样式边界

- 布局相关样式可以按需设置，例如宽度、外边距、网格、定位、滚动区域和响应式布局。
- 业务语义可以使用 antd 组件的 `type`、`status`、`size`、`disabled` 等公开 props 表达。
- 全局主题通过 `ConfigProvider` 的 `theme` 配置；组件级样式通过项目自有 `className` 或组件公开 `style` 设置，不得选择内部 DOM。
- 页面级样式不得改变 antd 组件的内部结构和默认交互状态。
- 确需自定义样式时，应作用于项目自己的容器类名，并在代码中说明 antd 无法满足的原因。

### 允许使用原生 DOM 的场景

以下场景可以使用原生语义化 HTML：

- 页面结构和静态文本，如 `main`、`section`、`header`、`nav`、`article`、`div`、`span`。
- antd 不提供对应能力，且原生元素语义更准确的场景。
- 仅承担布局职责、不模拟交互控件的容器。

原生交互元素仍需保证键盘操作、焦点状态、可访问名称和正确语义。

### 提交前检查

- 检查是否存在可由 antd 直接替代的自定义交互 DOM。
- 检查是否新增 `.ant-*`、`!important` 或对 antd 内部结构的选择器。
- 组件替换后同步删除无引用的 CSS、props、辅助函数和测试代码。
- 测试应优先通过 role、label 和可见文本查询元素，不依赖 antd 内部类名或 DOM 层级。

## React Query 与 antd Message 使用规范

`antd` 的 `message.error / success / warning / info / loading` 等方法返回的是一个 `PromiseLike` 对象，会在消息关闭后才 resolve。如果在 React Query 的 mutation 回调（`onSuccess`、`onError`、`onSettled`、`onMutate`）中作为简洁箭头函数的返回值被隐式返回，React Query 会等待该 Promise 结束，导致按钮 `loading` 等 `isPending` 状态持续到提示关闭。

**禁止：**

```tsx
onError: (err) => message.error(getErrorMessage(err)),
onSuccess: () => message.success('保存成功'),
```

**正确写法：**

```tsx
onError: (err) => {
  message.error(getErrorMessage(err));
},
onSuccess: () => {
  message.success('保存成功');
},
```

如果需要保留返回值，也必须显式忽略：`void message.error(...)`。
该规则同样适用于 `notification`、`Modal` 等返回 thenable 的 antd 反馈类 API。

## 页面文件归属

- 在 `src/desktop/App.tsx` 注册路由，受保护的常规业务页放在 RequireAuth 与 AdminLayout 下。
- 新业务页面放在 `src/desktop/pages/<域>/`。查询编排、权限条件、表单校验、DTO 转换、列或卡片配置、弹层状态和操作回调保留在负责该用例的组件内部。相似页面分别表达自己的业务规则。
- 可共享的实现仅限业务无关的工具类或方法（含技术性 Hook）、全局指令、全局基础样式、纯 UI 组件。通用工具放 `src/desktop/lib/`，技术性 Hook 放 `src/desktop/hooks/`，纯 UI 放 `src/desktop/components/`。纯 UI 通过 props 接收展示值与回调；需要理解租约状态、业务权限、接口 DTO 或失效哪些缓存的实现留在业务组件。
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

### 桌面列表页骨架

以下省略导入、字段和提交实现。分区按需出现；页面需要监听外部资源时，将 effect 放在派生值之后、事件处理器之前。

```tsx
/** 维护租客列表和当前编辑表单。 */
export default function TenantListPage() {
  // 环境与上下文
  const { message } = App.useApp();

  // 本地输入与状态
  const [form] = Form.useForm<TenantFormValues>();
  const [editing, setEditing] = useState<TenantListItemDto | null>(null);
  const { page, pageSize, pagination } = usePagination();

  // 读请求 → 写请求
  const list = useTenantsControllerList({ page, pageSize });
  const update = useTenantsControllerUpdate({
    mutation: {
      onSuccess: () => {
        /* 关闭编辑、刷新列表、反馈成功 */
      },
      onError: () => {
        /* 展示错误，保留输入 */
      },
    },
  });

  // 派生值
  const rows = list.data?.data.items ?? [];
  const total = list.data?.data.total ?? 0;

  // 事件处理
  function handleEdit(row: TenantListItemDto) {
    /* 设置目标、回填字段 */
  }
  function handleSubmit(values: TenantFormValues) {
    /* 转换 DTO，调用 update.mutate */
  }

  // 引用 handleEdit 的列配置放在处理器之后
  const columns = [/* 展示列、编辑操作列 */];

  // 渲染
  return (
    <>
      <ResizableTable
        rowKey="id"
        columns={columns}
        dataSource={rows}
        loading={list.isLoading}
        pagination={{ ...pagination, total }}
      />
      <Modal
        open={editing !== null}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        confirmLoading={update.isPending}
      >
        <Form form={form} onFinish={handleSubmit}>
          {/* 编辑字段 */}
        </Form>
      </Modal>
    </>
  );
}
```

纯 UI 组件只保留所需分区。确认弹层的内容、忙碌状态和动作均由调用方提供。

```tsx
type ConfirmDialogProps = {
  title: string;
  open: boolean;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  title,
  open,
  pending,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      open={open}
      confirmLoading={pending}
      onOk={onConfirm}
      onCancel={onCancel}
    />
  );
}
```

## Hook 使用约定

所有常规 Hook 在组件或自定义 Hook 顶层无条件调用。参数无效时通过 enabled 控制请求，或由父组件决定是否挂载子组件。具体业务请求使用生成的方法名。

| Hook                                                       | 用途与边界                                                                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| useState                                                   | 保存会变化且影响渲染的本地输入，如草稿搜索词、当前编辑对象。依赖旧值时用函数式更新。能从 props、URL、表单或 query 得出的值直接派生。                               |
| useRef、useId                                              | ref 保存 DOM 引用、计时器等跨渲染句柄；需要触发渲染的值用 state。useId 绑定控件与标签；列表 key 使用记录 ID。                                                      |
| useEffect                                                  | 同步浏览器事件、订阅、定时器等外部资源。列全响应式依赖，清理监听与计时器。点击提交放事件处理器，查询交给 Query Hook。                                              |
| useMemo、useCallback                                       | 前者缓存有成本的纯计算或需要稳定引用的值，后者供订阅或依赖稳定回调的子组件使用。列出全部依赖，正确性须与缓存命中无关。                                             |
| useContext、useAuth、usePermission、useCanRetry            | Context 在对应 Provider 内消费。页面从本端会话与权限 Hook 获取身份和按钮条件，业务操作条件在所属组件内派生；服务端独立验证权限。                                   |
| useParams、useSearchParams、useLocation、useNavigate       | 分别读取路径 ID、读写可分享筛选、读取当前位置、执行导航。解析缺失或无效参数后再查询。更新一项筛选保留其余 URL 参数。                                               |
| Form.useForm、useFormInstance、useWatch                    | 表单所有者创建实例，子字段从当前表单取实例，需要联动的字段精确订阅。在提交边界处理选择器数组、金额字符串与空值。                                                   |
| App.useApp、useErrorMessage、useBreakpoint                 | 桌面页从 antd 上下文取反馈，从项目 Hook 获取错误展示函数，用断点调整布局。mutation 回调使用块体，避免隐式返回 message 的 thenable。                                |
| 生成的查询 Hook、useQuery                                  | 常规列表和详情调用生成 Hook；组合查询时复用生成的请求和键。缓存键包含影响结果的筛选和分页参数。                                                                    |
| 生成的写入 Hook、useMutation、useQueryClient               | 事件中触发 mutate，需要顺序等待时用 mutateAsync 并处理异常。自定义 mutation 复用生成的请求函数。成功后刷新受影响的列表、详情及汇总，失败保留输入；提交期间防重入。 |
| usePagination、useBillFilters、useLeaseFilters             | 桌面分页由一个 Hook 持有，筛选变化回第一页。已有业务筛选 Hook 管理页码时复用其状态。                                                                               |
| useStickyTable、usePageHeadSticky                          | 表格吸顶和页头定位使用本端已有布局 Hook，在持有对应容器的组件调用。                                                                                                |
| useDashboardData、useWorkOrderMutations、批次导入系列 Hook | 已有调用沿用其契约；新增业务查询、转换和回调放在所属组件的对应分区。                                                                                               |

## 常规页面调用顺序

1. 解析路由与筛选输入，规范化查询参数。桌面筛选发生变化时回到第一页，页码已有业务 Hook 持有时复用 buildPagination。
2. 调用查询 Hook，依次处理首次加载、失败、无匹配和无记录，再渲染业务数据。
3. 在事件处理器中确认操作目标、校验表单、提交 DTO。失败保留输入；成功关闭弹层并刷新受影响的查询。
4. 评审时从路由参数追到查询键、渲染分支及提交后的刷新范围，核对重复提交与失败反馈。

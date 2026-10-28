# 前端项目规范

修改 `apps/web` 中的代码前必须阅读并遵守本文档。

## 架构要点

- 路由 react-router-dom 7，应用外壳为 `components/AppShell.tsx`：移动端五栏底部导航依次为房间、租约、工作台（中央）、待办、我的，桌面为同配置左侧导航；登录态在 `auth/AuthContext.tsx`（token + 当前用户存 localStorage）。
- 数据请求一律使用 `@rental-hub/api-client` 生成的 React Query hooks；高频查询由 `data/RentalDataContext.tsx` 聚合，mutation 错误通过 `lib/format.ts` 的 `errorMessage()` 与 antd-mobile Toast 展示。
- 全局错误提示：QueryClient 在 React 树外，通过 QueryCache 的 `onError` 调用 Toast；401 由 API 客户端统一跳转登录页。
- 样式规范见根目录 Prettier 配置：`singleQuote: true`、`trailingComma: 'all'`。
- 单测：`pnpm --filter @rental-hub/web test`（Vitest 4 + jsdom + @testing-library，`src/**/*.test.ts(x)`）；构建：`tsc --noEmit` + `vite build`（构建内含类型检查）。

## 组件文件拆分规范

历史代码中存在一个 `.tsx` 文件包含多个复杂组件的情况。**每次修改 `.tsx` 文件时，必须先检查该文件是否包含多个复杂 React 组件；如包含，随本次修改一并拆分**，不得继续在大文件上堆叠代码。

- **复杂组件的判断**（满足任一即视为复杂，需要独立成文件）：
  - 组件混合了多种职责，如同时包含数据获取、派生计算与渲染；
  - 组件内部包含多个互不相关的 UI 区块（如表格 + 弹层 + 表单 + 详情抽屉）；
  - 状态与副作用（`useState` / `useEffect` 等）数量明显偏多，或 JSX 嵌套层级深、行数多到难以一眼看清。
- **拆分原则**：一个文件一个组件。按职责拆出子组件文件（页面私有的就近放在该页面目录，可复用的提升到 `src/components`）；共享的类型、常量、工具函数提取到独立模块。
- **拆分要求**：拆分是纯结构调整，不得改变组件行为与对外 props；同步更新引用与相关测试。

## DOM 与组件实现规范

本项目使用 antd-mobile 5.43.0。页面和组件中的 DOM 实现必须优先使用 antd-mobile 已提供的组件，并尽量保留组件的默认结构、交互和视觉风格。

### 组件选型顺序

实现界面元素时按以下顺序选择：

1. 直接使用 antd-mobile 组件。
2. 组合多个 antd-mobile 组件实现业务组件。
3. 仅在 antd-mobile 没有合适能力时使用原生语义化 HTML。
4. 只有在以上方式都无法满足需求时，才允许实现自定义交互组件。

常见映射包括但不限于：

| 场景             | 应优先使用                                                     |
| ---------------- | -------------------------------------------------------------- |
| 按钮与操作       | `Button`                                                       |
| 输入与选择       | `Input`、`Selector`、`DatePicker`、`Cascader`                  |
| 单选、多选、开关 | `Radio`、`Checkbox`、`Switch`、`Selector`                      |
| 表单布局与校验   | `Form`、`Form.Item`                                            |
| 数据展示         | `List`、`Card`、`Grid`                                         |
| 容器与分区       | `Card`、`Collapse`、`Tabs`、`Divider`、`Space`                 |
| 状态与反馈       | `Tag`、`Badge`、`NoticeBar`、`Empty`、`ErrorBlock`、`Skeleton` |
| 弹层与确认       | `Popup`、`CenterPopup`、`Dialog`、`Popover`                    |
| 导航与流程       | `NavBar`、`TabBar`、`Pagination`、`Steps`                      |

### 禁止事项

- 禁止用 `div`、`span` 或原生 `button` 重造 antd-mobile 已有的按钮、标签、卡片、提示条、开关、分段选择器、步骤条、空状态等组件。
- 禁止复制 antd-mobile 的 DOM 结构或类名来模拟组件行为。
- 禁止通过 `.adm-*` 选择器、`!important` 或依赖 antd-mobile 内部 DOM 层级覆盖组件样式。
- 禁止仅为了改变圆角、高度、内边距、阴影、字号等外观而包装一套自定义组件。
- 禁止在页面中重复实现已有的项目级业务组件；应优先复用 `src/components` 中的组件。

### 样式边界

- 布局相关样式可以按需设置，例如宽度、外边距、网格、定位、滚动区域和响应式布局。
- 业务语义可以使用 antd-mobile 的 `color`、`fill`、`size`、`disabled` 等公开 props 表达。
- 当前 antd-mobile 5.43.0 的 `ConfigProvider` 不提供 `theme` 属性。全局主题应使用官方公开的全局 CSS 变量（如 `--adm-color-primary`）；组件级主题通过项目自有 `className` 或组件公开 `style` 设置其 `NativeProps` 中声明的 CSS 变量，不得选择内部 DOM。
- 页面级样式不得改变 antd-mobile 组件的内部结构和默认交互状态。
- 确需自定义样式时，应作用于项目自己的容器类名，并在代码中说明 antd-mobile 无法满足的原因。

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

---

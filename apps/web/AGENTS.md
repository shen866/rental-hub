# 前端项目规范

对`apps/web`中所有代码进行修改前需要了解此文档

## 组件使用规范

本项目使用`antd6.0`组建库, 实现页面时优先使用 `antd6.0` 中的组件。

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
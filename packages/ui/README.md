# Rental Hub 共享 UI

工作区内的 React 19 源码包，由使用方的 Vite 和 Tailwind CSS v4 编译。组件不读取账号、路由、接口或经营状态。业务组合留在所属应用。组件用法见[设计系统](../../apps/client/DESIGN-SYSTEM.md)和[交互示例](../../apps/guide/README.md)。

- 从 `@rental-hub/ui` 导入组件、类型和反馈 Hook，从 `@rental-hub/ui/styles` 导入公共样式组合。
- 在应用全局 CSS 中引入下列内容。共享入口包含主题、基础样式、分隔线工具类和组件扫描路径。应用自身的扫描目录相对其 CSS 入口解析，专用变体和动画由应用维护。
- 两个示例站通过 `@rental-hub/ui/source-index` 解析各自的源码清单，通过 `@rental-hub/ui/source-code` 展示示例和实现。源码采集范围由站点自行声明。
- 日期控件默认以上海日期为基准，可通过 today 指定日期。纯日期函数从 `@rental-hub/ui/calendar` 导入，不加载 React 或 CSS。

```css
@import '@rental-hub/ui/styles.css';
@source './';
```

从仓库根目录运行 `pnpm --filter @rental-hub/ui typecheck`、`pnpm --filter @rental-hub/ui test` 和 `pnpm test:components`。组件浏览器用例在 Client 中组合验证共享控件与业务抽屉。

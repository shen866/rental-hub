import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// 默认 waitFor 只等 1s；CI 上多个 jsdom 文件并行时表单校验/重渲染会超过该值
configure({ asyncUtilTimeout: 5000 });

// jsdom 未实现 matchMedia，antd 响应式组件（Grid/ConfigProvider）依赖它
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

// jsdom 未实现 ResizeObserver，antd Table 汇总行测量依赖它
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverStub;

// 禁用 CSS 过渡/动画，避免组件关闭动画在测试结束后仍触发状态更新产生 act 警告
const disableTransitionStyle = document.createElement('style');
disableTransitionStyle.innerHTML =
  '* { transition: none !important; animation: none !important; }';
document.head.appendChild(disableTransitionStyle);

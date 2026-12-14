import './client-errors';
import './global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { unstableSetRender } from 'antd-mobile';
import App from './App';

const darkAppearance = window.matchMedia('(prefers-color-scheme: dark)');
function syncAppearance() {
  document.documentElement.dataset.prefersColorScheme = darkAppearance.matches
    ? 'dark'
    : 'light';
}
syncAppearance();
darkAppearance.addEventListener('change', syncAppearance);

// antd-mobile v5 的函数式组件（Toast.show 等）默认通过 react-dom 的 legacy
// render/unmountComponentAtNode 挂载，React 19 已移除这些 API，需按官方指南
// （mobile.ant.design/guide/v5-for-19）注入基于 createRoot 的渲染器。
const imperativeRoots = new WeakMap<Element | DocumentFragment, Root>();
unstableSetRender((node, container) => {
  let root = imperativeRoots.get(container);
  if (!root) {
    root = createRoot(container);
    imperativeRoots.set(container, root);
  }
  root.render(node);
  return async () => {
    // 延迟到微任务之后卸载，避免在渲染过程中同步 unmount 触发 React 警告
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    root.unmount();
    imperativeRoots.delete(container);
  };
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('root element not found');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

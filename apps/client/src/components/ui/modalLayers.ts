import { createContext } from 'react';

// 同一页面的原生顶层由所有反馈提供者共享，顺序取决于 showModal 调用顺序。
const dialogs = new Set<HTMLDialogElement>();

/** 只让最后打开的弹层显示遮罩，允许中间层提前卸载。 */
export function registerBackdrop(dialog: HTMLDialogElement) {
  const top = () => Array.from(dialogs).at(-1);
  top()?.setAttribute('data-covered', '');
  dialogs.add(dialog);
  return () => {
    dialogs.delete(dialog);
    dialog.removeAttribute('data-covered');
    top()?.removeAttribute('data-covered');
  };
}

/** 每个反馈提供者独立维护原生模态层的打开顺序。顶层关闭后提示回到前一层。 */
export function createModalLayers() {
  const stack = new Set<HTMLElement>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  return {
    mount(layer: HTMLElement) {
      stack.add(layer);
      notify();
      return () => {
        stack.delete(layer);
        notify();
      };
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    host: () => Array.from(stack).at(-1) ?? document.body,
  };
}
export const ModalLayers = createContext<ReturnType<
  typeof createModalLayers
> | null>(null);

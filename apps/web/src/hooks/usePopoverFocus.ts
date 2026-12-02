import { useLayoutEffect, useRef } from 'react';

/** 打开时聚焦输入框或选中项，关闭时将焦点还给仍在页面的触发按钮。 */
export default function usePopoverFocus(visible: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!visible) return;
    const content = panel.current;
    const button = anchor.current?.querySelector('button');
    (
      content?.querySelector<HTMLElement>(
        'input:not(:disabled), [aria-pressed="true"]',
      ) ?? content
    )?.focus({ preventScroll: true });
    return () => {
      if (
        document.activeElement === document.body ||
        content?.contains(document.activeElement)
      )
        button?.focus({ preventScroll: true });
    };
  }, [visible]);

  return { panel, anchor };
}

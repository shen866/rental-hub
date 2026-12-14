import { Selector as MobileSelector, type SelectorProps } from 'antd-mobile';
import type { KeyboardEvent } from 'react';

/** 保留组件库的选中与表单回调，按公开的 option 语义补全键盘操作。 */
export default function Selector<V extends string | number>(
  props: SelectorProps<V>,
) {
  /** 选项或禁用状态变化时，只给组内一个可用项分配 Tab 入口。 */
  function setEntry(group: HTMLDivElement | null) {
    if (!group) return;
    const options = Array.from(
      group.querySelectorAll<HTMLElement>('[role="option"]'),
    );
    const enabled = options.filter((item, index) => {
      const disabled =
        props.disabled || props.options[index]?.disabled || false;
      item.setAttribute('aria-disabled', String(disabled));
      item.tabIndex = -1;
      return !disabled;
    });
    const entry =
      enabled.find((item) => item === document.activeElement) ??
      enabled.find((item) => item.ariaSelected === 'true') ??
      enabled[0];
    if (entry) entry.tabIndex = 0;
  }

  /** 方向键只移动焦点，显式确认才触发原有选择事件。 */
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        '[role="option"][aria-disabled="false"]',
      ),
    );
    const current = items.findIndex((item) => item === event.target);
    if (current < 0) return;
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowUp: -(props.columns || 1),
      ArrowDown: props.columns || 1,
      Home: -current,
      End: items.length - current - 1,
    };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) items[current].click();
      return;
    }
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const target =
      items[Math.max(0, Math.min(current + step, items.length - 1))];
    items[current].tabIndex = -1;
    target.tabIndex = 0;
    target.focus();
  }

  return (
    <div className="contents" ref={setEntry} onKeyDown={moveFocus}>
      <MobileSelector {...props} aria-multiselectable={!!props.multiple} />
    </div>
  );
}

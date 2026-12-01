import { Popover } from 'antd-mobile';
import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import styles from './FieldPopover.module.css';

/** 将选择面板定位到字段旁，打开时聚焦面板，Esc 返回字段。 */
export default function FieldPopover({
  trigger,
  visible,
  onVisibleChange,
  label,
  compact,
  children,
}: {
  trigger: ReactElement;
  visible: boolean;
  onVisibleChange: (value: boolean) => void;
  label: string;
  compact?: boolean;
  children: ReactNode;
}) {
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

  return (
    <Popover
      trigger="click"
      placement="bottom-start"
      visible={visible}
      onVisibleChange={onVisibleChange}
      destroyOnHide
      className={styles.popover}
      content={
        <div
          ref={panel}
          tabIndex={-1}
          role="dialog"
          aria-label={label}
          className={styles.panel}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              onVisibleChange(false);
            }
          }}
        >
          {children}
        </div>
      }
    >
      <span ref={anchor} className={compact ? styles.compact : styles.anchor}>
        {trigger}
      </span>
    </Popover>
  );
}

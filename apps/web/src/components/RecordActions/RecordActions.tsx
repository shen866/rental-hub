import { Button, SwipeAction } from 'antd-mobile';
import { useSyncExternalStore, type ReactNode } from 'react';

const inlineActions = window.matchMedia(
  '(min-width: 1024px), (hover: hover) and (pointer: fine)',
);
function subscribe(listener: () => void) {
  inlineActions.addEventListener('change', listener);
  return () => inlineActions.removeEventListener('change', listener);
}

/** 触屏记录支持侧滑操作，宽屏或鼠标设备提供可聚焦的操作按钮。 */
export default function RecordActions({
  className,
  rightActions,
  children,
}: {
  className: string;
  rightActions: {
    key: string;
    text: string;
    color: string;
    onClick: () => void;
  }[];
  children: ReactNode;
}) {
  const inline = useSyncExternalStore(subscribe, () => inlineActions.matches);
  if (!inline)
    return (
      <SwipeAction className={className} rightActions={rightActions}>
        {children}
      </SwipeAction>
    );
  return (
    <div className={className}>
      {children}
      {rightActions.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1 [padding:0_var(--space-8)_var(--space-8)]">
          {rightActions.map((action) => (
            <Button
              key={action.key}
              size="small"
              fill="none"
              color={action.color === 'danger' ? 'danger' : 'primary'}
              onClick={action.onClick}
            >
              {action.text}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

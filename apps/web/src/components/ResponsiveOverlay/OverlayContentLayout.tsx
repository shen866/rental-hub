import { Button } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import type { ReactNode, Ref } from 'react';

/**
 * 排布弹层标题、关闭按钮、正文和可选底部操作。
 * 调用方接管关闭行为。需要根据实际内容高度选择容器时，可使用 ref 获取布局节点。
 */
export default function OverlayContentLayout({
  ref,
  title,
  onClose,
  action,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  title: string;
  onClose?: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div ref={ref} className="sheet-scroll">
      <header className="sticky top-0 z-2 flex min-h-15 items-center justify-between gap-2 mb-2 border-b border-line bg-surface">
        <h2 className="m-0 min-w-0 text-ui-title [overflow-wrap:anywhere]">
          {title}
        </h2>
        {onClose && (
          <Button
            size="small"
            fill="none"
            className="min-h-11 min-w-11 shrink-0"
            aria-label={`关闭${title}`}
            onClick={onClose}
          >
            <CloseOutline aria-hidden="true" />
          </Button>
        )}
      </header>
      {children}
      {action && <footer className="task-actions">{action}</footer>}
    </div>
  );
}

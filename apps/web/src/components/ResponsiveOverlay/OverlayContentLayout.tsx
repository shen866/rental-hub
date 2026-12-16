import { Button } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import { PageIdentity } from '../PageIdentity';
import { useContext } from 'react';
import type { ReactNode, Ref } from 'react';

/**
 * 排布弹层标题、关闭按钮、正文和可选底部操作。
 * 调用方接管关闭行为。需要根据实际内容高度选择容器时，可使用 ref 获取布局节点。
 */
export default function OverlayContentLayout({
  ref,
  scrollable,
  title,
  onClose,
  action,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  scrollable?: boolean;
  title: string;
  onClose?: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  const identity = useContext(PageIdentity);
  return (
    <div
      ref={ref}
      className={
        scrollable
          ? 'sheet-scroll min-h-0 overflow-y-auto overscroll-contain lg:flex-1'
          : 'sheet-scroll'
      }
    >
      <header className="sticky top-0 z-2 flex min-h-15 items-center justify-between gap-2 mb-2 border-b border-line bg-surface">
        <div
          className={scrollable && identity?.label ? 'min-w-0 pt-3' : 'min-w-0'}
        >
          <h2 className="m-0 min-w-0 text-ui-title [overflow-wrap:anywhere]">
            {title}
          </h2>
          {identity?.label && (
            <button
              type="button"
              className="max-w-full bg-transparent text-ui-meta text-muted border-0 p-0"
              aria-label="核对当前公寓"
              onClick={identity.inspect}
            >
              {identity.label}
            </button>
          )}
        </div>
        {onClose && (
          <Button
            size="large"
            fill="none"
            className="shrink-0"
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

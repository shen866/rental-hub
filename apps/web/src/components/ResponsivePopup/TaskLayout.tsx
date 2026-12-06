import { Button } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';

/** 标题只负责返回或关闭；选择器的确认操作与原生表单的提交操作都在正文之后。 */
export default function TaskLayout({
  fullPage,
  title,
  onClose,
  action,
  children,
}: {
  fullPage: boolean;
  title: string;
  onClose?: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={fullPage ? undefined : 'sheet-scroll'}>
      {!fullPage && (
        <header className="flex min-h-15 items-center gap-2 mb-2 border-b border-line">
          {onClose && (
            <Button
              size="small"
              fill="none"
              aria-label={`关闭${title}`}
              onClick={onClose}
            >
              <CloseOutline aria-hidden="true" />
            </Button>
          )}
          <h2 className="m-0 min-w-0 text-ui-title">{title}</h2>
        </header>
      )}
      <div className={fullPage ? 'task-form-card card-frame' : undefined}>
        {children}
        {!fullPage && action && <footer className="py-3">{action}</footer>}
      </div>
    </div>
  );
}

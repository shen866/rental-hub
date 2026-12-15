import { RedoOutline } from 'antd-mobile-icons';
import { Button, ErrorBlock, Skeleton } from 'antd-mobile';
import type { ReactNode } from 'react';

/**
 * 按加载、失败、空数据、正常内容的顺序呈现查询状态。
 * 调用方根据当前数据决定 empty，并在需要重试入口时提供 onRetry。
 */
export default function AsyncContent({
  loading,
  error,
  empty = false,
  emptyDescription,
  emptyHint,
  emptyAction,
  onClear,
  onRetry,
  children,
  className = '',
}: {
  loading: boolean;
  error?: unknown;
  empty?: boolean;
  emptyDescription?: string;
  emptyHint?: string;
  emptyAction?: ReactNode;
  onClear?: () => void;
  onRetry?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const stateClassName = `py-10 px-1 ${className}`;
  if (loading)
    return (
      <div
        className={stateClassName}
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label="正在加载数据"
      >
        <Skeleton.Title animated />
        <Skeleton.Paragraph lineCount={4} animated />
      </div>
    );
  if (error)
    return (
      <div className={stateClassName} role="alert">
        <ErrorBlock
          status="default"
          title="数据加载失败"
          description="请检查网络后重试"
        >
          {onRetry && (
            <Button
              className="brand-foreground touch-action-button"
              size="small"
              color="primary"
              fill="outline"
              onClick={onRetry}
            >
              <RedoOutline aria-hidden="true" />
              重新加载
            </Button>
          )}
        </ErrorBlock>
      </div>
    );
  if (empty)
    return (
      <div className={stateClassName} role="status">
        <ErrorBlock
          status="empty"
          title={
            <span className="text-muted">{emptyDescription || '暂无记录'}</span>
          }
          description={emptyHint ?? null}
        >
          {emptyAction}
          {onClear && (
            <Button
              className="brand-foreground touch-action-button"
              size="small"
              fill="outline"
              color="primary"
              onClick={onClear}
            >
              清除筛选条件
            </Button>
          )}
        </ErrorBlock>
      </div>
    );
  return children;
}

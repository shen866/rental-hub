import { Button, Empty, ErrorBlock, Skeleton } from 'antd-mobile';
import type { ReactNode } from 'react';

/** 集中处理查询的加载、失败和空数据状态。 */
export default function AsyncContent({
  loading,
  error,
  empty = false,
  emptyDescription,
  onRetry,
  children,
}: {
  loading: boolean;
  error?: unknown;
  empty?: boolean;
  emptyDescription?: string;
  onRetry?: () => void;
  children: ReactNode;
}) {
  if (loading)
    return (
      <div
        className="state-container"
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
      <div className="state-container" role="alert">
        <ErrorBlock
          status="default"
          title="数据加载失败"
          description="请检查网络后重试"
        >
          {onRetry && (
            <Button color="primary" fill="outline" onClick={onRetry}>
              重新加载
            </Button>
          )}
        </ErrorBlock>
      </div>
    );
  if (empty)
    return (
      <div className="state-container" role="status">
        <Empty description="暂无数据" />
        {emptyDescription && (
          <p className="empty-hint state-description">{emptyDescription}</p>
        )}
      </div>
    );
  return children;
}

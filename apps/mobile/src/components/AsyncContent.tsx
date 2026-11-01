import { Button, Empty, ErrorBlock, Skeleton } from 'antd-mobile';
import type { ReactNode } from 'react';

/** 集中处理查询的加载、失败和空数据状态。 */
export default function AsyncContent({
  loading,
  error,
  empty = false,
  onRetry,
  children,
}: {
  loading: boolean;
  error?: unknown;
  empty?: boolean;
  onRetry?: () => void;
  children: ReactNode;
}) {
  if (loading)
    return (
      <div className="state-container">
        <Skeleton.Title animated />
        <Skeleton.Paragraph lineCount={4} animated />
      </div>
    );
  if (error)
    return (
      <ErrorBlock
        status="default"
        title="数据加载失败"
        description="请检查网络后重试"
      >
        <Button color="primary" fill="outline" onClick={onRetry}>
          重新加载
        </Button>
      </ErrorBlock>
    );
  if (empty) return <Empty description="暂无数据" />;
  return children;
}

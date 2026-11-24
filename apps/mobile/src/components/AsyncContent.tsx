import ActionButton from './ActionButton';
import { RedoOutline } from 'antd-mobile-icons';
import { Empty, ErrorBlock, Skeleton } from 'antd-mobile';
import type { ReactNode } from 'react';
import asyncContentStyles from './AsyncContent.module.css';
import layoutStyles from '../styles/layout.module.css';

/** 集中处理查询的加载、失败和空数据状态。 */
export default function AsyncContent({
  loading,
  error,
  empty = false,
  emptyDescription,
  onRetry,
  children,
  className = '',
}: {
  loading: boolean;
  error?: unknown;
  empty?: boolean;
  emptyDescription?: string;
  onRetry?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const stateClassName = `${asyncContentStyles.stateContainer} ${className}`;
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
            <ActionButton
              icon={<RedoOutline />}
              color="primary"
              fill="outline"
              onClick={onRetry}
            >
              重新加载
            </ActionButton>
          )}
        </ErrorBlock>
      </div>
    );
  if (empty)
    return (
      <div className={stateClassName} role="status">
        <Empty description="暂无数据" />
        {emptyDescription && (
          <p
            className={`${layoutStyles.emptyHint} ${asyncContentStyles.stateDescription}`}
          >
            {emptyDescription}
          </p>
        )}
      </div>
    );
  return children;
}

import { Button } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import type { Checkout } from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import StatusTag from '../components/StatusTag';
import { formatDate } from '../lib/format';

/** 待退房 Popup 中显示的卡片式验收单列表。 */
export default function CheckoutTodoList({
  checkouts,
  total,
  page,
  pageCount,
  onPageChange,
  loading,
  error,
  onRetry,
}: {
  checkouts: Checkout[];
  total: number;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
}) {
  const navigate = useNavigate();
  return (
    <>
      <AsyncContent
        loading={loading}
        error={error}
        empty={!checkouts.length}
        onRetry={onRetry}
      >
        <div className="todo-popup-summary">共 {total} 项退房待处理</div>
        <div className="todo-popup-list">
          {checkouts.map((checkout) => {
            const lease = checkout.lease;
            const title = lease
              ? `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`
              : (checkout.masterLease?.apartment?.name ?? '退房验收');
            const content = (
              <>
                <div className="todo-list-item-header">
                  <div className="todo-list-item-main">
                    <div className="todo-list-item-title">{title}</div>
                    <div className="todo-list-item-meta">
                      {lease?.tenant?.name ?? '房东侧退房'}
                    </div>
                  </div>
                  <StatusTag status="TERMINATING" label="待结算" />
                </div>
                <div className="todo-list-item-footer">
                  <span>退房日 {formatDate(checkout.terminateDate)}</span>
                  {lease && (
                    <>
                      <strong className="todo-list-action">办理结算</strong>
                      <RightOutline />
                    </>
                  )}
                </div>
              </>
            );
            return lease ? (
              <button
                className="todo-list-item"
                key={checkout.id}
                onClick={() => void navigate(`/checkouts/${checkout.id}`)}
              >
                {content}
              </button>
            ) : (
              <div className="todo-list-item" key={checkout.id}>
                {content}
              </div>
            );
          })}
        </div>
      </AsyncContent>
      {pageCount > 1 && (
        <div className="inline-actions popup-section">
          <Button disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            上一页
          </Button>
          <span>
            {page} / {pageCount} 页
          </span>
          <Button
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
    </>
  );
}

import { Button } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { Bill } from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import StatusTag from '../components/StatusTag';
import { billStatusLabels } from '../lib/labels';
import { formatDate, formatMoney } from '../lib/format';

/** 待收款或待抄表 Popup 中显示的卡片式账单列表。 */
export default function BillTodoList({
  bills,
  page,
  pageCount,
  onPageChange,
  loading,
  error,
  onRetry,
  onSelect,
}: {
  bills: Bill[];
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
  onSelect: (billId: string) => void;
}) {
  return (
    <>
      <AsyncContent
        loading={loading}
        error={error}
        empty={!bills.length}
        onRetry={onRetry}
      >
        <div className="todo-popup-summary">
          本页 {bills.length} 条，点击记录继续办理 · 第 {page} 页
        </div>
        <div className="todo-popup-list">
          {bills.map((bill) => {
            const pendingMeter = bill.status === 'PENDING';
            return (
              <button
                className="todo-list-item"
                key={bill.id}
                onClick={() => onSelect(bill.id)}
              >
                <div className="todo-list-item-header">
                  <div className="todo-list-item-main">
                    <div className="todo-list-item-title">
                      {bill.name ?? bill.ref}
                    </div>
                    <div className="todo-list-item-meta">
                      {bill.lease?.tenant?.name ?? '未知租客'} · {bill.ref}
                    </div>
                  </div>
                  <StatusTag
                    status={bill.status}
                    label={billStatusLabels[bill.status]}
                  />
                </div>
                <div className="todo-list-item-footer">
                  <span>截止 {formatDate(bill.dueDate)}</span>
                  {pendingMeter ? (
                    <strong className="todo-list-action">录入读数</strong>
                  ) : (
                    <strong className="todo-list-amount">
                      {formatMoney(
                        Math.max(0, bill.confirmedAmount - bill.paidAmount),
                      )}
                    </strong>
                  )}
                  <RightOutline />
                </div>
              </button>
            );
          })}
        </div>
      </AsyncContent>
      {pageCount > 1 && (
        <div className="inline-actions popup-section">
          <Button disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            上一页
          </Button>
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

import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useExpensesControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

const expenseStatusLabels: Record<string, string> = {
  UNPAID: '待付款',
  PENDING: '待补录',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

/** 公寓费用概览，完整记录统一在账务的应付支出中管理。 */
export default function ApartmentExpensesOverview({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'expense:view');
  const canManage = hasPermission(user, 'expense:manage');
  const query = useExpensesControllerList(
    { apartmentId, pageSize: 5 },
    { query: { enabled: canView } },
  );
  const expenses = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;

  if (!canView && !canManage) return null;

  return (
    <Section
      title="费用概览"
      extra={
        <div className="inline-actions">
          {canView && (
            <Button
              size="small"
              color="primary"
              fill="none"
              onClick={() =>
                void navigate(`/expenses?apartmentId=${apartmentId}`)
              }
            >
              查看全部
            </Button>
          )}
          {canManage && (
            <Button
              size="small"
              color="primary"
              fill="none"
              onClick={() =>
                void navigate(
                  `/expenses?apartmentId=${apartmentId}&action=manual`,
                )
              }
            >
              登记支出
            </Button>
          )}
        </div>
      }
    >
      {canView && (
        <>
          <div className="entity-metrics">
            <div className="metric">
              <span className="metric-label">费用记录</span>
              <strong className="metric-value">
                {query.isLoading || query.isError ? '—' : `${total} 笔`}
              </strong>
            </div>
          </div>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!expenses.length}
            onRetry={() => void query.refetch()}
          >
            <div className="record-list">
              {expenses.map((expense) => (
                <div className="record-row" key={expense.id}>
                  <div className="record-row-main">
                    <div>
                      <div className="record-row-title">
                        {expense.expenseCategory ||
                          expense.items.map((item) => item.name).join('、') ||
                          '费用'}
                      </div>
                      <div className="record-row-description">
                        {[
                          expense.source === 'MANUAL'
                            ? (expense.expenseType ?? '手工支出')
                            : expense.source === 'DEPOSIT'
                              ? '押金应付'
                              : '周期应付',
                          formatDate(
                            expense.occurredDate ?? expense.billingDate,
                          ),
                        ].join(' · ')}
                      </div>
                    </div>
                    <span className="record-row-amount">
                      {formatMoney(expense.totalAmount)}
                    </span>
                  </div>
                  <div className="record-row-description">
                    {expenseStatusLabels[expense.status] ?? expense.status} ·
                    已付 {formatMoney(expense.paidAmount)} · 待付{' '}
                    {formatMoney(expense.totalAmount - expense.paidAmount)}
                  </div>
                </div>
              ))}
            </div>
          </AsyncContent>
        </>
      )}
    </Section>
  );
}

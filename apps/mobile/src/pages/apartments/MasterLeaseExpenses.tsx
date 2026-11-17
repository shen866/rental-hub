import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useExpensesControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DetailListSection from '../../components/DetailListSection';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { expenseStatusLabels } from '../../lib/labels';
import layoutStyles from '../../styles/layout.module.css';

const RECENT_EXPENSE_LIMIT = 5;

/** 展示所选拿房合同最近的应付账单。 */
export default function MasterLeaseExpenses({ leaseId }: { leaseId: string }) {
  const navigate = useNavigate();
  const query = useExpensesControllerList({
    masterLeaseId: leaseId,
    page: 1,
    pageSize: RECENT_EXPENSE_LIMIT,
  });
  const expenses = query.data?.data.items ?? [];

  return (
    <DetailListSection
      title="最近应付记录"
      extra={
        <Button
          size="small"
          fill="none"
          color="primary"
          onClick={() => void navigate(`/expenses?masterLeaseId=${leaseId}`)}
        >
          查看全部
        </Button>
      }
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!expenses.length}
        onRetry={() => void query.refetch()}
      >
        <div className={layoutStyles.entityList}>
          {expenses.map((expense) => (
            <EntityCard
              key={expense.id}
              title={expense.expenseCategory ?? expense.payee ?? '应付费用'}
              subtitle={`截止 ${formatDate(expense.dueDate)}`}
              status={
                <StatusTag
                  status={expense.status}
                  label={expenseStatusLabels[expense.status] ?? '状态未知'}
                />
              }
            >
              <EntityMetrics
                items={[
                  { label: '应付', value: formatMoney(expense.totalAmount) },
                  { label: '已付', value: formatMoney(expense.paidAmount) },
                ]}
              />
            </EntityCard>
          ))}
        </div>
      </AsyncContent>
    </DetailListSection>
  );
}

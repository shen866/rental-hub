import type { Expense } from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';

const expenseStatusLabels: Record<string, string> = {
  UNPAID: '待付款',
  PENDING: '待补录',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

/** 展示费用类目、日期、金额和付款状态。 */
export default function ApartmentExpenseListItem({
  expense,
}: {
  expense: Expense;
}) {
  const category =
    expense.expenseCategory ||
    expense.items.map((item) => item.name).join('、') ||
    '费用';
  const source =
    expense.source === 'MANUAL'
      ? (expense.expenseType ?? '手工支出')
      : expense.source === 'DEPOSIT'
        ? '押金应付'
        : '周期应付';
  return (
    <EntityCard
      title={category}
      subtitle={`${source} · ${formatDate(expense.occurredDate ?? expense.billingDate)}`}
      status={
        <StatusTag
          status={expense.status}
          label={expenseStatusLabels[expense.status] ?? expense.status}
        />
      }
    >
      <EntityMetrics
        compact
        items={[
          { label: '应付', value: formatMoney(expense.totalAmount) },
          { label: '已付', value: formatMoney(expense.paidAmount) },
          {
            label: '待付',
            value: formatMoney(expense.totalAmount - expense.paidAmount),
          },
        ]}
      />
    </EntityCard>
  );
}

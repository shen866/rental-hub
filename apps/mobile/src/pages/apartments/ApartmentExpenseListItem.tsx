import type { Expense } from '@rental-hub/api-client';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';

const expenseStatusLabels: Record<string, string> = {
  UNPAID: '待付款',
  PENDING: '待补录',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

/** 用两行展示费用类目、日期、金额和付款状态。 */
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
  const title = `${category} · ${source}`;
  const paid = `已付 ${formatMoney(expense.paidAmount)}`;
  const outstanding = `待付 ${formatMoney(expense.totalAmount - expense.paidAmount)}`;

  return (
    <div className="record-row apartment-expense-item">
      <div className="apartment-expense-main">
        <div className="apartment-expense-category" title={title}>
          <strong>{category}</strong>
          <span> · {source}</span>
        </div>
        <time className="apartment-expense-date">
          {formatDate(expense.occurredDate ?? expense.billingDate)}
        </time>
        <strong>{formatMoney(expense.totalAmount)}</strong>
      </div>
      <div className="apartment-expense-payment">
        <StatusTag
          status={expense.status}
          label={expenseStatusLabels[expense.status] ?? expense.status}
        />
        <span title={paid}>{paid}</span>
        <span title={outstanding}>{outstanding}</span>
      </div>
    </div>
  );
}

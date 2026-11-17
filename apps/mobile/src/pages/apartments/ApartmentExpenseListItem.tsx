import { expenseName, type Expense } from '@rental-hub/api-client';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';

const expenseStatusLabels: Record<string, string> = {
  UNPAID: '待付款',
  PENDING: '待补录',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

/** 连续费用记录展示类目、日期、金额和付款状态。 */
export default function ApartmentExpenseListItem({
  expense,
}: {
  expense: Expense;
}) {
  return (
    <div className={recordStyles.recordRow}>
      <div className={recordStyles.recordRowMain}>
        <div>
          <div className={recordStyles.recordRowTitle}>
            {expenseName(expense)}
          </div>
          <div className={recordStyles.recordRowDescription}>
            {formatDate(expense.occurredDate ?? expense.billingDate)}
          </div>
        </div>
        <StatusTag
          status={expense.status}
          label={expenseStatusLabels[expense.status] ?? expense.status}
        />
      </div>
      <p className={recordStyles.recordRowDescription}>
        应付 {formatMoney(expense.totalAmount)} · 已付{' '}
        {formatMoney(expense.paidAmount)} · 待付{' '}
        {formatMoney(expense.totalAmount - expense.paidAmount)}
      </p>
    </div>
  );
}

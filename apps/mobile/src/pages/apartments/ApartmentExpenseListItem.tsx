import { RightOutline } from 'antd-mobile-icons';
import { expenseName, type Expense } from '@rental-hub/api-client';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { expenseStatusLabels } from '../../lib/labels';
import layoutStyles from '../../styles/layout.module.css';
import styles from './apartment-detail.module.css';
import recordStyles from '../../styles/record.module.css';

/** 点击整条费用记录即可查看详情。 */
export default function ApartmentExpenseListItem({
  expense,
  onOpen,
}: {
  expense: Expense;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={recordStyles.recordRow}
      onClick={onOpen}
      aria-haspopup="dialog"
    >
      <span className={recordStyles.recordRowMain}>
        <span>
          <strong className={recordStyles.recordRowTitle}>
            {expenseName(expense)}
          </strong>
          <span
            className={`${recordStyles.recordRowDescription} ${styles.expenseDate}`}
          >
            {formatDate(expense.occurredDate ?? expense.billingDate)}
          </span>
        </span>
        <span className={layoutStyles.inlineActions}>
          <StatusTag
            status={expense.status}
            label={expenseStatusLabels[expense.status] ?? expense.status}
          />
          <RightOutline aria-hidden="true" />
        </span>
      </span>
      <span className={recordStyles.recordRowDescription}>
        应付 {formatMoney(expense.totalAmount)} · 已付{' '}
        {formatMoney(expense.paidAmount)} · 待付{' '}
        {formatMoney(expense.totalAmount - expense.paidAmount)}
      </span>
    </button>
  );
}

import { Tag } from 'antd-mobile';
import {
  expenseName,
  expenseSourceLabels,
  type Expense,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { formatDate, formatMoney } from '../../lib/format';
import { expenseStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import statusStyles from '../../styles/status-tag.module.css';
import styles from '../../styles/record-card.module.css';

/** 以一笔应付为单位展示金额、发生日期和付款进度。 */
export default function ExpenseCard({
  expense,
  onOpen,
  showBalance = false,
}: {
  expense: Expense;
  onOpen: () => void;
  showBalance?: boolean;
}) {
  const name = expenseName(expense);
  const origin =
    expense.source === 'MANUAL'
      ? expense.payee || expenseSourceLabels.MANUAL
      : [
          expense.apartment?.name ?? expense.masterLease?.apartment?.name,
          expense.masterLease?.landlord?.name,
        ]
          .filter(Boolean)
          .join(' · ') || expenseSourceLabels[expense.source];
  const amount = formatMoney(expense.totalAmount);
  const balance = expense.totalAmount - expense.paidAmount;
  const partiallyPaid = expense.status === 'UNPAID' && expense.paidAmount > 0;
  const statusLabel = partiallyPaid
    ? '部分付款'
    : (expenseStatusLabels[expense.status] ?? expense.status);
  let progress = '';
  if (partiallyPaid) {
    progress = `已付 ${formatMoney(expense.paidAmount)}`;
    if (showBalance) progress += ` · 待付 ${formatMoney(balance)}`;
  } else if (expense.status === 'REFUND_PENDING') {
    progress = `待追回 ${formatMoney(-balance)}`;
  }

  return (
    <ActionCard
      className={styles.card}
      onOpen={onOpen}
      aria-haspopup="dialog"
      aria-label={`查看应付 ${name}，${origin}，应付金额 ${amount}，${statusLabel}${progress ? `，${progress}` : ''}`}
    >
      <span className={styles.entry}>
        <span className={styles.subject}>
          <strong className={styles.name}>{name}</strong>
          <span className={styles.meta}>
            {formatDate(expense.occurredDate ?? expense.billingDate)} · {origin}
          </span>
          {!showBalance && (
            <span className={styles.meta}>
              应付日期 {formatDate(expense.dueDate)}
            </span>
          )}
        </span>
        <span className={styles.amounts}>
          <span className={styles.amount}>
            <span className={styles.meta}>应付</span> {amount}
          </span>
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(expense.status)}
            fill="outline"
          >
            {statusLabel}
          </Tag>
          {progress && <span className={styles.meta}>{progress}</span>}
        </span>
      </span>
    </ActionCard>
  );
}

import { Card } from 'antd-mobile';
import { ContentOutline, FileOutline, RightOutline } from 'antd-mobile-icons';
import {
  expenseName,
  expenseSourceLabels,
  type Expense,
} from '@rental-hub/api-client';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { expenseStatusLabels } from '../../lib/labels';
import styles from './ExpenseCard.module.css';

/** 全宽应付账单卡片，突出付款对象、计费区间金额和付款状态。 */
export default function ExpenseCard({
  expense,
  onOpen,
  showBalance = false,
}: {
  expense: Expense;
  showBalance?: boolean;
  onOpen: () => void;
}) {
  const name = expenseName(expense);
  const origin =
    expense.source === 'MANUAL'
      ? (expense.payee ?? expenseSourceLabels.MANUAL)
      : `${expense.masterLease?.apartment?.name ?? expense.apartment?.name ?? '公寓'} · ${expense.masterLease?.landlord?.name ?? '拿房合同'}`;
  const Icon = expense.source === 'MANUAL' ? FileOutline : ContentOutline;

  return (
    <div
      className={styles.clickable}
      role="button"
      tabIndex={0}
      aria-label={`查看应付 ${name} ${origin} ${formatMoney(expense.totalAmount)}`}
      aria-haspopup="dialog"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <Card className={styles.expenseCard} bodyClassName={styles.cardBody}>
        <article>
          <header className={styles.cardHeader}>
            <span className={styles.expenseIcon}>
              <Icon aria-hidden="true" />
            </span>
            <div className={styles.expenseIdentity}>
              <h3>{name}</h3>
              <p>
                {origin} ·{' '}
                {formatDate(expense.occurredDate ?? expense.billingDate)}
              </p>
            </div>
            <div className={styles.headerSide}>
              <StatusTag
                status={expense.status}
                label={expenseStatusLabels[expense.status] ?? expense.status}
              />
              <RightOutline aria-hidden="true" />
            </div>
          </header>
          <EntityMetrics
            items={[
              { label: '应付金额', value: formatMoney(expense.totalAmount) },
              { label: '已付金额', value: formatMoney(expense.paidAmount) },
              showBalance
                ? {
                    label: '待付金额',
                    value: formatMoney(
                      expense.totalAmount - expense.paidAmount,
                    ),
                  }
                : { label: '应付日期', value: formatDate(expense.dueDate) },
            ]}
          />
        </article>
      </Card>
    </div>
  );
}

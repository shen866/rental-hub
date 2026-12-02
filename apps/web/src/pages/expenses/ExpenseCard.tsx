import { Tag, Card } from 'antd-mobile';
import { ContentOutline, FileOutline, RightOutline } from 'antd-mobile-icons';
import {
  expenseName,
  expenseSourceLabels,
  type Expense,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatMoney } from '../../lib/format';
import { expenseStatusLabels } from '../../lib/labels';
import metricStyles from '../../styles/metric.module.css';
import statusStyles from '../../styles/status-tag.module.css';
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
                {origin} ·
                {formatDate(expense.occurredDate ?? expense.billingDate)}
              </p>
            </div>
            <div className={styles.headerSide}>
              <Tag
                className={statusStyles.statusTag}
                color={mobileStatusColor(expense.status)}
                fill="outline"
              >
                {expenseStatusLabels[expense.status] ?? expense.status}
              </Tag>
              <RightOutline aria-hidden="true" />
            </div>
          </header>
          <div className={metricStyles.entityMetrics}>
            {[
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
            ].map(({ label, value }) => (
              <div className={metricStyles.metric} key={label}>
                <span className={metricStyles.metricLabel}>{label}</span>
                <strong className={metricStyles.metricValue}>{value}</strong>
              </div>
            ))}
          </div>
        </article>
      </Card>
    </div>
  );
}

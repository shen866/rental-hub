import { Tag, Card } from 'antd-mobile';
import { Link } from 'react-router-dom';
import { billTitle, type Bill } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';
import { billPeriodLabel } from './bill-period';
import statusStyles from '../../styles/status-tag.module.css';
import cardStyles from '../../styles/card.module.css';
import styles from '../../styles/record-card.module.css';

/** 展示账单归属、应收日期与结清进度，整张卡片链接到明细。 */
export default function BillCard({
  bill,
  showContext = true,
}: {
  bill: Bill;
  showContext?: boolean;
}) {
  const title = billTitle(bill);
  const remaining =
    bill.confirmedAmount === null ? 0 : bill.confirmedAmount - bill.paidAmount;
  const progress = ['PAID', 'VOID', 'WRITTEN_OFF', 'UNVERIFIED'].includes(
    bill.status,
  )
    ? billStatusLabels[bill.status]
    : bill.status === 'PENDING'
      ? '待抄表'
      : remaining < 0
        ? `待退 ${formatMoney(-remaining)}`
        : remaining > 0
          ? `待收 ${formatMoney(remaining)}`
          : billStatusLabels[bill.status];
  const showRemaining =
    remaining !== 0 &&
    remaining !== bill.totalAmount &&
    (progress.startsWith('待收 ') || progress.startsWith('待退 '));
  const context = [bill.lease?.tenant?.name, billPeriodLabel(bill)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link
      className={cardStyles.cardLink}
      to={`/bills/${bill.id}`}
      aria-label={`${title}，账单金额 ${bill.confirmation === 'CONFIRMED' ? formatMoney(bill.totalAmount) : '待确认'}，${progress}`}
    >
      <Card className={styles.card}>
        <div className={styles.entry}>
          <div className={styles.subject}>
            <strong className={styles.name}>{title}</strong>
            {showContext && context && (
              <span className={styles.meta}>{context}</span>
            )}
            {bill.dueDate && (
              <span className={styles.meta}>
                应收日期 {formatDate(bill.dueDate)}
              </span>
            )}
          </div>
          <div className={styles.amounts}>
            <span className={styles.amount}>
              <span className={styles.meta}>应收</span>{' '}
              {bill.confirmation === 'CONFIRMED'
                ? formatMoney(bill.totalAmount)
                : '待确认'}
            </span>
            <Tag
              className={statusStyles.statusTag}
              color={mobileStatusColor(bill.status)}
              fill="outline"
            >
              {billStatusLabels[bill.status] ?? bill.status}
            </Tag>
            {showRemaining && <span className={styles.meta}>{progress}</span>}
          </div>
        </div>
      </Card>
    </Link>
  );
}

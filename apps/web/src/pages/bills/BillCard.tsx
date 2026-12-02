import { Tag, List } from 'antd-mobile';
import { billTitle, type Bill } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';
import { billPeriodLabel } from './bill-period';
import statusStyles from '../../styles/status-tag.module.css';
import styles from './BillCard.module.css';

/** 两行账单：首行展示房间、费用与金额，次行展示租客、账期和结清进度。 */
export default function BillCard({
  bill,
  onClick,
  showContext = true,
}: {
  bill: Bill;
  onClick: () => void;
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
    <List.Item
      onClick={onClick}
      arrowIcon={false}
      aria-label={`${title}，账单金额 ${bill.confirmation === 'CONFIRMED' ? formatMoney(bill.totalAmount) : '待确认'}，${progress}`}
    >
      <div className={styles.line}>
        <strong className={styles.name} title={title}>
          {title}
        </strong>
        <strong className={styles.amount}>
          {bill.confirmation === 'CONFIRMED'
            ? formatMoney(bill.totalAmount)
            : '待确认'}
        </strong>
      </div>
      <div className={styles.line}>
        <div className={styles.metadata}>
          {showContext && (
            <span className={styles.context} title={context}>
              {context}
            </span>
          )}
          <Tag
            className={`${statusStyles.statusTag} ${styles.status}`}
            color={mobileStatusColor(bill.status)}
            fill="outline"
          >
            {billStatusLabels[bill.status] ?? bill.status}
          </Tag>
        </div>
        {showRemaining && <span className={styles.progress}>{progress}</span>}
      </div>
    </List.Item>
  );
}

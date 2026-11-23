import { List } from 'antd-mobile';
import { billTitle, billBillingMonth, type Bill } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';
import styles from './BillCard.module.css';

/** 两行账单：类型和金额为主，房间、账期与结清进度为辅。 */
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
  const remaining = bill.confirmedAmount - bill.paidAmount;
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
  const context = [
    bill.lease?.tenant?.name,
    `${billBillingMonth(bill).slice(0, 4)}年`,
    billStatusLabels[bill.status],
  ]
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
        <span className={styles.context} title={context}>
          {showContext ? context : billStatusLabels[bill.status]}
        </span>
        <span className={styles.progress}>{progress}</span>
      </div>
    </List.Item>
  );
}

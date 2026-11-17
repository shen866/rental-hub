import { Card } from 'antd-mobile';
import { BillOutline, RightOutline } from 'antd-mobile-icons';
import { receivableName, type Bill } from '@rental-hub/api-client';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';
import styles from './BillCard.module.css';

/** 全宽应收账单卡片，按身份、账期和金额分三层展示。 */
export default function BillCard({
  bill,
  onClick,
}: {
  bill: Bill;
  onClick: () => void;
}) {
  const name = receivableName(bill);
  const billLabel = name.split(' · ').at(-1);
  const remainingLabel = bill.totalAmount < 0 ? '待退金额' : '待收金额';
  const remaining =
    bill.totalAmount < 0
      ? Math.max(0, bill.paidAmount - bill.totalAmount)
      : Math.max(0, bill.confirmedAmount - bill.paidAmount);

  return (
    <div
      className={styles.clickable}
      role="button"
      tabIndex={0}
      aria-label={`查看账单 ${name}`}
      aria-haspopup="dialog"
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <Card className={styles.billCard} bodyClassName={styles.billCardBody}>
        <article>
          <header className={styles.billHeader}>
            <span className={styles.billIcon}>
              <BillOutline aria-hidden="true" />
            </span>
            <h3 className={styles.billTitle}>
              {bill.lease.room.apartment.name} · {bill.lease.room.roomNo} ·{' '}
              {bill.lease.tenant?.name ?? '未知租客'}
            </h3>
            <div className={styles.billSide}>
              <StatusTag
                status={bill.status}
                label={billStatusLabels[bill.status]}
              />
              <RightOutline aria-hidden="true" />
            </div>
          </header>
          <div className={styles.billPeriodRow}>
            <span>{billLabel}</span>
            {bill.dueDate && <span>截止 {formatDate(bill.dueDate)}</span>}
          </div>
          <EntityMetrics
            items={[
              { label: '账单金额', value: formatMoney(bill.totalAmount) },
              { label: '已收金额', value: formatMoney(bill.paidAmount) },
              { label: remainingLabel, value: formatMoney(remaining) },
            ]}
          />
        </article>
      </Card>
    </div>
  );
}

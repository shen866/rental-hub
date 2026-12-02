import { Collapse, List } from 'antd-mobile';
import {
  billingPeriodTitle,
  billName,
  type BillingPeriodDto,
} from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import BillCard from './BillCard';
import styles from './BillingPeriodRow.module.css';

/** 账期默认只占两行，展开后按需查看和操作其中的账单。 */
export default function BillingPeriodRow({
  billingPeriod,
  onSelect,
}: {
  billingPeriod: BillingPeriodDto;
  onSelect: (id: string) => void;
}) {
  const lease = billingPeriod.bills[0]?.lease;
  const title = billingPeriodTitle(billingPeriod);
  const names = [...new Set(billingPeriod.bills.map(billName))].join(' / ');
  const context = [
    names,
    lease?.tenant?.name,
    `${billingPeriod.billingMonth.slice(0, 4)}年`,
  ]
    .filter(Boolean)
    .join(' · ');
  const progress =
    billingPeriod.collectibleAmount > 0
      ? `待收 ${formatMoney(billingPeriod.collectibleAmount)}`
      : billingPeriod.pendingCount > 0
        ? `${billingPeriod.pendingCount} 张待抄表`
        : `${billingPeriod.bills.length} 张账单`;
  return (
    <Collapse>
      <Collapse.Panel
        key={billingPeriod.billingMonth}
        title={
          <div className={styles.heading}>
            <div className={styles.identity}>
              <strong className={styles.names} title={title}>
                {title}
              </strong>
              <span className={styles.context} title={context}>
                {context}
              </span>
            </div>
            <div className={styles.amounts}>
              <strong className={styles.amount}>
                {formatMoney(billingPeriod.totalAmount)}
              </strong>
              <span className={styles.progress}>{progress}</span>
            </div>
          </div>
        }
      >
        <List>
          {billingPeriod.bills.map((bill) => (
            <BillCard
              key={bill.id}
              bill={bill}
              showContext={false}
              onClick={() => onSelect(bill.id)}
            />
          ))}
        </List>
      </Collapse.Panel>
    </Collapse>
  );
}

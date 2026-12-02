import { Button, Card } from 'antd-mobile';
import { DownOutline, UpOutline } from 'antd-mobile-icons';
import { useId, useState } from 'react';
import {
  billingPeriodTitle,
  billName,
  type BillingPeriodDto,
} from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import BillCard from './BillCard';
import styles from './BillGroups.module.css';

/** 汇总同一租约在该账期的应收、已收和可收金额，展开后可进入单张账单。 */
export default function BillingPeriodRow({
  billingPeriod,
}: {
  billingPeriod: BillingPeriodDto;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const { bills, billingMonth, pendingCount } = billingPeriod;
  const tenant = bills[0]?.lease?.tenant?.name;
  const names = [...new Set(bills.map(billName))].join('、');
  return (
    <Card className={styles.card}>
      <header className={styles.heading}>
        <div>
          <h3>{billingPeriodTitle(billingPeriod)}</h3>
          <p>
            {[billingMonth.slice(0, 4) + ' 年', tenant && `租客：${tenant}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className={styles.count}>{bills.length} 张账单</span>
      </header>
      <dl className={styles.metrics}>
        <div>
          <dt>账期应收</dt>
          <dd>{formatMoney(billingPeriod.totalAmount)}</dd>
        </div>
        <div>
          <dt>已收</dt>
          <dd>{formatMoney(billingPeriod.paidAmount)}</dd>
        </div>
        <div>
          <dt>可收</dt>
          <dd>{formatMoney(billingPeriod.collectibleAmount)}</dd>
        </div>
      </dl>
      <div className={styles.footer}>
        <span>
          {names}
          {pendingCount > 0 && ` · ${pendingCount} 张待抄表`}
        </span>
        <Button
          size="small"
          fill="none"
          color="primary"
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '收起明细' : '查看明细'}{' '}
          {expanded ? <UpOutline /> : <DownOutline />}
        </Button>
      </div>
      <div id={detailId} hidden={!expanded}>
        {expanded && (
          <div className={styles.details}>
            {bills.map((bill) => (
              <BillCard key={bill.id} bill={bill} showContext={false} />
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

import type { BillStatementDto } from '@rental-hub/api-client';
import { BillOutline } from 'antd-mobile-icons';
import { formatMoney } from '../../lib/format';
import styles from './PendingBillsSummary.module.css';

/** 汇总选定月份的全部账单，搜索和状态筛选只改变下方列表。 */
export default function PendingBillsSummary({
  month,
  bills,
}: {
  month: string;
  bills: BillStatementDto[];
}) {
  function sum(
    field: 'totalAmount' | 'collectibleAmount' | 'paidAmount' | 'refundAmount',
  ) {
    return formatMoney(
      bills.reduce((cents, bill) => cents + Math.round(bill[field] * 100), 0) /
        100,
    );
  }
  return (
    <section className={styles.summary} aria-label="月度应收概览">
      <BillOutline className={styles.icon} aria-hidden="true" />
      <div>{month.replace('-', ' 年 ')} 月应收</div>
      <p>
        本月待收{' '}
        <span>
          （{bills.filter((bill) => bill.collectibleAmount > 0).length}{' '}
          张待收账单）
        </span>
      </p>
      <strong className={styles.amount}>{sum('collectibleAmount')}</strong>
      <dl>
        {(
          [
            ['账单票面', 'totalAmount'],
            ['已收金额', 'paidAmount'],
            ['待退款', 'refundAmount'],
          ] as const
        ).map(([label, field]) => (
          <div key={field}>
            <dt>{label}</dt>
            <dd>{sum(field)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

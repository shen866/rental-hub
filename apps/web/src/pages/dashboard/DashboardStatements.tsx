import type { StatementCountDto } from '@rental-hub/api-client';
import { RightOutline } from 'antd-mobile-icons';
import { formatMoney } from '../../lib/format';
import { statementViewLabels } from '../bills/statement-status';
import styles from './Dashboard.module.css';

/** 未收齐含待收款与部分收款。每个入口沿用本卡选择的交租月。 */
export default function DashboardStatements({
  statements,
  onSelect,
}: {
  statements: StatementCountDto[];
  onSelect: (view: StatementCountDto['view']) => void;
}) {
  /** 同一状态的数量和金额共用一个列表入口。 */
  function statement(view: StatementCountDto['view'], showAmount = true) {
    const row = statements.find((item) => item.view === view);
    if (!row) return null;
    return (
      <button type="button" key={view} onClick={() => onSelect(view)}>
        <span>
          {statementViewLabels[view]} <b>{row.count} 张</b>
        </span>
        {showAmount && <strong>{formatMoney(row.amount)}</strong>}
        {view === 'COLLECTIBLE' && <RightOutline aria-hidden="true" />}
      </button>
    );
  }
  return (
    <section aria-label="账单状态" className={styles.breakdown}>
      <div className={styles.statements}>
        <div className={styles.receivable}>
          {statement('COLLECTIBLE')}
          <div className={styles.pair}>
            {statement('UNPAID')}
            {statement('PARTIAL')}
          </div>
        </div>
        <div className={styles.pair}>
          {statement('PAID')}
          {statement('REFUND')}
        </div>
        <div className={styles.other}>
          {statement('PENDING', false)}
          {statement('VOID', false)}
          {statement('WRITTEN_OFF', false)}
        </div>
      </div>
    </section>
  );
}

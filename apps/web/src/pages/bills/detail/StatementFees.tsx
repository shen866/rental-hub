import { List, Tag } from 'antd-mobile';
import { Link } from 'react-router-dom';
import {
  billName,
  billCategoryLabels,
  type BillStatementDto,
} from '@rental-hub/api-client';
import { formatDate, formatMoney } from '../../../lib/format';
import { billStatusLabels } from '../../../lib/labels';
import layoutStyles from '../../../styles/layout.module.css';
import styles from '../StatementView.module.css';

/** 在所属账单内部列出票面金额、计费期间及费用核销进度。 */
export default function StatementFees({
  statement,
}: {
  statement: BillStatementDto;
}) {
  return (
    <section>
      <h3 className={styles.sectionTitle}>
        费用明细 <small>{statement.fees.length} 项</small>
      </h3>
      <List className={layoutStyles.rowList}>
        {statement.fees.map((fee) => {
          const outstanding =
            (Math.round((fee.confirmedAmount ?? fee.totalAmount ?? 0) * 100) -
              Math.round(fee.paidAmount * 100)) /
            100;
          const settled = ['PAID', 'VOID', 'UNVERIFIED', 'PENDING'].includes(
            fee.status,
          );
          const progress =
            fee.confirmation !== 'CONFIRMED' || fee.totalAmount == null
              ? '金额待确认'
              : fee.status === 'WRITTEN_OFF'
                ? `剩余可追缴 ${formatMoney(Math.max(0, outstanding))}`
                : settled || !outstanding
                  ? `已核销 ${formatMoney(fee.paidAmount)}`
                  : `${outstanding < 0 ? '待退' : '待收'} ${formatMoney(Math.abs(outstanding))}`;
          return (
            <List.Item key={fee.id}>
              <Link
                className={styles.fee}
                to={`/bills/${statement.id}?fee=${fee.id}`}
              >
                <div>
                  <strong>
                    {billName(fee)}{' '}
                    <Tag fill="outline" color="primary">
                      {billCategoryLabels[fee.category]}
                    </Tag>
                  </strong>
                  <b>{formatMoney(fee.issuedAmount ?? null)}</b>
                </div>
                <small>
                  计费期间 · {formatDate(fee.periodStart)} 至{' '}
                  {formatDate(fee.periodEnd)}
                </small>
                {fee.note && <small>{fee.note}</small>}
                <div>
                  <span>{billStatusLabels[fee.status]}</span>
                  <span>{progress}</span>
                </div>
              </Link>
            </List.Item>
          );
        })}
      </List>
    </section>
  );
}

import type { BillAudit, BillDetailResponseDto } from '@rental-hub/api-client';
import { Collapse } from 'antd-mobile';
import BillChangeHistory from './BillChangeHistory';
import { paymentMethodLabels } from '../../../lib/labels';
import { formatDateTime, formatMoney } from '../../../lib/format';
import recordStyles from '../../../styles/record.module.css';
import styles from './BillDetailPage.module.css';

/** 优先展示收款记录，低频的账单变更历史默认折叠。 */
export default function BillDetailRecords({
  bill,
  history,
}: {
  bill: BillDetailResponseDto;
  history: {
    data?: BillAudit[];
    isLoading: boolean;
    error: unknown;
    refetch: () => void;
  };
}) {
  const title = bill.totalAmount < 0 ? '退付记录' : '收款记录';
  return (
    <>
      <section className={styles.panel}>
        <div className={styles.heading}>
          <h2>{title}</h2>
          <span className={styles.reference}>{bill.payments.length} 笔</span>
        </div>
        {bill.payments.length ? (
          <div className={recordStyles.recordList}>
            {bill.payments.map((payment) => (
              <div className={recordStyles.recordRow} key={payment.id}>
                <div className={recordStyles.recordRowMain}>
                  <div>
                    <div className={recordStyles.recordRowTitle}>
                      {paymentMethodLabels[payment.method] ?? payment.method}
                    </div>
                    <div className={recordStyles.recordRowDescription}>
                      {formatDateTime(payment.paidAt)}
                    </div>
                  </div>
                  <strong className={recordStyles.recordRowAmount}>
                    {formatMoney(payment.amount)}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>暂无{title}</p>
        )}
      </section>
      <Collapse key={bill.id} className={styles.history}>
        <Collapse.Panel key="history" title="变更历史">
          <BillChangeHistory history={history} />
        </Collapse.Panel>
      </Collapse>
    </>
  );
}

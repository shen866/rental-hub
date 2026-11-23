import type { BillAudit, BillDetailResponseDto } from '@rental-hub/api-client';
import { Collapse } from 'antd-mobile';
import AsyncContent from '../../components/AsyncContent';
import BillChangeHistory from './BillChangeHistory';
import { paymentMethodLabels } from '../../lib/labels';
import { formatDateTime, formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';
import popupStyles from '../../styles/popup.module.css';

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
  return (
    <>
      <section className={popupStyles.popupSection}>
        <h3>收款记录</h3>
        <AsyncContent loading={false} empty={!bill.payments.length}>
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
        </AsyncContent>
      </section>
      <Collapse key={bill.id}>
        <Collapse.Panel key="history" title="变更历史">
          <BillChangeHistory history={history} />
        </Collapse.Panel>
      </Collapse>
    </>
  );
}

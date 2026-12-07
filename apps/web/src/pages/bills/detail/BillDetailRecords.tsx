import type { BillAudit, BillDetailResponseDto } from '@rental-hub/api-client';
import { Collapse } from 'antd-mobile';
import BillChangeHistory from './BillChangeHistory';
import { paymentMethodLabels } from '../../../lib/labels';
import { formatDateTime, formatMoney } from '../../../lib/format';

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
      <section
        className="border border-solid border-line rounded-ui-card bg-surface
        p-[clamp(var(--space-16),3vw,var(--space-32))] min-w-0 [overflow-wrap:anywhere]"
      >
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <h2>{title}</h2>
          <span className="text-muted text-ui-meta mt-1">
            {bill.payments.length} 笔
          </span>
        </div>
        {bill.payments.length ? (
          <div className="flex flex-col gap-0">
            {bill.payments.map((payment) => (
              <div className="record-row" key={payment.id}>
                <div className="record-heading">
                  <div>
                    <div className="record-title">
                      {paymentMethodLabels[payment.method] ?? payment.method}
                    </div>
                    <div className="meta-text mt-1">
                      {formatDateTime(payment.paidAt)}
                    </div>
                  </div>
                  <strong
                    className={`shrink-0 font-semibold whitespace-nowrap ${payment.amount < 0 ? 'text-expense' : 'text-income'}`}
                  >
                    {formatMoney(payment.amount)}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted text-ui-meta pt-3">暂无{title}</p>
        )}
      </section>
      <Collapse
        key={bill.id}
        className="border border-solid border-line rounded-ui-card bg-surface overflow-hidden"
      >
        <Collapse.Panel key="history" title="变更历史">
          <BillChangeHistory history={history} />
        </Collapse.Panel>
      </Collapse>
    </>
  );
}

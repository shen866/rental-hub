import { useMasterLeasesControllerGetDeposit } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { formatDate, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';

const transactionLabels: Record<string, string> = {
  PAY: '支付给房东',
  RECOVER: '从房东回收',
  DEDUCT: '押金扣减',
};

/** 展示拿房押金余额及服务端记录的每笔押金流水。 */
export default function LandlordDepositSummary({
  masterLeaseId,
}: {
  masterLeaseId: string;
}) {
  const query = useMasterLeasesControllerGetDeposit(masterLeaseId);
  const deposit = query.data?.data;

  return (
    <Section title="付房东押金流水">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!deposit}
        onRetry={() => void query.refetch()}
      >
        {deposit && (
          <>
            <div className="record-list">
              <div className="record-row record-row-main">
                <span>押金总额</span>
                <strong>{formatMoney(deposit.amount)}</strong>
              </div>
              <div className="record-row record-row-main">
                <span>已付给房东</span>
                <strong>{formatMoney(deposit.paidAmount)}</strong>
              </div>
              <div className="record-row record-row-main">
                <span>退房扣减</span>
                <strong>{formatMoney(deposit.deductedAmount)}</strong>
              </div>
              <div className="record-row record-row-main">
                <span>已回收</span>
                <strong>{formatMoney(deposit.refundedAmount)}</strong>
              </div>
              <div className="record-row record-row-main">
                <span>状态</span>
                <strong>{deposit.status}</strong>
              </div>
            </div>
            <div className="record-list">
              {deposit.transactions.map((transaction) => (
                <div className="record-row" key={transaction.id}>
                  <div className="record-row-main">
                    <span>
                      {formatDate(transaction.paidAt)} ·{' '}
                      {transactionLabels[transaction.type] ?? transaction.type}
                    </span>
                    <strong>{formatMoney(transaction.amount)}</strong>
                  </div>
                  <div className="record-row-description">
                    {transaction.method
                      ? (paymentMethodLabels[transaction.method] ??
                        transaction.method)
                      : '无现金流'}
                    {transaction.note ? ` · ${transaction.note}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </AsyncContent>
    </Section>
  );
}

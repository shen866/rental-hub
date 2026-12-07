import { Tag, Card } from 'antd-mobile';
import type {
  Deposit,
  DepositTransaction,
  DepositTransactionType,
  LandlordDepositDetailDto,
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDateTime, formatMoney } from '../../lib/format';
import {
  landlordDepositStatusLabels,
  paymentMethodLabels,
  tenantDepositStatusLabels,
} from '../../lib/labels';

const transactionColors = {
  CHARGE: 'text-income',
  RECOVER: 'text-income',
  REFUND: 'text-expense',
  PAY: 'text-expense',
  DEDUCT: '',
};

const transactionLabels: Record<
  DepositTransactionType | LandlordDepositTransactionType,
  string
> = {
  CHARGE: '收取押金',
  REFUND: '退还押金',
  PAY: '支付给房东',
  RECOVER: '收回押金',
  DEDUCT: '扣减押金',
};

/** 展示押金可用额与四项金额，逐笔收付记录按需展开。 */
export default function DepositCard({
  deposit,
  subject,
}: {
  deposit: Deposit | LandlordDepositDetailDto;
  subject?: string;
}) {
  const tenantDeposit = 'type' in deposit;
  const title = tenantDeposit
    ? deposit.type === 'KEY'
      ? '钥匙押金'
      : '房租押金'
    : '付房东押金';
  const statusLabel = tenantDeposit
    ? tenantDepositStatusLabels[deposit.status]
    : landlordDepositStatusLabels[deposit.status];
  const transactions: (DepositTransaction | LandlordDepositTransaction)[] =
    deposit.transactions ?? [];

  return (
    <Card className="inline-full card-frame">
      <article>
        <header className="flex items-center justify-between gap-3">
          <h3>{subject ? `${subject} · ${title}` : title}</h3>
          <Tag
            className="status-tag"
            color={mobileStatusColor(deposit.status)}
            fill="outline"
          >
            {statusLabel}
          </Tag>
        </header>
        <div className="my-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-muted text-ui-meta">可用额</span>
          <strong className="text-brand-ink text-ui-metric tabular-nums">
            {formatMoney(
              deposit.paidAmount -
                deposit.deductedAmount -
                deposit.refundedAmount,
            )}
          </strong>
        </div>
        <dl className="m-0 grid grid-cols-4 gap-x-2 border-t border-line pt-3">
          {[
            { label: '押金金额', value: formatMoney(deposit.amount) },
            {
              label: tenantDeposit ? '已收' : '已付',
              color: tenantDeposit ? 'text-income' : 'text-expense',
              value: formatMoney(deposit.paidAmount),
            },
            {
              label: tenantDeposit ? '已退' : '已收回',
              color: tenantDeposit ? 'text-expense' : 'text-income',
              value: formatMoney(deposit.refundedAmount),
            },
            { label: '已扣减', value: formatMoney(deposit.deductedAmount) },
          ].map(({ label, value, color }) => (
            <div className="min-w-0" key={label}>
              <dt className="text-muted text-ui-meta">{label}</dt>
              <dd
                className={`m-0 mt-1 text-ui-secondary font-semibold tabular-nums [overflow-wrap:anywhere] ${color ?? ''}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {transactions.length > 0 && (
          <details className="mt-3 border-t border-line">
            <summary className="cursor-pointer pt-3 text-muted text-ui-meta">
              收付记录（{transactions.length}）
            </summary>
            {transactions.map((transaction) => (
              <div className="record-row" key={transaction.id}>
                <div className="record-heading">
                  <span>{transactionLabels[transaction.type]}</span>
                  <strong
                    className={`shrink-0 font-semibold whitespace-nowrap ${transactionColors[transaction.type]}`}
                  >
                    {formatMoney(transaction.amount)}
                  </strong>
                </div>
                <p className="meta-text mt-1">
                  {formatDateTime(
                    'paidAt' in transaction
                      ? transaction.paidAt
                      : transaction.createdAt,
                  )}
                  {transaction.method
                    ? ` · ${paymentMethodLabels[transaction.method] ?? transaction.method}`
                    : ''}
                  {transaction.note ? ` · ${transaction.note}` : ''}
                </p>
              </div>
            ))}
          </details>
        )}
      </article>
    </Card>
  );
}

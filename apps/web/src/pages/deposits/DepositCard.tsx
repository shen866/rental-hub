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

/** 押金卡片汇总余额状态，内部收付流水使用连续记录列表。 */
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
    <Card
      className="inline-full card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
      bodyClassName="py-3 px-4"
    >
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
        <div
          className="flex items-baseline justify-between flex-wrap gap-2 py-2 px-3 mt-3 rounded-field
          [background:var(--brand-tint)] text-brand-ink text-ui-meta [&_strong]:text-ui-metric"
        >
          <span>可用额</span>
          <strong>
            {formatMoney(
              deposit.paidAmount -
                deposit.deductedAmount -
                deposit.refundedAmount,
            )}
          </strong>
        </div>
        <div
          className="grid grid-cols-3 gap-y-3 gap-x-2 pt-4 mt-4 [border-top:1px_solid_var(--line)]
          [@media(max-width:360px)]:grid-cols-2
          [@media(max-width:360px)]:[&>:last-child:nth-child(odd)]:col-span-full"
        >
          {[
            { label: '押金金额', value: formatMoney(deposit.amount) },
            {
              label: tenantDeposit ? '已收' : '已付',
              value: formatMoney(deposit.paidAmount),
            },
            {
              label: tenantDeposit ? '已退' : '已收回',
              value: formatMoney(deposit.refundedAmount),
            },
            { label: '已扣减', value: formatMoney(deposit.deductedAmount) },
          ].map(({ label, value }) => (
            <div className="min-w-0" key={label}>
              <span
                className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
                me-[var(--metric-label-margin-inline-end,0)]"
              >
                {label}
              </span>
              <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
                {value}
              </strong>
            </div>
          ))}
        </div>
        <div className="py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3 flex flex-col gap-0">
          {transactions.length ? (
            transactions.map((transaction) => (
              <div
                className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
                key={transaction.id}
              >
                <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
                  <span>{transactionLabels[transaction.type]}</span>
                  <strong className="shrink-0 font-semibold whitespace-nowrap">
                    {formatMoney(transaction.amount)}
                  </strong>
                </div>
                <p className="text-muted text-ui-meta leading-ui-body mt-1">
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
            ))
          ) : (
            <p className="text-muted text-ui-secondary leading-ui-body">
              暂无收付记录
            </p>
          )}
        </div>
      </article>
    </Card>
  );
}

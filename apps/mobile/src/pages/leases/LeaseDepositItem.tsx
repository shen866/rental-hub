import type {
  KeyRecordViewDto,
  LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import StatusTag from '../../components/StatusTag';
import { formatDateTime, formatMoney } from '../../lib/format';

const depositStatusLabels: Record<string, string> = {
  UNPAID: '未收',
  PARTIAL: '部分收付',
  PAID: '已收付',
  REFUNDED: '已退还',
  DEDUCTED: '已抵扣',
};

/** 每笔押金展示其原始发放数量及资金流水。 */
export default function LeaseDepositItem({
  deposit,
  issue,
}: {
  deposit: LeaseDetailResponseDto['deposits'][number];
  issue?: KeyRecordViewDto;
}) {
  return (
    <article className="record-row">
      <div className="record-row-main">
        <strong>
          {deposit.type === 'KEY' ? '钥匙押金' : '房间押金'}
          {deposit.type === 'KEY' && (
            <> · {issue ? `${issue.quantity} 把` : '数量未记录'}</>
          )}
        </strong>
        <StatusTag
          status={deposit.status}
          label={depositStatusLabels[deposit.status] ?? deposit.status}
        />
      </div>
      <div className="record-row-description">
        应收 {formatMoney(deposit.amount)} · 已收{' '}
        {formatMoney(deposit.paidAmount)} · 已退{' '}
        {formatMoney(deposit.refundedAmount)} · 已抵{' '}
        {formatMoney(deposit.deductedAmount)}
      </div>
      {(deposit.transactions ?? []).map((transaction) => (
        <div className="record-row-description" key={transaction.id}>
          {transaction.type === 'CHARGE'
            ? '收取'
            : transaction.type === 'REFUND'
              ? '退还'
              : '抵扣'}{' '}
          {formatMoney(transaction.amount)} ·{' '}
          {formatDateTime(transaction.createdAt)}
          {transaction.note ? ` · ${transaction.note}` : ''}
        </div>
      ))}
      {issue?.note && (
        <div className="record-row-description">{issue.note}</div>
      )}
    </article>
  );
}

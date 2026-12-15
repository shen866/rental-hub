import { useParams } from 'react-router-dom';
import { Tag } from 'antd-mobile';
import {
  expenseName,
  expenseSourceLabels,
  type Expense,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { formatDate, formatMoney } from '../../lib/format';
import { expenseStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';

/** 以一笔应付为单位展示金额、发生日期和付款进度。 */
export default function ExpenseCard({
  expense,
  onOpen,
  showBalance = false,
}: {
  expense: Expense;
  onOpen: () => void;
  showBalance?: boolean;
}) {
  const { scopeId } = useParams();
  const name = expenseName(expense);
  const origin =
    expense.source === 'MANUAL'
      ? expense.payee || expenseSourceLabels.MANUAL
      : [
          !scopeId &&
            (expense.apartment?.name ?? expense.masterLease?.apartment?.name),
          expense.masterLease?.landlord?.name,
        ]
          .filter(Boolean)
          .join(' · ') || expenseSourceLabels[expense.source];
  const amount = formatMoney(expense.totalAmount);
  const balance =
    expense.totalAmount - expense.paidAmount - expense.settlementOffsetAmount;
  const partiallyPaid = expense.status === 'UNPAID' && expense.paidAmount > 0;
  const statusLabel = partiallyPaid
    ? '部分付款'
    : (expenseStatusLabels[expense.status] ?? expense.status);
  let progress = '';
  if (partiallyPaid) {
    progress = `已付 ${formatMoney(expense.paidAmount)}`;
    if (showBalance) progress += ` · 待付 ${formatMoney(balance)}`;
  } else if (expense.status === 'REFUND_PENDING') {
    progress = `待追回 ${formatMoney(-balance)}`;
  }

  return (
    <ActionCard
      className="[--adm-card-body-padding-block:0px] min-w-0 card-frame"
      onView={onOpen}
      aria-haspopup="dialog"
      aria-label={`查看应付 ${name}，${origin}，应付金额 ${amount}，${statusLabel}${progress ? `，${progress}` : ''}`}
    >
      <span className="flex flex-wrap items-start gap-y-1 gap-x-4 py-3 text-start">
        <span className="grid min-w-0 flex-[1_1_7rem] gap-1 [overflow-wrap:anywhere]">
          <strong
            className="text-ui-body font-semibold leading-ui-body [display:-webkit-box] [-webkit-line-clamp:2]
            [-webkit-box-orient:vertical] overflow-hidden"
          >
            {name}
          </strong>
          <span className="text-muted text-ui-meta font-normal leading-ui-body">
            {formatDate(expense.occurredDate ?? expense.billingDate)} · {origin}
          </span>
          {!showBalance && (
            <span className="text-muted text-ui-meta font-normal leading-ui-body">
              应付日期 {formatDate(expense.dueDate)}
            </span>
          )}
        </span>
        <span className="ml-auto grid min-w-0 gap-1 justify-items-end text-end">
          <span className="whitespace-nowrap text-expense font-semibold leading-ui-body text-ui-title">
            <span className="text-muted text-ui-meta font-normal leading-ui-body">
              应付
            </span>{' '}
            {amount}
          </span>
          <Tag
            className="status-tag"
            color={mobileStatusColor(expense.status)}
            fill="outline"
          >
            {statusLabel}
          </Tag>
          {progress && (
            <span
              className={`${expense.status === 'REFUND_PENDING' ? 'text-income' : 'text-expense'} text-ui-meta font-normal leading-ui-body [word-break:keep-all]`}
            >
              {progress}
            </span>
          )}
        </span>
      </span>
    </ActionCard>
  );
}

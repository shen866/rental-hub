import { Button, Card, Tag } from 'antd-mobile';
import {
  EditSOutline,
  CollectMoneyOutline,
  UndoOutline,
  StopOutline,
} from 'antd-mobile-icons';
import {
  expenseClassification,
  expenseItemName,
  expenseName,
  expenseSourceLabels,
  useExpensesControllerHistory,
  type Expense,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../lib/status-color';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import { formatDate, formatDateTime, formatMoney } from '../../../lib/format';
import { paymentMethodLabels } from '../../../lib/labels';
import ExpenseStatementAttachment from './ExpenseStatementAttachment';

const statusLabels: Record<string, string> = {
  UNPAID: '待付款',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

/** 按费用信息、收付金额和明细记录展示应付详情。 */
export default function ExpenseDetail({
  expense,
  onAdjust,
  onAction,
  onVoid,
  onOpenExpense,
}: {
  expense: Expense;
  onAdjust?: () => void;
  onAction?: (action: 'pay' | 'recover') => void;
  onVoid?: () => void;
  onOpenExpense?: (id: string) => void;
}) {
  const { user } = useAuth();
  const canRecover =
    hasPermission(user, 'disbursement:correct') &&
    expense.status === 'REFUND_PENDING';
  const originalExpenseId = expense.adjustsExpenseId;
  const history = useExpensesControllerHistory(expense.id);
  const canPay =
    hasPermission(user, 'disbursement:pay') && expense.status === 'UNPAID';
  const canVoid =
    hasPermission(user, 'expense:adjust') &&
    (expense.status === 'UNPAID' ||
      (expense.status === 'PAID' && expense.totalAmount === 0)) &&
    expense.paidAmount === 0 &&
    !expense.settlementOffsetAmount;
  const canAdjust = Boolean(
    onAdjust &&
    hasPermission(user, 'expense:adjust') &&
    expense.source === 'MANUAL' &&
    expense.status !== 'VOID',
  );
  const hasActions =
    canAdjust ||
    Boolean(onAction && (canPay || canRecover)) ||
    Boolean(onVoid && canVoid);

  return (
    <div className="grid min-w-0 gap-3">
      <Card
        className="card-frame"
        title={<h2>{expenseName(expense)}</h2>}
        extra={
          <Tag
            className="status-tag"
            color={mobileStatusColor(expense.status)}
            fill="outline"
          >
            {statusLabels[expense.status] ?? expense.status}
          </Tag>
        }
      >
        <DescriptionList
          items={[
            ...(expense.source !== 'MANUAL' || expense.payee
              ? [
                  {
                    label: '收款方',
                    value:
                      expense.source === 'MANUAL'
                        ? expense.payee
                        : (expense.apartment?.name ??
                          expense.masterLease?.apartment?.name ??
                          '—'),
                  },
                ]
              : []),
            { label: '费用分类', value: expenseClassification(expense) },
            {
              label: '账单来源',
              value: expense.adjustsExpenseId
                ? '拿房合同更正'
                : expenseSourceLabels[expense.source],
            },
            ...(originalExpenseId && onOpenExpense
              ? [
                  {
                    label: '关联原单',
                    value: (
                      <Button
                        size="small"
                        fill="none"
                        onClick={() => onOpenExpense(originalExpenseId)}
                      >
                        查看原应付
                      </Button>
                    ),
                  },
                ]
              : []),
            ...(expense.source === 'MANUAL'
              ? [
                  {
                    label: '发生日期',
                    value: formatDate(expense.occurredDate),
                  },
                  ...(expense.voucher
                    ? [{ label: '凭证号', value: expense.voucher }]
                    : []),
                ]
              : []),
            { label: '出账日期', value: formatDate(expense.billingDate) },
            { label: '计费区间', value: formatDate(expense.periodStart) },
            { label: '应付截止', value: formatDate(expense.dueDate) },
            ...(expense.note ? [{ label: '备注', value: expense.note }] : []),
          ]}
        />
      </Card>
      <Card className="card-frame" title={<h2>付款情况</h2>}>
        <DescriptionList
          items={[
            {
              label: '应付金额',
              valueClassName: 'text-expense',
              value: formatMoney(expense.totalAmount),
            },
            ...(expense.settlementOffsetAmount
              ? [
                  {
                    label: '差额冲抵',
                    value: formatMoney(expense.settlementOffsetAmount),
                  },
                ]
              : []),
            {
              label: '已付金额',
              valueClassName: 'text-expense',
              value: formatMoney(expense.paidAmount),
            },
            {
              label: '待付金额',
              valueClassName:
                expense.status === 'REFUND_PENDING'
                  ? 'text-income'
                  : 'text-expense',
              value: formatMoney(
                expense.totalAmount -
                  expense.paidAmount -
                  expense.settlementOffsetAmount,
              ),
            },
          ]}
        />
        {hasActions && (
          <div className="card-actions">
            {onAdjust && canAdjust && (
              <Button size="small" fill="outline" onClick={onAdjust}>
                <EditSOutline aria-hidden="true" />
                调整手工支出
              </Button>
            )}
            {onAction && canPay && (
              <Button
                size="small"
                color="primary"
                onClick={() => onAction('pay')}
              >
                <CollectMoneyOutline aria-hidden="true" />
                付款
              </Button>
            )}
            {onAction && canRecover && (
              <Button
                size="small"
                color="primary"
                onClick={() => onAction('recover')}
              >
                <UndoOutline aria-hidden="true" />
                登记追回
              </Button>
            )}
            {onVoid && canVoid && (
              <Button
                size="small"
                color="danger"
                fill="outline"
                onClick={onVoid}
              >
                <StopOutline aria-hidden="true" />
                作废
              </Button>
            )}
          </div>
        )}
      </Card>
      {expense.source === 'CONTRACT' &&
        expense.billKind === 'UTILITY' &&
        expense.masterLeaseId && (
          <ExpenseStatementAttachment
            expenseId={expense.id}
            masterLeaseId={expense.masterLeaseId}
          />
        )}
      {history.data?.data.length ? (
        <Card className="card-frame" title={<h2>调整历史</h2>}>
          <div className="flex flex-col gap-0">
            {history.data.data.map((item) => (
              <div className="record-row" key={item.id}>
                <div className="record-heading">
                  <strong className="record-title">{item.action}</strong>
                  <time className="meta-text mt-1">
                    {formatDateTime(item.createdAt)}
                  </time>
                </div>
                <p className="meta-text mt-1">{item.reason}</p>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      <Card className="card-frame" title={<h2>费用明细</h2>}>
        <div className="flex flex-col gap-0">
          {expense.items.map((item) => (
            <div
              className="record-heading py-2 [&+&]:border-t [&+&]:border-line"
              key={item.id}
            >
              <span className="break-words">
                {expenseItemName(item, expense.source)}
              </span>
              <strong className="shrink-0 tabular-nums">
                {formatMoney(item.amount)}
              </strong>
            </div>
          ))}
        </div>
      </Card>
      {expense.disbursements.length > 0 && (
        <Card className="card-frame" title={<h2>付款记录</h2>}>
          <div className="flex flex-col gap-0">
            {expense.disbursements.map((item) => (
              <div className="record-row" key={item.id}>
                <div className="record-heading">
                  <div>
                    <div className="record-title">
                      {paymentMethodLabels[item.method] ?? item.method}
                    </div>
                    <div className="meta-text mt-1">
                      {formatDateTime(item.paidAt)}
                    </div>
                  </div>
                  <strong
                    className={`shrink-0 font-semibold whitespace-nowrap ${item.amount < 0 ? 'text-income' : 'text-expense'}`}
                  >
                    {formatMoney(item.amount)}
                  </strong>
                </div>
                {item.note && <p className="meta-text mt-1">{item.note}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

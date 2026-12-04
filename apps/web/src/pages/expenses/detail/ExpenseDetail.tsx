import { Button, Tag } from 'antd-mobile';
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

export default function ExpenseDetail({
  expense,
  onAdjust,
  onAction,
  onVoid,
}: {
  expense: Expense;
  onAdjust?: () => void;
  onAction?: (action: 'pay' | 'recover') => void;
  onVoid?: () => void;
}) {
  const { user } = useAuth();
  const canRecover =
    hasPermission(user, 'disbursement:correct') &&
    expense.status === 'REFUND_PENDING';
  const history = useExpensesControllerHistory(expense.id);
  const canPay =
    hasPermission(user, 'disbursement:pay') && expense.status === 'UNPAID';
  const canVoid =
    hasPermission(user, 'expense:adjust') &&
    (expense.status === 'UNPAID' ||
      (expense.status === 'PAID' && expense.totalAmount === 0)) &&
    expense.paidAmount === 0;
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
    <>
      <h2
        className="sticky top-0 z-2 [padding:var(--space-20)_40px_var(--space-12)_0] bg-surface text-ui-title font-semibold
        leading-ui-heading"
      >
        {expense.source === 'MANUAL' ? '支出详情' : '应付详情'}
      </h2>
      <div className="py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3">
        <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
          <Tag
            className="status-tag"
            color={mobileStatusColor(expense.status)}
            fill="outline"
          >
            {statusLabels[expense.status] ?? expense.status}
          </Tag>
        </div>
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
            { label: '费用名称', value: expenseName(expense) },
            { label: '费用分类', value: expenseClassification(expense) },
            { label: '账单来源', value: expenseSourceLabels[expense.source] },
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
            { label: '应付金额', value: formatMoney(expense.totalAmount) },
            { label: '已付金额', value: formatMoney(expense.paidAmount) },
            {
              label: '待付金额',
              value: formatMoney(expense.totalAmount - expense.paidAmount),
            },
            ...(expense.note ? [{ label: '备注', value: expense.note }] : []),
          ]}
        />
      </div>
      {expense.source === 'CONTRACT' &&
        expense.billKind === 'UTILITY' &&
        expense.masterLeaseId && (
          <ExpenseStatementAttachment
            expenseId={expense.id}
            masterLeaseId={expense.masterLeaseId}
          />
        )}
      {hasActions && (
        <div className="flex flex-wrap items-center justify-end gap-2 mt-4 pt-3 [border-top:1px_solid_var(--line)]">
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
            <Button size="small" color="danger" fill="outline" onClick={onVoid}>
              <StopOutline aria-hidden="true" />
              作废
            </Button>
          )}
        </div>
      )}
      <div
        className="[--detail-list-sticky-top:60px] [--detail-list-inset-left:var(--form-popup-gutter)]
        [--detail-list-inset-right:var(--form-popup-gutter)] [--detail-list-z-index:1]
        [--detail-list-background:var(--detail-popup-background,var(--surface))]"
      >
        {history.data?.data.length ? (
          <section>
            <div className="detail-list-heading">
              <h2>调整历史</h2>
            </div>
            <div className="flex flex-col gap-0">
              {history.data.data.map((item) => (
                <div
                  className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
                  key={item.id}
                >
                  <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
                    <strong className="text-ui-body leading-ui-body font-semibold">
                      {item.action}
                    </strong>
                    <time className="text-muted text-ui-meta leading-ui-body mt-1">
                      {formatDateTime(item.createdAt)}
                    </time>
                  </div>
                  <p className="text-muted text-ui-meta leading-ui-body mt-1">
                    {item.reason}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        <section>
          <div className="detail-list-heading">
            <h2>费用明细</h2>
          </div>
          <div className="flex flex-col gap-0">
            {expense.items.map((item) => (
              <div
                className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
                key={item.id}
              >
                <span>{expenseItemName(item, expense.source)}</span>
                <strong>{formatMoney(item.amount)}</strong>
              </div>
            ))}
          </div>
        </section>
        {expense.disbursements.length > 0 && (
          <section>
            <div className="detail-list-heading">
              <h2>付款记录</h2>
            </div>
            <div className="flex flex-col gap-0">
              {expense.disbursements.map((item) => (
                <div
                  className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
                  key={item.id}
                >
                  <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
                    <div>
                      <div className="text-ui-body leading-ui-body font-semibold">
                        {paymentMethodLabels[item.method] ?? item.method}
                      </div>
                      <div className="text-muted text-ui-meta leading-ui-body mt-1">
                        {formatDateTime(item.paidAt)}
                      </div>
                    </div>
                    <strong className="shrink-0 font-semibold whitespace-nowrap">
                      {formatMoney(item.amount)}
                    </strong>
                  </div>
                  {item.note && (
                    <p className="text-muted text-ui-meta leading-ui-body mt-1">
                      {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

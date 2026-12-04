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
import detailStyles from './ExpenseDetail.module.css';
import statusStyles from '../../../styles/status-tag.module.css';
import layoutStyles from '../../../styles/layout.module.css';
import popupStyles from '../../../styles/popup.module.css';
import recordStyles from '../../../styles/record.module.css';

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
      <h2 className={popupStyles.popupTitle}>
        {expense.source === 'MANUAL' ? '支出详情' : '应付详情'}
      </h2>
      <div className={popupStyles.popupSection}>
        <div className={recordStyles.recordRowMain}>
          <Tag
            className={statusStyles.statusTag}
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
        <div className={layoutStyles.cardActions}>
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
      <div className={detailStyles.detailLists}>
        {history.data?.data.length ? (
          <section>
            <div className={layoutStyles.detailListHeading}>
              <h2>调整历史</h2>
            </div>
            <div className={recordStyles.recordList}>
              {history.data.data.map((item) => (
                <div className={recordStyles.recordRow} key={item.id}>
                  <div className={recordStyles.recordRowMain}>
                    <strong className={recordStyles.recordRowTitle}>
                      {item.action}
                    </strong>
                    <time className={recordStyles.recordRowDescription}>
                      {formatDateTime(item.createdAt)}
                    </time>
                  </div>
                  <p className={recordStyles.recordRowDescription}>
                    {item.reason}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        <section>
          <div className={layoutStyles.detailListHeading}>
            <h2>费用明细</h2>
          </div>
          <div className={recordStyles.recordList}>
            {expense.items.map((item) => (
              <div className={recordStyles.recordRow} key={item.id}>
                <span>{expenseItemName(item, expense.source)}</span>
                <strong>{formatMoney(item.amount)}</strong>
              </div>
            ))}
          </div>
        </section>
        {expense.disbursements.length > 0 && (
          <section>
            <div className={layoutStyles.detailListHeading}>
              <h2>付款记录</h2>
            </div>
            <div className={recordStyles.recordList}>
              {expense.disbursements.map((item) => (
                <div className={recordStyles.recordRow} key={item.id}>
                  <div className={recordStyles.recordRowMain}>
                    <div>
                      <div className={recordStyles.recordRowTitle}>
                        {paymentMethodLabels[item.method] ?? item.method}
                      </div>
                      <div className={recordStyles.recordRowDescription}>
                        {formatDateTime(item.paidAt)}
                      </div>
                    </div>
                    <strong className={recordStyles.recordRowAmount}>
                      {formatMoney(item.amount)}
                    </strong>
                  </div>
                  {item.note && (
                    <p className={recordStyles.recordRowDescription}>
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

import { Button } from 'antd-mobile';
import {
  useExpensesControllerHistory,
  type Expense,
} from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';

const statusLabels: Record<string, string> = {
  UNPAID: '待付款',
  PENDING: '待补录',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

export default function ExpenseDetail({
  expense,
  canManage,
  onAdjust,
}: {
  expense: Expense;
  canManage: boolean;
  onAdjust: () => void;
}) {
  const history = useExpensesControllerHistory(expense.id);

  return (
    <>
      <h2 className="popup-title">
        {expense.source === 'MANUAL' ? '支出详情' : '应付详情'}
      </h2>
      <div className="popup-section">
        <div className="record-row-main">
          <StatusTag
            status={expense.status}
            label={statusLabels[expense.status] ?? expense.status}
          />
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
            {
              label: '来源',
              value:
                expense.source === 'MANUAL'
                  ? '手工支出'
                  : expense.source === 'DEPOSIT'
                    ? '押金应付'
                    : '合同周期应付',
            },
            ...(expense.source === 'MANUAL'
              ? [
                  ...(expense.expenseType
                    ? [{ label: '成本类型', value: expense.expenseType }]
                    : []),
                  { label: '支出类别', value: expense.expenseCategory ?? '—' },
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
            { label: '费用账期', value: formatDate(expense.periodStart) },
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
      {canManage &&
        expense.source === 'MANUAL' &&
        expense.status !== 'VOID' && (
          <Button size="small" onClick={onAdjust}>
            调整手工支出
          </Button>
        )}
      {history.data?.data.length ? (
        <Section title="调整历史">
          <div className="entity-list">
            {history.data.data.map((item) => (
              <EntityCard
                key={item.id}
                title={item.action}
                subtitle={formatDate(item.createdAt)}
              >
                <p className="record-row-description">{item.reason}</p>
              </EntityCard>
            ))}
          </div>
        </Section>
      ) : null}
      <Section title="费用明细">
        <div className="record-list">
          {expense.items.map((item) => (
            <div className="record-row" key={item.id}>
              <span>{item.name}</span>
              <strong>{formatMoney(item.amount)}</strong>
            </div>
          ))}
        </div>
      </Section>
      {expense.disbursements.length > 0 && (
        <Section title="付款记录">
          <div className="entity-list">
            {expense.disbursements.map((item) => (
              <EntityCard
                key={item.id}
                title={paymentMethodLabels[item.method] ?? item.method}
                subtitle={formatDate(item.paidAt)}
              >
                {item.note && (
                  <p className="record-row-description">{item.note}</p>
                )}
                <EntityMetrics
                  items={[
                    { label: '付款金额', value: formatMoney(item.amount) },
                  ]}
                />
              </EntityCard>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

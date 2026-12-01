import {
  expenseName,
  expenseClassification,
  expenseItemName,
} from '@rental-hub/api-client';
import { Descriptions, Drawer, Spin } from 'antd';
import {
  useExpensesControllerGetById,
  type Disbursement,
  type ExpenseItem,
} from '@rental-hub/api-client';
import { EnumStatusTag, MoneyText, ResizableTable } from '../../components';
import FlowReversalTag from '../flows/FlowReversalTag';
import type { ResizableColumnType } from '../../components';
import {
  EXPENSE_CATEGORY,
  EXPENSE_SOURCE,
  EXPENSE_STATUS,
  PAYMENT_METHOD,
} from '../../constants/enums';
import { flowAmountTone } from '../flows/flow';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';

const itemColumns: ResizableColumnType<ExpenseItem>[] = [
  {
    title: '名称',
    dataIndex: 'name',
    key: 'name',
    width: 120,
    minWidth: 100,
  },
  {
    title: '条目类别',
    dataIndex: 'category',
    key: 'category',
    width: 90,
    minWidth: 80,
    render: (value: string) => (
      <EnumStatusTag map={EXPENSE_CATEGORY} value={value} />
    ),
  },
  {
    title: '金额',
    dataIndex: 'amount',
    key: 'amount',
    width: 110,
    minWidth: 100,
    align: 'right',
    render: (value: number) => <MoneyText value={value} />,
  },
  {
    title: '计费区间',
    key: 'period',
    width: 190,
    minWidth: 160,
    render: (_, record) =>
      `${formatDate(record.periodStart)} ~ ${formatDate(record.periodEnd)}`,
  },
  {
    title: '备注',
    dataIndex: 'note',
    key: 'note',
    width: 160,
    minWidth: 120,
    ellipsis: true,
    render: (value: string | null) => value || '-',
  },
];

const disbursementColumns: ResizableColumnType<Disbursement>[] = [
  {
    title: '付款时间',
    dataIndex: 'paidAt',
    key: 'paidAt',
    width: 150,
    minWidth: 130,
    render: (value: string) => formatDateTime(value),
  },
  {
    title: '实付金额',
    dataIndex: 'amount',
    key: 'amount',
    width: 130,
    minWidth: 110,
    align: 'right',
    render: (value: number, record) => (
      <>
        <MoneyText value={value} tone={flowAmountTone(value, 'red')} />
        <FlowReversalTag
          reversalOfId={record.reversalOfId}
          reversedAt={record.reversedAt}
        />
      </>
    ),
  },
  {
    title: '方式',
    dataIndex: 'method',
    key: 'method',
    width: 90,
    minWidth: 90,
    render: (value: string) => (
      <EnumStatusTag map={PAYMENT_METHOD} value={value} />
    ),
  },
  {
    title: '备注',
    dataIndex: 'note',
    key: 'note',
    width: 180,
    minWidth: 120,
    ellipsis: true,
    render: (value: string | null) => value || '-',
  },
];

/** 应付明细抽屉：基本信息 + 条目明细 + 付款流水 */
export function ExpenseDetailDrawer({
  expenseId,
  onClose,
}: {
  expenseId: string | null;
  onClose: () => void;
}) {
  const { data, isLoading } = useExpensesControllerGetById(expenseId ?? '', {
    query: { enabled: expenseId !== null },
  });
  const expense = expenseId ? (data?.data ?? null) : null;
  const remaining = expense
    ? Number((expense.totalAmount - expense.paidAmount).toFixed(2))
    : 0;

  return (
    <Drawer
      title="应付明细"
      open={expenseId !== null}
      onClose={onClose}
      styles={{ wrapper: { width: 640 } }}
    >
      {isLoading || !expense ? (
        <Spin style={{ display: 'block', margin: '40px auto' }} />
      ) : (
        <>
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="收款方">
              {expense.source === 'MANUAL'
                ? (expense.payee ?? '-')
                : (expense.apartment?.name ??
                  expense.masterLease?.apartment?.name ??
                  '-')}
            </Descriptions.Item>
            <Descriptions.Item label="费用名称">
              {expenseName(expense)}
            </Descriptions.Item>
            <Descriptions.Item label="费用分类">
              {expenseClassification(expense)}
            </Descriptions.Item>
            <Descriptions.Item label="账单来源">
              <EnumStatusTag map={EXPENSE_SOURCE} value={expense.source} />
            </Descriptions.Item>
            {expense.source === 'MANUAL' && (
              <>
                <Descriptions.Item label="发生日期">
                  {formatDate(expense.occurredDate)}
                </Descriptions.Item>
                {expense.voucher && (
                  <Descriptions.Item label="凭证号">
                    {expense.voucher}
                  </Descriptions.Item>
                )}
              </>
            )}
            <Descriptions.Item label="出账日 / 应付日">
              {formatDate(expense.billingDate)} ~ {formatDate(expense.dueDate)}
            </Descriptions.Item>
            <Descriptions.Item label="状态">
              <EnumStatusTag map={EXPENSE_STATUS} value={expense.status} />
            </Descriptions.Item>
            <Descriptions.Item label="应付金额">
              {formatAmount(expense.totalAmount)}
            </Descriptions.Item>
            <Descriptions.Item label="已付">
              {formatAmount(expense.paidAmount)}
            </Descriptions.Item>
            <Descriptions.Item label="待付">
              <MoneyText value={remaining} tone="red" />
            </Descriptions.Item>
            {expense.note && (
              <Descriptions.Item label="备注">{expense.note}</Descriptions.Item>
            )}
          </Descriptions>

          <div style={{ marginTop: 20 }}>
            <div style={{ marginBottom: 8, fontWeight: 600 }}>费用条目</div>
            <ResizableTable<ExpenseItem>
              rowKey="id"
              size="small"
              dataSource={(expense.items ?? []).map((item) => ({
                ...item,
                name: expenseItemName(item, expense.source),
              }))}
              columns={itemColumns}
              scroll={{ x: 'max-content' }}
              pagination={false}
              locale={{ emptyText: '该应付暂无费用条目' }}
            />
          </div>

          <div style={{ marginTop: 20 }}>
            <div style={{ marginBottom: 8, fontWeight: 600 }}>付款流水</div>
            <ResizableTable<Disbursement>
              rowKey="id"
              size="small"
              dataSource={expense.disbursements ?? []}
              columns={disbursementColumns}
              scroll={{ x: 'max-content' }}
              pagination={false}
              locale={{ emptyText: '该应付暂无付款流水' }}
            />
          </div>
        </>
      )}
    </Drawer>
  );
}

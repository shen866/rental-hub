import { Button, Space, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useExpensesControllerList } from '@rental-hub/api-client';
import type {
  Expense,
  MasterLeaseUtilityBillingMode,
} from '@rental-hub/api-client';
import { EnumStatusTag, ResizableTable } from '../../../components';
import type { ResizableColumnType } from '../../../components';
import {
  enumLabel,
  EXPENSE_CATEGORY,
  EXPENSE_STATUS,
} from '../../../constants/enums';
import { formatAmount, formatDate } from '../../../lib/format';
import { usePagination } from '../../../hooks/usePagination';
import { useStickyTable } from '../../../hooks/useStickyScroll';

/** 应付记录 Tab（只读）：该拿房合同下的应付列表，付款与录入水电账单统一在「应付 · 付款」页执行 */
export function ExpensesTab({
  masterLeaseId,
  utilityBillingMode,
}: {
  masterLeaseId: string;
  utilityBillingMode?: MasterLeaseUtilityBillingMode;
}) {
  const tableSticky = useStickyTable();
  const navigate = useNavigate();
  const { page, pageSize, pagination } = usePagination();
  const expensesQuery = useExpensesControllerList({
    masterLeaseId,
    page,
    pageSize,
  });

  const columns: ResizableColumnType<Expense>[] = [
    {
      title: '账期',
      dataIndex: 'billingDate',
      key: 'billingDate',
      width: 115,
      minWidth: 100,
      render: (v: string) => formatDate(v),
    },
    {
      title: '类别',
      key: 'category',
      width: 140,
      minWidth: 100,
      render: (_, r) => {
        const categories = [
          ...new Set((r.items ?? []).map((item) => item.category)),
        ];
        return categories.length > 0
          ? categories.map((c) => enumLabel(EXPENSE_CATEGORY, c)).join('、')
          : '-';
      },
    },
    {
      title: '金额',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      minWidth: 80,
      render: (v: string) => <EnumStatusTag map={EXPENSE_STATUS} value={v} />,
    },
    {
      title: '应付日期',
      dataIndex: 'dueDate',
      key: 'dueDate',
      width: 115,
      minWidth: 100,
      render: (v: string) => formatDate(v),
    },
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
        <Typography.Text type="secondary">
          本 Tab 为只读视图：付款、录入水电账单、生成应付统一在「应付 ·
          付款」页执行。
          {utilityBillingMode === 'LANDLORD_BILL' &&
            '该合同为房东直缴，待录账应付在应付页按房东账单录入水电金额。'}
        </Typography.Text>
        <Button
          type="primary"
          onClick={() =>
            void navigate(`/expenses?masterLeaseId=${masterLeaseId}`)
          }
        >
          去应付页处理
        </Button>
      </Space>
      <ResizableTable<Expense>
        rowKey="id"
        loading={expensesQuery.isLoading}
        columns={columns}
        dataSource={expensesQuery.data?.data?.items ?? []}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{
          ...pagination,
          total: expensesQuery.data?.data?.total ?? 0,
        }}
        locale={{ emptyText: '暂无应付记录' }}
      />
    </Space>
  );
}

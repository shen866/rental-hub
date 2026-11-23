import { Typography } from 'antd';
import BillingPeriodBills from './BillingPeriodBills';
import {
  billingPeriodTitle,
  billName,
  useBillsControllerBillingPeriods,
  type Bill,
} from '@rental-hub/api-client';
import { ResizableTable, MoneyText } from '../../components';
import { DEFAULT_PAGE_SIZE } from '../../constants/pagination';

/** 账期只读汇总，展开后直接查看各账单。 */
export default function BillingPeriods({
  filters,
  page,
  onPageChange,
  onSelect,
}: {
  filters: { keyword?: string; apartmentId?: string; leaseId?: string };
  page: number;
  onPageChange: (page: number) => void;
  onSelect: (bill: Bill) => void;
}) {
  const query = useBillsControllerBillingPeriods({
    ...filters,
    page,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  return (
    <ResizableTable
      size="small"
      rowKey={(row) => `${row.leaseId}-${row.billingMonth}`}
      loading={query.isLoading}
      dataSource={query.data?.data.items ?? []}
      pagination={{
        current: page,
        pageSize: DEFAULT_PAGE_SIZE,
        total: query.data?.data.total ?? 0,
        onChange: onPageChange,
      }}
      columns={[
        {
          title: '账期',
          width: 260,
          render: (_, row) => (
            <Typography.Text strong ellipsis>
              {billingPeriodTitle(row)}
            </Typography.Text>
          ),
        },
        {
          title: '账期金额',
          dataIndex: 'totalAmount',
          width: 130,
          align: 'right',
          render: (value: number) => <MoneyText value={value} />,
        },
        {
          title: '待收',
          dataIndex: 'collectibleAmount',
          width: 130,
          align: 'right',
          render: (value: number) => <MoneyText value={value} strong={false} />,
        },
        {
          title: '账单类型',
          width: 180,
          render: (_, row) => [...new Set(row.bills.map(billName))].join(' / '),
        },
        {
          title: '房间 · 租客',
          width: 220,
          render: (_, row) => {
            const lease = row.bills[0]?.lease;
            return (
              <Typography.Text type="secondary" ellipsis>
                {[
                  lease?.room?.apartment?.name,
                  lease?.room?.roomNo,
                  lease?.tenant?.name,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography.Text>
            );
          },
        },
        {
          title: '账单',
          width: 100,
          render: (_, row) =>
            `${row.bills.length} 张${row.pendingCount ? ` · ${row.pendingCount} 待抄表` : ''}`,
        },
      ]}
      expandable={{
        expandedRowRender: (row) => (
          <BillingPeriodBills bills={row.bills} onSelect={onSelect} />
        ),
      }}
    />
  );
}

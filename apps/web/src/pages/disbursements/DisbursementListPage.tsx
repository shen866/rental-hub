import { useMemo, useState } from 'react';
import { DatePicker, Select, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  useDisbursementsControllerList,
  type Disbursement,
  type DisbursementsControllerListMethod,
} from '@rental-hub/api-client';
import { PAYMENT_METHOD, enumOptions } from '../../constants/enums';
import { formatDate, formatDateTime } from '../../lib/format';
import {
  EmptyState,
  EnumStatusTag,
  MoneyText,
  PageCard,
  PageHeader,
} from '../../components';

export default function DisbursementListPage() {
  const [method, setMethod] = useState<DisbursementsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const { data, isLoading } = useDisbursementsControllerList({
    method,
    page,
    pageSize,
  });
  const disbursements = useMemo(() => {
    const list = data?.data?.items ?? [];
    if (!range?.[0] || !range?.[1]) return list;
    const [start, end] = range;
    return list.filter((disbursement) => {
      const paidAt = disbursement.paidAt;
      return !start.isAfter(paidAt, 'day') && !end.isBefore(paidAt, 'day');
    });
  }, [data, range]);
  const total = data?.data?.total ?? 0;

  const totalAmount = disbursements.reduce((sum, d) => sum + d.amount, 0);

  const columns: ColumnsType<Disbursement> = [
    {
      title: '付款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 160,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '公寓 / 房东',
      key: 'apartment',
      render: (_, record) => {
        const apartmentName = record.expense?.masterLease?.apartment?.name;
        const landlordName = record.expense?.masterLease?.landlord?.name;
        return apartmentName
          ? `${apartmentName}${landlordName ? ` - ${landlordName}` : ''}`
          : `应付 ${record.expenseId.slice(0, 8)}`;
      },
    },
    {
      title: '应付截止日',
      key: 'dueDate',
      width: 115,
      render: (_, record) => formatDate(record.expense?.dueDate),
    },
    {
      title: '实付金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 110,
      align: 'right',
      render: (value: number) => <MoneyText value={value} tone="red" />,
    },
    {
      title: '付款方式',
      dataIndex: 'method',
      key: 'method',
      width: 100,
      render: (value: string) => (
        <EnumStatusTag map={PAYMENT_METHOD} value={value} />
      ),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true,
      render: (value: string | null) => value || '-',
    },
    {
      title: '操作人',
      key: 'paidBy',
      render: (_, record) => record.paidBy?.username ?? '-',
    },
  ];

  return (
    <>
      <PageHeader
        title="付款记录"
        sub="全部付款流水，可按付款方式与时间段筛选，与应付账单一一对应。"
        actions={
          <>
            <Select
              allowClear
              placeholder="请选择付款方式"
              style={{ width: 160 }}
              options={enumOptions(PAYMENT_METHOD)}
              value={method}
              onChange={(value) => setMethod(value)}
            />
            <DatePicker.RangePicker
              value={range}
              onChange={(value) => setRange(value)}
              placeholder={['付款开始日', '付款结束日']}
            />
          </>
        }
      />
      <PageCard>
        <Table<Disbursement>
          rowKey="id"
          loading={isLoading}
          dataSource={disbursements}
          columns={columns}
          locale={{
            emptyText:
              method || range ? (
                <EmptyState text="没有符合条件的付款记录" />
              ) : (
                <EmptyState
                  icon="💳"
                  text="还没有付款记录，向房东付款后会显示在这里"
                />
              ),
          }}
          pagination={{
            current: page,
            pageSize,
            total,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p) => setPage(p),
          }}
          summary={() => (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={3}>
                <Typography.Text strong>
                  合计（{disbursements.length} 笔）
                </Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                <MoneyText value={totalAmount} tone="red" />
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} colSpan={3} />
            </Table.Summary.Row>
          )}
        />
      </PageCard>
    </>
  );
}

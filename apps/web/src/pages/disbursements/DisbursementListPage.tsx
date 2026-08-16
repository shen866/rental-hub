import { useMemo, useState } from 'react';
import { Card, DatePicker, Select, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  useDisbursementsControllerList,
  type Disbursement,
  type DisbursementsControllerListMethod,
} from '@rental-hub/api-client';
import { PAYMENT_METHOD, enumOptions, enumTag } from '../../constants/enums';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';

export default function DisbursementListPage() {
  const [method, setMethod] = useState<DisbursementsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);

  const { data, isLoading } = useDisbursementsControllerList(
    method ? { method } : undefined,
  );
  const disbursements = useMemo(() => {
    const list = data?.data ?? [];
    if (!range?.[0] || !range?.[1]) return list;
    const [start, end] = range;
    return list.filter((disbursement) => {
      const paidAt = disbursement.paidAt;
      return !start.isAfter(paidAt, 'day') && !end.isBefore(paidAt, 'day');
    });
  }, [data, range]);

  const totalAmount = disbursements.reduce((sum, d) => sum + d.amount, 0);

  const columns: ColumnsType<Disbursement> = [
    {
      title: '付款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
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
      render: (_, record) => formatDate(record.expense?.dueDate),
    },
    {
      title: '实付金额',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '付款方式',
      dataIndex: 'method',
      key: 'method',
      render: (value: string) => enumTag(PAYMENT_METHOD, value),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      render: (value: string | null) => value || '-',
    },
    {
      title: '操作人',
      key: 'paidBy',
      render: (_, record) => record.paidBy?.username ?? '-',
    },
  ];

  return (
    <Card title="付款记录">
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          allowClear
          placeholder="按付款方式筛选"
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
      </Space>

      <Table<Disbursement>
        rowKey="id"
        loading={isLoading}
        dataSource={disbursements}
        columns={columns}
        pagination={{ pageSize: 20 }}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={3}>
              <Typography.Text strong>
                合计（{disbursements.length} 笔）
              </Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">
              <Typography.Text strong>
                {formatAmount(totalAmount)}
              </Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={4} colSpan={3} />
          </Table.Summary.Row>
        )}
      />
    </Card>
  );
}

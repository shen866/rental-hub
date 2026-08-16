import { useMemo, useState } from 'react';
import { Card, DatePicker, Select, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  usePaymentsControllerList,
  type Payment,
  type PaymentsControllerListMethod,
} from '@rental-hub/api-client';
import { PAYMENT_METHOD, enumOptions, enumTag } from '../../constants/enums';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';

export default function PaymentListPage() {
  const [method, setMethod] = useState<PaymentsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);

  const { data, isLoading } = usePaymentsControllerList(
    method ? { method } : undefined,
  );
  const payments = useMemo(() => {
    const list = data?.data ?? [];
    if (!range?.[0] || !range?.[1]) return list;
    const [start, end] = range;
    return list.filter((payment) => {
      const paidAt = payment.paidAt;
      return !start.isAfter(paidAt, 'day') && !end.isBefore(paidAt, 'day');
    });
  }, [data, range]);

  const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalWaiver = payments.reduce((sum, p) => sum + p.waiverAmount, 0);

  const columns: ColumnsType<Payment> = [
    {
      title: '收款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '房间 / 租客',
      key: 'room',
      render: (_, record) => {
        const roomNo = record.bill?.lease?.room?.roomNo;
        const tenantName = record.bill?.lease?.tenant?.name;
        return roomNo
          ? `${roomNo}${tenantName ? ` - ${tenantName}` : ''}`
          : `账单 ${record.billId.slice(0, 8)}`;
      },
    },
    {
      title: '账单出账日',
      key: 'billingDate',
      render: (_, record) => formatDate(record.bill?.billingDate),
    },
    {
      title: '实收金额',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '抹零',
      dataIndex: 'waiverAmount',
      key: 'waiverAmount',
      align: 'right',
      render: (value: number) => (value > 0 ? formatAmount(value) : '-'),
    },
    {
      title: '收款方式',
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
      key: 'recordedBy',
      render: (_, record) => record.recordedBy?.username ?? '-',
    },
  ];

  return (
    <Card title="收款记录">
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          allowClear
          placeholder="按收款方式筛选"
          style={{ width: 160 }}
          options={enumOptions(PAYMENT_METHOD)}
          value={method}
          onChange={(value) => setMethod(value)}
        />
        <DatePicker.RangePicker
          value={range}
          onChange={(value) => setRange(value)}
          placeholder={['收款开始日', '收款结束日']}
        />
      </Space>

      <Table<Payment>
        rowKey="id"
        loading={isLoading}
        dataSource={payments}
        columns={columns}
        pagination={{ pageSize: 20 }}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={3}>
              <Typography.Text strong>
                合计（{payments.length} 笔）
              </Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">
              <Typography.Text strong>
                {formatAmount(totalAmount)}
              </Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right">
              <Typography.Text strong>
                {totalWaiver > 0 ? formatAmount(totalWaiver) : '-'}
              </Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={5} colSpan={3} />
          </Table.Summary.Row>
        )}
      />
    </Card>
  );
}

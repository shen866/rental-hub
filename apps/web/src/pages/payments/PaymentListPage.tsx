import { useId, useMemo, useState } from 'react';
import { DatePicker, Select, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  usePaymentsControllerList,
  type Payment,
  type PaymentsControllerListMethod,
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

export default function PaymentListPage() {
  const [method, setMethod] = useState<PaymentsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [page, setPage] = useState(1);
  const rangeId = useId();
  const pageSize = 20;

  const { data, isLoading } = usePaymentsControllerList({
    method,
    page,
    pageSize,
  });
  const payments = useMemo(() => {
    const list = data?.data?.items ?? [];
    if (!range?.[0] || !range?.[1]) return list;
    const [start, end] = range;
    return list.filter((payment) => {
      const paidAt = payment.paidAt;
      return !start.isAfter(paidAt, 'day') && !end.isBefore(paidAt, 'day');
    });
  }, [data, range]);
  const total = data?.data?.total ?? 0;

  const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalDiscount = payments.reduce((sum, p) => sum + p.discountAmount, 0);

  const columns: ColumnsType<Payment> = [
    {
      title: '收款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 160,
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
      width: 115,
      render: (_, record) => formatDate(record.bill?.billingDate),
    },
    {
      title: '实收金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 110,
      align: 'right',
      render: (value: number) => <MoneyText value={value} tone="green" />,
    },
    {
      title: '减免',
      dataIndex: 'discountAmount',
      key: 'discountAmount',
      width: 110,
      align: 'right',
      render: (value: number) =>
        value > 0 ? <MoneyText value={value} /> : '-',
    },
    {
      title: '收款方式',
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
      key: 'recordedBy',
      render: (_, record) => record.recordedBy?.username ?? '-',
    },
  ];

  return (
    <>
      <PageHeader
        title="收款记录"
        sub="全部收款流水，可按收款方式与时间段筛选，支持按账期核对金额。"
        actions={
          <>
            <Select
              allowClear
              placeholder="请选择收款方式"
              style={{ width: 160 }}
              options={enumOptions(PAYMENT_METHOD)}
              value={method}
              onChange={(value) => {
                setMethod(value);
                setPage(1);
              }}
            />
            <DatePicker.RangePicker
              id={rangeId}
              value={range}
              onChange={(value) => setRange(value)}
              placeholder={['收款开始日', '收款结束日']}
            />
          </>
        }
      />
      <PageCard>
        <Table<Payment>
          rowKey="id"
          loading={isLoading}
          dataSource={payments}
          columns={columns}
          locale={{
            emptyText:
              method || range ? (
                <EmptyState text="没有符合条件的收款记录" />
              ) : (
                <EmptyState
                  icon="💰"
                  text="还没有收款记录，收到租金后会显示在这里"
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
                  合计（{payments.length} 笔）
                </Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                <MoneyText value={totalAmount} tone="green" />
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right">
                {totalDiscount > 0 ? <MoneyText value={totalDiscount} /> : '-'}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={5} colSpan={3} />
            </Table.Summary.Row>
          )}
        />
      </PageCard>
    </>
  );
}

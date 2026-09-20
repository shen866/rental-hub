import { useId, useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  usePaymentsControllerList,
  usePaymentsControllerReverse,
  type Payment,
  type PaymentsControllerListMethod,
} from '@rental-hub/api-client';
import { PAYMENT_METHOD, enumLabel, enumOptions } from '../../constants/enums';
import { flowAmountTone, isReversibleFlow, joinSubject } from '../../lib/flow';
import { formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  EmptyState,
  EnumStatusTag,
  FlowReversalTag,
  MoneyText,
  PageCard,
  PageHeader,
  ReverseFlowModal,
} from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';

export default function PaymentListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [method, setMethod] = useState<PaymentsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const { page, pageSize, pagination } = usePagination({
    resetDeps: [method, range],
  });
  const rangeId = useId();

  const [paidFrom, paidTo] = range ?? [null, null];
  const { data, isLoading, refetch, isFetching } = usePaymentsControllerList({
    method,
    paidFrom: paidFrom ? paidFrom.format('YYYY-MM-DD') : undefined,
    paidTo: paidTo ? paidTo.format('YYYY-MM-DD') : undefined,
    page,
    pageSize,
  });
  const reverseMutation = usePaymentsControllerReverse({
    mutation: {
      onSuccess: () => {
        message.success('收款流水已冲正');
        setReverseTarget(null);
        void refetch();
      },
      onError: showError,
    },
  });
  const payments = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalDiscount = payments.reduce((sum, p) => sum + p.discountAmount, 0);
  const reverseSubject = reverseTarget
    ? joinSubject(
        `账单 ${reverseTarget.billId.slice(0, 8)}`,
        reverseTarget.bill?.lease?.room?.roomNo,
        reverseTarget.bill?.lease?.tenant?.name,
      )
    : '';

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
      width: 150,
      align: 'right',
      render: (value: number, record) => (
        <Space size={4}>
          <MoneyText value={value} tone={flowAmountTone(value, 'green')} />
          <FlowReversalTag
            reversalOfId={record.reversalOfId}
            reversedAt={record.reversedAt}
          />
        </Space>
      ),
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
    {
      title: '操作',
      key: 'action',
      width: 80,
      fixed: 'right',
      render: (_, record) =>
        isReversibleFlow(record) ? (
          <Button
            type="link"
            size="small"
            danger
            onClick={() => setReverseTarget(record)}
          >
            冲正
          </Button>
        ) : (
          '-'
        ),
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
              onChange={(value) => setMethod(value)}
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
          loading={isLoading || isFetching}
          dataSource={payments}
          columns={columns}
          sticky={tableSticky}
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
          pagination={{ ...pagination, total }}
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
              <Table.Summary.Cell index={5} colSpan={4} />
            </Table.Summary.Row>
          )}
        />
      </PageCard>

      <ReverseFlowModal
        open={reverseTarget !== null}
        title="收款流水冲正"
        subject={reverseSubject}
        amountLabel="实收金额"
        amount={reverseTarget?.amount ?? 0}
        amountTone="green"
        methodLabel={enumLabel(PAYMENT_METHOD, reverseTarget?.method)}
        paidAt={reverseTarget?.paidAt ?? ''}
        confirmLoading={reverseMutation.isPending}
        onCancel={() => setReverseTarget(null)}
        onSubmit={(reason) => {
          if (!reverseTarget) return;
          reverseMutation.mutate({
            id: reverseTarget.id,
            data: { note: reason },
          });
        }}
      />
    </>
  );
}

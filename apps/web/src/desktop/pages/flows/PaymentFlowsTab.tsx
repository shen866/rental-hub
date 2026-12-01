import { usePermission } from '../../auth/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Flex,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import type { Dayjs } from 'dayjs';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  receiptLabels,
  invalidateBillQueries,
  usePaymentsControllerList,
  usePaymentsControllerReverse,
  type Payment,
  type PaymentsControllerListMethod,
} from '@rental-hub/api-client';
import { PAYMENT_METHOD, enumLabel, enumOptions } from '../../constants/enums';
import { flowAmountTone, isReversibleFlow, joinSubject } from './flow';
import { formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  EmptyState,
  EnumStatusTag,
  MoneyText,
  ResizableTable,
} from '../../components';
import FlowReversalTag from './FlowReversalTag';
import ReverseFlowModal from './ReverseFlowModal';
import type { ResizableColumnType } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';

/** 冲正深链跳转时携带的流水对象（账单详情抽屉 → 收支流水页） */
interface ReverseNavigationState {
  reversePayment?: Payment;
}

/** 收款流水 Tab：方式与时间段筛选 + 流水表 + 冲正（全系统唯一冲正入口）。 */
export default function PaymentFlowsTab({
  apartmentId,
}: {
  apartmentId?: string;
}) {
  const canReverse = usePermission()('payment:refund');
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [method, setMethod] = useState<PaymentsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const { page, pageSize, pagination } = usePagination({
    resetDeps: [apartmentId, method, range],
  });
  const rangeId = useId();

  // 冲正深链（/payments?reverse=流水ID）：账单详情「去冲正」跳转而来，
  // 流水对象经 location.state 携带；仅首次挂载消费一次并清理 URL 参数
  useEffect(() => {
    const reverseId = searchParams.get('reverse');
    if (!reverseId || !canReverse) return;
    const statePayment = (location.state as ReverseNavigationState | null)
      ?.reversePayment;
    if (statePayment && statePayment.id === reverseId) {
      setReverseTarget(statePayment);
    } else {
      // 直接粘贴链接（无 state）时无法还原流水详情，引导用户在列表中操作
      message.info('请在列表中找到该笔流水后点「撤销」');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('reverse');
    setSearchParams(next, { replace: true });
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  const [paidFrom, paidTo] = range ?? [null, null];
  const { data, isLoading, isFetching } = usePaymentsControllerList({
    apartmentId,
    method,
    paidFrom: paidFrom ? paidFrom.format('YYYY-MM-DD') : undefined,
    paidTo: paidTo ? paidTo.format('YYYY-MM-DD') : undefined,
    page,
    pageSize,
  });
  const queryClient = useQueryClient();
  const reverseMutation = usePaymentsControllerReverse({
    mutation: {
      onSuccess: () => {
        message.success('收款流水已撤销');
        setReverseTarget(null);
        void invalidateBillQueries(queryClient, 'payment');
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
        receiptLabels(reverseTarget).name,
        reverseTarget.lease?.room?.apartment?.name,
        reverseTarget.lease?.room?.roomNo,
        reverseTarget.lease?.tenant?.name,
      )
    : '';

  const columns: ResizableColumnType<Payment>[] = [
    {
      title: '收款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 160,
      minWidth: 130,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '收款对象',
      key: 'room',
      width: 200,
      minWidth: 140,
      render: (_, record) =>
        joinSubject(
          record.lease?.room?.apartment?.name,
          record.lease?.room?.roomNo,
          record.lease?.tenant?.name,
        ),
    },
    ...(
      [
        ['name', '收款名称', 200],
        ['classification', '账单分类', 130],
        ['source', '账单来源', 130],
      ] as const
    ).map(([key, title, width]) => ({
      title,
      key,
      width,
      minWidth: 100,
      render: (_: unknown, record: Payment) => receiptLabels(record)[key],
    })),
    {
      title: '账单出账日',
      key: 'billingDate',
      width: 115,
      minWidth: 100,
      render: (_, record) => formatDate(record.bill?.billingDate),
    },
    {
      title: '实收金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 150,
      minWidth: 120,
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
      minWidth: 100,
      align: 'right',
      render: (value: number) =>
        value > 0 ? <MoneyText value={value} /> : '-',
    },
    {
      title: '收款方式',
      dataIndex: 'method',
      key: 'method',
      width: 100,
      minWidth: 90,
      render: (value: string) => (
        <EnumStatusTag map={PAYMENT_METHOD} value={value} />
      ),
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
    {
      title: '操作人',
      key: 'recordedBy',
      width: 110,
      minWidth: 90,
      render: (_, record) => record.recordedBy?.username ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      minWidth: 90,
      fixed: 'right',
      render: (_, record) =>
        canReverse && isReversibleFlow(record) ? (
          <Button
            type="link"
            size="small"
            danger
            onClick={() => setReverseTarget(record)}
          >
            撤销
          </Button>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <>
      <Flex gap={10} wrap align="center" style={{ marginBottom: 12 }}>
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
      </Flex>
      <ResizableTable<Payment>
        rowKey="id"
        loading={isLoading || isFetching}
        dataSource={payments}
        columns={columns}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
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

      <ReverseFlowModal
        open={reverseTarget !== null}
        title="撤销收款流水"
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

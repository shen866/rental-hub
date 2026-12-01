import { expenseName } from '@rental-hub/api-client';
import { useState } from 'react';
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
import {
  useDisbursementsControllerList,
  useDisbursementsControllerReverse,
  type Disbursement,
  type DisbursementsControllerListMethod,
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

import { usePermission } from '../../auth/AuthContext';

/** 付款流水 Tab：方式与时间段筛选 + 流水表 + 冲正。 */
export default function DisbursementFlowsTab({
  apartmentId,
}: {
  apartmentId?: string;
}) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [method, setMethod] = useState<DisbursementsControllerListMethod>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Disbursement | null>(null);
  const { page, pageSize, pagination } = usePagination({
    resetDeps: [apartmentId, method, range],
  });

  const canReverse = usePermission()('disbursement:correct');
  const [paidFrom, paidTo] = range ?? [null, null];
  const { data, isLoading, refetch, isFetching } =
    useDisbursementsControllerList({
      apartmentId,
      method,
      paidFrom: paidFrom ? paidFrom.format('YYYY-MM-DD') : undefined,
      paidTo: paidTo ? paidTo.format('YYYY-MM-DD') : undefined,
      page,
      pageSize,
    });
  const reverseMutation = useDisbursementsControllerReverse({
    mutation: {
      onSuccess: () => {
        message.success('付款流水已撤销');
        setReverseTarget(null);
        void refetch();
      },
      onError: showError,
    },
  });
  const disbursements = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const totalAmount = disbursements.reduce((sum, d) => sum + d.amount, 0);
  const reverseSubject = reverseTarget
    ? joinSubject(
        `应付 ${reverseTarget.expenseId.slice(0, 8)}`,
        reverseTarget.expense?.masterLease?.apartment?.name,
        reverseTarget.expense?.masterLease?.landlord?.name,
      )
    : '';

  const columns: ResizableColumnType<Disbursement>[] = [
    {
      title: '付款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 160,
      minWidth: 130,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '公寓 / 房东',
      key: 'apartment',
      width: 180,
      minWidth: 140,
      render: (_, record) => {
        const apartmentName = record.expense?.masterLease?.apartment?.name;
        const landlordName = record.expense?.masterLease?.landlord?.name;
        return apartmentName
          ? `${apartmentName}${landlordName ? ` - ${landlordName}` : ''}`
          : `应付 ${record.expenseId.slice(0, 8)}`;
      },
    },
    {
      title: '费用名称',
      key: 'expenseName',
      width: 140,
      minWidth: 100,
      render: (_, record) =>
        record.expense ? expenseName(record.expense) : '-',
    },
    {
      title: '应付截止日',
      key: 'dueDate',
      width: 115,
      minWidth: 100,
      render: (_, record) => formatDate(record.expense?.dueDate),
    },
    {
      title: '实付金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 150,
      minWidth: 120,
      align: 'right',
      render: (value: number, record) => (
        <Space size={4}>
          <MoneyText value={value} tone={flowAmountTone(value, 'red')} />
          <FlowReversalTag
            reversalOfId={record.reversalOfId}
            reversedAt={record.reversedAt}
          />
        </Space>
      ),
    },
    {
      title: '付款方式',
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
      key: 'paidBy',
      width: 110,
      minWidth: 90,
      render: (_, record) => record.paidBy?.username ?? '-',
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
      </Flex>
      <ResizableTable<Disbursement>
        rowKey="id"
        loading={isLoading || isFetching}
        dataSource={disbursements}
        columns={columns}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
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
        pagination={{ ...pagination, total }}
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
            <Table.Summary.Cell index={4} colSpan={4} />
          </Table.Summary.Row>
        )}
      />

      <ReverseFlowModal
        open={reverseTarget !== null}
        title="撤销付款流水"
        subject={reverseSubject}
        amountLabel="实付金额"
        amount={reverseTarget?.amount ?? 0}
        amountTone="red"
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

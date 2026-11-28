import { usePermission } from '../../auth/AuthContext';
import {
  Button,
  Space,
  Tooltip,
  Typography,
  type TablePaginationConfig,
} from 'antd';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { BillStatus, billTitle, type Bill } from '@rental-hub/api-client';
import {
  EmptyState,
  EnumStatusTag,
  MoneyText,
  ResizableTable,
  StatusTag,
  type ResizableColumnType,
} from '../../components';
import RefundButton from '../../components/RefundButton';
import { BILL_STATUS } from '../../constants/enums';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  billBillingPeriodName,
  billRemaining,
  isOverdueBill,
  isRefundDueBill,
  overdueDays,
  pendingReadingReason,
} from '../../lib/bill';
import { formatAmount } from '../../lib/format';

/** 逐笔展示应收并提供该账单允许的操作。 */
export function BillItemsTable({
  bills,
  loading,
  pagination,
  hasActiveFilter,
  onCollect,
  onDetail,
  onGenerate,
}: {
  bills: Bill[];
  loading: boolean;
  pagination: TablePaginationConfig;
  hasActiveFilter: boolean;
  onCollect: (bill: Bill) => void;
  onDetail: (bill: Bill) => void;
  onGenerate: () => void;
}) {
  const has = usePermission();
  const tableSticky = useStickyTable();
  const billColumns: ResizableColumnType<Bill>[] = [
    {
      title: '账单',
      key: 'name',
      width: 300,
      minWidth: 120,
      render: (_, record) => (
        <Typography.Text strong>{billTitle(record)}</Typography.Text>
      ),
    },
    {
      title: '账单金额',
      key: 'totalAmount',
      width: 130,
      minWidth: 110,
      align: 'right',
      render: (_, record) =>
        record.confirmation === 'CONFIRMED' ? (
          <MoneyText value={record.totalAmount} />
        ) : (
          <Typography.Text type="secondary">待确认</Typography.Text>
        ),
    },
    {
      title: '待收金额',
      key: 'remaining',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        const settled = record.status === BillStatus.PAID;
        if (record.status === BillStatus.UNVERIFIED) {
          return <StatusTag tone="amber">待核实</StatusTag>;
        }
        if (isRefundDueBill(record)) {
          return (
            <StatusTag tone="amber">
              待退付 {formatAmount(Math.abs(billRemaining(record)))}
            </StatusTag>
          );
        }
        return (
          <MoneyText
            value={billRemaining(record)}
            strong={false}
            tone={overdue ? 'red' : settled ? 'green' : 'plain'}
          />
        );
      },
    },
    {
      title: '房间 · 租客',
      key: 'room',
      width: 200,
      minWidth: 150,
      render: (_, record) => (
        <Typography.Text type="secondary" ellipsis>
          {[
            record.lease?.room?.apartment?.name,
            record.lease?.room?.roomNo,
            record.lease?.tenant?.name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography.Text>
      ),
    },
    {
      title: '账期',
      key: 'billingPeriod',
      width: 130,
      minWidth: 110,
      render: (_, record) => billBillingPeriodName(record),
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      minWidth: 100,
      align: 'center',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        const refundDue = isRefundDueBill(record);
        return (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 3,
            }}
          >
            <EnumStatusTag map={BILL_STATUS} value={record.status} />
            {refundDue && record.status !== BillStatus.REFUND_PENDING && (
              <StatusTag tone="amber">待退付</StatusTag>
            )}
            {overdue && (
              <StatusTag tone="red">已逾期 {overdueDays(record)} 天</StatusTag>
            )}
          </div>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 150,
      minWidth: 100,
      align: 'right',
      fixed: 'right',
      render: (_, record) => {
        const invalid = pendingReadingReason(record) === 'INVALID_READING';
        return (
          <div style={{ display: 'inline-flex', gap: 6 }}>
            {isRefundDueBill(record) ? (
              <RefundButton billId={record.id} />
            ) : record.status === BillStatus.PENDING ? (
              <Space>
                {has('payment:collect') && billRemaining(record) > 0 && (
                  <Button size="small" onClick={() => onCollect(record)}>
                    收款
                  </Button>
                )}
                {has(invalid ? 'bill:adjust' : 'meter:record') && (
                  <Tooltip
                    title={
                      invalid
                        ? '这张账单水电读数异常（本期小于上期），待更正读数后自动重算金额'
                        : '这张账单还没有水电读数，去抄表台补录后自动重算金额'
                    }
                  >
                    <Link
                      to={`/meter-readings?leaseId=${record.leaseId}&month=${dayjs(record.billingCycleStart).format('YYYY-MM')}`}
                    >
                      <Button type="primary" size="small">
                        {invalid ? '去更正' : '去补录'}
                      </Button>
                    </Link>
                  </Tooltip>
                )}
              </Space>
            ) : has('payment:collect') &&
              (record.status === BillStatus.UNPAID ||
                record.status === BillStatus.PARTIAL ||
                record.status === BillStatus.WRITTEN_OFF) ? (
              <Button
                type="primary"
                size="small"
                onClick={() => onCollect(record)}
              >
                收款
              </Button>
            ) : null}
            <Button size="small" onClick={() => onDetail(record)}>
              明细
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <ResizableTable<Bill>
      size="small"
      rowKey="id"
      columns={billColumns}
      dataSource={bills}
      loading={loading}
      sticky={tableSticky}
      scroll={{ x: 'max-content' }}
      locale={{
        emptyText: hasActiveFilter ? (
          <EmptyState text="没有符合条件的账单" />
        ) : (
          <EmptyState
            text="还没有账单"
            action={
              <Button type="primary" onClick={onGenerate}>
                生成账单
              </Button>
            }
          />
        ),
      }}
      pagination={pagination}
    />
  );
}

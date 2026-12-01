import { Button, Tooltip, type TablePaginationConfig } from 'antd';
import { Link } from 'react-router-dom';
import type { LeaseBillGroupDto } from '@rental-hub/api-client';
import {
  EmptyState,
  MoneyText,
  ResizableTable,
  StatusTag,
  type ResizableColumnType,
} from '../../components';
import RoomTenantCell from '../apartments/RoomTenantCell';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { billName, isBackfillablePendingBill, isRefundDueBill } from './bill';
import { formatDate } from '../../lib/format';

/** 按房间展示未结账单和合并收款入口。 */
export function RoomBillsTable({
  roomGroups,
  loading,
  pagination,
  onCollect,
  onCopy,
}: {
  roomGroups: LeaseBillGroupDto[];
  loading: boolean;
  pagination: TablePaginationConfig;
  onCollect: (group: LeaseBillGroupDto) => void;
  onCopy: (group: LeaseBillGroupDto) => Promise<void>;
}) {
  const tableSticky = useStickyTable();
  const roomColumns: ResizableColumnType<LeaseBillGroupDto>[] = [
    {
      title: '房间 · 租客',
      key: 'room',
      width: 160,
      minWidth: 120,
      render: (_, group) => (
        <RoomTenantCell
          title={group.roomNo}
          tenant={group.tenantName}
          sub={group.apartmentName}
        />
      ),
    },
    {
      title: '未结账单',
      key: 'bills',
      width: 220,
      minWidth: 160,
      render: (_, group) => {
        const allPending = group.pendingCount === group.unsettled.length;
        const refundDueCount = group.unsettled.filter(isRefundDueBill).length;
        return (
          <div>
            <div>
              {group.unsettled.length} 笔未结
              {group.pendingCount > 0 && (
                <StatusTag tone="gray">
                  含 {group.pendingCount} 张待抄表
                </StatusTag>
              )}
              {refundDueCount > 0 && (
                <StatusTag tone="amber">含 {refundDueCount} 笔待退付</StatusTag>
              )}
            </div>
            <div className="ux-note" style={{ marginTop: 2, fontSize: 12 }}>
              {group.unsettled.map((b) => billName(b)).join('、')}
            </div>
            {allPending && (
              <div style={{ marginTop: 2 }}>
                <StatusTag tone="gray">待抄表</StatusTag>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '最早截止日',
      key: 'due',
      width: 115,
      minWidth: 100,
      align: 'right',
      render: (_, group) => formatDate(group.earliestDueDate),
    },
    {
      title: '合计待收',
      key: 'remaining',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, group) => (
        <MoneyText
          value={group.totalRemaining}
          tone={group.hasOverdue ? 'red' : 'plain'}
        />
      ),
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      minWidth: 80,
      align: 'center',
      render: (_, group) =>
        group.hasOverdue ? (
          <StatusTag tone="red">逾期 {group.maxOverdueDays} 天</StatusTag>
        ) : null,
    },
    {
      title: '操作',
      key: 'actions',
      width: 250,
      minWidth: 220,
      align: 'right',
      fixed: 'right',
      render: (_, group) => (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {group.unsettled.some(isBackfillablePendingBill) && (
            <Tooltip title="该房间有待抄表账单，去抄表台补录读数后自动计算金额并转待收">
              <Link to={`/meter-readings?leaseId=${group.leaseId}`}>
                <Button size="small">去补录</Button>
              </Link>
            </Tooltip>
          )}
          <Tooltip
            title={
              group.pendingCount > 0
                ? '请先完成本期抄表，再复制完整账单'
                : '复制账单明细，可直接粘贴到微信发送'
            }
          >
            <span>
              <Button
                size="small"
                disabled={
                  group.pendingCount > 0 || group.collectibleRemaining <= 0
                }
                onClick={() => void onCopy(group)}
              >
                复制账单
              </Button>
            </span>
          </Tooltip>
          <Button
            type="primary"
            size="small"
            disabled={group.collectibleRemaining <= 0}
            title={
              group.collectibleRemaining <= 0
                ? '该房间暂无可收金额'
                : '一键收款该房间全部未结账单'
            }
            onClick={() => onCollect(group)}
          >
            一键收款
          </Button>
        </div>
      ),
    },
  ];

  return (
    <ResizableTable<LeaseBillGroupDto>
      rowKey="leaseId"
      columns={roomColumns}
      dataSource={roomGroups}
      loading={loading}
      sticky={tableSticky}
      scroll={{ x: 'max-content' }}
      locale={{
        emptyText: (
          <EmptyState text="没有待收的房间（按房间视图仅展示未结清账单）" />
        ),
      }}
      pagination={pagination}
    />
  );
}

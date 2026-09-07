import { useEffect, useMemo, useState } from 'react';
import { App, Button, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined } from '@ant-design/icons';
import { Link, useSearchParams } from 'react-router-dom';
import {
  useBillsControllerList,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerList,
  BillStatus,
  type Lease,
  type Tenant,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatDate } from '../../lib/format';
import { isHandoverPending } from '../../lib/handover';
import {
  computePendingByLease,
  summarizeUnsettledBills,
} from '../../lib/bill-grouping';
import {
  isExpired,
  isExpiring,
  isOpenEnded,
  isTerminated,
  LEASE_SEGMENT_LABELS,
  type LeaseSegment,
} from '../../lib/lease';
import { LEASE_STATUS } from '../../constants/enums';
import {
  EmptyState,
  EnumStatusTag,
  LeaseCollectSummary,
  MoneyText,
  PageCard,
  PageHeader,
  PaymentModal,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
} from '../../components';
import { useLeaseFilters } from '../../hooks/useLeaseFilters';
import { TenantFormModal } from '../../components/TenantFormModal';
import { CreateLeaseModal } from './CreateLeaseModal';
import { LeaseHandoverDrawer } from '../imports/LeaseHandoverDrawer';

/** 租约列表及收款、租客补录操作。 */
export default function LeaseListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [searchParams, setSearchParams] = useSearchParams();

  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [paymentLeaseId, setPaymentLeaseId] = useState<string | null>(null);
  const [handoverLeaseId, setHandoverLeaseId] = useState<string | null>(null);
  const pageSize = 20;

  const {
    data: leasesData,
    isLoading,
    refetch,
  } = useLeasesControllerList({ pageSize: 1000 });
  const leases = useMemo(() => leasesData?.data?.items ?? [], [leasesData]);

  const { data: billsData, refetch: refetchBills } = useBillsControllerList({
    pageSize: 1000,
  });
  const allBills = useMemo(() => billsData?.data?.items ?? [], [billsData]);
  const pendingMap = useMemo(() => computePendingByLease(allBills), [allBills]);

  const {
    segment,
    keyword,
    page,
    counts,
    filtered,
    setSegment,
    setKeyword,
    setPage,
  } = useLeaseFilters(leases);

  const paymentLease = leases.find((l) => l.id === paymentLeaseId);
  // 接管抽屉的租约从列表派生：确认后列表刷新，抽屉内各分区随之收起
  const handoverLease = leases.find((l) => l.id === handoverLeaseId) ?? null;
  const paymentGroup = useMemo(() => {
    if (!paymentLeaseId || !paymentLease) return null;
    return summarizeUnsettledBills(
      paymentLeaseId,
      allBills.filter((b) => b.leaseId === paymentLeaseId),
      {
        roomNo: paymentLease.room?.roomNo ?? '',
        apartmentName: paymentLease.room?.apartment?.name ?? '',
        tenantName: paymentLease.tenant?.name ?? '',
      },
    );
  }, [paymentLeaseId, paymentLease, allBills]);

  const collectibleLeaseIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of allBills) {
      if (b.leaseId && b.status === BillStatus.UNPAID) {
        const remaining = b.totalAmount - b.paidAmount;
        if (remaining > 0) set.add(b.leaseId);
      }
    }
    return set;
  }, [allBills]);

  const paymentMutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功，已按账期自动分摊销账');
        setPaymentLeaseId(null);
        void refetch();
        void refetchBills();
      },
      onError: showError,
    },
  });

  // 消费顶栏「新建租约」跳转携带的 ?new=1：自动打开弹窗后清除参数，避免刷新重复弹出
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  const columns: ColumnsType<Lease> = [
    {
      title: '房间 · 租客',
      key: 'room',
      width: 200,
      render: (_, record) => (
        <RoomTenantCell
          title={record.room?.roomNo ?? record.roomId}
          tenant={record.tenant?.name ?? ''}
          sub={
            <>
              {record.room?.apartment?.name ?? ''}
              {isExpiring(record) && ` · ${formatDate(record.endDate)} 到期`}
            </>
          }
        />
      ),
    },
    {
      title: '租期',
      key: 'period',
      width: 210,
      render: (_, record) => (
        <span className="num-mono" style={{ fontSize: 12.5 }}>
          {formatDate(record.startDate)} ~{' '}
          {record.endDate === null || record.endDate === undefined
            ? '不定期'
            : formatDate(record.endDate)}
        </span>
      ),
    },
    {
      title: '每期租金',
      key: 'rent',
      width: 110,
      align: 'right',
      render: (_, record) => <MoneyText value={record.rentAmount} />,
    },
    {
      title: '押金',
      key: 'deposit',
      width: 110,
      align: 'right',
      render: (_, record) => <MoneyText value={record.depositAmount} />,
    },
    {
      title: '待收',
      key: 'pending',
      width: 130,
      align: 'right',
      render: (_, record) => {
        const pending = pendingMap.get(record.id);
        if (!pending || pending.pending <= 0) {
          return <span className="ux-note">—</span>;
        }
        return (
          <div>
            <MoneyText
              value={pending.pending}
              tone={pending.hasOverdue ? 'red' : 'plain'}
            />
            {pending.hasOverdue && (
              <div style={{ fontSize: 12, color: 'var(--danger)' }}>
                含逾期 {pending.overdueDays} 天
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      align: 'center',
      render: (_, record) => (
        <div
          style={{
            display: 'inline-flex',
            flexDirection: 'column',
            gap: 3,
            alignItems: 'center',
          }}
        >
          {isExpiring(record) ? (
            <StatusTag tone="amber">即将到期</StatusTag>
          ) : isExpired(record) ? (
            <StatusTag tone="amber">已到期</StatusTag>
          ) : isTerminated(record) ? (
            <StatusTag tone="red">已终止</StatusTag>
          ) : isOpenEnded(record) ? (
            <StatusTag tone="blue">自动续租中</StatusTag>
          ) : (
            <EnumStatusTag map={LEASE_STATUS} value={record.status} />
          )}
          {pendingMap.get(record.id)?.hasOverdue && (
            <StatusTag tone="red">逾期</StatusTag>
          )}
          {isHandoverPending(record) && (
            <StatusTag tone="amber">待接管</StatusTag>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 250,
      align: 'right',
      fixed: 'right',
      render: (_, record) => (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {(record.status === 'ACTIVE' ||
            record.status === 'EXPIRED' ||
            record.status === 'TERMINATED') && (
            <Button
              type="primary"
              size="small"
              disabled={!collectibleLeaseIds.has(record.id)}
              title="一键收款该租约全部未结费用"
              onClick={() => setPaymentLeaseId(record.id)}
            >
              一键收款
            </Button>
          )}
          {record.tenant?.isPlaceholder && (
            <Button
              size="small"
              onClick={() => setEditingTenant(record.tenant)}
            >
              补录租客信息
            </Button>
          )}
          {isHandoverPending(record) && (
            <Button size="small" onClick={() => setHandoverLeaseId(record.id)}>
              接管检查
            </Button>
          )}
          <Link to={`/leases/${record.id}`}>
            <Button size="small">详情</Button>
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="租约管理"
        sub="押金默认自动带出「两个月房租」，可直接改。续租 / 换房时押金自动结转。"
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setCreateOpen(true)}
          >
            新建租约
          </Button>
        }
      />

      <PageCard>
        <div className="ux-filterbar">
          <SegmentedFilter
            items={(Object.keys(LEASE_SEGMENT_LABELS) as LeaseSegment[]).map(
              (s) => ({
                key: s,
                label: LEASE_SEGMENT_LABELS[s],
                count: counts[s],
              }),
            )}
            value={segment}
            onChange={(key) => setSegment(key as LeaseSegment)}
          />
          <SearchInput
            placeholder="请输入房间号或租客姓名"
            value={keyword}
            onChange={(value) => setKeyword(value)}
          />
        </div>

        <Table<Lease>
          rowKey="id"
          columns={columns}
          dataSource={filtered}
          loading={isLoading}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText:
              leases.length === 0 && !keyword.trim() ? (
                <EmptyState
                  text="还没有租约，创建第一个租约开始收租"
                  action={
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => setCreateOpen(true)}
                    >
                      新建租约
                    </Button>
                  }
                />
              ) : (
                <EmptyState text="没有符合条件的租约" />
              ),
          }}
          pagination={{
            current: page,
            pageSize,
            total: filtered.length,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p) => setPage(p),
          }}
        />
      </PageCard>

      {editingTenant && (
        <TenantFormModal
          tenant={editingTenant}
          onClose={() => setEditingTenant(null)}
          onSaved={() => {
            void refetch();
          }}
        />
      )}
      <CreateLeaseModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void refetch()}
      />

      <LeaseHandoverDrawer
        lease={handoverLease}
        onClose={() => setHandoverLeaseId(null)}
      />

      <PaymentModal
        open={paymentLeaseId !== null}
        direction="collect"
        title="一次收齐"
        okText="✓ 确认收款"
        initialAmount={paymentGroup?.collectibleRemaining}
        initialMethod="WECHAT"
        confirmLoading={paymentMutation.isPending}
        hint="一笔收款将按账期从旧到新自动分摊到该租约全部未结账单；支持部分收款，余款保留待收。"
        summary={paymentGroup && <LeaseCollectSummary group={paymentGroup} />}
        onCancel={() => setPaymentLeaseId(null)}
        onSubmit={(values) => {
          if (!paymentLeaseId) return;
          paymentMutation.mutate({
            id: paymentLeaseId,
            data: {
              amount: values.amount,
              discountAmount: values.discountAmount || 0,
              method: values.method as RecordPaymentDtoMethod,
              note: values.note,
              paidAt: values.paidAt?.format('YYYY-MM-DD'),
            },
          });
        }}
      />
    </div>
  );
}

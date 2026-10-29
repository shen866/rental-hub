import { useMemo, useState } from 'react';
import { Button, Select, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useBillsControllerPendingByLease,
  useLeasesControllerList,
  type Lease,
  type Tenant,
} from '@rental-hub/api-client';
import { formatDate } from '../../lib/format';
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
  MoneyText,
  PageCard,
  PageHeader,
  ResizableTable,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import { useLeaseFilters } from '../../hooks/useLeaseFilters';
import {
  DEFAULT_PAGE_SIZE,
  DICTIONARY_PAGE_SIZE,
} from '../../constants/pagination';
import { buildPagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { TenantFormModal } from '../../components/TenantFormModal';

/** 租约列表与租客信息补录；收款不在本页执行——「去收款」深链到账单·收款页自动弹出一次收齐。 */
export default function LeaseListPage() {
  const tableSticky = useStickyTable();
  const navigate = useNavigate();

  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);

  const {
    data: leasesData,
    isLoading,
    refetch,
  } = useLeasesControllerList({
    pageSize: 1000,
  });
  const leases = useMemo(() => leasesData?.data?.items ?? [], [leasesData]);

  // 「待收」列：服务端按租约聚合（待收/可收/逾期），替代全量拉账单
  const { data: pendingData, isError: pendingError } =
    useBillsControllerPendingByLease();
  const pendingMap = useMemo(() => {
    const map = new Map(
      (pendingData?.data ?? []).map((row) => [row.leaseId, row]),
    );
    return map;
  }, [pendingData]);

  const {
    segment,
    keyword,
    apartmentId,
    page,
    counts,
    filtered,
    setSegment,
    setKeyword,
    setApartmentId,
    setPage,
  } = useLeaseFilters(leases);

  // 公寓名选项（走字典接口，避免为下拉拉取整页公寓实体与房间）
  const { data: apartmentsData } = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentOptions = useMemo(
    () =>
      (apartmentsData?.data?.items ?? []).map((apartment) => ({
        value: apartment.id,
        label: apartment.name,
      })),
    [apartmentsData],
  );

  // 表格分页：本页为客户端筛选（分段/关键词先过滤再分页），沿用筛选器持有的页码状态
  const pagination = buildPagination(page, DEFAULT_PAGE_SIZE, (nextPage) =>
    setPage(nextPage),
  );

  const collectibleLeaseIds = useMemo(() => {
    const set = new Set<string>();
    for (const row of pendingData?.data ?? []) {
      if (row.collectible > 0) set.add(row.leaseId);
    }
    return set;
  }, [pendingData]);

  const columns: ResizableColumnType<Lease>[] = [
    {
      title: '房间 · 租客',
      key: 'room',
      width: 200,
      minWidth: 160,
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
      minWidth: 180,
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
      minWidth: 100,
      align: 'right',
      render: (_, record) => <MoneyText value={record.rentAmount} />,
    },
    {
      title: '押金',
      key: 'deposit',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, record) => <MoneyText value={record.depositAmount} />,
    },
    {
      title: '待收',
      key: 'pending',
      width: 130,
      minWidth: 110,
      align: 'right',
      render: (_, record) => {
        if (pendingError) {
          return (
            <Typography.Text type="danger">待收数据加载失败</Typography.Text>
          );
        }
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
      minWidth: 90,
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
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 250,
      minWidth: 180,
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
              title="跳转账单·收款页，自动弹出该租约的一次收齐"
              onClick={() =>
                void navigate(`/bills?leaseId=${record.id}&collect=1`)
              }
            >
              去收款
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
        sub="押金默认自动带出「两个月房租」，可直接改。续租时押金自动结转。"
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => void navigate('/leases/new')}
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
          <Select
            allowClear
            placeholder="请选择公寓"
            style={{ width: 160 }}
            options={apartmentOptions}
            value={apartmentId}
            onChange={(v) => setApartmentId(v)}
          />
          <SearchInput
            placeholder="请输入房间号或租客姓名"
            value={keyword}
            onChange={(value) => setKeyword(value)}
          />
        </div>

        <ResizableTable<Lease>
          rowKey="id"
          columns={columns}
          dataSource={filtered}
          loading={isLoading}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText:
              leases.length === 0 && !keyword.trim() && !apartmentId ? (
                <EmptyState
                  text="还没有租约，创建第一个租约开始收租"
                  action={
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => void navigate('/leases/new')}
                    >
                      新建租约
                    </Button>
                  }
                />
              ) : (
                <EmptyState text="没有符合条件的租约" />
              ),
          }}
          pagination={{ ...pagination, total: filtered.length }}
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
    </div>
  );
}

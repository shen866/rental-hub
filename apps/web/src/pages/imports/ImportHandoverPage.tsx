import { useEffect, useMemo, useState } from 'react';
import { Button, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link, useSearchParams } from 'react-router-dom';
import {
  LeaseStatus,
  useImportsControllerHandovers,
} from '@rental-hub/api-client';
import type { ImportHandoverItemDto } from '@rental-hub/api-client';
import { LEASE_STATUS } from '../../constants/enums';
import { formatDate } from '../../lib/format';
import {
  handoverMissingItems,
  isHandoverReady,
  HANDOVER_MISSING_LABELS,
} from '../../lib/handover';
import {
  EmptyState,
  EnumStatusTag,
  PageCard,
  PageHeader,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
} from '../../components';
import { LeaseHandoverDrawer } from './LeaseHandoverDrawer';

type HandoverSegment = 'pending' | 'ready' | 'all';

const SEGMENT_LABELS: Record<HandoverSegment, string> = {
  pending: '待处理',
  ready: '已就绪',
  all: '全部',
};

/** 接管检查：导入的租约在此补齐收费规则、起算读数、押金与期初已收，确认后才启用出账。 */
export default function ImportHandoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [segment, setSegment] = useState<HandoverSegment>('pending');
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const { data, isLoading } = useImportsControllerHandovers();
  const items = useMemo(() => data?.data ?? [], [data]);

  // 消费租约列表「接管检查」入口的 ?leaseId= 参数：自动打开对应抽屉
  useEffect(() => {
    const leaseId = searchParams.get('leaseId');
    if (!leaseId) return;
    setSelectedId(leaseId);
    const next = new URLSearchParams(searchParams);
    next.delete('leaseId');
    setSearchParams(next, { replace: true });
    // 仅在首次挂载时消费 URL 参数
  }, []);

  const counts = useMemo(
    () => ({
      pending: items.filter(
        (item) =>
          item.lease.importHandover &&
          handoverMissingItems(
            item.lease.importHandover,
            item.unverifiedBillCount,
          ).length > 0,
      ).length,
      ready: items.filter(isHandoverReady).length,
      all: items.length,
    }),
    [items],
  );

  const filtered = useMemo(() => {
    let list = items;
    if (segment === 'pending') {
      list = list.filter(
        (item) =>
          item.lease.importHandover &&
          handoverMissingItems(
            item.lease.importHandover,
            item.unverifiedBillCount,
          ).length > 0,
      );
    } else if (segment === 'ready') {
      list = list.filter(isHandoverReady);
    }
    const kw = keyword.trim();
    if (kw) {
      list = list.filter(
        (item) =>
          (item.lease.room?.roomNo ?? '').includes(kw) ||
          (item.lease.tenant?.name ?? '').includes(kw) ||
          (item.lease.importHandover?.leaseRef ?? '').includes(kw),
      );
    }
    return list;
  }, [items, segment, keyword]);

  const selectedItem = useMemo(
    () => items.find((item) => item.lease.id === selectedId) ?? null,
    [items, selectedId],
  );

  const columns: ColumnsType<ImportHandoverItemDto> = [
    {
      title: '房间 · 租客',
      key: 'room',
      render: (_, item) => (
        <RoomTenantCell
          title={item.lease.room?.roomNo ?? item.lease.roomId.slice(0, 8)}
          tenant={
            item.lease.tenant?.name ||
            (item.lease.tenant?.isPlaceholder ? '待补录租客' : '')
          }
          sub={item.lease.room?.apartment?.name ?? ''}
        />
      ),
    },
    {
      title: '来源台账',
      key: 'source',
      render: (_, item) => {
        const handover = item.lease.importHandover;
        return (
          <div>
            <div>{handover?.sourceName ?? '-'}</div>
            <div className="ux-note" style={{ fontSize: 12 }}>
              {handover?.leaseRef ?? ''}
            </div>
          </div>
        );
      },
    },
    {
      title: '接管日',
      key: 'takeoverDate',
      width: 110,
      align: 'right',
      render: (_, item) => formatDate(item.lease.importHandover?.takeoverDate),
    },
    {
      title: '欠缺项',
      key: 'missing',
      render: (_, item) => {
        const handover = item.lease.importHandover;
        if (!handover) return null;
        const missing = handoverMissingItems(
          handover,
          item.unverifiedBillCount,
        );
        if (!missing.length) {
          return <StatusTag tone="green">已就绪</StatusTag>;
        }
        return (
          <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
            {missing.map((key) => (
              <Tag key={key} color="gold">
                {key === 'bills'
                  ? `账单待核实 ${item.unverifiedBillCount} 笔`
                  : HANDOVER_MISSING_LABELS[key]}
              </Tag>
            ))}
          </div>
        );
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      align: 'center',
      render: (_, item) => (
        <div
          style={{
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 3,
          }}
        >
          <EnumStatusTag map={LEASE_STATUS} value={item.lease.status} />
          {item.lease.status === LeaseStatus.TERMINATED && (
            <StatusTag tone="gray">已退租归档</StatusTag>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      align: 'right',
      fixed: 'right',
      render: (_, item) => {
        const handover = item.lease.importHandover;
        if (!handover) return null;
        const missing = handoverMissingItems(
          handover,
          item.unverifiedBillCount,
        );
        if (!missing.length) return <StatusTag tone="gray">无需办理</StatusTag>;
        if (
          item.lease.status === LeaseStatus.TERMINATED &&
          item.unverifiedBillCount === 0
        ) {
          return <StatusTag tone="gray">已归档</StatusTag>;
        }
        return (
          <Button
            type="primary"
            size="small"
            onClick={() => setSelectedId(item.lease.id)}
          >
            办理
          </Button>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="接管检查"
        sub="历史数据导入的租约默认待接管：补齐收费规则、起算读数、押金与期初已收后，新系统才从接管日起自动出账。"
        actions={
          <Link to="/imports/history">
            <Button>返回历史数据导入</Button>
          </Link>
        }
      />

      <PageCard>
        <div className="ux-filterbar">
          <SegmentedFilter
            items={(Object.keys(SEGMENT_LABELS) as HandoverSegment[]).map(
              (s) => ({
                key: s,
                label: SEGMENT_LABELS[s],
                count: counts[s],
              }),
            )}
            value={segment}
            onChange={(key) => {
              setSegment(key as HandoverSegment);
              setPage(1);
            }}
          />
          <SearchInput
            placeholder="请输入房间号、租客或来源编号"
            value={keyword}
            onChange={(value) => setKeyword(value)}
          />
        </div>

        <Table<ImportHandoverItemDto>
          rowKey={(item) => item.lease.id}
          columns={columns}
          dataSource={filtered}
          loading={isLoading}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: (
              <EmptyState text="暂无待接管的历史租约，导入在住租约后在此办理接管检查" />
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

      <LeaseHandoverDrawer
        lease={selectedItem?.lease ?? null}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}

import { Button, Select, Space, Switch } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCheckoutsControllerList } from '@rental-hub/api-client';
import type { Checkout } from '@rental-hub/api-client';
import { CHECKOUT_STATUS } from '../../constants/enums';
import { formatDate } from '../../lib/format';
import { isEarlyTermination } from '../../lib/checkout';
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
  type ResizableColumnType,
} from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';

type Segment = 'all' | 'INSPECTED' | 'SETTLED' | 'VOID';

/** 列表项扩展：派生的提前退租标记 */
type CheckoutRow = Checkout & { isEarlyTermination?: boolean };

/** 流程进度展示：四步流程 + 结算状态 */
function renderProgress(record: Checkout): React.ReactNode {
  switch (record.status) {
    case 'INSPECTED':
      return <StatusTag tone="blue">①②③ 已完成 · ④待结算</StatusTag>;
    case 'SETTLED':
      return <StatusTag tone="green">✓ 已结算</StatusTag>;
    case 'VOID':
      return <StatusTag tone="gray">已作废</StatusTag>;
    default:
      return <EnumStatusTag map={CHECKOUT_STATUS} value={record.status} />;
  }
}

const SEG_LABELS: Record<Segment, string> = {
  all: '全部',
  INSPECTED: '已验收',
  SETTLED: '已结算',
  VOID: '已作废',
};

/** 退房验收单列表（F-5/F-17~F-21）：四步流程进度 + 提前退租标记 + 下一步操作 */
export default function CheckoutListPage() {
  const tableSticky = useStickyTable();
  const [segment, setSegment] = useState<Segment>('all');
  const [apartmentId, setApartmentId] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [earlyOnly, setEarlyOnly] = useState(false);
  const { page, pageSize, setPage, pagination } = usePagination();
  const [searchParams, setSearchParams] = useSearchParams();

  // 消费入口 URL 参数：?status=INSPECTED 等合法状态定位到对应分段，随后清除参数
  useEffect(() => {
    const statusParam = searchParams.get('status') as Segment | null;
    if (statusParam && statusParam !== 'all' && statusParam in SEG_LABELS) {
      setSegment(statusParam);
      const next = new URLSearchParams(searchParams);
      next.delete('status');
      setSearchParams(next, { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数
  }, []);

  // 服务端分页 + 状态筛选，其他筛选在客户端完成（当前页）
  const { data, isLoading } = useCheckoutsControllerList({
    status: segment === 'all' ? undefined : segment,
    page,
    pageSize,
  });
  const checkouts = useMemo(
    () => (data?.data?.items ?? []) as unknown as CheckoutRow[],
    [data],
  );
  const total = data?.data?.total ?? 0;

  // 派生提前退租标记
  const rows = useMemo(
    () =>
      checkouts.map((c) => ({
        ...c,
        isEarlyTermination: isEarlyTermination(c),
      })),
    [checkouts],
  );

  // 公寓选项
  const apartmentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of rows) {
      const id = c.lease?.room?.apartment?.id ?? c.masterLease?.apartment?.id;
      const name =
        c.lease?.room?.apartment?.name ?? c.masterLease?.apartment?.name;
      if (id && name && !map.has(id)) map.set(id, name);
    }
    return [...map.entries()].map(([value, label]) => ({ value, label }));
  }, [rows]);

  // 分段计数：仅"全部"显示服务端总数，其他状态不显示计数（服务端筛选）
  const counts = useMemo(() => {
    return {
      all: total,
      INSPECTED: 0,
      SETTLED: 0,
      VOID: 0,
    };
  }, [total]);

  // 客户端过滤 + 排序（提前退租优先；同优先级按退租日期降序）
  const filtered = useMemo(() => {
    let list = rows;
    if (earlyOnly) list = list.filter((c) => c.isEarlyTermination);
    if (apartmentId) {
      list = list.filter(
        (c) =>
          (c.lease?.room?.apartment?.id ?? c.masterLease?.apartment?.id) ===
          apartmentId,
      );
    }
    if (keyword.trim()) {
      const kw = keyword.trim();
      list = list.filter(
        (c) =>
          (c.lease?.room?.roomNo ?? '').includes(kw) ||
          (c.lease?.tenant?.name ?? '').includes(kw) ||
          (c.masterLease?.apartment?.name ?? '').includes(kw) ||
          (c.masterLease?.landlord?.name ?? '').includes(kw),
      );
    }
    return [...list].sort((a, b) => {
      const rank = (c: CheckoutRow) => {
        if (c.isEarlyTermination) return 0;
        return 1;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return (
        dayjs(b.terminateDate).valueOf() - dayjs(a.terminateDate).valueOf()
      );
    });
  }, [rows, earlyOnly, apartmentId, keyword]);

  // 是否带筛选：无筛选的空态给新手指引，有筛选则提示无匹配结果
  const hasFilter =
    segment !== 'all' || !!apartmentId || !!keyword.trim() || earlyOnly;
  // 客户端过滤（公寓/关键词/仅看提前退租）只作用于当前页，分页器须按过滤后条数重新计算
  const clientFilterActive = !!apartmentId || !!keyword.trim() || earlyOnly;

  const columns: ResizableColumnType<CheckoutRow>[] = [
    {
      title: '房间 · 租客',
      key: 'room',
      width: 200,
      minWidth: 140,
      render: (_, record) =>
        record.lease ? (
          <RoomTenantCell
            title={
              record.lease.room?.roomNo ?? `租约 ${record.leaseId?.slice(0, 8)}`
            }
            tenant={record.lease.tenant?.name ?? ''}
            sub={record.lease.room?.apartment?.name ?? ''}
          />
        ) : record.masterLease ? (
          <RoomTenantCell
            title={
              record.masterLease.apartment?.name ??
              `合同 ${record.masterLeaseId?.slice(0, 8)}`
            }
            sub={<>房东：{record.masterLease.landlord?.name ?? ''}</>}
          />
        ) : (
          '-'
        ),
    },
    {
      title: '退租日期',
      key: 'terminateDate',
      width: 115,
      minWidth: 100,
      align: 'right',
      render: (_, record) => formatDate(record.terminateDate),
    },
    {
      title: '流程进度',
      key: 'progress',
      width: 210,
      minWidth: 160,
      align: 'center',
      render: (_, record) => renderProgress(record),
    },
    {
      title: '提前退租',
      key: 'early',
      width: 100,
      minWidth: 80,
      align: 'center',
      render: (_, record) =>
        record.isEarlyTermination ? (
          <StatusTag tone="red">提前退租</StatusTag>
        ) : (
          <span className="ux-note">—</span>
        ),
    },
    {
      title: '损坏扣款',
      key: 'deduction',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, record) => <MoneyText value={record.damageDeduction ?? 0} />,
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      minWidth: 80,
      align: 'center',
      render: (_, record) => (
        <EnumStatusTag map={CHECKOUT_STATUS} value={record.status} />
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      minWidth: 100,
      align: 'right',
      fixed: 'right',
      render: (_, record) => (
        <Link to={`/checkouts/${record.id}`}>
          {record.status === 'INSPECTED' ? (
            <Button type="primary" size="small">
              去结算 →
            </Button>
          ) : (
            <Button size="small">
              {record.status === 'SETTLED' ? '查看结算单' : '查看'}
            </Button>
          )}
        </Link>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="退房结算"
        sub="按「退租申请 → 验收定损 → 尾期抄表 → 结算」四步办理，押金自动多退少补。"
      />

      <PageCard>
        <div className="ux-filterbar">
          <SegmentedFilter
            items={(Object.keys(SEG_LABELS) as Segment[]).map((s) => ({
              key: s,
              label: SEG_LABELS[s],
              count: counts[s],
            }))}
            value={segment}
            onChange={(key) => {
              setSegment(key as Segment);
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="请选择公寓"
            style={{ width: 160 }}
            options={apartmentOptions}
            value={apartmentId}
            onChange={(v) => {
              setApartmentId(v);
              setPage(1);
            }}
          />
          <SearchInput
            placeholder="请输入房间号、租客或房东"
            value={keyword}
            onChange={(value) => {
              setKeyword(value);
              setPage(1);
            }}
          />
          <Space style={{ marginLeft: 'auto' }}>
            <Switch
              id="co-early-only"
              checked={earlyOnly}
              onChange={(checked) => {
                setEarlyOnly(checked);
                setPage(1);
              }}
            />
            <label htmlFor="co-early-only">仅看提前退租</label>
          </Space>
        </div>

        <ResizableTable<CheckoutRow>
          rowKey="id"
          columns={columns}
          dataSource={filtered}
          loading={isLoading}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: hasFilter ? (
              <EmptyState text="没有符合条件的退房" />
            ) : (
              <EmptyState text="还没有退房记录；在租约详情页点「退租」即可发起退房结算" />
            ),
          }}
          pagination={
            clientFilterActive
              ? { ...pagination, current: 1, total: filtered.length }
              : { ...pagination, total }
          }
        />
      </PageCard>
    </div>
  );
}

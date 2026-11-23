import { Button, Select, Space } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useCheckoutsControllerList } from '@rental-hub/api-client';
import type { Bill, Checkout, Settlement } from '@rental-hub/api-client';
import { formatAmount, formatDate } from '../../lib/format';
import RefundButton from '../../components/RefundButton';
import {
  EmptyState,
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
import { settlementProgress } from '../../lib/checkout';

type Segment = 'all' | 'INSPECTED' | 'SETTLED' | 'VOID';

/** 列表项扩展：运行时附带结算单快照与结算账单（openapi 插件不展开交叉类型，本地声明） */
type CheckoutRow = Checkout & {
  settlement?: Settlement | null;
  settlementBills?: Bill[];
};

const SEG_LABELS: Record<Segment, string> = {
  all: '全部',
  INSPECTED: '待结算',
  SETTLED: '已结算',
  VOID: '已作废',
};

/** 结算净额展示：正=补收（红）、负=退付（绿）、无结算单=— */
function renderNetAmount(record: CheckoutRow) {
  const net = record.settlement?.settlementNetAmount;
  if (net === undefined || net === null)
    return <span className="ux-note">—</span>;
  return (
    <span
      className="num"
      style={{
        fontWeight: 700,
        color:
          net > 0
            ? 'var(--danger)'
            : net < 0
              ? 'var(--success)'
              : 'var(--text-1)',
      }}
    >
      {net > 0 ? '+' : net < 0 ? '−' : ''}
      {formatAmount(Math.abs(net))}
      <span style={{ fontSize: 12, fontWeight: 400, marginLeft: 4 }}>
        {net > 0 ? '补收' : net < 0 ? '退付' : '两清'}
      </span>
    </span>
  );
}

/** 收付进度：作废/待结算直接看状态；已结算按结算账单推导真实收付状态 */
function renderPaymentProgress(record: CheckoutRow) {
  const progress = settlementProgress(record.status, record.settlementBills);
  return <StatusTag tone={progress.tone}>{progress.label}</StatusTag>;
}

/**
 * 退房结算列表：退租/退房提交后在此闭环——
 * 结算净额为正到「账单·收款」补收，为负在结算单登记退付；作废可回退重算。
 */
export default function CheckoutListPage() {
  const tableSticky = useStickyTable();
  const navigate = useNavigate();
  const [segment, setSegment] = useState<Segment>('all');
  const [apartmentId, setApartmentId] = useState<string>();
  const [keyword, setKeyword] = useState('');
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

  // 服务端分页 + 状态筛选，公寓/关键词在当前页客户端过滤
  const { data, isLoading, refetch } = useCheckoutsControllerList({
    status: segment === 'all' ? undefined : segment,
    page,
    pageSize,
  });
  const rows = useMemo(
    () => (data?.data?.items ?? []) as unknown as CheckoutRow[],
    [data],
  );
  const total = data?.data?.total ?? 0;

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

  // 客户端过滤（公寓/关键词只作用于当前页）
  const filtered = useMemo(() => {
    let list = rows;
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
    return list;
  }, [rows, apartmentId, keyword]);

  // 是否带筛选：无筛选的空态给新手指引，有筛选则提示无匹配结果
  const hasFilter = segment !== 'all' || !!apartmentId || !!keyword.trim();
  const clientFilterActive = !!apartmentId || !!keyword.trim();

  const columns: ResizableColumnType<CheckoutRow>[] = [
    {
      title: '结算对象',
      key: 'target',
      width: 230,
      minWidth: 160,
      render: (_, record) => (
        <div>
          {record.lease ? (
            <RoomTenantCell
              title={
                record.lease.room?.roomNo ??
                `租约 ${record.leaseId?.slice(0, 8)}`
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
          )}
          <div style={{ marginTop: 4, display: 'flex', gap: 4 }}>
            {record.leaseId ? (
              <StatusTag tone="blue">租客退租</StatusTag>
            ) : (
              <StatusTag tone="indigo">房东退房</StatusTag>
            )}
            {record.settlement?.isEarly && (
              <StatusTag tone="red">提前退租</StatusTag>
            )}
          </div>
        </div>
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
      title: '结算净额',
      key: 'netAmount',
      width: 150,
      minWidth: 120,
      align: 'right',
      render: (_, record) => renderNetAmount(record),
    },
    {
      title: '收付进度',
      key: 'progress',
      width: 110,
      minWidth: 90,
      align: 'center',
      render: (_, record) => renderPaymentProgress(record),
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
      title: '操作',
      key: 'actions',
      width: 230,
      minWidth: 160,
      align: 'right',
      fixed: 'right',
      render: (_, record) => {
        const bill = record.settlementBills?.find(
          (fee) => fee.status !== 'PAID' && fee.totalAmount !== fee.paidAmount,
        );
        const pendingBill =
          record.status === 'SETTLED' &&
          bill &&
          bill.status !== 'PAID' &&
          bill.totalAmount !== 0;
        return (
          <Space size={6}>
            {pendingBill &&
              (bill.totalAmount > 0 ? (
                // 结算净额为正：进入账单收款流程
                <Button
                  type="primary"
                  size="small"
                  onClick={() =>
                    void navigate(
                      `/bills?collect=1&leaseId=${record.leaseId ?? ''}`,
                    )
                  }
                >
                  去收款
                </Button>
              ) : (
                // 结算净额为负：进入登记退付流程
                <RefundButton
                  billId={bill.id}
                  onSuccess={() => void refetch()}
                />
              ))}
            {record.status === 'INSPECTED' && (
              <Link to={`/checkouts/${record.id}`}>
                <Button type="primary" size="small">
                  结算
                </Button>
              </Link>
            )}
            <Link to={`/checkouts/${record.id}`}>
              <Button size="small">
                {record.status === 'SETTLED' ? '查看结算单' : '查看'}
              </Button>
            </Link>
          </Space>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="退房结算"
        sub="退租/退房提交后自动生成结算单：净额为正到「账单·收款」补收，净额为负在结算单登记退付；结算可作废回退重算。"
      />

      <PageCard>
        <div className="ux-filterbar">
          <SegmentedFilter
            items={(Object.keys(SEG_LABELS) as Segment[]).map((s) => ({
              key: s,
              label: SEG_LABELS[s],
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

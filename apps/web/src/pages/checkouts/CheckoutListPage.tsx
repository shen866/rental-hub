import { useMemo, useState } from 'react';
import { Select } from 'antd';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { useCheckoutsControllerList } from '@rental-hub/api-client';
import type { Checkout } from '@rental-hub/api-client';
import { CHECKOUT_STATUS } from '../../constants/enums';
import { formatDate } from '../../lib/format';
import {
  EnumStatusTag,
  MoneyText,
  PageHeader,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
  UxTable,
} from '../../components';
import type { UxColumn } from '../../components';

type Segment = 'all' | 'PENDING' | 'INSPECTED' | 'SETTLED' | 'VOID';

/** 列表项扩展：派生的提前退租标记 */
type CheckoutRow = Checkout & { isEarlyTermination?: boolean };

/** 检测是否提前退租：退租日期早于租约/合同结束日 */
function isEarlyTermination(record: Checkout): boolean {
  const end = record.lease?.endDate ?? record.masterLease?.endDate;
  if (!end || !record.terminateDate) return false;
  return dayjs(record.terminateDate).isBefore(dayjs(end), 'day');
}

/** 流程进度展示：四步流程 + 结算状态 */
function renderProgress(record: Checkout): React.ReactNode {
  switch (record.status) {
    case 'PENDING':
      return <StatusTag tone="amber">① 待验收</StatusTag>;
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
  PENDING: '待验收',
  INSPECTED: '已验收',
  SETTLED: '已结算',
  VOID: '已作废',
};

/** 退房验收单列表（F-5/F-17~F-21）：四步流程进度 + 提前退租标记 + 下一步操作 */
export default function CheckoutListPage() {
  const [segment, setSegment] = useState<Segment>('all');
  const [apartmentId, setApartmentId] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [earlyOnly, setEarlyOnly] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 20;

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
      PENDING: 0,
      INSPECTED: 0,
      SETTLED: 0,
      VOID: 0,
    };
  }, [total]);

  // 客户端过滤 + 排序（待验收置顶、提前退租次之；同优先级按退租日期降序）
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
        if (c.status === 'PENDING') return 0;
        if (c.isEarlyTermination) return 1;
        return 2;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return (
        dayjs(b.terminateDate).valueOf() - dayjs(a.terminateDate).valueOf()
      );
    });
  }, [rows, earlyOnly, apartmentId, keyword]);

  const columns: UxColumn[] = [
    { key: 'room', title: '房间 · 租客', width: 200 },
    { key: 'terminateDate', title: '退租日期', width: 120, num: true },
    { key: 'progress', title: '流程进度', width: 210, align: 'center' },
    { key: 'early', title: '提前退租', width: 100, align: 'center' },
    { key: 'deduction', title: '损坏扣款', width: 110, num: true },
    { key: 'status', title: '状态', width: 90, align: 'center' },
    { key: 'actions', title: '操作', width: 140, align: 'right' },
  ];

  return (
    <div>
      <PageHeader
        title="退房结算"
        sub="按「退租申请 → 验收定损 → 尾期抄表 → 结算」四步办理，押金自动多退少补。"
      />

      <div className="ux-card">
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
          <div className="ux-select">
            <Select
              allowClear
              placeholder="全部公寓"
              style={{ width: 160 }}
              options={apartmentOptions}
              value={apartmentId}
              onChange={(v) => {
                setApartmentId(v);
                setPage(1);
              }}
            />
          </div>
          <SearchInput
            placeholder="房间号 / 租客 / 房东"
            value={keyword}
            onChange={setKeyword}
          />
          {/* 原型风格自定义 switch：仅看提前退租 */}
          <label className="ux-switch" htmlFor="co-early-only">
            <input
              id="co-early-only"
              type="checkbox"
              checked={earlyOnly}
              onChange={(e) => {
                setEarlyOnly(e.target.checked);
                setPage(1);
              }}
            />
            <span className="track"></span>
            <span>仅看提前退租</span>
          </label>
        </div>

        {/* 自定义 HTML table */}
        <UxTable
          columns={columns}
          rows={filtered}
          renderRow={(record) => (
            <tr
              key={record.id}
              className={record.status === 'PENDING' ? 'row-overdue' : ''}
            >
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
                <td>-</td>
              )}
              <td className="num">{formatDate(record.terminateDate)}</td>
              <td style={{ textAlign: 'center' }}>{renderProgress(record)}</td>
              <td style={{ textAlign: 'center' }}>
                {record.isEarlyTermination ? (
                  <StatusTag tone="red">提前退租</StatusTag>
                ) : (
                  <span className="ux-note">—</span>
                )}
              </td>
              <td className="num">
                <MoneyText value={record.damageDeduction ?? 0} />
              </td>
              <td style={{ textAlign: 'center' }}>
                <EnumStatusTag map={CHECKOUT_STATUS} value={record.status} />
              </td>
              <td style={{ textAlign: 'right' }}>
                <Link to={`/checkouts/${record.id}`}>
                  {record.status === 'PENDING' ? (
                    <button type="button" className="ux-btn sm primary">
                      去验收 →
                    </button>
                  ) : record.status === 'INSPECTED' ? (
                    <button type="button" className="ux-btn sm primary">
                      去结算 →
                    </button>
                  ) : (
                    <button type="button" className="ux-btn sm">
                      {record.status === 'SETTLED' ? '查看结算单' : '查看'}
                    </button>
                  )}
                </Link>
              </td>
            </tr>
          )}
          loading={isLoading}
          loadingText="加载退房中"
          emptyText="没有符合条件的退房"
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          total={total}
        />
      </div>
    </div>
  );
}

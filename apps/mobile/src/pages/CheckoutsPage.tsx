import { Button, SearchBar, Selector, Tabs } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useCheckoutsControllerList,
  type Checkout,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import { usePageTitle } from '../components/AppHeader';
import { checkoutStatusLabels } from '../lib/labels';
import { formatDate, formatMoney } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

type CheckoutStatusFilter = 'all' | 'INSPECTED' | 'SETTLED' | 'VOID';
type CheckoutRow = Checkout & {
  settlement?: {
    settlementNetAmount?: number | null;
    isEarly?: boolean;
  } | null;
  settlementBill?: { id: string; status: string; totalAmount: number } | null;
};

const PAGE_SIZE = 20;
const STATUS_TABS: Array<{ key: CheckoutStatusFilter; title: string }> = [
  { key: 'all', title: '全部' },
  { key: 'INSPECTED', title: '待结算' },
  { key: 'SETTLED', title: '已结算' },
  { key: 'VOID', title: '已作废' },
];

function checkoutTitle(checkout: CheckoutRow) {
  if (checkout.lease) {
    return `${checkout.lease.room?.apartment?.name ?? '公寓'} · ${checkout.lease.room?.roomNo ?? '房间'}`;
  }
  return checkout.masterLease?.apartment?.name ?? '房东侧退房';
}

function checkoutSubtitle(checkout: CheckoutRow) {
  const target = checkout.lease
    ? (checkout.lease.tenant?.name ?? '租客退租')
    : `房东：${checkout.masterLease?.landlord?.name ?? '—'}`;
  return `${target} · ${formatDate(checkout.terminateDate)}`;
}

function getSettlementLabel(net?: number | null) {
  if (net == null) return '尚无结算金额';
  if (net > 0) return `净补收 ${formatMoney(net)}`;
  if (net < 0) return `净退付 ${formatMoney(Math.abs(net))}`;
  return '结算两清';
}

/** 移动端退房验收单列表、状态筛选和卡片分页。 */
export default function CheckoutsPage() {
  usePageTitle('退房结算', '/');
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView =
    hasPermission(user, 'lease:view') ||
    hasPermission(user, 'master_lease:view');
  const canManageLease = hasPermission(user, 'lease:manage');
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedStatus = searchParams.get('status');
  const initialStatus = STATUS_TABS.some((item) => item.key === requestedStatus)
    ? (requestedStatus as CheckoutStatusFilter)
    : 'all';
  const [status, setStatus] = useState<CheckoutStatusFilter>(initialStatus);
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const query = useCheckoutsControllerList(
    {
      status: status === 'all' ? undefined : status,
      page,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const rows = (query.data?.data.items ?? []) as CheckoutRow[];
  const total = query.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const apartmentOptions = useMemo(() => {
    const byId = new Map<string, string>();
    rows.forEach((checkout) => {
      const apartment =
        checkout.lease?.room?.apartment ?? checkout.masterLease?.apartment;
      if (apartment?.id && apartment.name)
        byId.set(apartment.id, apartment.name);
    });
    return [...byId].map(([value, label]) => ({ value, label }));
  }, [rows]);
  const filtered = useMemo(() => {
    const search = keyword.trim();
    return rows.filter((checkout) => {
      const apartment =
        checkout.lease?.room?.apartment ?? checkout.masterLease?.apartment;
      const matchesApartment =
        !apartmentId[0] || apartment?.id === apartmentId[0];
      const target = `${checkout.lease?.room?.roomNo ?? ''} ${checkout.lease?.tenant?.name ?? ''} ${checkout.masterLease?.apartment?.name ?? ''} ${checkout.masterLease?.landlord?.name ?? ''}`;
      return matchesApartment && (!search || target.includes(search));
    });
  }, [apartmentId, keyword, rows]);

  const changeStatus = (next: string) => {
    setStatus(next as CheckoutStatusFilter);
    setPage(1);
    setSearchParams(next === 'all' ? {} : { status: next }, { replace: true });
  };

  return (
    <div className="page">
      <Section
        title="退房结算"
        extra={<span className="metric-label">共 {total} 项</span>}
      >
        <p className="empty-hint">
          查看租客退租和房东退房记录；待结算的租客验收单可进入详情办理结算。
        </p>
        <Tabs
          activeKey={status}
          onChange={changeStatus}
          className="mobile-tabs"
        >
          {STATUS_TABS.map((item) => (
            <Tabs.Tab key={item.key} title={item.title} />
          ))}
        </Tabs>
        <div className="filter-panel">
          <SearchBar
            placeholder="搜索房间、租客或房东"
            value={keyword}
            onChange={(value) => {
              setKeyword(value);
              setPage(1);
            }}
            onClear={() => {
              setKeyword('');
              setPage(1);
            }}
          />
          {apartmentOptions.length > 0 && (
            <>
              <Selector
                options={apartmentOptions}
                value={apartmentId}
                onChange={(value) => {
                  setApartmentId(value);
                  setPage(1);
                }}
                columns={1}
              />
              {apartmentId.length > 0 && (
                <Button
                  size="small"
                  fill="none"
                  onClick={() => {
                    setApartmentId([]);
                    setPage(1);
                  }}
                >
                  清除公寓筛选
                </Button>
              )}
            </>
          )}
        </div>
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!filtered.length}
          onRetry={() => void query.refetch()}
        >
          <div className="record-list">
            {filtered.map((checkout) => (
              <EntityCard
                key={checkout.id}
                title={checkoutTitle(checkout)}
                subtitle={checkoutSubtitle(checkout)}
                status={
                  <StatusTag
                    status={checkout.status}
                    label={
                      checkoutStatusLabels[checkout.status] ?? checkout.status
                    }
                  />
                }
                ariaLabel={`退房结算 ${checkoutTitle(checkout)}`}
                onClick={() => void navigate(`/checkouts/${checkout.id}`)}
              >
                <div className="entity-metrics">
                  <div className="metric">
                    <span className="metric-label">结算净额</span>
                    <strong className="metric-value">
                      {getSettlementLabel(
                        checkout.settlement?.settlementNetAmount,
                      )}
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">损坏扣款</span>
                    <strong className="metric-value">
                      {formatMoney(checkout.damageDeduction)}
                    </strong>
                  </div>
                </div>
                <div className="inline-actions">
                  {checkout.status === 'INSPECTED' &&
                    checkout.leaseId &&
                    canManageLease && (
                      <Button
                        size="small"
                        color="primary"
                        onClick={(event) => {
                          event.stopPropagation();
                          void navigate(`/checkouts/${checkout.id}`);
                        }}
                      >
                        办理结算
                      </Button>
                    )}
                  <Button
                    size="small"
                    fill="none"
                    onClick={(event) => {
                      event.stopPropagation();
                      void navigate(`/checkouts/${checkout.id}`);
                    }}
                  >
                    查看详情
                  </Button>
                </div>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        {total > 0 && (
          <div className="inline-actions pagination-actions">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span className="metric-label">
              第 {page} / {pageCount} 页 · {filtered.length} 条本页结果
            </span>
            <Button
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        )}
      </Section>
    </div>
  );
}

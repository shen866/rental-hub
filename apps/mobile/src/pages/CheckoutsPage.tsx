import ModuleHeader from '../components/ModuleHeader';
import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Button } from 'antd-mobile';
import { SearchBar } from '../components/FieldControls';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  checkoutsControllerList,
  getCheckoutsControllerListQueryKey,
  type Checkout,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityPicker from '../components/EntityPicker';
import EntityCard from '../components/EntityCard';
import StatusTag from '../components/StatusTag';
import StatusFilter from '../components/StatusFilter';
import useListStatusCounts from '../hooks/useListStatusCounts';
import { checkoutStatusLabels } from '../lib/labels';
import { formatDate, formatMoney } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import layoutStyles from '../styles/layout.module.css';
import metricStyles from '../styles/metric.module.css';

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
  const query = useCardList(
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    {
      status: status === 'all' ? undefined : status,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const rows = (query.data?.data.items ?? []) as CheckoutRow[];
  const total = query.data?.data.total ?? 0;
  const statusCounts = useListStatusCounts(
    STATUS_TABS.map((item) => item.key),
    (value) => ({ status: value === 'all' ? undefined : value }),
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    canView,
  );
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

    setSearchParams(next === 'all' ? {} : { status: next }, { replace: true });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.filterPanel}>
          <SearchBar
            placeholder="搜索房间、租客或房东"
            value={keyword}
            onChange={(value) => {
              setKeyword(value);
            }}
            onClear={() => {
              setKeyword('');
            }}
          />
          {(apartmentOptions.length > 0 || apartmentId.length > 0) && (
            <EntityPicker
              title="公寓"
              placeholder="全部公寓"
              clearable
              options={apartmentOptions}
              value={apartmentId}
              onChange={setApartmentId}
            />
          )}
          <StatusFilter
            options={STATUS_TABS.map((item) => ({
              value: item.key,
              label: `${item.title} ${statusCounts.get(item.key) ?? 0}`,
            }))}
            value={status}
            onChange={changeStatus}
          />
        </div>
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!filtered.length}
          emptyDescription="查看租客退租和房东退房记录；待结算的租客验收单可进入详情办理结算。"
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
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
                <div className={metricStyles.entityMetrics}>
                  <div className={metricStyles.metric}>
                    <span className={metricStyles.metricLabel}>结算净额</span>
                    <strong className={metricStyles.metricValue}>
                      {getSettlementLabel(
                        checkout.settlement?.settlementNetAmount,
                      )}
                    </strong>
                  </div>
                  <div className={metricStyles.metric}>
                    <span className={metricStyles.metricLabel}>损坏扣款</span>
                    <strong className={metricStyles.metricValue}>
                      {formatMoney(checkout.damageDeduction)}
                    </strong>
                  </div>
                </div>
                <div className={layoutStyles.inlineActions}>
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
        {total > 0 && <CardListLoader query={query} />}
      </div>
    </div>
  );
}

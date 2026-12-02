import { CloseOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { SearchBar, Button, Card, InfiniteScroll, List } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  billName,
  billBillingMonth,
  billsControllerList,
  getBillsControllerListQueryKey,
  useBillsControllerStatusCounts,
} from '@rental-hub/api-client';
import type { BillsControllerListStatus } from '@rental-hub/api-client';
import MonthlyFinanceStats from '../ledger/MonthlyFinanceStats';
import FinanceSummaryAction from '../ledger/FinanceSummaryAction';
import ModuleHeader from '../../layout/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import AsyncContent from '../../components/AsyncContent';
import PickerField from '../../components/PickerField';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import GenerateBillsButton from './GenerateBillsButton';
import BillingPeriods from './BillingPeriods';
import BillCard from './BillCard';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import LeaseBillGroups from './LeaseBillGroups';
import PendingBillsSummary from './PendingBillsSummary';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';

const tabs = [
  { key: 'UNPAID', title: '未结清' },
  { key: 'PENDING', title: '待抄表' },
  { key: 'REFUND_PENDING', title: '待退款' },
];
const DEFAULT_STATUS = 'UNPAID';
const BILLS_PAGE_SIZE = 20;

/** 按收款状态浏览全部账期账单。 */
export default function BillsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [viewMode, setViewMode] = useState<'bill' | 'lease' | 'billingPeriod'>(
    params.get('collect') === '1' || params.get('view') === 'lease'
      ? 'lease'
      : 'bill',
  );
  const [keyword, setKeyword] = useState('');
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);

  const canView = hasPermission(user, 'bill:view');
  const overdue = params.get('overdue') === '1';
  const requestedStatus = params.get('status');
  const status =
    tabs.find((tab) => tab.key === requestedStatus)?.key ??
    (overdue ? 'ALL' : DEFAULT_STATUS);
  const leaseIdFilter = params.get('leaseId') ?? undefined;

  const query = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    {
      pageSize: BILLS_PAGE_SIZE,
      leaseId: leaseIdFilter,
      status:
        status === 'ALL' ? undefined : (status as BillsControllerListStatus),
      unsettled: status === 'REFUND_PENDING' ? undefined : true,
      keyword: keyword || undefined,
      overdue: overdue || undefined,
    },
    { query: { enabled: canView && viewMode === 'bill' } },
  );
  const counts = useBillsControllerStatusCounts(
    { keyword: keyword || undefined, leaseId: leaseIdFilter },
    { query: { enabled: canView && viewMode === 'bill' } },
  );
  const statusCounts = useListStatusCounts(
    tabs.map((tab) => tab.key),
    (value) => ({
      leaseId: leaseIdFilter,
      status:
        value === 'ALL' ? undefined : (value as BillsControllerListStatus),
      unsettled: value === 'REFUND_PENDING' ? undefined : true,
      keyword: keyword || undefined,
    }),
    billsControllerList,
    getBillsControllerListQueryKey,
    canView && viewMode === 'bill',
  );

  const canCollect = hasPermission(user, 'payment:collect');
  const collectLeaseId = params.get('leaseId') ?? undefined;
  const autoCollect = params.get('collect') === '1';
  const bills = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const pendingMeterBills = bills
    .filter((bill) => bill.status === 'PENDING')
    .map((bill) => ({
      id: bill.id,
      leaseId: bill.leaseId,
      name: billName(bill),
      readingMonth: bill.billingCycleStart.slice(0, 7),
      billingMonth: billBillingMonth(bill),
      roomLabel:
        `${bill.lease?.room?.apartment?.name ?? ''} ${bill.lease?.room?.roomNo ?? ''}`.trim(),
    }));

  /** 切换账单状态筛选并同步页面查询条件。 */
  const changeStatus = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === 'overdue') {
      next.set('overdue', '1');
      next.delete('status');
    } else {
      next.set('status', key);
      next.delete('overdue');
    }
    setParams(next, { replace: true });
  };
  const clearLeaseFilter = () => {
    const next = new URLSearchParams(params);
    next.delete('leaseId');
    next.delete('collect');
    setParams(next, { replace: true });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="finance"
        right={canView && <MonthlyFinanceStats kind="bills" />}
      />
      {!canView ? (
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>当前账号没有查看账单的权限。</p>
        </Card>
      ) : (
        <>
          <div className={layoutStyles.listFilters}>
            {hasPermission(user, 'bill:manage') && (
              <GenerateBillsButton leaseId={leaseIdFilter} />
            )}
            <FinanceSummaryAction label="应收汇总">
              <PendingBillsSummary />
            </FinanceSummaryAction>
            <SearchBar
              className={`${fieldStyles.fieldSearch} ${layoutStyles.listSearch}`}
              placeholder="搜索房间号或租客"
              value={keyword}
              onChange={setKeyword}
            />
            <PickerField<typeof viewMode>
              title="账单显示方式"
              triggerVariant="text"
              options={[
                { value: 'bill', label: '按账单' },
                { value: 'billingPeriod', label: '按账期' },
                { value: 'lease', label: '按租约' },
              ]}
              value={[viewMode]}
              onChange={([next]) => setViewMode(next)}
            />
            {leaseIdFilter && (
              <Button fill="none" size="small" onClick={clearLeaseFilter}>
                <CloseOutline aria-hidden="true" />
                清除租约筛选
              </Button>
            )}
            {overdue && viewMode === 'lease' && (
              <Button
                fill="none"
                size="small"
                onClick={() => changeStatus(DEFAULT_STATUS)}
              >
                <CloseOutline aria-hidden="true" />
                逾期租约 · 清除筛选
              </Button>
            )}
            {hasPermission(user, 'meter:record') &&
              viewMode === 'bill' &&
              status === 'PENDING' &&
              pendingMeterBills.length > 0 && (
                <Button size="small" onClick={() => setBatchMeterOpen(true)}>
                  <UnorderedListOutline aria-hidden="true" />
                  批量补录已加载账单读数
                </Button>
              )}
            {viewMode === 'bill' && (
              <PickerField
                title="筛选状态"
                triggerVariant="text"
                options={[
                  ...tabs.map(({ key, title }) => ({
                    value: key,
                    label: `${title} ${statusCounts.get(key) ?? ''}`.trim(),
                  })),
                  ...(overdue || (counts.data?.data.overdue ?? 0) > 0
                    ? [
                        {
                          value: 'overdue',
                          label:
                            `逾期 ${counts.data?.data.overdue ?? ''}`.trim(),
                        },
                      ]
                    : []),
                ]}
                value={[overdue ? 'overdue' : status]}
                onChange={([next]) => changeStatus(next)}
              />
            )}
          </div>
          {viewMode === 'billingPeriod' ? (
            <BillingPeriods
              keyword={keyword || undefined}
              leaseId={leaseIdFilter}
              onSelect={(id) => void navigate(`/bills/${id}`)}
            />
          ) : viewMode === 'lease' ? (
            <LeaseBillGroups
              keyword={keyword}
              overdue={overdue}
              canManage={canCollect}
              leaseId={collectLeaseId}
              autoCollect={autoCollect}
            />
          ) : (
            <>
              <AsyncContent
                loading={query.isLoading}
                error={query.isFetchNextPageError ? null : query.error}
                empty={!bills.length}
                onRetry={() => void query.refetch()}
              >
                <List>
                  {bills.map((bill) => (
                    <BillCard
                      key={bill.id}
                      bill={bill}
                      onClick={() => void navigate(`/bills/${bill.id}`)}
                    />
                  ))}
                </List>
              </AsyncContent>
              {total > 0 && !!query.data?.data.items.length && (
                <InfiniteScroll
                  key={query.listKey}
                  hasMore={query.hasNextPage}
                  loadMore={query.loadMore}
                />
              )}
              <BatchMeterReadingPopup
                bills={pendingMeterBills}
                visible={batchMeterOpen}
                onClose={() => setBatchMeterOpen(false)}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

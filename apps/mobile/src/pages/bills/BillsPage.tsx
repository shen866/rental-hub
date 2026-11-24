import FinanceSummaryAction from '../../components/FinanceSummaryAction';
import BillingPeriods from './BillingPeriods';
import { billName, billBillingMonth } from '@rental-hub/api-client';
import ModuleHeader from '../../components/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import StatusFilter from '../../components/StatusFilter';
import CardListLoader from '../../components/CardListLoader';
import { Button, List } from 'antd-mobile';
import { SearchBar } from '../../components/FieldControls';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
  useBillsControllerStatusCounts,
} from '@rental-hub/api-client';
import type { BillsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import BillCard from './BillCard';
import styles from './bills-page.module.css';
import BillDetailPopup from './BillDetailPopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import LeaseBillGroups from './LeaseBillGroups';
import PendingBillsSummary from './PendingBillsSummary';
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
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const [params, setParams] = useSearchParams();
  const overdue = params.get('overdue') === '1';
  const requestedStatus = params.get('status');
  const status =
    tabs.find((tab) => tab.key === requestedStatus)?.key ??
    (overdue ? 'ALL' : DEFAULT_STATUS);
  const [viewMode, setViewMode] = useState<'bill' | 'lease' | 'billingPeriod'>(
    params.get('collect') === '1' ? 'lease' : 'bill',
  );
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    params.get('billId'),
  );
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);
  const leaseIdFilter = params.get('leaseId') ?? undefined;
  const collectLeaseId = params.get('leaseId') ?? undefined;
  const autoCollect = params.get('collect') === '1';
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
  const bills = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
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
  const closeBillDetail = () => {
    setSelectedId(null);
    const next = new URLSearchParams(params);
    next.delete('billId');
    setParams(next, { replace: true });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="finance"
        right={
          canView && (
            <FinanceSummaryAction label="应收汇总">
              <PendingBillsSummary />
            </FinanceSummaryAction>
          )
        }
      />
      {!canView ? (
        <Section>
          <p className={layoutStyles.emptyHint}>当前账号没有查看账单的权限。</p>
        </Section>
      ) : (
        <>
          <div className={layoutStyles.filterPanel}>
            <div className={styles.searchRow}>
              <SearchBar
                placeholder="搜索房间号或租客"
                value={keyword}
                onChange={setKeyword}
              />
              <select
                className={styles.viewSelect}
                aria-label="账单显示方式"
                value={viewMode}
                onChange={(event) =>
                  setViewMode(event.target.value as typeof viewMode)
                }
              >
                <option value="bill">按账单</option>
                <option value="billingPeriod">按账期</option>
                <option value="lease">按租约</option>
              </select>
            </div>
            {leaseIdFilter && (
              <Button
                size="small"
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete('leaseId');
                  next.delete('collect');
                  setParams(next, { replace: true });
                }}
              >
                清除租约筛选
              </Button>
            )}
            {overdue && viewMode === 'lease' && (
              <Button size="small" onClick={() => changeStatus(DEFAULT_STATUS)}>
                逾期租约 · 清除筛选
              </Button>
            )}
            {canManage &&
              viewMode === 'bill' &&
              status === 'PENDING' &&
              pendingMeterBills.length > 0 && (
                <Button size="small" onClick={() => setBatchMeterOpen(true)}>
                  批量补录已加载账单读数
                </Button>
              )}
            {viewMode === 'bill' && (
              <div role="group" aria-label="账单状态">
                <StatusFilter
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
                  value={overdue ? 'overdue' : status}
                  onChange={changeStatus}
                />
              </div>
            )}
          </div>
          {viewMode === 'billingPeriod' ? (
            <BillingPeriods
              keyword={keyword || undefined}
              leaseId={leaseIdFilter}
              onSelect={setSelectedId}
            />
          ) : viewMode === 'lease' ? (
            <LeaseBillGroups
              keyword={keyword}
              overdue={overdue}
              canManage={canManage}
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
                      onClick={() => setSelectedId(bill.id)}
                    />
                  ))}
                </List>
              </AsyncContent>
              {total > 0 && <CardListLoader query={query} />}
              <BatchMeterReadingPopup
                bills={pendingMeterBills}
                visible={batchMeterOpen}
                onClose={() => setBatchMeterOpen(false)}
              />
            </>
          )}
        </>
      )}
      <BillDetailPopup billId={selectedId} onClose={closeBillDetail} />
    </div>
  );
}

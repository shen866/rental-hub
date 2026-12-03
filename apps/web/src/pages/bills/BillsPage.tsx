import { UnorderedListOutline } from 'antd-mobile-icons';
import { Button, Card, InfiniteScroll, Segmented } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  billName,
  billBillingMonth,
  billsControllerBillingPeriods,
  getBillsControllerBillingPeriodsQueryKey,
} from '@rental-hub/api-client';
import DetailPageLayout from '../../components/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BillingPeriodCard from './BillingPeriodCard';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import LeaseBillGroups from './LeaseBillGroups';
import PendingBillsSummary from './PendingBillsSummary';
import cardStyles from '../../styles/card.module.css';
import tabStyles from '../../styles/page-tabs.module.css';
import layoutStyles from '../../styles/layout.module.css';

const BILLS_PAGE_SIZE = 20;

/** 按租约或账单查看未结清账单。 */
export default function BillsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const viewMode = params.get('view') === 'lease' ? 'lease' : 'bill';
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);

  const canView = hasPermission(user, 'bill:view');
  const query = useCardList(
    billsControllerBillingPeriods,
    getBillsControllerBillingPeriodsQueryKey,
    {
      pageSize: BILLS_PAGE_SIZE,
      hasUnsettled: true,
    },
    { query: { enabled: canView && viewMode === 'bill' } },
  );
  const canCollect = hasPermission(user, 'payment:collect');
  const periods = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const pendingMeterBills = periods
    .flatMap((period) => period.bills)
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

  function changeView(value: string | number) {
    setParams(value === 'lease' ? { view: 'lease' } : {}, { replace: true });
  }

  return (
    <DetailPageLayout title="应收账单" back="/">
      {!canView ? (
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>当前账号没有查看账单的权限。</p>
        </Card>
      ) : (
        <>
          <PendingBillsSummary />
          <div className={tabStyles.tabGroup}>
            <div className={tabStyles.tabHeading}>
              <h2>应收明细</h2>
              <div className={layoutStyles.inlineActions}>
                <Segmented
                  aria-label="账单显示方式"
                  options={[
                    { value: 'lease', label: '按租约' },
                    { value: 'bill', label: '按账期' },
                  ]}
                  value={viewMode}
                  onChange={changeView}
                />
                {hasPermission(user, 'meter:record') &&
                  viewMode === 'bill' &&
                  pendingMeterBills.length > 0 && (
                    <Button
                      size="small"
                      onClick={() => setBatchMeterOpen(true)}
                    >
                      <UnorderedListOutline aria-hidden="true" />
                      批量补录已加载账单读数
                    </Button>
                  )}
              </div>
            </div>
          </div>
          {viewMode === 'lease' ? (
            <LeaseBillGroups canManage={canCollect} />
          ) : (
            <>
              <AsyncContent
                loading={query.isLoading}
                error={query.isFetchNextPageError ? null : query.error}
                empty={!periods.length}
                onRetry={() => void query.refetch()}
              >
                <div className={layoutStyles.entityList}>
                  {periods.map((period) => (
                    <BillingPeriodCard
                      key={`${period.leaseId}/${period.billingMonth}`}
                      period={period}
                    />
                  ))}
                </div>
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
    </DetailPageLayout>
  );
}

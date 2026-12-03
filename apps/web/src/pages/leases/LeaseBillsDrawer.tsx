import { useState } from 'react';
import { InfiniteScroll, Segmented } from 'antd-mobile';
import {
  billsControllerBillingPeriods,
  getBillsControllerBillingPeriodsQueryKey,
  billsControllerList,
  getBillsControllerListQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import ResponsivePopup from '../../components/ResponsivePopup';
import useCardList from '../../hooks/useCardList';
import BillingPeriodCard from '../bills/BillingPeriodCard';
import BillCard from '../bills/BillCard';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 按租约滚动加载所有账单，点击查看明细、收款核销与变更历史。 */
export default function LeaseBillsDrawer({
  leaseId,
  onClose,
}: {
  leaseId: string;
  onClose: () => void;
}) {
  const [byPeriod, setByPeriod] = useState(true);
  const periodsQuery = useCardList(
    billsControllerBillingPeriods,
    getBillsControllerBillingPeriodsQueryKey,
    { leaseId, pageSize: 20 },
    { query: { enabled: byPeriod } },
  );
  const billsQuery = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    { leaseId, pageSize: 20 },
    { query: { enabled: !byPeriod } },
  );
  const query = byPeriod ? periodsQuery : billsQuery;
  return (
    <ResponsivePopup detail label="账单流水" onClose={onClose}>
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>账单流水</h2>
        <Segmented
          aria-label="租约账单视图"
          value={byPeriod ? 'period' : 'items'}
          options={[
            { label: '按账期', value: 'period' },
            { label: '费用流水', value: 'items' },
          ]}
          onChange={(value) => setByPeriod(value === 'period')}
        />
        {query.data && (
          <p className={popupStyles.popupSubtitle}>
            共 {query.data.data.total} {byPeriod ? '期账单' : '笔费用'}
          </p>
        )}
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!query.data?.data.items.length}
          emptyDescription="该租约暂无账单"
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {byPeriod
              ? periodsQuery.data?.data.items.map((period) => (
                  <BillingPeriodCard
                    key={period.billingMonth}
                    period={period}
                  />
                ))
              : billsQuery.data?.data.items.map((bill) => (
                  <BillCard key={bill.id} bill={bill} />
                ))}
          </div>
        </AsyncContent>
        {!!query.data?.data.items.length && (
          <InfiniteScroll
            key={query.listKey}
            hasMore={query.hasNextPage}
            loadMore={query.loadMore}
          />
        )}
      </div>
    </ResponsivePopup>
  );
}

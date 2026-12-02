import { InfiniteScroll } from 'antd-mobile';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import useCardList from '../../hooks/useCardList';
import BillCard from '../bills/BillCard';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

/** 按租约滚动加载所有账单，点击查看明细、收款核销与变更历史。 */
export default function LeaseBillsTab({ leaseId }: { leaseId: string }) {
  const billsQuery = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    { leaseId, pageSize: 20 },
  );
  const bills = billsQuery.data?.data.items ?? [];
  return (
    <div className={layoutStyles.page}>
      <section>
        <div className={layoutStyles.detailListHeading}>
          <h2>租约账单</h2>
          <span className={metricStyles.metricLabel}>
            {billsQuery.data?.data.total ?? 0} 张
          </span>
        </div>
        <AsyncContent
          loading={billsQuery.isLoading}
          error={billsQuery.isFetchNextPageError ? null : billsQuery.error}
          empty={!bills.length}
          onRetry={() => void billsQuery.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {bills.map((bill) => (
              <BillCard key={bill.id} bill={bill} />
            ))}
          </div>
        </AsyncContent>
        {!!billsQuery.data?.data.items.length && (
          <InfiniteScroll
            key={billsQuery.listKey}
            hasMore={billsQuery.hasNextPage}
            loadMore={billsQuery.loadMore}
          />
        )}
      </section>
    </div>
  );
}

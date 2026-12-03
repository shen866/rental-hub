import { InfiniteScroll } from 'antd-mobile';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import ResponsivePopup from '../../components/ResponsivePopup';
import useCardList from '../../hooks/useCardList';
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
  const billsQuery = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    { leaseId, pageSize: 20 },
  );
  const bills = billsQuery.data?.data.items ?? [];
  return (
    <ResponsivePopup detail label="账单流水" onClose={onClose}>
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>账单流水</h2>
        {billsQuery.data && (
          <p className={popupStyles.popupSubtitle}>
            共 {billsQuery.data.data.total} 张账单
          </p>
        )}
        <AsyncContent
          loading={billsQuery.isLoading}
          error={billsQuery.isFetchNextPageError ? null : billsQuery.error}
          empty={!bills.length}
          emptyDescription="该租约暂无账单"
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
      </div>
    </ResponsivePopup>
  );
}

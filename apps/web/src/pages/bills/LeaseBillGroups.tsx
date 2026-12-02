import { InfiniteScroll, Toast } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import {
  getBillsControllerLeaseGroupsQueryKey,
  billsControllerLeaseGroups,
  type LeaseBillGroupDto,
} from '@rental-hub/api-client';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent';
import LeaseBillGroupCard from './LeaseBillGroupCard';
import { buildBillShareText } from './bill-share';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 20;

/** 按租约合并展示未结账单，并支持收款后按账期自动分摊。 */
export default function LeaseBillGroups({ canManage }: { canManage: boolean }) {
  const navigate = useNavigate();
  const query = useCardList(
    billsControllerLeaseGroups,
    getBillsControllerLeaseGroupsQueryKey,
    {
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: true } },
  );
  const groups = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  function collectBills(group: LeaseBillGroupDto) {
    const params = new URLSearchParams();
    for (const bill of group.unsettled) {
      if ((bill.confirmedAmount ?? bill.totalAmount ?? 0) > bill.paidAmount)
        params.append('billId', bill.id);
    }
    void navigate({
      pathname: `/leases/${group.leaseId}/collect`,
      search: params.toString(),
    });
  }
  const shareBill = async (group: LeaseBillGroupDto) => {
    const text = buildBillShareText(group);
    try {
      if (navigator.share) {
        await navigator.share({ title: '租金账单', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      Toast.show({ icon: 'success', content: '账单已复制，可粘贴到微信' });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      Toast.show({ icon: 'fail', content: '分享失败，请检查浏览器权限' });
    }
  };

  return (
    <>
      <div className={layoutStyles.listContent}>
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!groups.length}
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {groups.map((group) => (
              <LeaseBillGroupCard
                key={group.leaseId}
                group={group}
                onShare={canManage ? shareBill : undefined}
                onCollect={canManage ? collectBills : undefined}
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
      </div>
    </>
  );
}

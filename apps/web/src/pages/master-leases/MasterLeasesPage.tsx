import { InfiniteScroll, List } from 'antd-mobile';
import {
  getMasterLeasesControllerListQueryKey,
  masterLeasesControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import useCardList from '../../hooks/useCardList';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { formatDate, formatMoney } from '../../lib/format';
import { rentAmountLabels } from './rent-amount-label';
import { masterLeaseStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';

/** 允许独立获授权的岗位从合同列表进入详情，无需先读取公寓档案。 */
export default function MasterLeasesPage() {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { pageSize: 20 },
    { query: { enabled: canView } },
  );
  const items = list.data?.data.items ?? [];
  return (
    <PrimaryPageLayout title="拿房合同">
      {!canView ? (
        <p>当前账号没有查看拿房合同的权限。</p>
      ) : (
        <>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            onRetry={() => void list.refetch()}
            empty={!items.length}
            emptyDescription="暂无拿房合同"
          >
            <List className="continuous-list continuous-list-native card-frame">
              {items.map((lease) => (
                <List.Item
                  key={lease.id}
                  className="continuous-list-row"
                  arrow
                  extra={
                    lease.isTerminating
                      ? '清退中'
                      : masterLeaseStatusLabels[lease.status]
                  }
                  description={
                    <>
                      <div className="text-ui-body text-ink">
                        {rentAmountLabels[lease.rentCycle]}{' '}
                        <strong>{formatMoney(lease.rentAmount)}</strong> ·
                        付款日 {lease.paymentDay} 日
                      </div>
                      {formatDate(lease.startDate) +
                        ' 至 ' +
                        (lease.endDate ? formatDate(lease.endDate) : '不定期')}
                    </>
                  }
                  onClick={() => void navigate('/master-leases/' + lease.id)}
                >
                  {[lease.apartment?.name, lease.landlord?.name]
                    .filter(Boolean)
                    .join(' · ') || '拿房合同'}
                </List.Item>
              ))}
            </List>
          </AsyncContent>
          {list.hasNextPage && (
            <InfiniteScroll
              key={list.listKey}
              hasMore
              loadMore={list.loadMore}
            />
          )}
        </>
      )}
    </PrimaryPageLayout>
  );
}

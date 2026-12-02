import { Button, InfiniteScroll } from 'antd-mobile';
import { FileOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  getMasterLeasesControllerListQueryKey,
  masterLeasesControllerList,
  type Apartment,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import useCardList from '../../hooks/useCardList';
import { hasPermission } from '../../lib/permissions';
import ApartmentMasterLeaseCard from './ApartmentMasterLeaseCard';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 20;

/** 列出当前公寓的合同，支持录入合同及打开详情。 */
export default function ApartmentMasterLeases({
  apartment,
}: {
  apartment: Apartment;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const canSign =
    hasPermission(user, 'master_lease:manage') &&
    hasPermission(user, 'landlord:view');
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { apartmentId: apartment.id, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const leases = list.data?.data.items ?? [];
  const canRecord =
    canSign &&
    apartment.status !== 'OPERATING' &&
    (!canView ||
      (list.isSuccess &&
        !leases.some(
          (item) => item.status === 'ACTIVE' || item.isTerminating,
        )));

  return (
    <section aria-label="拿房合同" className={layoutStyles.listContent}>
      {canRecord && (
        <div className={layoutStyles.pageActions}>
          <Button
            size="small"
            color="primary"
            onClick={() =>
              void navigate(`/apartments/${apartment.id}/contracts/new`)
            }
          >
            <FileOutline aria-hidden="true" />
            录入合同
          </Button>
        </div>
      )}
      {canView ? (
        <AsyncContent
          loading={list.isLoading}
          error={list.isFetchNextPageError ? null : list.error}
          empty={!leases.length}
          emptyDescription="该公寓暂无拿房合同。"
          onRetry={() => void list.refetch()}
        >
          <div className={layoutStyles.listContent}>
            {leases.map((lease) => (
              <ApartmentMasterLeaseCard
                key={lease.id}
                lease={lease}
                isCurrent={apartment.currentMasterLeaseId === lease.id}
              />
            ))}
          </div>
          {list.hasNextPage && !!list.data?.data.items.length && (
            <InfiniteScroll
              key={list.listKey}
              hasMore={list.hasNextPage}
              loadMore={list.loadMore}
            />
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有查看拿房合同的权限。</p>
      )}
    </section>
  );
}

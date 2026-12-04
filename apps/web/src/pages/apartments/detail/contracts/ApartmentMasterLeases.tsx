import { Button, InfiniteScroll, List } from 'antd-mobile';
import { FileOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  getMasterLeasesControllerListQueryKey,
  masterLeasesControllerList,
  useMasterLeasesControllerGetById,
  type Apartment,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../../hooks/useCardList';
import { hasPermission } from '../../../../lib/permissions';
import MasterLeaseDetails from '../../../master-leases/detail/MasterLeaseDetails';
import { formatDate, formatMoney } from '../../../../lib/format';
import { masterLeaseStatusLabels } from '../../../../lib/labels';

const PAGE_SIZE = 20;

/** 展示当前合同的条款与可用操作，并在底部按页加载历史合同。 */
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
  const currentId = apartment.currentMasterLeaseId;
  const current = useMasterLeasesControllerGetById(currentId ?? '', {
    query: { enabled: canView && !!currentId },
  });
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { apartmentId: apartment.id, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const leases = list.data?.data.items ?? [];
  const history = leases.filter((lease) => lease.id !== currentId);
  const canRecord =
    canSign &&
    apartment.status !== 'OPERATING' &&
    (!canView ||
      (list.isSuccess &&
        !leases.some(
          (item) => item.status === 'ACTIVE' || item.isTerminating,
        )));

  return (
    <section aria-label="拿房合同" className="flex flex-col gap-3">
      {canRecord && (
        <div
          className="[--field-trigger-text-margin-inline-end:auto] [--metric-label-margin-inline-end:auto] flex
          items-center justify-end gap-2 min-h-11"
        >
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
        <>
          <AsyncContent
            loading={current.isLoading}
            error={current.error}
            empty={!current.data?.data}
            emptyDescription="该公寓暂无当前拿房合同。"
            onRetry={() => void current.refetch()}
          >
            {current.data?.data && (
              <MasterLeaseDetails
                key={currentId}
                lease={current.data.data}
                isCurrent
              />
            )}
          </AsyncContent>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            onRetry={() => void list.refetch()}
          >
            {history.length > 0 && (
              <List className="[:root_&]:[--border-top:none]" header="历史合同">
                {history.map((lease) => (
                  <List.Item
                    key={lease.id}
                    onClick={() => void navigate(`/master-leases/${lease.id}`)}
                    description={`每期租金 ${formatMoney(lease.rentAmount)} · 房东 ${lease.landlord?.name ?? '—'}`}
                    extra={
                      lease.isTerminating
                        ? '清退中'
                        : masterLeaseStatusLabels[lease.status]
                    }
                  >
                    {formatDate(lease.startDate)} 至 {formatDate(lease.endDate)}
                  </List.Item>
                ))}
              </List>
            )}
            {list.hasNextPage && (
              <InfiniteScroll
                key={list.listKey}
                hasMore={list.hasNextPage}
                loadMore={list.loadMore}
              />
            )}
          </AsyncContent>
        </>
      ) : (
        <p>当前账号没有查看拿房合同的权限。</p>
      )}
    </section>
  );
}

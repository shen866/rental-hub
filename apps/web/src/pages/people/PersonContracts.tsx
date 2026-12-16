import { Card, InfiniteScroll, List } from 'antd-mobile';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  getLeasesControllerListQueryKey,
  getMasterLeasesControllerListQueryKey,
  leasesControllerList,
  masterLeasesControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { leaseStatusLabels, masterLeaseStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';

/** 按档案 ID 分页列出关联合同，包含历史合同，点选可查看条款。 */
export default function PersonContracts({
  kind,
  personId,
}: {
  kind: 'tenant' | 'landlord';
  personId: string;
}) {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const tenant = kind === 'tenant';
  const canView = hasPermission(
    user,
    tenant ? 'lease:view' : 'master_lease:view',
  );
  const leases = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    { tenantId: personId, pageSize: 20 },
    { query: { enabled: tenant && canView } },
  );
  const masterLeases = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { landlordId: personId, pageSize: 20 },
    { query: { enabled: !tenant && canView } },
  );
  const list = tenant ? leases : masterLeases;
  const contracts = tenant
    ? leases.data?.data.items.map((lease) => ({
        id: lease.id,
        title:
          [lease.room?.apartment?.name, lease.room?.roomNo]
            .filter(Boolean)
            .join(' · ') || lease.ref,
        ref: lease.ref,
        startDate: lease.startDate,
        endDate: lease.endDate,
        status: leaseStatusLabels[lease.status] ?? lease.status,
      }))
    : masterLeases.data?.data.items.map((lease) => ({
        id: lease.id,
        title: lease.apartment?.name ?? '拿房合同',
        ref: '',
        startDate: lease.startDate,
        endDate: lease.endDate,
        status: lease.isTerminating
          ? '清退中'
          : (masterLeaseStatusLabels[lease.status] ?? lease.status),
      }));
  const label = tenant ? '租约' : '拿房合同';

  return (
    <Card
      className="card-frame [--adm-card-header-border-width:1px]"
      bodyClassName={canView && contracts?.length ? 'py-0' : undefined}
      title={<h2>关联{label}</h2>}
      extra={canView && list.data ? `共 ${list.data.data.total} 份` : undefined}
    >
      {canView ? (
        <AsyncContent
          loading={list.isLoading}
          error={list.isFetchNextPageError ? null : list.error}
          onRetry={() => void list.refetch()}
          empty={!contracts?.length}
          emptyDescription={`暂无关联${label}`}
        >
          <List className="[--border-top:none] [--border-bottom:none] [--border-inner:1px_dashed_var(--line)]">
            {contracts?.map((contract) => (
              <List.Item
                key={contract.id}
                extra={contract.status}
                description={[
                  contract.ref,
                  `${formatDate(contract.startDate)} 至 ${contract.endDate ? formatDate(contract.endDate) : '不定期'}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() =>
                  void navigate(
                    `/${tenant ? 'leases' : 'master-leases'}/${contract.id}`,
                  )
                }
              >
                {contract.title}
              </List.Item>
            ))}
          </List>
          {list.hasNextPage && (
            <InfiniteScroll
              key={list.listKey}
              hasMore={list.hasNextPage}
              loadMore={list.loadMore}
            />
          )}
        </AsyncContent>
      ) : (
        <p className="meta-text">当前账号没有查看{label}的权限。</p>
      )}
    </Card>
  );
}

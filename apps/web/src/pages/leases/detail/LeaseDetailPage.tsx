import usePageState from '../../../hooks/usePageState';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, Toast } from 'antd-mobile';
import {
  useLeasesControllerGetById,
  useLeasesControllerRemove,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import { getErrorMessage } from '../../../lib/format';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import LeaseStatements from './bills/LeaseStatements';
import LeaseWorkbench from './workbench/LeaseWorkbench';
import LeaseContractsSection from './info/LeaseContractsSection';
import LeaseContractInfoSection from './info/LeaseContractInfoSection';
import LeaseTenantProfile from './info/LeaseTenantProfile';

const leaseTabs = [
  { key: 'workbench', title: '租约工作台' },
  { key: 'info', title: '租约信息' },
];

/** 默认打开租约工作台，按权限展示账单流水页签。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useBusinessNavigate();
  const { user, apartment } = useAuth();
  const cache = useQueryClient();
  const [requestedTab, setRequestedTab] = usePageState(
    'requestedTab',
    () => searchParams.get('tab') ?? 'workbench',
  );

  const canView = hasPermission(user, 'lease:view');

  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });

  const remove = useLeasesControllerRemove({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '租约已删除' });
        await navigate('/leases', { replace: true });
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  const canDelete = hasPermission(user, 'data:purge');
  const canManage = hasPermission(user, 'lease:manage');
  const tabs = hasPermission(user, 'bill:view')
    ? [...leaseTabs, { key: 'bills', title: '账单流水' }]
    : leaseTabs;
  const selectedTab =
    tabs.find(({ key }) => key === requestedTab) ?? leaseTabs[0];
  const activeTab = selectedTab.key;
  const lease = query.data?.data as LeaseDetailResponseDto | undefined;
  const canEditTenant =
    canManage &&
    !!lease &&
    lease.status !== 'TERMINATED' &&
    !lease.managementHandoverId;
  const title = lease
    ? apartment
      ? `${lease.room?.roomNo ?? '房间'} · ${lease.tenant?.name ?? '租客'}`
      : `${lease.room?.apartment?.name ?? '公寓'} ${lease.room?.roomNo ?? '房间'} · ${lease.tenant?.name ?? '租客'}`
    : '租约详情';
  const showTabs = canView && !!lease && !query.isLoading && !query.isError;

  async function handleDelete() {
    if (!lease || remove.isPending) return;
    if (
      await confirmDeletion(
        `永久删除「${title}」的租约？`,
        (apartment
          ? '公寓「' + apartment.name + ' · ' + apartment.address + '」内，'
          : '') +
          '合同附件、账单、收退款、押金、抄表、退房结算及续租生成的后续租约将一起删除，无法恢复。',
      )
    )
      remove.mutate({ id: lease.id });
  }

  if (!canView) {
    return (
      <DetailPageLayout inShell title={title} back="/leases">
        <Card
          className="card-frame"
          headerClassName="section-heading"
          title={<h2>合同详情</h2>}
        >
          <p className="supporting-text">当前账号没有查看租约的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout
      inShell
      title={title}
      back="/leases"
      tabs={
        showTabs
          ? {
              label: `${title}页签`,
              items: tabs,
              activeKey: activeTab,
              onChange: setRequestedTab,
            }
          : undefined
      }
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!lease}
        onRetry={() => void query.refetch()}
      >
        {lease && activeTab === 'workbench' && <LeaseWorkbench lease={lease} />}
        {lease && activeTab === 'info' && (
          <div className="page-sections">
            {lease.tenant && (
              <LeaseTenantProfile
                tenant={lease.tenant}
                canManage={canEditTenant}
              />
            )}
            <LeaseContractInfoSection lease={lease} />
            <LeaseContractsSection
              leaseId={lease.id}
              contracts={lease.contracts}
              canUpload={canManage}
              canDelete={hasPermission(user, 'contract_photo:delete')}
            />
            {canDelete &&
              !lease.transferFromLeaseId &&
              !lease.transferSuccessorId && (
                <Button
                  size="middle"
                  color="danger"
                  fill="none"
                  className="self-end touch-action-button"
                  loading={remove.isPending}
                  disabled={remove.isPending}
                  onClick={() => void handleDelete()}
                >
                  删除租约
                </Button>
              )}
          </div>
        )}
        {lease && activeTab === 'bills' && (
          <LeaseStatements leaseId={lease.id} />
        )}
      </AsyncContent>
    </DetailPageLayout>
  );
}

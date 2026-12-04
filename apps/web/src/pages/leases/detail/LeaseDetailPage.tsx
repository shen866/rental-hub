import { useParams, useSearchParams } from 'react-router-dom';
import { Card } from 'antd-mobile';
import {
  useLeasesControllerGetById,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import LeaseStatements from './bills/LeaseStatements';
import LeaseWorkbench from './workbench/LeaseWorkbench';
import LeaseContractsSection from './info/LeaseContractsSection';
import LeaseContractInfoSection from './info/LeaseContractInfoSection';
import LeaseTenantProfile from './info/LeaseTenantProfile';
import cardStyles from '../../../styles/card.module.css';
import layoutStyles from '../../../styles/layout.module.css';

const leaseTabs = [
  { key: 'workbench', title: '租约工作台' },
  { key: 'info', title: '租约信息' },
];

/** 默认打开租约工作台，按权限展示账单流水页签。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const canView = hasPermission(user, 'lease:view');

  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });

  const canManage = hasPermission(user, 'lease:manage');
  const tabs = hasPermission(user, 'bill:view')
    ? [...leaseTabs, { key: 'bills', title: '账单流水' }]
    : leaseTabs;
  const requestedTab = searchParams.get('tab');
  const activeTab =
    tabs.find(({ key }) => key === requestedTab)?.key ?? 'workbench';
  const lease = query.data?.data as LeaseDetailResponseDto | undefined;
  const title = lease
    ? `${lease.room?.apartment?.name ?? '公寓'} ${lease.room?.roomNo ?? '房间'} · ${lease.tenant?.name ?? '租客'}`
    : '租约详情';

  function changeTab(key: string) {
    const next = new URLSearchParams(searchParams);
    next.set('tab', key);
    setSearchParams(next, { replace: true });
  }

  if (!canView) {
    return (
      <DetailPageLayout title={title} back="/leases">
        <Card
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={<h2>合同详情</h2>}
        >
          <p className={layoutStyles.emptyHint}>当前账号没有查看租约的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout
      title={title}
      back="/leases"
      tabs={
        lease && !query.isLoading && !query.isError
          ? { items: tabs, activeKey: activeTab, onChange: changeTab }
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
          <div className={layoutStyles.page}>
            {lease.tenant && (
              <LeaseTenantProfile tenant={lease.tenant} canManage={canManage} />
            )}
            <LeaseContractInfoSection lease={lease} />
            <LeaseContractsSection
              leaseId={lease.id}
              contracts={lease.contracts}
              canUpload={canManage}
              canDelete={hasPermission(user, 'contract_photo:delete')}
            />
          </div>
        )}
        {lease && activeTab === 'bills' && (
          <LeaseStatements leaseId={lease.id} />
        )}
      </AsyncContent>
    </DetailPageLayout>
  );
}

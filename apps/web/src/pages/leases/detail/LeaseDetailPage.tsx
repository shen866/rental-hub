import { useParams, useSearchParams } from 'react-router-dom';
import { useRef, useState } from 'react';
import { Card, Tabs } from 'antd-mobile';
import {
  useLeasesControllerGetById,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageFrame from '../../../components/DetailPageFrame/DetailPageFrame';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { useScrolledPastHeader } from '../../../hooks/useScrolledPastHeader';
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
  const { user } = useAuth();
  const [requestedTab, setRequestedTab] = useState(
    () => searchParams.get('tab') ?? 'workbench',
  );
  const headerRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  const canView = hasPermission(user, 'lease:view');

  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });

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
    ? `${lease.room?.apartment?.name ?? '公寓'} ${lease.room?.roomNo ?? '房间'} · ${lease.tenant?.name ?? '租客'}`
    : '租约详情';
  const showTabs = canView && !!lease && !query.isLoading && !query.isError;
  const tabsAboveHeader = useScrolledPastHeader(headerRef, tabsRef, showTabs);

  if (!canView) {
    return (
      <DetailPageFrame title={title} back="/leases">
        <Card
          className="card-frame"
          headerClassName="section-heading"
          title={<h2>合同详情</h2>}
        >
          <p className="supporting-text">当前账号没有查看租约的权限。</p>
        </Card>
      </DetailPageFrame>
    );
  }

  return (
    <DetailPageFrame
      title={title}
      back="/leases"
      headerRef={headerRef}
      subtitle={tabsAboveHeader ? selectedTab.title : undefined}
    >
      {showTabs && (
        <div ref={tabsRef}>
          <Tabs
            className="content-tabs"
            aria-label={`${title}页签`}
            activeKey={activeTab}
            onChange={setRequestedTab}
          >
            {tabs.map(({ key, title }) => (
              <Tabs.Tab className="tab-item" key={key} title={title} />
            ))}
          </Tabs>
        </div>
      )}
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
          </div>
        )}
        {lease && activeTab === 'bills' && (
          <LeaseStatements leaseId={lease.id} />
        )}
      </AsyncContent>
    </DetailPageFrame>
  );
}

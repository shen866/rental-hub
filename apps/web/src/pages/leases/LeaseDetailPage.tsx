import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card } from 'antd-mobile';
import {
  useLeasesControllerGetById,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseWorkbench from './LeaseWorkbench';
import LeaseContractsSection from './LeaseContractsSection';
import LeaseContractInfoSection from './LeaseContractInfoSection';
import LeaseTenantProfile from './LeaseTenantProfile';
import ReadingHistoryList from '../meter-readings/ReadingHistoryList';
import LeaseBillsTab from './LeaseBillsTab';
import cardStyles from '../../styles/card.module.css';
import layoutStyles from '../../styles/layout.module.css';

const tabs = [
  { key: 'workbench', title: '租约工作台' },
  { key: 'info', title: '租约信息' },
  { key: 'bills', title: '账单流水' },
  { key: 'readings', title: '抄表记录' },
];

/** 默认打开租约工作台，按页签查阅合同档案、账单和抄表记录。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState('workbench');

  const canView = hasPermission(user, 'lease:view');

  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });

  const canManage = hasPermission(user, 'lease:manage');
  const canViewBills = hasPermission(user, 'bill:view');
  const lease = query.data?.data as LeaseDetailResponseDto | undefined;
  const title = lease
    ? `${lease.room?.apartment?.name ?? '公寓'} ${lease.room?.roomNo ?? '房间'} · ${lease.tenant?.name ?? '租客'}`
    : '租约详情';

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
          ? { items: tabs, activeKey: activeTab, onChange: setActiveTab }
          : undefined
      }
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!lease}
        onRetry={() => void query.refetch()}
      >
        {lease && (
          <>
            {activeTab === 'workbench' ? (
              <LeaseWorkbench
                lease={lease}
                onViewBills={() => setActiveTab('bills')}
              />
            ) : activeTab === 'info' ? (
              <div className={layoutStyles.page}>
                {lease.tenant && (
                  <LeaseTenantProfile
                    tenant={lease.tenant}
                    canManage={canManage}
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
            ) : canViewBills && activeTab === 'readings' ? (
              <ReadingHistoryList
                filters={{ leaseId: lease.id }}
                emptyDescription="该租约暂无历史抄表记录"
              />
            ) : canViewBills ? (
              <LeaseBillsTab leaseId={lease.id} />
            ) : (
              <Card className={cardStyles.card}>
                <p className={layoutStyles.emptyHint}>
                  当前账号没有查看
                  {activeTab === 'readings' ? '抄表记录' : '账单流水'}的权限。
                </p>
              </Card>
            )}
          </>
        )}
      </AsyncContent>
    </DetailPageLayout>
  );
}

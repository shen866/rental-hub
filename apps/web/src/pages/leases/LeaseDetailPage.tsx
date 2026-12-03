import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card, Button, Dialog, Toast } from 'antd-mobile';
import {
  useLeasesControllerVoid,
  useLeasesControllerGetById,
} from '@rental-hub/api-client';
import ContractCheckouts from '../checkouts/ContractCheckouts';
import AsyncContent from '../../components/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout';
import { formatDate, getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseChargesSection from './LeaseChargesSection';
import LeaseRenewPopup from './LeaseRenewPopup';
import LeaseTerminatePopup from './LeaseTerminatePopup';
import LeaseTransferPopup from './LeaseTransferPopup';
import LeaseContractsSection from './LeaseContractsSection';
import LeaseQuickActions from './LeaseQuickActions';
import LeaseContractInfoSection from './LeaseContractInfoSection';
import LeaseTenantProfile from './LeaseTenantProfile';
import ReadingHistoryList from '../meter-readings/ReadingHistoryList';
import LeaseBillsTab from './LeaseBillsTab';
import LeaseCheckoutPlanSection from './LeaseCheckoutPlanSection';
import cardStyles from '../../styles/card.module.css';
import recordStyles from '../../styles/record.module.css';
import layoutStyles from '../../styles/layout.module.css';

const tabs = [
  { key: 'info', title: '租约信息' },
  { key: 'bills', title: '账单流水' },
  { key: 'readings', title: '抄表记录' },
];

type Action = 'renew' | 'terminate' | 'transfer' | null;

/** 租约详情分栏展示合同信息、账单流水与抄表记录，保留合同办理的状态约束。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();

  const [action, setAction] = useState<Action>(null);
  const [activeTab, setActiveTab] = useState('info');

  const canView = hasPermission(user, 'lease:view');

  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });

  const voidMutation = useLeasesControllerVoid({
    mutation: {
      onSuccess: () => {
        void query.refetch();
        Toast.show('租约已作废');
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewDeposits = hasPermission(user, 'deposit:view');
  const lease = query.data?.data as
    import('@rental-hub/api-client').LeaseDetailResponseDto | undefined;
  const canRenewOrTerminate = [
    'ACTIVE',
    'PENDING_CHECKOUT',
    'RENEWING',
  ].includes(lease?.status ?? '');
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
            {activeTab === 'info' ? (
              <div className={layoutStyles.page}>
                {lease.checkoutPlan && (
                  <LeaseCheckoutPlanSection
                    leaseId={lease.id}
                    terminateDate={lease.checkoutPlan.terminateDate}
                    inspection={lease.checkoutPlan.inspection}
                    canManage={canManage}
                  />
                )}
                {['DRAFT', 'PENDING_PAYMENT'].includes(lease.status) &&
                  hasPermission(user, 'contract:void') && (
                    <Button
                      size="small"
                      color="danger"
                      loading={voidMutation.isPending}
                      onClick={async () => {
                        if (await Dialog.confirm({ content: '作废这份租约？' }))
                          voidMutation.mutate({ id: lease.id });
                      }}
                    >
                      作废租约
                    </Button>
                  )}
                <LeaseQuickActions
                  lease={lease}
                  canManage={canManage}
                  canViewRooms={canViewRooms}
                  canCollect={
                    canViewBills &&
                    lease.status !== 'HANDED_OVER' &&
                    lease.importHandover?.managementStatus !== 'STAGED' &&
                    hasPermission(user, 'payment:collect')
                  }
                  canManageBills={
                    canViewBills && hasPermission(user, 'bill:manage')
                  }
                  active={Boolean(canRenewOrTerminate)}
                  onAction={setAction}
                />
                <ContractCheckouts contract={{ leaseId: lease.id }} />
                {lease.tenant && (
                  <LeaseTenantProfile
                    tenant={lease.tenant}
                    canManage={canManage}
                  />
                )}
                <LeaseContractInfoSection
                  lease={lease}
                  canViewDeposits={canViewDeposits}
                />
                <LeaseContractsSection
                  leaseId={lease.id}
                  contracts={lease.contracts}
                  canManage={canManage}
                />
                {canViewBills && (
                  <LeaseChargesSection
                    canAdjustBills={
                      hasPermission(user, 'bill:manage') ||
                      hasPermission(user, 'bill:adjust')
                    }
                    leaseId={lease.id}
                    startDate={lease.startDate}
                    endDate={
                      lease.status === 'PENDING_CHECKOUT'
                        ? undefined
                        : lease.endDate?.slice(0, 10)
                    }
                    canManageBills={hasPermission(user, 'bill:manage')}
                    active={Boolean(canRenewOrTerminate)}
                  />
                )}
                {lease.amendments.length > 0 && (
                  <section>
                    <div className={layoutStyles.detailListHeading}>
                      <h2>合同变更记录</h2>
                    </div>
                    <div className={recordStyles.recordList}>
                      {lease.amendments.map((item) => (
                        <div className={recordStyles.recordRow} key={item.id}>
                          <div className={recordStyles.recordRowTitle}>
                            {formatDate(item.createdAt)}
                          </div>
                          <p className={recordStyles.recordRowDescription}>
                            合同条款已变更，历史版本已保留。
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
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
      {lease && canManage && (
        <>
          <LeaseRenewPopup
            lease={lease}
            visible={action === 'renew'}
            onClose={() => setAction(null)}
          />
          <LeaseTerminatePopup
            lease={lease}
            visible={action === 'terminate'}
            onClose={() => setAction(null)}
          />
          <LeaseTransferPopup
            lease={lease}
            visible={action === 'transfer'}
            onClose={() => setAction(null)}
          />
        </>
      )}
    </DetailPageLayout>
  );
}

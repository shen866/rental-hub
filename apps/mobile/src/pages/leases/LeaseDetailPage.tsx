import LeaseChargesSection from './LeaseChargesSection';
import { Button, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useCheckoutsControllerList,
  useLeasesControllerGetById,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import Section from '../../components/Section';
import { formatDate } from '../../lib/format';
import LeaseEditPopup from './LeaseEditPopup';
import LeaseRenewPopup from './LeaseRenewPopup';
import LeaseTerminatePopup from './LeaseTerminatePopup';
import LeaseTransferPopup from './LeaseTransferPopup';
import LeaseContractsSection from './LeaseContractsSection';
import LeaseQuickActions from './LeaseQuickActions';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

import LeaseContractInfoSection from './LeaseContractInfoSection';
import LeaseBillsTab from './LeaseBillsTab';

type Action = 'edit' | 'renew' | 'terminate' | 'transfer' | null;

/** 租约详情按信息与账单流水分栏，保留合同办理的状态约束。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const [action, setAction] = useState<Action>(null);
  const [activeTab, setActiveTab] = useState('info');
  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });
  const lease = query.data?.data as
    import('@rental-hub/api-client').LeaseDetailResponseDto | undefined;
  const checkoutsQuery = useCheckoutsControllerList(
    { status: 'INSPECTED', pageSize: 100 },
    { query: { enabled: canView && lease?.isTerminating } },
  );
  const pendingCheckout = checkoutsQuery.data?.data.items.find(
    (checkout) => checkout.leaseId === id,
  );
  const canUpdate = lease?.status === 'ACTIVE' || lease?.status === 'RENEWING';
  const canRenewOrTerminate =
    !lease?.isTerminating &&
    ['ACTIVE', 'PENDING_CHECKOUT', 'RENEWING'].includes(lease?.status ?? '');
  const pageHeader = (
    <PageHeader
      title={
        lease
          ? `${lease.room?.apartment?.name ?? '公寓'} ${lease.room?.roomNo ?? '房间'} · ${lease.tenant?.name ?? '租客'}`
          : '租约详情'
      }
      sticky
      back={'/leases'}
    />
  );

  if (!canView) {
    return (
      <div className="page">
        {pageHeader}
        <Section title="合同详情">
          <p className="empty-hint">当前账号没有查看租约的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      {pageHeader}
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!lease}
        onRetry={() => void query.refetch()}
      >
        {lease && (
          <>
            <Tabs
              className="mobile-tabs"
              activeKey={activeTab}
              onChange={setActiveTab}
            >
              <Tabs.Tab title="租约信息" key="info" />
              <Tabs.Tab title="账单流水" key="bills" />
            </Tabs>
            {activeTab === 'info' ? (
              <div className="page">
                <LeaseQuickActions
                  lease={lease}
                  canManage={canManage}
                  canViewRooms={canViewRooms}
                  canManageBills={
                    canViewBills && hasPermission(user, 'bill:manage')
                  }
                  active={Boolean(canRenewOrTerminate)}
                  canUpdate={canUpdate}
                  onAction={setAction}
                />
                <LeaseContractInfoSection lease={lease} />
                {canViewBills && (
                  <LeaseChargesSection
                    leaseId={lease.id}
                    startDate={lease.startDate}
                    canManageBills={hasPermission(user, 'bill:manage')}
                    active={Boolean(canRenewOrTerminate)}
                  />
                )}
                {canManage && lease.isTerminating && (
                  <Section title="退租进度">
                    <p className="empty-hint">
                      退租已发起，当前合同等待验收结算。结算完成后将自动更新合同与房间状态。
                    </p>
                    <Button
                      block
                      color="primary"
                      loading={checkoutsQuery.isLoading}
                      onClick={() => {
                        if (pendingCheckout) {
                          void navigate(`/checkouts/${pendingCheckout.id}`);
                        } else {
                          void checkoutsQuery.refetch();
                        }
                      }}
                    >
                      {pendingCheckout
                        ? '办理退租结算'
                        : '重新加载待结算验收单'}
                    </Button>
                  </Section>
                )}
                <LeaseContractsSection
                  leaseId={lease.id}
                  contracts={lease.contracts}
                  canManage={canManage}
                />
                {lease.amendments.length > 0 && (
                  <Section title="合同变更记录">
                    <div className="record-list">
                      {lease.amendments.map((item) => (
                        <div className="record-row" key={item.id}>
                          <div className="record-row-title">
                            {formatDate(item.createdAt)}
                          </div>
                          <div className="record-row-description">
                            合同条款已变更，历史版本已保留。
                          </div>
                        </div>
                      ))}
                    </div>
                  </Section>
                )}
              </div>
            ) : canViewBills ? (
              <LeaseBillsTab leaseId={lease.id} />
            ) : (
              <Section title="账单流水">
                <p className="empty-hint">当前账号没有查看账单流水的权限。</p>
              </Section>
            )}
          </>
        )}
      </AsyncContent>
      {lease && canManage && (
        <>
          <LeaseEditPopup
            lease={lease}
            visible={action === 'edit'}
            onClose={() => setAction(null)}
          />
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
    </div>
  );
}

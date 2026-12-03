import { useState } from 'react';
import {
  useBillsControllerLeaseGroups,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ContractCheckouts from '../checkouts/ContractCheckouts';
import LeaseChargesSection from './LeaseChargesSection';
import LeaseStatusSection from './LeaseStatusSection';
import { isCheckoutSettlementDue } from './lease';
import LeaseQuickActions from './LeaseQuickActions';
import LeaseFinancialSection from './LeaseFinancialSection';
import LeaseRenewPopup from './LeaseRenewPopup';
import LeaseTerminatePopup from './LeaseTerminatePopup';
import LeaseTransferPopup from './LeaseTransferPopup';
import layoutStyles from '../../styles/layout.module.css';

type Action = 'renew' | 'terminate' | 'transfer';

/** 集中办理当前租约的收费与合同办理操作。 */
export default function LeaseWorkbench({
  lease,
}: {
  lease: LeaseDetailResponseDto;
}) {
  const { user } = useAuth();
  const [action, setAction] = useState<Action | null>(null);
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewDeposits = hasPermission(user, 'deposit:view');
  const managed = lease.importHandover?.managementStatus !== 'STAGED';
  const canCollect =
    managed &&
    canViewBills &&
    lease.status !== 'HANDED_OVER' &&
    hasPermission(user, 'payment:collect');
  const canRenewOrTerminate =
    managed &&
    ['ACTIVE', 'PENDING_CHECKOUT', 'RENEWING'].includes(lease.status);
  const settlementDue =
    canRenewOrTerminate &&
    canManage &&
    isCheckoutSettlementDue(lease.checkoutPlan?.terminateDate);
  const receivables = useBillsControllerLeaseGroups(
    { leaseId: lease.id, pageSize: 1 },
    { query: { enabled: canCollect && !settlementDue } },
  );
  const collectible =
    canCollect && !settlementDue
      ? (receivables.data?.data.items[0]?.collectibleRemaining ?? 0)
      : 0;
  return (
    <div className={layoutStyles.page}>
      <LeaseStatusSection
        key={lease.id}
        lease={lease}
        canManage={canManage}
        collectible={collectible}
        onScheduleCheckout={() => setAction('terminate')}
      />
      <LeaseQuickActions
        lease={lease}
        canManage={canManage}
        canViewRooms={canViewRooms}
        showCollectShortcut={
          canCollect && canRenewOrTerminate && !settlementDue && !collectible
        }
        canManageBills={canViewBills && hasPermission(user, 'bill:manage')}
        active={canRenewOrTerminate}
        onAction={setAction}
      />
      <LeaseChargesSection
        lease={lease}
        canViewBills={canViewBills}
        canManageBills={hasPermission(user, 'bill:manage')}
        canAdjustBills={
          hasPermission(user, 'bill:manage') ||
          hasPermission(user, 'bill:adjust')
        }
        active={canRenewOrTerminate}
      />
      <LeaseFinancialSection lease={lease} canViewDeposits={canViewDeposits} />
      <ContractCheckouts contract={{ leaseId: lease.id }} />
      {canManage && (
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
    </div>
  );
}

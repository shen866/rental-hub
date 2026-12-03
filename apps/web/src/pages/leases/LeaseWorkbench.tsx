import { useState } from 'react';
import { Button, Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLeasesControllerVoid,
  type LeaseDetailResponseDto,
  getLeasesControllerGetByIdQueryKey,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ContractCheckouts from '../checkouts/ContractCheckouts';
import LeaseChargesSection from './LeaseChargesSection';
import LeaseCheckoutPlanSection from './LeaseCheckoutPlanSection';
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
  onViewBills,
}: {
  lease: LeaseDetailResponseDto;
  onViewBills: () => void;
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const voidMutation = useLeasesControllerVoid({
    mutation: {
      onSuccess: () => {
        void client.invalidateQueries({
          queryKey: getLeasesControllerGetByIdQueryKey(lease.id),
        });
        Toast.show('租约已作废');
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewDeposits = hasPermission(user, 'deposit:view');
  const canRenewOrTerminate = [
    'ACTIVE',
    'PENDING_CHECKOUT',
    'RENEWING',
  ].includes(lease.status);
  async function confirmVoid() {
    if (await Dialog.confirm({ content: '作废这份租约？' }))
      voidMutation.mutate({ id: lease.id });
  }
  return (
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
            disabled={voidMutation.isPending}
            onClick={() => void confirmVoid()}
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
        onViewBills={onViewBills}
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

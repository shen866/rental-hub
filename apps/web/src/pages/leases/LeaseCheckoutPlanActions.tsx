import { useLeasesControllerCancelCheckout } from '@rental-hub/api-client';
import { Button, Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { getErrorMessage } from '../../lib/format';
import { isCheckoutSettlementDue } from './lease';

/** 展示退租计划并提供取消、到期结算入口。 */
export default function LeaseCheckoutPlanActions({
  leaseId,
  terminateDate,
}: {
  leaseId: string;
  terminateDate: string;
}) {
  const navigate = useBusinessNavigate();
  const queryClient = useQueryClient();
  const cancel = useLeasesControllerCancelCheckout({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '退租已取消' });
        await queryClient.invalidateQueries();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  const settlementDue = isCheckoutSettlementDue(terminateDate);

  const confirmCancel = async () => {
    if (
      await Dialog.confirm({
        content: '确认取消退租？',
        confirmText: '取消退租',
        cancelText: '返回',
      })
    ) {
      cancel.mutate({ id: leaseId });
    }
  };

  return (
    <>
      <Button
        size="small"
        color="primary"
        disabled={!settlementDue || cancel.isPending}
        onClick={() => void navigate(`/leases/${leaseId}/checkout`)}
      >
        办理退房结算
      </Button>
      <Button
        size="small"
        color="danger"
        fill="outline"
        disabled={cancel.isPending}
        loading={cancel.isPending}
        onClick={() => void confirmCancel()}
      >
        取消退租
      </Button>
    </>
  );
}

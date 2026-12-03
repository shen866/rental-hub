import { useLeasesControllerCancelCheckout } from '@rental-hub/api-client';
import type { CheckoutInspectionDto } from '@rental-hub/api-client';
import { useState } from 'react';
import { Button, Dialog, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import SheetFormLayout from '../../components/SheetFormLayout';
import { getErrorMessage } from '../../lib/format';
import type { CheckoutSettlementFormValues } from '../checkouts/checkout-settlement';
import CheckoutSettleForm from '../checkouts/CheckoutSettleForm';
import { isCheckoutSettlementDue } from './lease';
import popupStyles from '../../styles/popup.module.css';

/** 展示退租计划并提供取消、到期结算入口。 */
export default function LeaseCheckoutPlanActions({
  leaseId,
  inspection,
  terminateDate,
}: {
  leaseId: string;
  inspection?: CheckoutInspectionDto;
  terminateDate: string;
}) {
  const location = useLocation();
  const state = location.state as {
    checkoutForm?: CheckoutSettlementFormValues;
    leaseId?: string;
  } | null;
  const resume = state?.leaseId === leaseId ? state.checkoutForm : undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(Boolean(resume));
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

  function close() {
    setOpen(false);
    if (resume)
      void navigate(location.pathname + location.search, {
        replace: true,
        state: null,
      });
  }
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
        onClick={() => setOpen(true)}
      >
        {inspection ? '继续退房结算' : '办理退房结算'}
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
      <Popup
        visible={open && settlementDue}
        onClose={close}
        onMaskClick={close}
        bodyClassName={popupStyles.bottomSheetBody}
        destroyOnClose
      >
        <SheetFormLayout title="办理退房结算" onClose={close}>
          <p>登记现场验收后，可在下一步逐笔收清历史账单并办理结算。</p>
          <CheckoutSettleForm
            resume={resume}
            inspection={inspection}
            leaseId={leaseId}
            onFinished={(id) => {
              setOpen(false);
              void navigate(`/checkouts/${id}`);
            }}
          />
        </SheetFormLayout>
      </Popup>
    </>
  );
}

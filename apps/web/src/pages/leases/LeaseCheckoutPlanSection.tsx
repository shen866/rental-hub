import { useLeasesControllerCancelCheckout } from '@rental-hub/api-client';
import type { CheckoutInspectionDto } from '@rental-hub/api-client';
import { useState } from 'react';
import { Button, Card, Dialog, Popup, Toast } from 'antd-mobile';
import { CheckOutline, CloseOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import SheetFormLayout from '../../components/SheetFormLayout';
import { formatDate, getErrorMessage } from '../../lib/format';
import type { CheckoutSettlementFormValues } from '../checkouts/checkout-settlement';
import CheckoutSettleForm from '../checkouts/CheckoutSettleForm';
import cardStyles from '../../styles/card.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 展示退租计划并提供取消、到期结算入口。 */
export default function LeaseCheckoutPlanSection({
  leaseId,
  inspection,
  terminateDate,
  canManage,
}: {
  leaseId: string;
  inspection?: CheckoutInspectionDto;
  terminateDate: string;
  canManage: boolean;
}) {
  const location = useLocation();
  const state = location.state as {
    checkoutForm?: CheckoutSettlementFormValues;
    leaseId?: string;
  } | null;
  const resume = state?.leaseId === leaseId ? state.checkoutForm : undefined;
  const [open, setOpen] = useState(Boolean(resume));
  function close() {
    setOpen(false);
    if (resume)
      void navigate(location.pathname + location.search, {
        replace: true,
        state: null,
      });
  }
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const businessToday = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Shanghai',
  });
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
    <Card
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>退租计划</h2>}
    >
      <p>约定退租日 {formatDate(terminateDate)}</p>
      {canManage && (
        <>
          <Button
            size="middle"
            block
            color="primary"
            disabled={terminateDate > businessToday || cancel.isPending}
            onClick={() => setOpen(true)}
          >
            <CheckOutline aria-hidden="true" />
            办理退租结算
          </Button>
          <Button
            size="middle"
            block
            color="danger"
            fill="outline"
            loading={cancel.isPending}
            onClick={() => void confirmCancel()}
          >
            <CloseOutline aria-hidden="true" />
            取消退租
          </Button>
          <Popup
            visible={open}
            onClose={close}
            onMaskClick={() => setOpen(false)}
            bodyClassName={popupStyles.bottomSheetBody}
            destroyOnClose
          >
            <SheetFormLayout title="办理退租结算" onClose={close}>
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
      )}
    </Card>
  );
}

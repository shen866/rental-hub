import type { CheckoutInspectionDto } from '@rental-hub/api-client';
import { useState } from 'react';
import { Dialog, Popup, Toast } from 'antd-mobile';
import { CheckOutline, CloseOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useLeasesControllerCancelCheckout } from '@rental-hub/api-client';
import { useSearchParams } from 'react-router-dom';
import ActionButton from '../../components/ActionButton';
import Section from '../../components/Section';
import { formatDate, getErrorMessage } from '../../lib/format';
import CheckoutSettleForm from '../checkouts/CheckoutSettleForm';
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
  const [open, setOpen] = useState(false);
  const [params, setParams] = useSearchParams();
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
    <Section title="退租计划">
      <p>约定退租日 {formatDate(terminateDate)}</p>
      {canManage && (
        <>
          <ActionButton
            icon={<CheckOutline />}
            block
            color="primary"
            disabled={terminateDate > businessToday || cancel.isPending}
            onClick={() => setOpen(true)}
          >
            办理退租结算
          </ActionButton>
          <ActionButton
            icon={<CloseOutline />}
            block
            color="danger"
            fill="outline"
            loading={cancel.isPending}
            onClick={() => void confirmCancel()}
          >
            取消退租
          </ActionButton>
          <Popup
            visible={open}
            onClose={() => setOpen(false)}
            onMaskClick={() => setOpen(false)}
            bodyClassName={popupStyles.bottomSheetBody}
            showCloseButton
            destroyOnClose
          >
            <div className={popupStyles.formPopup}>
              <h2 className={popupStyles.popupTitle}>办理退租结算</h2>
              <p>登记现场验收后，可在下一步逐笔收清历史账单并办理结算。</p>
              <CheckoutSettleForm
                inspection={inspection}
                leaseId={leaseId}
                onFinished={(id) => {
                  setOpen(false);
                  const next = new URLSearchParams(params);
                  next.set('checkout', id);
                  setParams(next, { replace: true });
                }}
              />
            </div>
          </Popup>
        </>
      )}
    </Section>
  );
}

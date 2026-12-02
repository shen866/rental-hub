import {
  UnorderedListOutline,
  RedoOutline,
  EditSOutline,
  CollectMoneyOutline,
  UndoOutline,
  StopOutline,
} from 'antd-mobile-icons';
import { Input, Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  canAdjustBillAmount,
  invalidateBillQueries,
  canCreateBillDifference,
  billVoidConfirmation,
  isBillAmountLocked,
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
} from '@rental-hub/api-client';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { useState } from 'react';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import MeterReadingPopup from './MeterReadingPopup';
import PaymentActionPopup from './PaymentActionPopup';
import BillAdjustmentPopup from './BillAdjustmentPopup';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

interface Props {
  bill: BillDetailResponseDto;
  canManage: boolean;
  canAdjust: boolean;
  canCollect: boolean;
  canMeter: boolean;
  canRefund: boolean;
  canVoid: boolean;
  canWriteOff: boolean;
  action: 'meter' | 'payment' | 'refund' | null;
  onAction: (action: 'meter' | 'payment' | 'refund' | null) => void;
}

/** 仅展示当前账单状态允许的操作。 */
export default function BillActions({
  bill,
  canManage,
  canAdjust,
  canCollect,
  canMeter,
  canRefund,
  canVoid,
  canWriteOff,
  action,
  onAction,
}: Props) {
  const [writingOff, setWritingOff] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const queryClient = useQueryClient();
  const retryBilling = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '已重新出账' });
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const voidMutation = useBillsControllerVoid({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '账单已作废' });
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const writeOffMutation = useBillsControllerWriteOff({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '账单尾款已核销' });
        setWritingOff(false);
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const collectible =
    ['UNPAID', 'PARTIAL', 'PENDING', 'WRITTEN_OFF'].includes(bill.status) &&
    bill.totalAmount > 0 &&
    bill.collectibleAmount > 0;
  const refundable =
    bill.refundAvailable > 0 &&
    (bill.status === 'REFUND_PENDING' ||
      (['SETTLEMENT', 'EXTRA'].includes(bill.source) && bill.totalAmount < 0));
  const voidable =
    bill.paidAmount === 0 &&
    !bill.adjustmentBills.some((item) => item.status !== 'VOID') &&
    ((bill.adjustmentType && bill.status === 'REFUND_PENDING') ||
      bill.status === 'UNPAID' ||
      bill.status === 'PENDING' ||
      (bill.status === 'PAID' && bill.totalAmount === 0));
  const writeOffable =
    ['UNPAID', 'PARTIAL'].includes(bill.status) &&
    bill.confirmedAmount > bill.paidAmount;
  const hasUtility = bill.category === 'UTILITY';
  const canRetryBilling =
    canManage &&
    bill.source !== 'HISTORY' &&
    hasUtility &&
    !isBillAmountLocked(bill) &&
    ((bill.adjustmentType && bill.status === 'REFUND_PENDING') ||
      bill.status === 'UNPAID' ||
      bill.status === 'PENDING');
  const adjustable =
    canAdjust && (canAdjustBillAmount(bill) || canCreateBillDifference(bill));
  const voidConfirmation = billVoidConfirmation(bill);

  return (
    <>
      <div
        className={`${layoutStyles.inlineActions} ${popupStyles.popupSection}`}
      >
        {canMeter && bill.status === 'PENDING' && (
          <Button
            size="small"
            color="primary"
            onClick={() => onAction('meter')}
          >
            <UnorderedListOutline aria-hidden="true" />
            录入水电读数
          </Button>
        )}
        {canRetryBilling && (
          <Button
            size="small"
            color="primary"
            fill="outline"
            loading={retryBilling.isPending}
            disabled={retryBilling.isPending}
            onClick={async () => {
              if (
                await Dialog.confirm({
                  content: '按已有抄表读数重新计算这张账单的水电金额？',
                })
              ) {
                retryBilling.mutate({ id: bill.id });
              }
            }}
          >
            <RedoOutline aria-hidden="true" />
            重新出账
          </Button>
        )}
        {adjustable && (
          <Button
            size="small"
            color="primary"
            fill="outline"
            onClick={() => setAdjusting(true)}
          >
            <EditSOutline aria-hidden="true" />
            {canCreateBillDifference(bill) ? '开具差额调整单' : '调整账单金额'}
          </Button>
        )}
        {canCollect && collectible && (
          <Button
            size="small"
            color="primary"
            fill={bill.status === 'PENDING' ? 'outline' : 'solid'}
            onClick={() => onAction('payment')}
          >
            <CollectMoneyOutline aria-hidden="true" />
            收款
          </Button>
        )}
        {canRefund && refundable && (
          <Button
            size="small"
            color="danger"
            onClick={() => onAction('refund')}
          >
            <UndoOutline aria-hidden="true" />
            登记退付
          </Button>
        )}
        {canVoid && voidable && (
          <Button
            size="small"
            color="danger"
            fill="outline"
            loading={voidMutation.isPending}
            disabled={voidMutation.isPending}
            onClick={async () => {
              await Dialog.confirm({
                title: voidConfirmation.title,
                content: (
                  <div className={layoutStyles.listContent}>
                    {voidConfirmation.effects.map((effect) => (
                      <p key={effect}>{effect}</p>
                    ))}
                  </div>
                ),
                confirmText: '确认作废',
                cancelText: '取消',
                onConfirm: async () => {
                  await voidMutation.mutateAsync({ id: bill.id });
                },
              });
            }}
          >
            <StopOutline aria-hidden="true" />
            作废账单
          </Button>
        )}
        {canWriteOff && writeOffable && (
          <Button
            size="small"
            color="danger"
            fill="outline"
            onClick={() => setWritingOff(true)}
          >
            <CollectMoneyOutline aria-hidden="true" />
            核销尾款
          </Button>
        )}
      </div>
      {canMeter && (
        <MeterReadingPopup
          bill={bill}
          visible={action === 'meter'}
          onClose={() => onAction(null)}
        />
      )}
      {writingOff && (
        <Popup
          visible
          onClose={() => setWritingOff(false)}
          onMaskClick={() => setWritingOff(false)}
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          destroyOnClose
        >
          <SheetFormLayout
            title="核销账单尾款"
            onClose={() => setWritingOff(false)}
          >
            <p className={popupStyles.popupSubtitle}>
              请确认这笔未收余额已无法收回，并填写原因。
            </p>
            <SheetForm
              onFinish={(values: { note: string }) =>
                writeOffMutation.mutate({
                  id: bill.id,
                  data: { note: values.note.trim() },
                })
              }
              submitAction={
                <Button
                  size="small"
                  color="danger"
                  type="submit"
                  loading={writeOffMutation.isPending}
                  disabled={writeOffMutation.isPending}
                >
                  <CollectMoneyOutline aria-hidden="true" />
                  确认核销
                </Button>
              }
            >
              <Form.Item
                name="note"
                label="核销原因"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input
                  className={fieldStyles.fieldInput}
                  placeholder="请说明尾款无法收回的原因"
                  maxLength={500}
                />
              </Form.Item>
            </SheetForm>
          </SheetFormLayout>
        </Popup>
      )}
      {((action === 'refund' && canRefund) ||
        (action === 'payment' && canCollect)) && (
        <PaymentActionPopup
          bill={bill}
          mode={action === 'refund' ? 'refund' : 'payment'}
          visible={action === 'payment' || action === 'refund'}
          onClose={() => onAction(null)}
        />
      )}
      {adjustable && (
        <BillAdjustmentPopup
          bill={bill}
          visible={adjusting}
          onClose={() => setAdjusting(false)}
        />
      )}
    </>
  );
}

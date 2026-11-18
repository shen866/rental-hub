import { Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { invalidateBillQueries } from './invalidate-bill-queries';
import { Input } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import {
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
} from '@rental-hub/api-client';
import { useState } from 'react';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import MeterReadingPopup from './MeterReadingPopup';
import PaymentActionPopup from './PaymentActionPopup';
import BillAdjustmentPopup from './BillAdjustmentPopup';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

interface Props {
  bill: BillDetailResponseDto;
  canManage: boolean;
  canVoid: boolean;
  canWriteOff: boolean;
  action: 'meter' | 'payment' | 'refund' | null;
  onAction: (action: 'meter' | 'payment' | 'refund' | null) => void;
  onChanged: () => void;
}

/** 仅展示当前账单状态允许的操作。 */
export default function BillActions({
  bill,
  canManage,
  canVoid,
  canWriteOff,
  action,
  onAction,
  onChanged,
}: Props) {
  const [writingOff, setWritingOff] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const queryClient = useQueryClient();
  const retryBilling = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '已重新出账' });
        onChanged();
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
        onChanged();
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
        onChanged();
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
    (bill.status === 'UNPAID' ||
      bill.status === 'PENDING' ||
      (bill.status === 'PAID' && bill.totalAmount === 0));
  const writeOffable =
    ['UNPAID', 'PARTIAL'].includes(bill.status) &&
    bill.confirmedAmount > bill.paidAmount;
  const hasUtility = bill.items.some((item) => item.category === 'UTILITY');
  const canRetryBilling =
    canManage &&
    bill.source !== 'HISTORY' &&
    hasUtility &&
    (bill.status === 'UNPAID' || bill.status === 'PENDING');
  const adjustable =
    canManage &&
    !['VOID', 'WRITTEN_OFF', 'UNVERIFIED'].includes(bill.status) &&
    ['INITIAL', 'PERIODIC', 'WORK_ORDER', 'EXTRA'].includes(bill.source) &&
    bill.items.length > 0 &&
    bill.items.every(
      (item) =>
        item.confirmation === 'CONFIRMED' && item.category !== 'DEPOSIT',
    );

  return (
    <>
      <div
        className={`${layoutStyles.inlineActions} ${popupStyles.popupSection}`}
      >
        {canManage && bill.status === 'PENDING' && (
          <Button color="primary" onClick={() => onAction('meter')}>
            录入水电读数
          </Button>
        )}
        {canRetryBilling && (
          <Button
            color="primary"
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
            重新出账
          </Button>
        )}
        {adjustable && (
          <Button color="primary" onClick={() => setAdjusting(true)}>
            调整账单金额
          </Button>
        )}
        {canManage && collectible && (
          <Button color="primary" onClick={() => onAction('payment')}>
            收款
          </Button>
        )}
        {canManage && refundable && (
          <Button color="danger" onClick={() => onAction('refund')}>
            登记退付
          </Button>
        )}
        {canVoid && voidable && (
          <Button
            color="danger"
            fill="outline"
            loading={voidMutation.isPending}
            onClick={async () => {
              if (
                await Dialog.confirm({
                  content: '作废后该账单将保留审计记录，确认继续？',
                })
              ) {
                voidMutation.mutate({ id: bill.id });
              }
            }}
          >
            作废账单
          </Button>
        )}
        {canWriteOff && writeOffable && (
          <Button
            color="danger"
            fill="outline"
            onClick={() => setWritingOff(true)}
          >
            核销尾款
          </Button>
        )}
      </div>
      {canManage && (
        <MeterReadingPopup
          bill={bill}
          visible={action === 'meter'}
          onClose={() => onAction(null)}
          onChanged={onChanged}
        />
      )}
      {writingOff && (
        <Popup
          visible
          onClose={() => setWritingOff(false)}
          onMaskClick={() => setWritingOff(false)}
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          showCloseButton
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>核销账单尾款</h2>
            <p className={popupStyles.popupSubtitle}>
              请确认这笔未收余额已无法收回，并填写原因。
            </p>
            <Form
              onFinish={(values: { note: string }) =>
                writeOffMutation.mutate({
                  id: bill.id,
                  data: { note: values.note.trim() },
                })
              }
              footer={
                <Button
                  block
                  color="danger"
                  type="submit"
                  loading={writeOffMutation.isPending}
                  disabled={writeOffMutation.isPending}
                >
                  确认核销
                </Button>
              }
            >
              <Form.Item
                name="note"
                label="核销原因"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input placeholder="请说明尾款无法收回的原因" maxLength={500} />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      )}
      {canManage && (
        <PaymentActionPopup
          bill={bill}
          mode={action === 'refund' ? 'refund' : 'payment'}
          visible={action === 'payment' || action === 'refund'}
          onClose={() => onAction(null)}
          onChanged={onChanged}
        />
      )}
      {adjustable && (
        <BillAdjustmentPopup
          bill={bill}
          visible={adjusting}
          onClose={() => setAdjusting(false)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}

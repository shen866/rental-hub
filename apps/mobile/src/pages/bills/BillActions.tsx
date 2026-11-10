import { Button, Dialog, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { billsControllerAdjust } from '@rental-hub/api-client';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import MeterReadingPopup from './MeterReadingPopup';
import PaymentActionPopup from './PaymentActionPopup';

interface Props {
  bill: BillDetailResponseDto;
  action: 'meter' | 'payment' | 'refund' | null;
  onAction: (action: 'meter' | 'payment' | 'refund' | null) => void;
  onChanged: () => void;
}

/** 仅展示当前账单状态允许的操作。 */
export default function BillActions({
  bill,
  action,
  onAction,
  onChanged,
}: Props) {
  const queryClient = useQueryClient();
  const confirm = useMutation({
    mutationFn: () =>
      billsControllerAdjust(bill.id, {
        revision: bill.revision,
        reason: '移动端确认账单金额',
        items: bill.items.map((item) => ({
          itemId: item.id,
          amount: item.amount,
        })),
      }),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '账单已确认' });
      onChanged();
      await queryClient.invalidateQueries({
        queryKey: ['/api/v1/staff/bills'],
      });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const confirmBill = async () => {
    const result = await Dialog.confirm({
      content: '确认当前账单全部明细金额无误？',
    });
    if (result) void confirm.mutateAsync();
  };
  const collectible =
    ['UNPAID', 'PARTIAL', 'PENDING', 'WRITTEN_OFF'].includes(bill.status) &&
    bill.totalAmount > 0 &&
    bill.collectibleAmount > 0;
  const refundable =
    bill.refundAvailable > 0 &&
    (bill.status === 'REFUND_PENDING' ||
      (bill.source === 'SETTLEMENT' && bill.totalAmount < 0));

  return (
    <>
      <div className="inline-actions popup-section">
        {bill.status === 'PENDING' && (
          <Button color="primary" onClick={() => onAction('meter')}>
            录入水电读数
          </Button>
        )}
        {bill.status === 'UNVERIFIED' && (
          <Button
            color="primary"
            loading={confirm.isPending}
            onClick={() => void confirmBill()}
          >
            确认账单金额
          </Button>
        )}
        {collectible && (
          <Button color="primary" onClick={() => onAction('payment')}>
            收款
          </Button>
        )}
        {refundable && (
          <Button color="danger" onClick={() => onAction('refund')}>
            登记退付
          </Button>
        )}
      </div>
      <MeterReadingPopup
        bill={bill}
        visible={action === 'meter'}
        onClose={() => onAction(null)}
        onChanged={onChanged}
      />
      <PaymentActionPopup
        bill={bill}
        mode={action === 'refund' ? 'refund' : 'payment'}
        visible={action === 'payment' || action === 'refund'}
        onClose={() => onAction(null)}
        onChanged={onChanged}
      />
    </>
  );
}

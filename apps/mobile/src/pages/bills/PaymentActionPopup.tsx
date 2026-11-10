import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  billsControllerRecordPayment,
  billsControllerRecordRefund,
  paymentsControllerRefund,
} from '@rental-hub/api-client';
import type {
  BillDetailResponseDto,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';

interface PaymentForm {
  amount: string;
  method: RecordPaymentDtoMethod[];
  note?: string;
}

/** 收款与退款共用弹层，requestId 在失败重试间保持稳定。 */
export default function PaymentActionPopup({
  bill,
  mode,
  visible,
  onClose,
  onChanged,
}: {
  bill: BillDetailResponseDto;
  mode: 'payment' | 'refund';
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const refund = mode === 'refund';
  const mutation = useMutation<unknown, Error, PaymentForm>({
    mutationFn: (values: PaymentForm) => {
      if (!refund) {
        return billsControllerRecordPayment(bill.id, {
          requestId: requestId.current,
          amount: Number(values.amount),
          method: values.method[0],
          note: values.note,
        });
      }
      if (bill.source === 'SETTLEMENT' && bill.totalAmount < 0) {
        return billsControllerRecordRefund(bill.id, {
          requestId: requestId.current,
          amount: Number(values.amount),
          method: values.method[0],
        });
      }
      const originalPayment = [...bill.payments]
        .filter((payment) => payment.amount > 0 && !payment.reversedAt)
        .sort(
          (left, right) =>
            new Date(right.paidAt).getTime() - new Date(left.paidAt).getTime(),
        )[0];
      if (!originalPayment) {
        throw new Error('未找到可退款的原收款，请刷新账单后重试');
      }
      return paymentsControllerRefund(originalPayment.id, {
        requestId: requestId.current,
        amount: Number(values.amount),
        method: values.method[0],
      });
    },
    onSuccess: async () => {
      Toast.show({
        icon: 'success',
        content: refund ? '退款成功' : '收款成功',
      });
      requestId.current = crypto.randomUUID();
      onClose();
      onChanged();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const options = Object.entries(paymentMethodLabels).map(([value, label]) => ({
    value,
    label,
  }));
  const maxAmount = refund ? bill.refundAvailable : bill.collectibleAmount;

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">{refund ? '账单退款' : '账单收款'}</h2>
        <p className="popup-subtitle">
          {refund ? '可退' : '可收'} {formatMoney(maxAmount)} ·{' '}
          {bill.name ?? bill.ref}
        </p>
        <Form
          initialValues={{
            amount: String(maxAmount),
            method: ['BANK_TRANSFER'],
          }}
          onFinish={(values: PaymentForm) => void mutation.mutateAsync(values)}
          footer={
            <Button
              block
              color={refund ? 'danger' : 'primary'}
              type="submit"
              loading={mutation.isPending}
            >
              确认{refund ? '退款' : '收款'}
            </Button>
          }
        >
          <Form.Item
            name="amount"
            label="金额（元）"
            rules={[{ required: true }]}
          >
            <Input
              type="number"
              inputMode="decimal"
              min={0.01}
              step={0.01}
              max={maxAmount}
            />
          </Form.Item>
          <Form.Item name="method" label="支付方式">
            <Selector className="mobile-selector" options={options} />
          </Form.Item>
          {!refund && (
            <Form.Item name="note" label="备注">
              <Input placeholder="可选" />
            </Form.Item>
          )}
        </Form>
      </div>
    </Popup>
  );
}

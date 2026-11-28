import ActionButton from '../../components/ActionButton';
import { CollectMoneyOutline } from 'antd-mobile-icons';
import PickerField from '../../components/PickerField';
import { billName } from '@rental-hub/api-client';
import { Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  billsControllerRecordPayment,
  billsControllerRecordRefund,
  invalidateBillQueries,
  paymentsControllerRefund,
} from '@rental-hub/api-client';
import type {
  BillDetailResponseDto,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { formatDate, formatMoney, getErrorMessage } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

interface PaymentForm {
  amount: string;
  method: RecordPaymentDtoMethod[];
  note?: string;
}

type CollectibleBill = Pick<
  BillDetailResponseDto,
  'id' | 'name' | 'category' | 'source' | 'totalAmount' | 'collectibleAmount'
>;

type PaymentActionProps = {
  visible: boolean;
  onClose: () => void;
} & (
  | { mode: 'payment'; bill: CollectibleBill }
  | { mode: 'refund'; bill: BillDetailResponseDto }
);

/** 收款与退款共用弹层，requestId 在失败重试间保持稳定。 */
export default function PaymentActionPopup({
  bill,
  mode,
  visible,
  onClose,
}: PaymentActionProps) {
  const queryClient = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const refund = mode === 'refund';
  const usesPaymentRefund =
    refund &&
    !(['SETTLEMENT', 'EXTRA'].includes(bill.source) && bill.totalAmount < 0);
  const refundablePayments = [
    ...new Map(
      (refund ? bill.payments : [])
        .filter(
          (payment) =>
            payment.amount > 0 &&
            !payment.reversedAt &&
            payment.refundableAmount > 0,
        )
        .map((payment) => [payment.id, payment]),
    ).values(),
  ];
  const [selectedPaymentId, setSelectedPaymentId] = useState(
    refundablePayments[0]?.id ?? '',
  );
  const selectedPayment =
    refundablePayments.find((payment) => payment.id === selectedPaymentId) ??
    refundablePayments[0];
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
      if (
        ['SETTLEMENT', 'EXTRA'].includes(bill.source) &&
        bill.totalAmount < 0
      ) {
        return billsControllerRecordRefund(bill.id, {
          requestId: requestId.current,
          amount: Number(values.amount),
          method: values.method[0],
        });
      }
      const originalPayment = refundablePayments.find(
        (payment) => payment.id === selectedPayment?.id,
      );
      if (!originalPayment) {
        throw new Error('请选择一笔仍有可退余额的原收款');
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
      await invalidateBillQueries(queryClient, 'payment');
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const options = Object.entries(paymentMethodLabels).map(([value, label]) => ({
    value,
    label,
  }));
  const maxAmount = refund
    ? usesPaymentRefund
      ? Math.min(bill.refundAvailable, selectedPayment?.refundableAmount ?? 0)
      : bill.refundAvailable
    : bill.collectibleAmount;

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>
          {refund ? '账单退款' : '账单收款'}
        </h2>
        <p className={popupStyles.popupSubtitle}>
          {refund ? '可退' : '可收'} {formatMoney(maxAmount)} · {billName(bill)}
        </p>
        {usesPaymentRefund && (
          <div className={popupStyles.popupSection}>
            <p>选择原收款</p>
            {refundablePayments.length ? (
              <PickerField
                title="选择原收款"
                value={selectedPayment ? [selectedPayment.id] : []}
                onChange={(values) => setSelectedPaymentId(values[0] ?? '')}
                options={refundablePayments.map((payment) => ({
                  value: payment.id,
                  label: `${formatDate(payment.paidAt)} · 可退 ${formatMoney(payment.refundableAmount)}`,
                }))}
              />
            ) : (
              <p className={layoutStyles.emptyHint}>
                未找到仍有可退余额的原收款
              </p>
            )}
          </div>
        )}
        <Form
          key={`${mode}-${selectedPayment?.id ?? 'none'}`}
          initialValues={{
            amount: String(maxAmount),
            method: ['BANK_TRANSFER'],
          }}
          onFinish={(values: PaymentForm) => void mutation.mutateAsync(values)}
          footer={
            <ActionButton
              icon={<CollectMoneyOutline />}
              block
              color={refund ? 'danger' : 'primary'}
              type="submit"
              loading={mutation.isPending}
              disabled={
                mutation.isPending ||
                maxAmount <= 0 ||
                (usesPaymentRefund && !selectedPayment)
              }
            >
              确认{refund ? '退款' : '收款'}
            </ActionButton>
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
            <Selector options={options} columns={3} />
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

import { CollectMoneyOutline } from 'antd-mobile-icons';
import {
  billName,
  billsControllerRecordRefund,
  invalidateBillQueries,
  paymentsControllerRefund,
} from '@rental-hub/api-client';
import { amountRule } from '../../../lib/amount-rule';
import type {
  BillDetailResponseDto,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { Input, Selector, Button, Form, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import SheetForm from '../../../components/SheetForm';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import PickerField from '../../../components/PickerField/PickerField';
import { formatDate, formatMoney, getErrorMessage } from '../../../lib/format';
import { paymentMethodLabels } from '../../../lib/labels';
import fieldStyles from '../../../styles/fields.module.css';
import layoutStyles from '../../../styles/layout.module.css';
import popupStyles from '../../../styles/popup.module.css';

interface PaymentForm {
  amount: string;
  method: RecordPaymentDtoMethod[];
}

/** 按账单及原收款的可退余额登记退款。 */
export default function BillRefundPopup({
  bill,
  visible,
  afterClose,
  onClose,
}: {
  bill: BillDetailResponseDto;
  visible: boolean;
  afterClose?: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const usesPaymentRefund = !(
    ['SETTLEMENT', 'EXTRA'].includes(bill.source) && bill.totalAmount < 0
  );
  const refundablePayments = [
    ...new Map(
      bill.payments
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
        content: '退款成功',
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
  const maxAmount = usesPaymentRefund
    ? Math.min(bill.refundAvailable, selectedPayment?.refundableAmount ?? 0)
    : bill.refundAvailable;

  return (
    <ResponsivePopup
      formLayout
      visible={visible}
      afterClose={afterClose}
      label="账单退款"
      onClose={mutation.isPending ? undefined : onClose}
    >
      <p className={popupStyles.popupSubtitle}>
        可退 {formatMoney(maxAmount)} · {billName(bill)}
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
            <p className={layoutStyles.emptyHint}>未找到仍有可退余额的原收款</p>
          )}
        </div>
      )}
      <SheetForm
        key={selectedPayment?.id ?? 'none'}
        initialValues={{
          amount: String(maxAmount),
          method: ['BANK_TRANSFER'],
        }}
        onFinish={(values: PaymentForm) => mutation.mutate(values)}
        submitAction={
          <Button
            size="small"
            color="danger"
            type="submit"
            loading={mutation.isPending}
            disabled={
              mutation.isPending ||
              maxAmount <= 0 ||
              (usesPaymentRefund && !selectedPayment)
            }
          >
            <CollectMoneyOutline aria-hidden="true" />
            确认退款
          </Button>
        }
      >
        <Form.Item
          name="amount"
          label="金额（元）"
          rules={[amountRule(0.01, maxAmount), { required: true }]}
        >
          <Input
            className={fieldStyles.fieldInput}

            inputMode="decimal"
          />
        </Form.Item>
        <Form.Item name="method" label="支付方式">
          <Selector
            className={fieldStyles.fieldSelector}
            options={options}
            columns={3}
          />
        </Form.Item>
      </SheetForm>
    </ResponsivePopup>
  );
}

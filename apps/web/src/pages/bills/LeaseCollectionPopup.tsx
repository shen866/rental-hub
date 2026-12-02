import { CollectMoneyOutline } from 'antd-mobile-icons';
import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  invalidateBillQueries,
  useLeasePaymentsControllerRecordLeasePayment,
  type LeaseBillGroupDto,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';
export type LeaseCollectionTarget = Pick<
  LeaseBillGroupDto,
  'leaseId' | 'apartmentName' | 'roomNo' | 'tenantName' | 'collectibleRemaining'
>;
interface PaymentForm {
  amount: string;
  method: RecordPaymentDtoMethod[];
  note?: string;
}

/** 登记当前租约的合并收款，并刷新账单与收款余额。 */
export default function LeaseCollectionPopup({
  target,
  onClose,
}: {
  target: LeaseCollectionTarget;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const mutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '收款成功，已按账期自动分摊' });
        onClose();
        await invalidateBillQueries(client, 'payment');
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: PaymentForm) => {
    if (mutation.isPending) return;
    mutation.mutate({
      id: target.leaseId,
      data: {
        requestId: requestId.current,
        amount: Number(values.amount),
        method: values.method[0],
        note: values.note?.trim() || undefined,
      },
    });
  };

  return (
    <Popup
      visible
      onClose={mutation.isPending ? undefined : onClose}
      onMaskClick={mutation.isPending ? undefined : onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout
        title="租约收款"
        onClose={mutation.isPending ? undefined : onClose}
      >
        <p className={popupStyles.popupSubtitle}>
          {target.apartmentName} · {target.roomNo} · {target.tenantName}
          <br />
          可收 {formatMoney(target.collectibleRemaining)}
          ，按账期自动分摊；超出应收的金额会留作预收款。
        </p>
        <SheetForm
          initialValues={{
            amount: String(target.collectibleRemaining),
            method: ['WECHAT'],
          }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              <CollectMoneyOutline aria-hidden="true" />
              确认收款
            </Button>
          }
        >
          <Form.Item
            name="amount"
            label="收款金额（元）"
            rules={[{ required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
              min={0.01}
              step={0.01}
            />
          </Form.Item>
          <Form.Item
            name="method"
            label="支付方式"
            rules={[{ required: true }]}
          >
            <Selector
              className={fieldStyles.fieldSelector}
              columns={3}
              options={Object.entries(paymentMethodLabels).map(
                ([value, label]) => ({ value, label }),
              )}
            />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input className={fieldStyles.fieldInput} placeholder="可选" />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}

import { CheckOutline } from 'antd-mobile-icons';
import { Input, Selector, Button, Form, Popup, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  type PaymentMethod,
  leaseChargesControllerReturnKeys,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { expensePaymentMethods } from '../expenses/expense-payment-methods';
import { formatMoney, getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

type KeyFormValues = {
  quantity: string;
  amount: string;
  method?: PaymentMethod[];
  note?: string;
};

/** 退还钥匙时登记实际数量和退还押金，零金额也保留记录。 */
export default function KeyDepositForm({
  leaseId,
  holding,
  balance,
  onClose,
}: {
  leaseId: string;
  holding: number | null;
  balance: number;
  onClose: () => void;
}) {
  const [form] = Form.useForm();
  const amount = Number(Form.useWatch('amount', form));
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const mutation = useMutation({
    mutationFn: (values: KeyFormValues) => {
      const data = {
        requestId: requestId.current,
        quantity: Number(values.quantity),
        amount: Number(values.amount),
        method: Number(values.amount) > 0 ? values.method?.[0] : undefined,
        note: values.note?.trim(),
      };
      return leaseChargesControllerReturnKeys(leaseId, data);
    },
    onSuccess: async () => {
      Toast.show({
        icon: 'success',
        content: '退还已记录',
      });
      onClose();
      await client.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  return (
    <Popup
      visible
      onClose={mutation.isPending ? undefined : onClose}
      onMaskClick={mutation.isPending ? undefined : onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
    >
      <SheetFormLayout
        title="退还钥匙"
        onClose={mutation.isPending ? undefined : onClose}
      >
        <p className={popupStyles.popupSubtitle}>
          {holding == null ? '历史钥匙数量未记录' : `未退回 ${holding} 把`}
          ，未退押金 {formatMoney(balance)}
        </p>
        <SheetForm
          form={form}
          initialValues={{
            quantity: holding !== 0 ? '1' : '0',
            amount: '',
          }}
          onFinish={(values: KeyFormValues) => mutation.mutate(values)}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              <CheckOutline aria-hidden="true" />
              确认退还
            </Button>
          }
        >
          <Form.Item
            name="quantity"
            label="退还数量（把）"
            rules={[{ required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
            />
          </Form.Item>
          <Form.Item
            name="amount"
            label="本次退还押金（元）"
            rules={[{ required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              min={0}
              step={0.01}
              inputMode="decimal"
              placeholder="可填 0"
            />
          </Form.Item>
          {amount > 0 && (
            <Form.Item
              name="method"
              label="收付款方式"
              rules={[{ required: true }]}
            >
              <Selector
                className={fieldStyles.fieldSelector}
                options={expensePaymentMethods}
                columns={3}
              />
            </Form.Item>
          )}
          <Form.Item name="note" label="备注（可选）">
            <Input className={fieldStyles.fieldInput} maxLength={500} />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}

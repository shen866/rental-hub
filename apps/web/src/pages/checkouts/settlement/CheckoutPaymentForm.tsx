import { Button, Card, Input, TextArea, Toast, Dialog } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leasesControllerSettleCheckoutPlan,
  type SettleCheckoutDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import Selector from '../../../components/Selector';
import Form from '../../../components/Form';
import { useAuth } from '../../../auth/AuthContext';
import { formatMoney, getErrorMessage } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { paymentMethodLabels } from '../../../lib/labels';

type PaymentFields = {
  amount?: string;
  method?: PaymentMethod[];
  note?: string;
};
const methods = Object.entries(paymentMethodLabels).map(([value, label]) => ({
  value,
  label,
}));

/** 按确认的净额登记补收、退款或两清，实际结算时由后端复核净额。 */
export default function CheckoutPaymentForm({
  leaseId,
  data,
  net,
  onBack,
  onComplete,
}: {
  leaseId: string;
  data: SettleCheckoutDto;
  net: number;
  onBack: () => void;
  onComplete: (net: number) => void;
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const allowed =
    net === 0 ||
    hasPermission(user, net > 0 ? 'payment:collect' : 'payment:refund');
  const settle = useMutation({
    mutationFn: (values: PaymentFields) =>
      leasesControllerSettleCheckoutPlan(leaseId, {
        ...data,
        expectedNetAmount: net,
        refundMethod: net < 0 ? values.method?.[0] : undefined,
        ...(net > 0
          ? {
              paymentAmount: Number(values.amount),
              paymentMethod: values.method?.[0],
              paymentNote: values.note?.trim() || undefined,
            }
          : {}),
      }),
    onSuccess: async (result) => {
      onComplete(result.data.settlementNetAmount);
      await client.invalidateQueries();
    },
    onError: (error) => Toast.show(getErrorMessage(error)),
  });
  /** 超出净额时，在登记前确认余额去向。 */
  async function submit(values: PaymentFields) {
    if (!allowed || settle.isPending) return;
    const amount = Number(values.amount);
    if (net > 0 && amount < net) {
      Toast.show(`本次结算须收足 ${formatMoney(net)}`);
      return;
    }
    if (
      net > 0 &&
      amount > net &&
      !(await Dialog.confirm({
        content: `实收 ${formatMoney(amount)}，多收的 ${formatMoney(amount - net)} 将核销其他账单，余款记为租约预付款。`,
        confirmText: '确认登记',
      }))
    )
      return;
    settle.mutate(values);
  }
  return (
    <Card title="支付或退款">
      <p className="flex justify-between rounded-field bg-surface-info px-4 py-3">
        <strong>{net > 0 ? '应补收' : net < 0 ? '应退款' : '本次两清'}</strong>
        <strong
          className={
            net > 0 ? 'text-income' : net < 0 ? 'text-expense' : undefined
          }
        >
          {formatMoney(Math.abs(net))}
        </strong>
      </p>
      <Form
        className="card-full-width"
        initialValues={{ amount: Math.abs(net).toFixed(2) }}
        onFinish={(values: PaymentFields) => void submit(values)}
        footer={
          <div className="flex gap-3">
            <Button disabled={settle.isPending} onClick={onBack}>
              返回结算单
            </Button>
            <Form.Submit
              className="flex-1"

              color="primary"
              disabled={!allowed || settle.isPending}
              loading={settle.isPending}
            >
              {net > 0 ? '确认已收款' : net < 0 ? '确认已退款' : '确认两清'}
            </Form.Submit>
          </div>
        }
      >
        {!allowed && (
          <p role="alert">当前账号缺少{net > 0 ? '收款' : '退款'}权限。</p>
        )}
        {net > 0 && (
          <Form.Item
            name="amount"
            label="实收金额（元）"
            rules={[
              {
                required: true,
                pattern: /^\d+(\.\d{1,2})?$/,
                message: '请输入金额，最多两位小数',
              },
            ]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
        )}
        {net !== 0 && (
          <Form.Item
            name="method"
            label={net > 0 ? '收款方式' : '退款方式'}
            rules={[{ required: true, type: 'array', min: 1 }]}
          >
            <Selector className="field-selector" options={methods} />
          </Form.Item>
        )}
        {net > 0 && (
          <Form.Item name="note" label="收款备注">
            <TextArea className="field-textarea" rows={2} />
          </Form.Item>
        )}
      </Form>
    </Card>
  );
}

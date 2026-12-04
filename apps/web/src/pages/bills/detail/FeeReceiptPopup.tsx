import {
  Button,
  Dialog,
  Form,
  Input,
  Selector,
  TextArea,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  useBillsControllerRecover,
  useBillsControllerRecordPayment,
  invalidateBillQueries,
  type BillDetailResponseDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import SheetForm from '../../../components/SheetForm';
import { amountRule } from '../../../lib/amount-rule';
import { formatMoney, getErrorMessage } from '../../../lib/format';
import { paymentMethodLabels } from '../../../lib/labels';
import fieldStyles from '../../../styles/fields.module.css';

type ReceiptValues = {
  amount: string;
  method: PaymentMethod[];
  reduction?: string;
  reason?: string;
};

/** 对单项费用登记追缴或减免并收款，同一次提交重试复用请求编号。 */
export default function FeeReceiptPopup({
  bill,
  recovery,
  onClose,
}: {
  bill: BillDetailResponseDto;
  recovery: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const title = recovery ? '登记追缴' : '减免并收款';
  const mutation = {
    onSuccess: async () => {
      Toast.show(recovery ? '已登记追缴' : '减免差额单及实收已登记');
      onClose();
      await invalidateBillQueries(client, 'payment');
    },
    onError: (error: unknown) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  };
  const recoveryReceipt = useBillsControllerRecover({ mutation });
  const reductionReceipt = useBillsControllerRecordPayment({ mutation });
  const busy = recoveryReceipt.isPending || reductionReceipt.isPending;
  /** 少收或多收时展示差额，让经办人确认实际现金的去向。 */
  async function submit(values: ReceiptValues) {
    const difference =
      Math.round(Number(values.amount) * 100) +
      Math.round(Number(values.reduction ?? 0) * 100) -
      Math.round(bill.collectibleAmount * 100);
    if (!recovery && difference !== 0) {
      const confirmed = await Dialog.confirm({
        title: difference > 0 ? '确认多收金额' : '确认部分收款',
        content:
          difference > 0
            ? `多收 ${formatMoney(difference / 100)}，将按账期抵扣本租约其他待收费用，余款转预付款。`
            : `登记后，本项费用仍待收 ${formatMoney(-difference / 100)}。`,
        confirmText: '确认登记',
        cancelText: '返回修改',
      });
      if (!confirmed) return;
    }
    const data = {
      requestId: requestId.current,
      amount: Number(values.amount),
      method: values.method[0],
    };
    if (recovery) recoveryReceipt.mutate({ id: bill.id, data });
    else
      reductionReceipt.mutate({
        id: bill.id,
        data: {
          ...data,
          discountAmount: Number(values.reduction),
          note: values.reason?.trim(),
        },
      });
  }
  return (
    <ResponsivePopup
      visible
      label={title}
      formLayout
      onClose={busy ? undefined : onClose}
    >
      <p>
        {bill.name} · {recovery ? '可追缴' : '待收'}{' '}
        {formatMoney(
          recovery ? bill.recoverableAmount : bill.collectibleAmount,
        )}
      </p>
      <SheetForm
        initialValues={{ method: ['CASH'] }}
        onFinish={(values: ReceiptValues) => void submit(values)}
        submitAction={
          <Button
            size="small"
            type="submit"
            color="primary"
            disabled={busy}
            loading={busy}
          >
            {title}
          </Button>
        }
      >
        {!recovery && (
          <>
            <Form.Item
              name="reduction"
              label="减免金额（元）"
              rules={[
                { required: true },
                amountRule(
                  0.01,
                  (Math.round(bill.collectibleAmount * 100) - 1) / 100,
                ),
              ]}
            >
              <Input className={fieldStyles.fieldInput} inputMode="decimal" />
            </Form.Item>
            <Form.Item
              name="reason"
              label="减免原因"
              rules={[{ required: true, whitespace: true }]}
            >
              <TextArea
                className={fieldStyles.fieldTextarea}
                maxLength={1000}
              />
            </Form.Item>
          </>
        )}
        <Form.Item
          name="amount"
          label="实际收款（元）"
          rules={[
            { required: true },
            amountRule(0.01, recovery ? bill.recoverableAmount : undefined),
          ]}
        >
          <Input className={fieldStyles.fieldInput} inputMode="decimal" />
        </Form.Item>
        <Form.Item name="method" label="收款方式" rules={[{ required: true }]}>
          <Selector
            options={Object.entries(paymentMethodLabels).map(
              ([value, label]) => ({ value, label }),
            )}
          />
        </Form.Item>
      </SheetForm>
    </ResponsivePopup>
  );
}

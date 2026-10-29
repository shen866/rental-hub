import { Form, Selector, Toast } from 'antd-mobile';
import { useEffect, useRef } from 'react';
import {
  useBillsControllerRecordRefund,
  type BillDetailResponseDto,
  type RecordRefundDtoMethod,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage, money } from '../../lib/format';
import { createRequestId } from '../../lib/request';

type RefundDraft = { amount?: number | null; method: RecordRefundDtoMethod[] };

/** 按后端返回账单计算可退余额，使用稳定请求 ID 登记实际退付。 */
export default function RefundSheet({
  bill,
  open,
  onClose,
  onSaved,
}: {
  bill: BillDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RefundDraft>();
  const requestId = useRef(createRequestId());
  useEffect(() => {
    if (open) requestId.current = createRequestId();
  }, [open]);
  const refundable = Math.max(
    0,
    Math.round((bill.paidAmount - bill.totalAmount) * 100) / 100,
  );
  const refund = useBillsControllerRecordRefund({
    mutation: {
      onSuccess() {
        Toast.show('退付已登记');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={open}
      form={form}
      title="登记退付"
      submitText="确认已实际退付"
      loading={refund.isPending}
      onClose={onClose}
    >
      <p>
        当前可退付 {money(refundable)}
        。本操作只登记已完成的退付，不发起银行转账。
      </p>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ amount: refundable, method: ['BANK_TRANSFER'] }}
        onFinish={(values: RefundDraft) =>
          refund.mutate({
            id: bill.id,
            data: {
              requestId: requestId.current,
              amount: values.amount ?? 0,
              method: values.method[0],
            },
          })
        }
      >
        <Form.Item name="amount" label="退付金额" rules={[{ required: true }]}>
          <NumberInput min={0.01} max={refundable} />
        </Form.Item>
        <Form.Item name="method" label="退付方式" rules={[{ required: true }]}>
          <Selector
            options={[
              { label: '银行转账', value: 'BANK_TRANSFER' },
              { label: '微信', value: 'WECHAT' },
              { label: '支付宝', value: 'ALIPAY' },
              { label: '现金', value: 'CASH' },
            ]}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}

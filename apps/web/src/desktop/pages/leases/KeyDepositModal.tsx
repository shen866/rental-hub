import { App, Form, Input, InputNumber, Select, Modal } from 'antd';
import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type PaymentMethod,
  leaseChargesControllerIssue,
  leaseChargesControllerReturnKeys,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatAmount } from '../../lib/format';

import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';

type KeyFormValues = {
  quantity: number;
  amount: number;
  method?: PaymentMethod;
  note?: string;
};

/** 钥匙发放和退还直接记录本次数量、押金总额。 */
export default function KeyDepositModal({
  leaseId,
  mode,
  holding,
  balance,
  onClose,
}: {
  leaseId: string;
  mode: 'issue' | 'return';
  holding: number | null;
  balance: number;
  onClose: () => void;
}) {
  const [form] = Form.useForm<KeyFormValues>();
  const amount = Form.useWatch('amount', form);
  const client = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const requestId = useRef(crypto.randomUUID());
  const issuing = mode === 'issue';
  const mutation = useMutation({
    mutationFn: (values: KeyFormValues) => {
      const data = {
        requestId: requestId.current,
        quantity: values.quantity,
        amount: values.amount,
        method: values.amount > 0 ? values.method : undefined,
        note: values.note?.trim(),
      };
      return issuing
        ? leaseChargesControllerIssue(leaseId, data)
        : leaseChargesControllerReturnKeys(leaseId, data);
    },
    onSuccess: async () => {
      void message.success(issuing ? '发放已记录' : '退还已记录');
      onClose();
      await client.invalidateQueries();
    },
    onError: showError,
  });
  return (
    <Modal
      open
      title={issuing ? '发放钥匙' : '退还钥匙'}
      onCancel={mutation.isPending ? undefined : onClose}
      onOk={() => form.submit()}
      okText={issuing ? '确认发放' : '确认退还'}
      confirmLoading={mutation.isPending}
      maskClosable={!mutation.isPending}
      closable={!mutation.isPending}
      keyboard={!mutation.isPending}
    >
      {!issuing && (
        <p>
          {holding == null ? '历史钥匙数量未记录' : `未退回 ${holding} 把`}
          ，未退押金 {formatAmount(balance)} 元
        </p>
      )}
      <Form<KeyFormValues>
        form={form}
        layout="vertical"
        initialValues={{
          quantity: issuing || holding !== 0 ? 1 : 0,
        }}
        onFinish={(values) => mutation.mutate(values)}
      >
        <Form.Item
          name="quantity"
          label={issuing ? '发放数量（把）' : '退还数量（把）'}
          rules={[{ required: true }]}
        >
          <InputNumber min={issuing ? 1 : 0} precision={0} />
        </Form.Item>
        <Form.Item
          name="amount"
          label={issuing ? '本次收取押金（元）' : '本次退还押金（元）'}
          rules={[{ required: true }]}
        >
          <InputNumber min={0} precision={2} placeholder="可填 0" />
        </Form.Item>
        {amount > 0 && (
          <Form.Item
            name="method"
            label="收付款方式"
            rules={[{ required: true }]}
          >
            <Select options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
        )}
        <Form.Item name="note" label="备注（可选）">
          <Input.TextArea maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

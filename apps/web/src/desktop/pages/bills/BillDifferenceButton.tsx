import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
} from 'antd';
import {
  billDifferenceOptions,
  useBillsControllerCreateDifference,
  type Bill,
  type CreateBillDifferenceDtoType,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useErrorMessage } from '../../lib/http';
import { createRequestId } from '../../lib/uuid';

/** 已结清单只追加差额；提交前明确本次收退金额。 */
export function BillDifferenceButton({
  bill,
  onSuccess,
}: {
  bill: Bill;
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(createRequestId);
  const [form] = Form.useForm<{
    type: CreateBillDifferenceDtoType;
    amount: number;
    reason: string;
  }>();
  const type = Form.useWatch('type', form);
  const amount = Form.useWatch('amount', form);
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const mutation = useBillsControllerCreateDifference({
    mutation: {
      onSuccess: () => {
        message.success('差额调整单已生成，请在关联单据上办理收款或退付');
        setOpen(false);
        void queryClient.invalidateQueries();
        onSuccess();
      },
      onError: useErrorMessage(),
    },
  });
  return (
    <>
      <Button
        size="small"
        onClick={() => {
          form.resetFields();
          setRequestId(createRequestId());
          setOpen(true);
        }}
      >
        开具差额调整单
      </Button>
      <Modal
        title="开具差额调整单"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={mutation.isPending}
        cancelButtonProps={{ disabled: mutation.isPending }}
        closable={!mutation.isPending}
        maskClosable={!mutation.isPending}
      >
        <Alert
          type="info"
          showIcon
          title={`原账单 ${bill.ref} 已结清，金额 ${bill.totalAmount.toFixed(2)} 元已锁定。`}
          description="补收生成待收单；减免、退款生成待退单，实际退付另行登记。"
        />
        <Form
          form={form}
          layout="vertical"
          initialValues={{ type: 'SUPPLEMENT' }}
          onFinish={(values) => {
            mutation.mutate({
              id: bill.id,
              data: { ...values, revision: bill.revision, requestId },
            });
          }}
        >
          <Form.Item name="type" label="调整类型" rules={[{ required: true }]}>
            <Select options={billDifferenceOptions} />
          </Form.Item>
          <Form.Item
            name="amount"
            label="本次差额（元）"
            rules={[{ required: true }]}
          >
            <InputNumber min={0.01} max={9999999999.99} precision={2} />
          </Form.Item>
          {amount > 0 && (
            <Alert
              type="warning"
              title={`将新增${type === 'SUPPLEMENT' ? '待收' : '待退'} ${amount.toFixed(2)} 元，原单保持已结清。`}
            />
          )}
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

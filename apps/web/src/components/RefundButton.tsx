import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Form,
  InputNumber,
  Modal,
  Select,
  Spin,
} from 'antd';
import {
  useBillsControllerGetById,
  useBillsControllerRecordRefund,
  type RecordRefundDto,
} from '@rental-hub/api-client';
import { enumOptions, PAYMENT_METHOD } from '../constants/enums';
import { useErrorMessage } from '../lib/http';
import { createRequestId } from '../lib/uuid';

/** 退租结算账单的退付登记：实时读取可退付余额，仅登记已实际退付的金额，后端锁定并校验余额。 */
export default function RefundButton({
  billId,
  onSuccess,
}: {
  billId: string;
  onSuccess?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(() => createRequestId());
  const [form] = Form.useForm<RecordRefundDto>();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const query = useBillsControllerGetById(billId, { query: { enabled: open } });
  const bill = query.data?.data || undefined;
  // 退付单（负总额）：可退付额 = 已登记退付（负流水）与净退付额的差
  const refundable = Math.max(
    0,
    Math.round(((bill?.paidAmount ?? 0) - (bill?.totalAmount ?? 0)) * 100) /
      100,
  );
  const mutation = useBillsControllerRecordRefund({
    mutation: {
      onSuccess: () => {
        message.success('退付已登记');
        setOpen(false);
        form.resetFields();
        void query.refetch();
        onSuccess?.();
      },
      onError: showError,
    },
  });
  return (
    <>
      <Button
        size="small"
        onClick={() => {
          setRequestId(createRequestId());
          setOpen(true);
        }}
      >
        登记退付
      </Button>
      <Modal
        title="登记退付"
        open={open}
        onCancel={() => setOpen(false)}
        destroyOnHidden
        okText="确认已退付并登记"
        onOk={() => form.submit()}
        confirmLoading={mutation.isPending}
        okButtonProps={{ disabled: !bill || refundable <= 0 }}
      >
        {query.isLoading ? (
          <Spin />
        ) : (
          <>
            <Alert
              type="info"
              showIcon
              title={`当前可退付金额：${refundable.toFixed(2)} 元`}
              description="请完成实际退付后登记。此操作记录退付流水，不发起银行转账。"
              style={{ marginBottom: 16 }}
            />
            <Form
              form={form}
              layout="vertical"
              preserve={false}
              onFinish={(values) =>
                mutation.mutate({ id: billId, data: { ...values, requestId } })
              }
            >
              <Form.Item
                name="amount"
                label="已实际退付金额"
                rules={[{ required: true, message: '请输入退付金额' }]}
              >
                <InputNumber
                  min={0.01}
                  max={refundable}
                  precision={2}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item
                name="method"
                label="退付方式"
                rules={[{ required: true, message: '请选择退付方式' }]}
              >
                <Select
                  options={enumOptions(PAYMENT_METHOD).filter(
                    (option) => option.value !== 'DEPOSIT_DEDUCT',
                  )}
                />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>
    </>
  );
}

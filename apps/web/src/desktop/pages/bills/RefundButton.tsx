import { usePermission } from '../../auth/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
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
  BillStatus,
  invalidateBillQueries,
  useBillsControllerGetById,
  useBillsControllerRecordRefund,
  usePaymentsControllerRefund,
  type RecordRefundDto,
} from '@rental-hub/api-client';
import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';
import { useErrorMessage } from '../../lib/http';
import { createRequestId } from '../../lib/uuid';

/** 结算净退付走账单接口；普通超收退款关联原收款，均由后端锁定并校验余额。 */
export default function RefundButton({
  billId,
  onSuccess,
}: {
  billId: string;
  onSuccess?: () => void;
}) {
  const has = usePermission();
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(() => createRequestId());
  const [form] = Form.useForm<RecordRefundDto>();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const query = useBillsControllerGetById(billId, { query: { enabled: open } });
  const bill = query.data?.data || undefined;
  const mutationHandlers = {
    mutation: {
      onSuccess: () => {
        message.success('退付已登记');
        setOpen(false);
        form.resetFields();
        void invalidateBillQueries(queryClient, 'payment');
        onSuccess?.();
      },
      onError: showError,
    },
  };
  const billRefundMutation = useBillsControllerRecordRefund(mutationHandlers);
  const paymentRefundMutation = usePaymentsControllerRefund(mutationHandlers);
  const isPaymentRefund =
    bill?.status === BillStatus.REFUND_PENDING && (bill?.totalAmount ?? 0) >= 0;
  const originalPayment = isPaymentRefund
    ? [...(bill.payments ?? [])]
        .filter((payment) => payment.amount > 0 && !payment.reversedAt)
        .sort(
          (a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime(),
        )[0]
    : undefined;
  const overpaid = Math.max(
    0,
    Math.round(((bill?.paidAmount ?? 0) - (bill?.totalAmount ?? 0)) * 100) /
      100,
  );
  const refundable = isPaymentRefund
    ? Math.min(overpaid, originalPayment?.amount ?? 0)
    : overpaid;
  if (!has('payment:refund')) return null;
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
        confirmLoading={
          billRefundMutation.isPending || paymentRefundMutation.isPending
        }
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
              onFinish={(values) => {
                const data = { ...values, requestId };
                if (isPaymentRefund && originalPayment) {
                  paymentRefundMutation.mutate({
                    id: originalPayment.id,
                    data,
                  });
                } else {
                  billRefundMutation.mutate({ id: billId, data });
                }
              }}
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
                <Select options={enumOptions(PAYMENT_METHOD)} />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>
    </>
  );
}

import { App, DatePicker, Form, InputNumber, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useImportsControllerVerifyBill } from '@rental-hub/api-client';
import type { Bill } from '@rental-hub/api-client';
import { formatAmount } from '../lib/format';
import { useErrorMessage } from '../lib/http';

interface VerifyFormValues {
  paidAmount: number;
  dueDate?: dayjs.Dayjs;
}

export interface VerifyOpeningBillModalProps {
  /** 目标账单；null 时弹窗关闭 */
  bill: Bill | null;
  onClose: () => void;
  /** 核实成功后的额外回调（调用方自行做额外刷新） */
  onVerified?: () => void;
}

/** 核实历史账单期初已收：只更新期初事实，不产生收款流水，核实后按余额转已结清或待收。 */
export default function VerifyOpeningBillModal({
  bill,
  onClose,
  onVerified,
}: VerifyOpeningBillModalProps) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<VerifyFormValues>();

  const verifyMutation = useImportsControllerVerifyBill({
    mutation: {
      onSuccess: () => {
        message.success('期初已收已核实');
        void queryClient.invalidateQueries({
          queryKey: ['/api/v1/staff/bills'],
        });
        onClose();
        onVerified?.();
      },
      onError: showError,
    },
  });

  const handleOk = async () => {
    if (!bill) return;
    const values = await form.validateFields();
    verifyMutation.mutate({
      billId: bill.id,
      data: {
        paidAmount: values.paidAmount,
        dueDate: values.dueDate?.format('YYYY-MM-DD'),
      },
    });
  };

  const paidAmount = Form.useWatch('paidAmount', form);
  const remainingAfterPaid =
    bill && typeof paidAmount === 'number'
      ? bill.totalAmount - paidAmount
      : null;

  return (
    <Modal
      title="核实期初已收"
      open={bill !== null}
      onCancel={onClose}
      onOk={() => {
        void handleOk();
      }}
      confirmLoading={verifyMutation.isPending}
      destroyOnHidden
      okText="✓ 确认核实"
      cancelText="取消"
    >
      {bill && (
        <>
          <div className="ux-note" style={{ marginBottom: 16 }}>
            <div>
              应收 {formatAmount(bill.totalAmount)} · 原账期初已收{' '}
              {formatAmount(bill.openingPaidAmount)}
            </div>
            {bill.historicalRef && (
              <div>来源账单编号：{bill.historicalRef}</div>
            )}
          </div>
          <Form
            form={form}
            layout="vertical"
            preserve={false}
            initialValues={{
              paidAmount: bill.openingPaidAmount,
              dueDate: bill.dueDate ? dayjs(bill.dueDate) : undefined,
            }}
          >
            <Form.Item
              name="paidAmount"
              label="截至数据截止日前一日的累计已收"
              rules={[
                { required: true, message: '请输入累计已收金额' },
                {
                  type: 'number',
                  max: bill.totalAmount,
                  message: '已收金额不能超过应收金额',
                },
              ]}
            >
              <InputNumber
                min={0}
                precision={2}
                prefix="￥"
                style={{ width: '100%' }}
                placeholder="留空代表待核实，填写后账单转为已结清或待收"
              />
            </Form.Item>
            <Form.Item
              name="dueDate"
              label="应付日期"
              tooltip="留空则不参与逾期判断，启用催收前请补齐"
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Form>
          <div className="ux-note">
            {remainingAfterPaid === null
              ? ''
              : remainingAfterPaid <= 0
                ? '已收等于或超过应收，核实后账单将转为已结清'
                : `核实后剩余待收 ${formatAmount(remainingAfterPaid)}，账单转为待收`}
          </div>
        </>
      )}
    </Modal>
  );
}

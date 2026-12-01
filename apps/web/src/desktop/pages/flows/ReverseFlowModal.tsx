import { useEffect } from 'react';
import { Alert, Descriptions, Form, Input, Modal } from 'antd';
import MoneyText from '../../components/MoneyText';
import type { MoneyTone } from '../../components/MoneyText';
import { formatDateTime } from '../../lib/format';

interface ReverseFlowModalProps {
  open: boolean;
  /** 弹窗标题，如「撤销收款流水」/「撤销付款流水」 */
  title: string;
  /** 撤销对象主体（公寓·房间·租客 或 公寓·房东） */
  subject: string;
  /** 金额标签，如「实收金额」/「实付金额」 */
  amountLabel: string;
  amount: number;
  /** 正向金额色调：收款 green / 付款 red */
  amountTone: MoneyTone;
  /** 收付款方式文案 */
  methodLabel: string;
  /** 入账时间 */
  paidAt: string;
  confirmLoading?: boolean;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}

/**
 * 流水冲正弹窗：展示被冲正流水摘要 + 后果提示，收集必填的冲正原因。
 * 冲正不删改原流水，而是新增等额负向红冲流水并重算账单/应付，原因随红冲流水留痕。
 */
export default function ReverseFlowModal({
  open,
  title,
  subject,
  amountLabel,
  amount,
  amountTone,
  methodLabel,
  paidAt,
  confirmLoading,
  onCancel,
  onSubmit,
}: ReverseFlowModalProps) {
  const [form] = Form.useForm<{ note: string }>();

  useEffect(() => {
    if (open) form.resetFields();
  }, [open, form]);

  return (
    <Modal
      title={title}
      open={open}
      onCancel={onCancel}
      onOk={() => {
        void form
          .validateFields()
          .then((values) => onSubmit(values.note))
          .catch(() => undefined);
      }}
      confirmLoading={confirmLoading}
      destroyOnHidden
      width={520}
      okText="✓ 确认撤销"
      okButtonProps={{ danger: true }}
      cancelText="取消"
    >
      <Descriptions
        column={1}
        bordered
        size="small"
        style={{ marginBottom: 16 }}
      >
        <Descriptions.Item label="撤销对象">{subject}</Descriptions.Item>
        <Descriptions.Item label={amountLabel}>
          <MoneyText value={amount} tone={amountTone} />
        </Descriptions.Item>
        <Descriptions.Item label="方式">{methodLabel}</Descriptions.Item>
        <Descriptions.Item label="入账时间">
          {formatDateTime(paidAt)}
        </Descriptions.Item>
      </Descriptions>
      <Alert
        type="warning"
        showIcon
        title="撤销将生成一笔等额负向流水，原流水保留并标记「已撤销」，账单金额与状态自动重算；撤销不可恢复。"
      />
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        style={{ marginTop: 16 }}
      >
        <Form.Item
          name="note"
          label="撤销原因"
          rules={[{ required: true, message: '请填写撤销原因' }]}
        >
          <Input.TextArea
            rows={3}
            maxLength={200}
            showCount
            placeholder="例如：金额记错，租客实付 500 元"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

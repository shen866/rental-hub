import { useEffect } from 'react';
import {
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Select,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { ReactNode } from 'react';

export interface PaymentFormValues {
  amount: number;
  discountAmount?: number;
  method: string;
  paidAt?: Dayjs;
  note?: string;
}

export interface PaymentMethodOption {
  value: string;
  label: string;
  /** 提供 emoji 时渲染按钮组选项，否则渲染下拉 */
  emoji?: string;
}

/** 默认收款方式按钮组；传入 methods 可覆盖。 */
const DEFAULT_METHODS: PaymentMethodOption[] = [
  { value: 'WECHAT', label: '微信', emoji: '💚' },
  { value: 'ALIPAY', label: '支付宝', emoji: '💙' },
  { value: 'CASH', label: '现金', emoji: '💵' },
  { value: 'BANK_TRANSFER', label: '转账', emoji: '🏦' },
];

interface PaymentModalProps {
  open: boolean;
  /** 收款 / 付款方向，决定字段文案与默认按钮文案 */
  direction: 'collect' | 'pay';
  title: string;
  okText?: string;
  /** 顶部摘要块（可选） */
  summary?: ReactNode;
  /** 收/付款方式选项，缺省为 DEFAULT_METHODS 按钮组 */
  methods?: PaymentMethodOption[];
  /** 打开时默认带出的金额 */
  initialAmount?: number;
  /** 打开时默认选中的方式 */
  initialMethod?: string;
  /** 金额最小值，默认 0 */
  amountMin?: number;
  /** 减免上限，默认 10 元；仅收款方向显示 */
  maxDiscount?: number;
  confirmLoading?: boolean;
  /** 底部提示文案 */
  hint?: ReactNode;
  onCancel: () => void;
  onSubmit: (values: PaymentFormValues) => void;
}

/** 收 / 付款弹窗：金额 + 方式（按钮组或下拉）+ 日期 + 备注，方向参数化。 */
export default function PaymentModal({
  open,
  direction,
  title,
  okText,
  summary,
  methods = DEFAULT_METHODS,
  initialAmount,
  initialMethod,
  amountMin = 0,
  maxDiscount = 10,
  confirmLoading,
  hint,
  onCancel,
  onSubmit,
}: PaymentModalProps) {
  const [form] = Form.useForm<PaymentFormValues>();
  // 声明式默认值：destroyOnHidden 下 Form 每次打开重新挂载时按 initialValues 填充。
  // 不用 useEffect + setFieldsValue：antd v6（@rc-component/form）在重挂载周期里会
  // destroyForm 清空 store，命令式写入会被吞掉（真实浏览器可复现，jsdom 测不出）。
  const initialValues = {
    amount: initialAmount ?? 0,
    discountAmount: undefined,
    method: initialMethod ?? methods[0]?.value,
    paidAt: dayjs(),
    note: undefined,
  };
  // 晚到数据兜底：打开后 initialAmount 才就绪（如租约页异步聚合）时补写金额
  useEffect(() => {
    if (
      open &&
      initialAmount !== undefined &&
      form.getFieldValue('amount') === 0
    ) {
      form.setFieldValue('amount', initialAmount);
    }
  }, [open, initialAmount, form]);

  const usesButtonGroup = methods.some((methodOption) => methodOption.emoji);
  const isCollect = direction === 'collect';
  const methodLabel = isCollect ? '收款方式' : '付款方式';
  const amountLabel = isCollect ? '收款金额（元）' : '付款金额（元）';
  const dateLabel = isCollect ? '收款日期' : '付款日期';
  const notePlaceholder = isCollect ? '请输入收款备注' : '请输入付款备注';

  return (
    <Modal
      title={title}
      open={open}
      onCancel={onCancel}
      onOk={() => {
        void form
          .validateFields()
          .then(onSubmit)
          .catch(() => undefined);
      }}
      confirmLoading={confirmLoading}
      destroyOnHidden
      width={520}
      okText={okText ?? (isCollect ? '✓ 确认收款' : '✓ 确认付款')}
      cancelText="取消"
    >
      {summary}
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={initialValues}
      >
        <Form.Item
          name="method"
          label={methodLabel}
          rules={[{ required: true, message: `请选择${methodLabel}` }]}
        >
          {usesButtonGroup ? (
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              options={methods.map((methodOption) => ({
                value: methodOption.value,
                label: `${methodOption.emoji ?? ''} ${methodOption.label}`,
              }))}
            />
          ) : (
            <Select
              placeholder={`请选择${methodLabel}`}
              options={methods.map((m) => ({
                value: m.value,
                label: m.label,
              }))}
            />
          )}
        </Form.Item>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="amount"
              label={amountLabel}
              rules={[{ required: true, message: `请输入${amountLabel}` }]}
            >
              <InputNumber
                min={amountMin}
                precision={2}
                suffix="元"
                style={{ width: '100%' }}
                className="mono"
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="paidAt" label={dateLabel}>
              <DatePicker style={{ width: '100%' }} placeholder="默认今天" />
            </Form.Item>
          </Col>
        </Row>

        {isCollect && (
          <Form.Item
            name="discountAmount"
            label={`减免（选填，最多 ${maxDiscount} 元）`}
          >
            <InputNumber
              min={0}
              max={maxDiscount}
              precision={2}
              placeholder="0"
              suffix="元"
              style={{ width: '100%' }}
              className="mono"
            />
          </Form.Item>
        )}

        <Form.Item name="note" label="备注（选填）">
          <Input placeholder={notePlaceholder} />
        </Form.Item>
      </Form>
      {hint && <div className="ux-note">{hint}</div>}
    </Modal>
  );
}

import { useEffect } from 'react';
import { DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd';
import type { Dayjs } from 'dayjs';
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
  /** 提供 emoji 时渲染原型四宫格，否则渲染下拉 */
  emoji?: string;
}

/** 默认收款方式四宫格（覆盖 99% 场景，比下拉少一次点击）；传入 methods 可覆盖 */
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
  /** 收/付款方式选项，缺省为 DEFAULT_METHODS 四宫格 */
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

/** 收 / 付款弹窗：金额 + 方式（四宫格或下拉）+ 日期 + 备注，方向参数化 */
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
  const method = Form.useWatch('method', form);

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        amount: initialAmount ?? 0,
        discountAmount: undefined,
        method: initialMethod ?? methods[0]?.value,
        paidAt: undefined,
        note: undefined,
      });
    }
  }, [open, initialAmount, initialMethod, methods, form]);

  const isGrid = methods.some((m) => m.emoji);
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
      <Form form={form} layout="vertical" preserve={false}>
        <div className="ux-form-item">
          <label className="ux-form-label">
            {methodLabel} <span className="req">*</span>
          </label>
          {isGrid ? (
            <>
              <div className="ux-pay-methods">
                {methods.map((m) => (
                  <div
                    key={m.value}
                    className={`ux-pay-method ${method === m.value ? 'active' : ''}`}
                    onClick={() => form.setFieldsValue({ method: m.value })}
                  >
                    <span className="p-ic">{m.emoji}</span>
                    {m.label}
                  </div>
                ))}
              </div>
              <Form.Item
                name="method"
                noStyle
                rules={[{ required: true, message: `请选择${methodLabel}` }]}
              >
                <Input type="hidden" />
              </Form.Item>
            </>
          ) : (
            <Form.Item
              name="method"
              noStyle
              rules={[{ required: true, message: `请选择${methodLabel}` }]}
            >
              <Select
                style={{ width: '100%' }}
                placeholder={`请选择${methodLabel}`}
                options={methods.map((m) => ({
                  value: m.value,
                  label: m.label,
                }))}
              />
            </Form.Item>
          )}
        </div>

        <div className="ux-form-grid">
          <div className="ux-form-item">
            <label className="ux-form-label">
              {amountLabel} <span className="req">*</span>
            </label>
            <div className="ux-field-with-suffix">
              <Form.Item
                name="amount"
                noStyle
                rules={[{ required: true, message: `请输入${amountLabel}` }]}
              >
                <InputNumber
                  min={amountMin}
                  precision={2}
                  style={{ width: '100%' }}
                  className="ux-input mono"
                />
              </Form.Item>
              <span className="suffix">元</span>
            </div>
          </div>
          <div className="ux-form-item">
            <label className="ux-form-label">{dateLabel}</label>
            <Form.Item name="paidAt" noStyle>
              <DatePicker style={{ width: '100%' }} placeholder="默认今天" />
            </Form.Item>
          </div>
        </div>

        {isCollect && (
          <div className="ux-form-item">
            <label className="ux-form-label">
              减免 <span className="hint">选填，最多 {maxDiscount} 元</span>
            </label>
            <div className="ux-field-with-suffix">
              <Form.Item name="discountAmount" noStyle>
                <InputNumber
                  min={0}
                  max={maxDiscount}
                  precision={2}
                  placeholder="0"
                  style={{ width: '100%' }}
                  className="ux-input mono"
                />
              </Form.Item>
              <span className="suffix">元</span>
            </div>
          </div>
        )}

        <div className="ux-form-item">
          <label className="ux-form-label">
            备注 <span className="hint">选填</span>
          </label>
          <Form.Item name="note" noStyle>
            <Input placeholder={notePlaceholder} className="ux-input" />
          </Form.Item>
        </div>
      </Form>
      {hint && <div className="ux-note">{hint}</div>}
    </Modal>
  );
}

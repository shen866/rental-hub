import Form from '../../../components/Form';
import usePopupTarget from '../../../hooks/usePopupTarget';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { TextArea, Button, Input } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { formatMoney } from '../../../lib/format';
import type { CheckoutSettlementFormValues } from './checkout-settlement';

type Fee = NonNullable<CheckoutSettlementFormValues['extraFees']>[number];

/** 每笔费用在独立小表单中编辑，保存后立即回填金额与说明。 */
export default function CheckoutExtraFeeFields({
  id,
  value = [],
  onChange,
}: {
  id?: string;
  value?: Fee[];
  onChange?: (value: Fee[]) => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [formIndex, feeTransition] = usePopupTarget(index);
  const close = () => setIndex(null);
  function saveFee(fee: Fee) {
    if (index === null) return;
    const next = value.slice();
    next[index] = { ...fee, name: fee.name.trim(), note: fee.note?.trim() };
    onChange?.(next);
    close();
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        {value.map((fee, i) => (
          <div
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 [border-bottom:1px_solid_var(--line)]"
            key={i}
          >
            <Button
              type="button"
              size="small"
              fill="none"
              onClick={() => setIndex(i)}
            >
              {fee.name} · {formatMoney(Number(fee.amount))}
            </Button>
            <Button
              type="button"
              size="small"
              color="danger"
              fill="none"
              aria-label={`删除${fee.name}`}
              onClick={() => onChange?.(value.filter((_, j) => j !== i))}
            >
              <DeleteOutline />
            </Button>
          </div>
        ))}
        <div>
          <Button
            id={id}
            size="small"
            type="button"
            fill="outline"
            onClick={() => setIndex(value.length)}
          >
            <AddOutline aria-hidden /> 添加费用
          </Button>
        </div>
      </div>
      {formIndex !== null && (
        <ResponsivePopup
          {...feeTransition}
          formLayout
          label={value[formIndex] ? '编辑费用' : '添加费用'}
          onClose={close}
        >
          <Form
            initialValues={value[formIndex]}
            onFinish={saveFee}
            footer={
              <Form.Submit size="small" color="primary">
                保存费用
              </Form.Submit>
            }
          >
            <div className="form-field-pair">
              <Form.Item
                name="name"
                label="费用名称"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: '请填写费用名称',
                  },
                ]}
              >
                <Input
                  className="field-input"
                  maxLength={50}
                  placeholder="如卫生费"
                />
              </Form.Item>
              <Form.Item
                name="amount"
                label="金额（元）"
                rules={[
                  { required: true, message: '请填写金额' },
                  {
                    pattern: /^(?!0+(?:\.0+)?$)\d+(?:\.\d{1,2})?$/,
                    message: '请输入大于零的金额，最多两位小数',
                  },
                ]}
              >
                <Input
                  className="field-input"

                  inputMode="decimal"
                />
              </Form.Item>
            </div>
            <Form.Item name="note" label="说明">
              <TextArea
                rows={3}
                showCount
                className="field-textarea"
                maxLength={500}
              />
            </Form.Item>
          </Form>
        </ResponsivePopup>
      )}
    </>
  );
}

import type { ReactNode } from 'react';
import { Form, Input } from 'antd-mobile';
import fieldStyles from '../../../styles/fields.module.css';

/** 登记终读数时在输入框下展示本次交接对应的抄表信息。 */
export default function CheckoutMeterField({
  meterType,
  required = false,
  description,
  minimum,
}: {
  meterType: 'WATER' | 'POWER';
  required?: boolean;
  description?: ReactNode;
  minimum?: number;
}) {
  const water = meterType === 'WATER';
  const label = water ? '水表' : '电表';
  const unit = water ? '吨' : '度';
  return (
    <Form.Item
      name={water ? 'finalWaterReading' : 'finalPowerReading'}
      label={`${label}终读数（${unit}）`}
      description={description}
      rules={[{ required, message: `请填写${label}终读数` }]}
    >
      <Input
        className={fieldStyles.fieldInput}
        type="number"
        inputMode="decimal"
        min={Math.max(0, minimum ?? 0)}
        step={0.01}
        placeholder={unit}
      />
    </Form.Item>
  );
}

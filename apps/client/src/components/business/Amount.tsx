import { TextInput } from '../ui/TextInput';

/**
 * 业务金额。按元填写单据金额。
 * 默认字段名 amount，最低 0.01，可用 min 和 max 调整。
 *
 * @example
 * ```tsx
 * <Amount name="refund" label="退款金额（元）" max={balance} />
 * ```
 */
export function Amount({
  name = 'amount',
  label = '金额（元）',
  defaultValue,
  max,
  min = 0.01,
}: {
  name?: string;
  label?: string;
  defaultValue?: number;
  max?: number;
  min?: number;
}) {
  return (
    <TextInput
      decimal
      label={label}
      name={name}
      required
      min={min}
      max={max}
      defaultValue={defaultValue}
    />
  );
}

import type { ComponentProps } from 'react';
import { FormItem } from './FormItem';
import { TextInput } from './TextInput';

/** 设置数值行。保留原生表单校验与提交，单位独立于输入值。 */
export function SettingNumber({
  label,
  unit,
  help,
  ...input
}: Omit<ComponentProps<'input'>, 'type' | 'ref'> & {
  label: string;
  unit: string;
  help?: string;
}) {
  return (
    <FormItem
      as="label"
      className="tw:flex tw:items-center tw:justify-between tw:gap-sm tw:py-sm tw:not-first:divider-t"
    >
      <span className="tw:min-w-0 tw:wrap-anywhere">
        {label}
        {help && <small className="tw:block tw:text-secondary">{help}</small>}
      </span>
      <span className="tw:flex tw:items-center tw:gap-sm tw:text-secondary tw:shrink-0">
        <span className={Number(input.max) > 999 ? 'tw:w-32' : 'tw:w-18'}>
          <TextInput
            aria-label={label + '（' + unit + '）'}
            inputMode="numeric"
            {...input}
            type="number"
            className="tw:w-full tw:text-center tw:tabular-nums"
          />
        </span>
        {unit}
      </span>
    </FormItem>
  );
}

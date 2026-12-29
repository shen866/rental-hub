import { type PaymentMethod } from '@rental-hub/api-client';
import { FormItem } from '../ui/FormItem';
import { Choice } from '../ui/Choice/Choice';

import { methods, isPaymentMethod } from './payment';

const allMethods = Object.keys(methods).filter(isPaymentMethod);
/** 未指定默认渠道时，要求用户明确选择实际收付方式。 */
export function PaymentMethodField({
  label = '收付方式',
  name = 'method',
  options = allMethods,
  defaultValue,
  onChange,
}: {
  label?: string;
  name?: string;
  options?: readonly PaymentMethod[];
  defaultValue?: PaymentMethod;
  onChange?: (method: PaymentMethod) => void;
}) {
  const choices = options.map((value) => ({ value, label: methods[value] }));
  return (
    <FormItem label={label}>
      <Choice
        label={label}
        name={name}
        onChange={(method) => {
          if (isPaymentMethod(method)) onChange?.(method);
        }}
        required
        defaultValue={defaultValue ?? ''}
        options={
          defaultValue
            ? choices
            : [
                { value: '', label: '请选择实际方式', disabled: true },
                ...choices,
              ]
        }
      />
    </FormItem>
  );
}

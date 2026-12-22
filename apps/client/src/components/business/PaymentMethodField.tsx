import { type PaymentMethod } from '@rental-hub/api-client';
import { FormItem } from '../ui/FormItem';
import { Choice } from '../ui/Choice/Choice';

export const methods: Record<PaymentMethod, string> = {
  CASH: '现金',
  WECHAT: '微信',
  ALIPAY: '支付宝',
  BANK_TRANSFER: '银行转账',
  OTHER: '其他',
};
const allMethods = Object.keys(methods) as PaymentMethod[];
/** 未指定默认渠道时，要求用户明确选择实际收付方式。 */
export function PaymentMethodField({
  label = '收付方式',
  name = 'method',
  options = allMethods,
  defaultValue,
}: {
  label?: string;
  name?: string;
  options?: readonly PaymentMethod[];
  defaultValue?: PaymentMethod;
}) {
  const choices = options.map((value) => ({ value, label: methods[value] }));
  return (
    <FormItem label={label}>
      <Choice
        label={label}
        name={name}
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

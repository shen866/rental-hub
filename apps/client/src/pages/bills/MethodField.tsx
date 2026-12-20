import { FormChoice } from '../../components/ui/FormPanels';
import { type PaymentMethod } from '@rental-hub/api-client';

export const methods: Record<PaymentMethod, string> = {
  CASH: '现金',
  WECHAT: '微信',
  ALIPAY: '支付宝',
  BANK_TRANSFER: '银行转账',
  OTHER: '其他',
};
export default function MethodField() {
  return (
    <div className="controlField">
      收付方式
      <FormChoice fieldTitle="收付方式" name="method" required defaultValue="">
        <option value="" disabled>
          请选择实际方式
        </option>
        {Object.entries(methods).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </FormChoice>
    </div>
  );
}

import type { PaymentMethod } from '@rental-hub/api-client';
import { read } from '@rental-hub/frontend/read';

export const methods: Record<PaymentMethod, string> = {
  CASH: '现金',
  WECHAT: '微信',
  ALIPAY: '支付宝',
  BANK_TRANSFER: '银行转账',
  OTHER: '其他',
};

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && Object.hasOwn(methods, value);
}

export function paymentMethod(form: FormData) {
  const method = read(form, 'method');
  if (!isPaymentMethod(method)) throw new Error('请选择实际收付方式');
  return method;
}

export function receipt(form: FormData, requestId: string) {
  return {
    requestId,
    amount: Number(read(form, 'amount')),
    method: paymentMethod(form),
  };
}

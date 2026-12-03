/** 校验金额原文和当前操作的金额范围，留空交由字段的必填规则处理。 */
export function amountRule(min = 0, max?: number) {
  return {
    validator(_: unknown, value?: string | number) {
      if (value == null || value === '') return Promise.resolve();
      const amount = Number(value);
      if (!/^\d+(\.\d{1,2})?$/.test(String(value)) || !Number.isFinite(amount))
        return Promise.reject(
          new Error('请输入非负金额，最多两位小数，如 2000.50'),
        );
      if (amount < min)
        return Promise.reject(new Error(`金额不能低于 ${min} 元`));
      if (max !== undefined && amount > max)
        return Promise.reject(new Error(`金额不能超过 ${max} 元`));
      return Promise.resolve();
    },
  };
}

import type { Rule } from 'antd-mobile/es/components/form';

export const required = (message: string): Rule => ({
  validator(_rule, value: unknown) {
    const empty =
      value === null ||
      value === undefined ||
      (typeof value === 'string' && !value.trim());
    return empty ? Promise.reject(new Error(message)) : Promise.resolve();
  },
});

export const selectorValueProps = {
  getValueProps: (value?: string) => ({ value: value ? [value] : [] }),
  getValueFromEvent: (values: string[]) => values[0] ?? '',
};

export const phoneRule: Rule = {
  pattern: /^1\d{10}$/,
  message: '请输入正确的 11 位手机号',
};

export const strongPasswordRule: Rule = {
  pattern: /^(?=.*[A-Za-z])(?=.*\d).{12,72}$/,
  message: '密码须为 12–72 位，并同时包含字母和数字',
};

export function positiveNumber(message: string): Rule {
  return {
    validator(_rule, value: number | null | undefined) {
      if (value === null || value === undefined || value > 0)
        return Promise.resolve();
      return Promise.reject(new Error(message));
    },
  };
}

export function nonNegativeNumber(message: string): Rule {
  return {
    validator(_rule, value: number | null | undefined) {
      if (value === null || value === undefined || value >= 0)
        return Promise.resolve();
      return Promise.reject(new Error(message));
    },
  };
}

export const integerRule: Rule = {
  validator(_rule, value: number | null | undefined) {
    if (value === null || value === undefined || Number.isInteger(value))
      return Promise.resolve();
    return Promise.reject(new Error('请输入整数'));
  },
};

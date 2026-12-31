import { signaturePlaceholder } from './smsPresets';
export const parameterSources = [
  { value: '{phone}', label: '手机号' },
  { value: '{code}', label: '验证码' },
  { value: '{minutes}', label: '有效期' },
  { value: '{secret}', label: '密钥' },
  { value: 'text', label: '自定义' },
] as const;

export type SmsParameter = {
  id: number;
  name: string;
  source: string;
  text: string;
};

/** 复合模板与固定值按原文编辑，避免丢失已有通道的变量和空格。 */
export function parseParameters(params: string): SmsParameter[] {
  const pairs: unknown = JSON.parse(params);
  if (!pairs || typeof pairs !== 'object' || Array.isArray(pairs))
    throw new Error('短信参数格式错误');
  return Object.entries(pairs).map(([name, value], id) => {
    if (typeof value !== 'string') throw new Error('短信参数值必须是文本');
    const variable = parameterSources.find(
      (item) => item.value !== 'text' && item.value === value,
    );
    return {
      id,
      name,
      source: variable?.value ?? 'text',
      text: variable ? '' : value,
    };
  });
}

export function parameterPayload(rows: SmsParameter[]) {
  const pairs = rows.map(
    ({ name, source, text }) =>
      [name, source === 'text' ? text : source] as const,
  );
  const params = JSON.stringify(Object.fromEntries(pairs));
  let error = '';
  if (rows.some((row) => !row.name)) error = '请填写参数名。';
  else if (rows.some((row) => !/^[\w.-]+$/.test(row.name)))
    error = '参数名只能包含字母、数字、下划线、点和短横线。';
  else if (new Set(rows.map((row) => row.name)).size !== rows.length)
    error = '参数名不能重复。';
  else if (
    pairs.some(([, value]) =>
      /[{}]/.test(value.replace(/\{(phone|code|minutes|secret)\}/g, '')),
    )
  )
    error = '自定义内容中有无法识别的变量。';
  else if (
    !pairs.some(([, value]) => value.includes('{phone}')) ||
    !pairs.some(([, value]) => value.includes('{code}'))
  )
    error = '请求参数需要包含手机号和验证码。';
  else if (params.includes(signaturePlaceholder))
    error = '请将示例签名替换为已审核的短信签名。';
  else if (params.length > 4096) error = '请求参数过长，请精简后再保存。';
  return { params, error };
}

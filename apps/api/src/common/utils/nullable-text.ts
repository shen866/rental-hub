/** 空白文本存为 NULL，省略的更新字段保留 undefined。 */
export function nullableText(value: string | null | undefined) {
  return value === undefined ? undefined : value?.trim() || null;
}

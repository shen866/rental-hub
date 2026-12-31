export function quotaLabel(value: number) {
  return value === -1 ? '不限' : value === -2 ? '继承默认' : String(value);
}

const yuan = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
});
export function money(value: number) {
  return yuan.format(value);
}

export const limit = (n: number) => (n < 0 ? '不限' : n);
export const usage = (n: number, max: number) =>
  n +
  ' / ' +
  limit(max) +
  (max >= 0 && n >= max ? (n > max ? ' · 已超额' : ' · 已达上限') : '');

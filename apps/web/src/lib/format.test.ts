import {
  formatAmount,
  formatDate,
  formatDateTime,
  formatPercent,
} from './format';

describe('formatAmount', () => {
  it('整数金额显示两位小数', () => {
    expect(formatAmount(1000)).toBe('1,000.00');
  });

  it('千分位分组并保留两位小数', () => {
    expect(formatAmount(1234567.891)).toBe('1,234,567.89');
  });

  it('四舍五入到两位小数', () => {
    expect(formatAmount(1.006)).toBe('1.01');
    expect(formatAmount(1.994)).toBe('1.99');
  });

  it('null/undefined/NaN 渲染为占位符', () => {
    expect(formatAmount(null)).toBe('-');
    expect(formatAmount(undefined)).toBe('-');
    expect(formatAmount(Number.NaN)).toBe('-');
  });

  it('零金额显示 0.00', () => {
    expect(formatAmount(0)).toBe('0.00');
  });
});

describe('formatDate', () => {
  it('ISO 字符串格式化为 YYYY-MM-DD', () => {
    expect(formatDate('2026-08-29T10:30:00.000Z')).toBe('2026-08-29');
  });

  it('Date 对象格式化为 YYYY-MM-DD', () => {
    expect(formatDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('null/undefined 渲染为占位符', () => {
    expect(formatDate(null)).toBe('-');
    expect(formatDate(undefined)).toBe('-');
    expect(formatDate('')).toBe('-');
  });
});

describe('formatDateTime', () => {
  it('格式化为 YYYY-MM-DD HH:mm', () => {
    expect(formatDateTime(new Date(2026, 7, 29, 9, 5))).toBe(
      '2026-08-29 09:05',
    );
  });

  it('null/undefined 渲染为占位符', () => {
    expect(formatDateTime(null)).toBe('-');
  });
});

describe('formatPercent', () => {
  it('0-1 比率转为一位小数百分比', () => {
    expect(formatPercent(0.853)).toBe('85.3%');
    expect(formatPercent(1)).toBe('100.0%');
    expect(formatPercent(0)).toBe('0.0%');
  });

  it('null/undefined/NaN 渲染为占位符', () => {
    expect(formatPercent(null)).toBe('-');
    expect(formatPercent(undefined)).toBe('-');
    expect(formatPercent(Number.NaN)).toBe('-');
  });
});

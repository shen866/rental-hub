import { dateKeyOf, startOfUtcDay } from './date.util';

describe('startOfUtcDay', () => {
  it('对齐到 UTC 当天零点', () => {
    expect(
      startOfUtcDay(new Date('2025-03-05T15:30:00.000Z'))
        .toDate()
        .toISOString(),
    ).toBe('2025-03-05T00:00:00.000Z');
  });

  it('支持字符串入参', () => {
    expect(startOfUtcDay('2025-03-05T15:30:00.000Z').hour()).toBe(0);
  });
});

describe('dateKeyOf', () => {
  it('输出 UTC 日历日键', () => {
    expect(dateKeyOf(new Date('2025-03-05T23:30:00.000Z'))).toBe('2025-03-05');
  });
});

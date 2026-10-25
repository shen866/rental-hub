import {
  dateKeyOf,
  startOfDay,
  businessToday,
  businessDateStart,
} from './date.util';

describe('startOfDay', () => {
  it('对齐到 UTC 当天零点', () => {
    expect(
      startOfDay(new Date('2025-03-05T15:30:00.000Z')).toDate().toISOString(),
    ).toBe('2025-03-05T00:00:00.000Z');
  });

  it('支持字符串入参', () => {
    expect(startOfDay('2025-03-05T15:30:00.000Z').hour()).toBe(0);
  });
});

describe('dateKeyOf', () => {
  it('输出 UTC 日历日键', () => {
    expect(dateKeyOf(new Date('2025-03-05T23:30:00.000Z'))).toBe('2025-03-05');
  });
});

describe('上海业务日期与日历日期', () => {
  it('上海午夜改变业务日，不受服务器时区影响', () => {
    expect(businessToday(new Date('2026-09-13T15:59:59Z'))).toBe('2026-09-13');
    expect(businessToday(new Date('2026-09-13T16:00:00Z'))).toBe('2026-09-14');
    expect(businessToday(new Date('2026-02-28T23:30:00Z'))).toBe('2026-03-01');
    expect(
      businessDateStart(new Date('2026-09-13T16:00:00Z')).toISOString(),
    ).toBe('2026-09-14T00:00:00.000Z');
  });
  it('历史 date 列日历值保持不变', () => {
    expect(dateKeyOf('2026-09-13')).toBe('2026-09-13');
  });
});

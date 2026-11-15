import { firstServiceMonthAmount } from './service-charge';

describe('首月网费按实际账期天数', () => {
  it.each([
    ['2026-12-15', '2027-01-05', 9.68],
    ['2026-11-15', '2026-11-15', 30],
    ['2026-11-15', '2026-12-14', 1],
    ['2026-01-31', '2026-02-01', 28.93],
    ['2024-01-31', '2024-02-01', 28.97],
    ['2026-01-31', '2026-03-30', 0.97],
  ])('%s 起租、%s 开通，月费30元首月为 %s', (start, opening, expected) => {
    expect(firstServiceMonthAmount(30, start, opening)).toBe(expected);
  });
});

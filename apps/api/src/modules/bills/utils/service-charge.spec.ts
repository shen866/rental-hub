import { serviceChargePeriod } from './service-charge';

describe('服务费沿用租金账期', () => {
  it.each([
    ['2024-01-31', '2024-02-28', 1],
    ['2024-02-29', '2024-03-30', 1],
    ['2024-01-31', '2024-04-29', 3],
    ['2024-01-31', '2024-02-15', 0],
  ] as const)('月末起租，%s 至 %s 包含 %i 个完整月', (start, end, months) => {
    const period = serviceChargePeriod(
      '2024-01-31',
      { periodStart: start, periodEnd: end },
      null,
    );
    expect(period?.months ?? 0).toBe(months);
  });
});

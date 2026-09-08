import { getDefaultRentFrom } from './import-defaults';

it.each([
  ['2026-04-10', '2026-09-01', 'MONTHLY', '2026-09-10'],
  ['2026-04-10', '2026-09-11', 'MONTHLY', '2026-10-10'],
  ['2026-04-10', '2026-09-10', 'MONTHLY', '2026-09-10'],
  ['2026-04-10', '2026-09-01', 'QUARTERLY', '2026-10-10'],
  ['2026-04-10', '2026-09-01', 'YEARLY', '2027-04-10'],
  ['2026-01-31', '2026-02-01', 'MONTHLY', '2026-02-28'],
  ['2026-01-31', '2026-03-01', 'MONTHLY', '2026-03-31'],
  ['2024-01-31', '2024-02-01', 'MONTHLY', '2024-02-29'],
])(
  '起租 %s、接管 %s、周期 %s 时默认 %s',
  (start, takeover, cycle, expected) => {
    expect(getDefaultRentFrom(start, takeover, cycle, [])).toBe(expected);
  },
);
it('顺延已被历史租金或固定费覆盖的账期，忽略作废账单与水电期间', () => {
  expect(
    getDefaultRentFrom('2026-04-10', '2026-09-01', 'MONTHLY', [
      {
        status: 'PAID',
        items: [{ category: 'RENT', periodEnd: '2026-10-09' }],
      },
      {
        status: 'PAID',
        items: [{ category: 'UTILITY', periodEnd: '2026-12-31' }],
      },
      {
        status: 'VOID',
        items: [{ category: 'RENT', periodEnd: '2027-01-09' }],
      },
    ]),
  ).toBe('2026-10-10');
});
it('付款周期未知时不擅自按月计算', () => {
  expect(
    getDefaultRentFrom('2026-04-10', '2026-09-01', undefined, []),
  ).toBeUndefined();
});

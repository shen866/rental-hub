import type { Lease, MeterReading } from '@rental-hub/api-client';
import {
  getBaselineReadings,
  getDefaultBaselineReading,
  getDefaultRentFrom,
} from './import-defaults';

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
  '起租 %s、数据截止日 %s、周期 %s 时默认 %s',
  (start, cutoff, cycle, expected) => {
    expect(getDefaultRentFrom(start, cutoff, cycle, [])).toBe(expected);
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

/** 只保留读数过滤所需的字段，聚焦日期与归属。 */
const baselineLease = {
  id: 'lease-1',
  startDate: '2026-04-10',
  importHandover: { cutoffDate: '2026-09-01' },
} as unknown as Lease;

it('读数候选项含数据截止日之后登记的事实，只排除其他租约与起租日之前的记录', () => {
  const readings = [
    { id: 'later', leaseId: 'lease-1', readingDate: '2026-09-02', value: 130 },
    {
      id: 'settled',
      leaseId: 'lease-1',
      readingDate: '2026-08-31',
      value: 120,
    },
    {
      id: 'other-lease',
      leaseId: 'lease-2',
      readingDate: '2026-08-30',
      value: 999,
    },
    {
      id: 'before-start',
      leaseId: 'lease-1',
      readingDate: '2026-04-01',
      value: 10,
    },
  ] as unknown as MeterReading[];
  expect(
    getBaselineReadings(baselineLease, readings).map((row) => row.id),
  ).toEqual(['later', 'settled']);
  expect(getDefaultBaselineReading(baselineLease, readings)?.id).toBe(
    'settled',
  );
});

it('默认起算读数同一天有多条时不代选，全部晚于数据截止日时也不带默认值', () => {
  const sameDay = [
    { id: 'a', leaseId: 'lease-1', readingDate: '2026-08-31', value: 120 },
    { id: 'b', leaseId: 'lease-1', readingDate: '2026-08-31', value: 121 },
  ] as unknown as MeterReading[];
  expect(getDefaultBaselineReading(baselineLease, sameDay)).toBeUndefined();
  const allAfter = [
    { id: 'later', leaseId: 'lease-1', readingDate: '2026-09-02', value: 130 },
  ] as unknown as MeterReading[];
  expect(getBaselineReadings(baselineLease, allAfter)).toHaveLength(1);
  expect(getDefaultBaselineReading(baselineLease, allAfter)).toBeUndefined();
});

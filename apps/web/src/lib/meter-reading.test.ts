import type { MeterReadingResponseDto } from '@rental-hub/api-client';
import dayjs from 'dayjs';
import {
  buildReadingCorrection,
  computeUtilityUsagePreview,
  defaultReadingMonth,
  earliestReadingMonth,
  mergeReadingsByMonth,
  type MergedReadingRow,
  withinBillingWindow,
} from './meter-reading';

describe('defaultReadingMonth', () => {
  it('缺初始读数默认补租约起始月', () => {
    expect(
      defaultReadingMonth('MISSING_INITIAL', '2025-07-15').isSame(
        dayjs('2025-07-15'),
      ),
    ).toBe(true);
  });

  it('其余状态或缺失起始日回落当月', () => {
    expect(
      defaultReadingMonth('PENDING', '2025-07-15').isSame(dayjs(), 'day'),
    ).toBe(true);
    expect(
      defaultReadingMonth('MISSING_INITIAL', null).isSame(dayjs(), 'day'),
    ).toBe(true);
  });
});

describe('earliestReadingMonth', () => {
  it('取各任务应抄月份中最早的（缺初始读数起始月早于当月）', () => {
    expect(
      earliestReadingMonth([
        { readingStatus: 'PENDING', startDate: '2025-01-01' },
        { readingStatus: 'MISSING_INITIAL', startDate: '2024-12-01' },
      ]).isSame(dayjs('2024-12-01')),
    ).toBe(true);
  });

  it('空列表回落当月', () => {
    expect(earliestReadingMonth([]).isSame(dayjs(), 'day')).toBe(true);
  });
});

describe('withinBillingWindow', () => {
  /** 距今 N 天后的日期（ISO 字符串） */
  const dateInDays = (days: number) =>
    dayjs().add(days, 'day').format('YYYY-MM-DD');

  it('缺初始读数与任务逾期视为立即处理，出账日在窗口外也保留', () => {
    expect(withinBillingWindow(dateInDays(30), 5, 'MISSING_INITIAL')).toBe(
      true,
    );
    expect(withinBillingWindow(dateInDays(30), 5, 'OVERDUE')).toBe(true);
  });

  it('已过出账日（含无出账日的逾期任务）在任何窗口都保留', () => {
    expect(withinBillingWindow(dateInDays(-1), 5)).toBe(true);
    expect(withinBillingWindow(dateInDays(-1), 1)).toBe(true);
  });

  it('待抄表只在出账窗口内保留，无出账日仅在不限窗口时显示', () => {
    expect(withinBillingWindow(dateInDays(2), 5)).toBe(true);
    expect(withinBillingWindow(dateInDays(6), 5)).toBe(false);
    expect(withinBillingWindow(null, 5)).toBe(false);
    expect(withinBillingWindow(null, null)).toBe(true);
  });

  it('不限窗口时全部显示', () => {
    expect(withinBillingWindow(dateInDays(30), null)).toBe(true);
  });
});

describe('computeUtilityUsagePreview', () => {
  it('读数与单价齐全时按差值计算用量与金额', () => {
    expect(
      computeUtilityUsagePreview({
        previousWater: 100,
        currentWater: 110,
        previousPower: 200,
        currentPower: 250,
        waterUnitPrice: 4,
        powerUnitPrice: 1.5,
      }),
    ).toEqual({
      waterUsage: 10,
      powerUsage: 50,
      waterAmount: 40,
      powerAmount: 75,
    });
  });

  it('任一读数或单价缺失时对应表计返回 null', () => {
    expect(
      computeUtilityUsagePreview({
        previousWater: 100,
        waterUnitPrice: 4,
        powerUnitPrice: 1.5,
      }),
    ).toEqual({
      waterUsage: null,
      powerUsage: null,
      waterAmount: null,
      powerAmount: null,
    });
  });

  it('读数倒退时用量为负（金额交由展示层按 0 元标红提示）', () => {
    const preview = computeUtilityUsagePreview({
      previousWater: 110,
      currentWater: 100,
      waterUnitPrice: 4,
    });
    expect(preview.waterUsage).toBe(-10);
    expect(preview.waterAmount).toBe(-40);
    expect(preview.powerUsage).toBeNull();
  });
});

describe('mergeReadingsByMonth', () => {
  /** 扁平读数夹具：缺省水电共用归属，按需覆盖 */
  const reading = (
    overrides: Partial<MeterReadingResponseDto> = {},
  ): MeterReadingResponseDto => ({
    id: 'w1',
    month: '2025-02-01T00:00:00.000Z',
    value: 130,
    usageOffset: 0,
    meterType: 'WATER',
    meterScope: 'ROOM',
    meterCode: 'RM-WATER-1',
    leaseId: 'l1',
    masterLeaseId: null,
    roomId: 'r1',
    roomNo: '101',
    apartmentId: 'a1',
    apartmentName: '公寓A',
    transition: null,
    note: null,
    correctedAt: null,
    correctionNote: null,
    createdAt: '2025-02-01T00:00:00Z',
    updatedAt: '2025-02-01T00:00:00Z',
    ...overrides,
  });

  it('合并同月水电读数并保留记录 id、修改时间与最近更正时间', () => {
    const rows = mergeReadingsByMonth([
      reading({
        id: 'w1',
        value: 130,
        meterType: 'WATER',
        createdAt: '2025-02-01T02:00:00Z',
        updatedAt: '2025-02-03T00:00:00Z',
        correctedAt: '2025-02-03T00:00:00Z',
        correctionNote: '末位多录一个 0',
      }),
      reading({
        id: 'p1',
        value: 260,
        meterType: 'POWER',
        meterCode: 'RM-POWER-1',
        createdAt: '2025-02-01T01:00:00Z',
        updatedAt: '2025-02-01T01:00:00Z',
        correctedAt: null,
      }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      waterValue: 130,
      powerValue: 260,
      waterReadingId: 'w1',
      powerReadingId: 'p1',
      updatedAt: '2025-02-03T00:00:00Z',
      correctedAt: '2025-02-03T00:00:00Z',
      note: '更正原因：末位多录一个 0',
    });
  });

  it('不同月份各自成行并按月份倒序返回', () => {
    const rows = mergeReadingsByMonth([
      reading({
        id: 'w1',
        month: '2025-01-01T00:00:00.000Z',
        value: 100,
        meterType: 'WATER',
      }),
      reading({
        id: 'w2',
        month: '2025-02-01T00:00:00.000Z',
        value: 130,
        meterType: 'WATER',
      }),
    ]);

    expect(rows.map((row) => row.waterValue)).toEqual([130, 100]);
  });
});

describe('buildReadingCorrection', () => {
  const row: MergedReadingRow = {
    key: '2025-02-01T00:00:00.000Z',
    month: '2025-02-01T00:00:00.000Z',
    waterValue: 130,
    powerValue: 260,
    waterReadingId: 'w1',
    powerReadingId: 'p1',
  };

  it('只提交实际改动的读数', () => {
    expect(
      buildReadingCorrection(row, {
        month: dayjs('2025-02-01'),
        waterValue: 130,
        powerValue: 1234,
      }),
    ).toEqual([{ readingId: 'p1', value: 1234 }]);
  });

  it('无改动时返回空数组', () => {
    expect(
      buildReadingCorrection(row, {
        month: dayjs('2025-02-01'),
        waterValue: 130,
        powerValue: 260,
      }),
    ).toEqual([]);
  });

  it('月份改动时同时作用于当月水电两条读数', () => {
    expect(
      buildReadingCorrection(row, {
        month: dayjs('2025-03-01'),
        waterValue: 130,
        powerValue: 260,
      }),
    ).toEqual([
      { readingId: 'w1', value: 130, month: '2025-03' },
      { readingId: 'p1', value: 260, month: '2025-03' },
    ]);
  });

  it('当月只有一条读数时忽略缺失的一条', () => {
    expect(
      buildReadingCorrection(
        { ...row, powerReadingId: undefined, powerValue: undefined },
        { month: dayjs('2025-02-01'), waterValue: 131 },
      ),
    ).toEqual([{ readingId: 'w1', value: 131 }]);
  });

  it('表单尚未回填时不产出提交项', () => {
    expect(buildReadingCorrection(row, {})).toEqual([]);
  });
});

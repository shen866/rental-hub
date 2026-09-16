import type { MeterReading } from '@rental-hub/api-client';
import dayjs from 'dayjs';
import {
  buildReadingCorrection,
  computeUtilityUsagePreview,
  mergeReadingsByMonth,
  type MergedReadingRow,
} from './meter-reading';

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
  it('合并同月水电读数并保留记录 id、录入/修改时间与最近更正时间', () => {
    const rows = mergeReadingsByMonth([
      {
        id: 'w1',
        meterId: 'mw1',
        month: '2025-02-01T00:00:00.000Z',
        value: 130,
        usageOffset: 0,
        meter: { type: 'WATER' },
        createdAt: '2025-02-01T02:00:00Z',
        updatedAt: '2025-02-03T00:00:00Z',
        correctedAt: '2025-02-03T00:00:00Z',
        correctionNote: '末位多录一个 0',
      },
      {
        id: 'p1',
        meterId: 'mp1',
        month: '2025-02-01T00:00:00.000Z',
        value: 260,
        usageOffset: 0,
        meter: { type: 'POWER' },
        createdAt: '2025-02-01T01:00:00Z',
        updatedAt: '2025-02-01T01:00:00Z',
        correctedAt: null,
      },
    ] as MeterReading[]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      waterValue: 130,
      powerValue: 260,
      waterReadingId: 'w1',
      powerReadingId: 'p1',
      recordedAt: '2025-02-01T01:00:00Z',
      updatedAt: '2025-02-03T00:00:00Z',
      correctedAt: '2025-02-03T00:00:00Z',
      note: '更正原因：末位多录一个 0',
    });
  });

  it('不同月份各自成行并按月份倒序返回', () => {
    const rows = mergeReadingsByMonth([
      {
        id: 'w1',
        meterId: 'mw1',
        month: '2025-01-01T00:00:00.000Z',
        value: 100,
        usageOffset: 0,
        meter: { type: 'WATER' },
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
      },
      {
        id: 'w2',
        meterId: 'mw1',
        month: '2025-02-01T00:00:00.000Z',
        value: 130,
        usageOffset: 0,
        meter: { type: 'WATER' },
        createdAt: '2025-02-01T00:00:00Z',
        updatedAt: '2025-02-01T00:00:00Z',
      },
    ] as MeterReading[]);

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

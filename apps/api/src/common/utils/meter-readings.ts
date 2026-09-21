import { IsNull, LessThan, LessThanOrEqual, Repository } from 'typeorm';
import { MeterReading } from '../../modules/bills/entities/meter-reading.entity';
import { monthOf, startOfMonth } from './date.util';

export type UtilityReadings = {
  previousWater: MeterReading | null;
  currentWater: MeterReading | null;
  previousPower: MeterReading | null;
  currentPower: MeterReading | null;
};

/** 读数归属域（分表按租约、总表按拿房合同），「每月一条」的唯一范围 */
export type ReadingTenancy = {
  leaseId?: string | null;
  masterLeaseId?: string | null;
};

/** 读数齐全要求：本期与上期月份的读数均已登记 */
export const hasCompleteUtilityReadings = (
  readings: UtilityReadings,
): boolean => {
  const { previousWater, currentWater, previousPower, currentPower } = readings;
  return !!previousWater && !!currentWater && !!previousPower && !!currentPower;
};

const monthKey = (month: Date): number => startOfMonth(month).valueOf();

const matchesTenancy = (reading: MeterReading, tenancy: ReadingTenancy) =>
  (reading.leaseId ?? null) === (tenancy.leaseId ?? null) &&
  (reading.masterLeaseId ?? null) === (tenancy.masterLeaseId ?? null);

const tenancyWhere = (
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
) => ({
  meterId,
  month: monthOf(month),
  leaseId: tenancy.leaseId ?? IsNull(),
  masterLeaseId: tenancy.masterLeaseId ?? IsNull(),
});

/** 查找归属域在某月的读数（每月至多一条，异常多条时取最近录入的一条） */
export const findTenancyReadingAtMonth = async (
  repo: Repository<MeterReading>,
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
): Promise<MeterReading | null> => {
  return repo.findOne({
    where: tenancyWhere(meterId, month, tenancy),
    order: { createdAt: 'DESC' },
  });
};

/** 查找归属域在指定月份之前最近的一条读数（尾期结算起算用） */
export const findTenancyReadingBeforeMonth = async (
  repo: Repository<MeterReading>,
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
): Promise<MeterReading | null> => {
  return repo.findOne({
    where: {
      ...tenancyWhere(meterId, month, tenancy),
      month: LessThan(monthOf(month)),
    },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
};

/**
 * 在已取回的表计读数列表（按月份倒序）中找归属域某月的读数，
 * 与 findTenancyReadingAtMonth 同语义，用于列表场景免逐条查询。
 */
export const findTenancyReadingAtMonthInList = (
  readings: MeterReading[] | undefined,
  month: Date,
  tenancy: ReadingTenancy,
): MeterReading | null => {
  if (!readings) return null;
  const key = monthKey(month);
  return (
    readings.find(
      (reading) =>
        monthKey(reading.month) === key && matchesTenancy(reading, tenancy),
    ) ?? null
  );
};

/**
 * 在已取回的表计读数列表（按月份倒序）中找归属域在指定月份之后最早的一条读数，
 * 用于抄表录入「下期已登记读数」上限提示。列表倒序，遍历覆盖后即为最早的下期。
 */
export const findTenancyReadingAfterMonthInList = (
  readings: MeterReading[] | undefined,
  month: Date,
  tenancy: ReadingTenancy,
): MeterReading | null => {
  if (!readings) return null;
  const anchor = monthKey(month);
  let found: MeterReading | null = null;
  for (const reading of readings) {
    if (monthKey(reading.month) > anchor && matchesTenancy(reading, tenancy))
      found = reading;
  }
  return found;
};

/** 查找表计在指定月份（含）之前最近的一条读数（不限归属域，估算/统计场景用） */
export const findReadingAtOrBeforeMonth = async (
  repo: Repository<MeterReading>,
  meterId: string,
  month: Date,
): Promise<MeterReading | null> => {
  return repo.findOne({
    where: { meterId, month: LessThanOrEqual(monthOf(month)) },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
};

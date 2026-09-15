import { LessThanOrEqual, Repository } from 'typeorm';
import { MeterReading } from '../../modules/bills/entities/meter-reading.entity';
import { startOfDay } from './date.util';

export type UtilityReadings = {
  previousWater: MeterReading | null;
  currentWater: MeterReading | null;
  previousPower: MeterReading | null;
  currentPower: MeterReading | null;
};

/** 读数齐全要求：起止均有读数且不是同一条记录 */
export const hasCompleteUtilityReadings = (
  readings: UtilityReadings,
): boolean => {
  const { previousWater, currentWater, previousPower, currentPower } = readings;
  return (
    !!previousWater &&
    !!currentWater &&
    previousWater.id !== currentWater.id &&
    !!previousPower &&
    !!currentPower &&
    previousPower.id !== currentPower.id
  );
};

/** 查找表计在指定日期或之前最近的一条读数 */
export const findReadingAtOrBefore = async (
  repo: Repository<MeterReading>,
  meterId: string,
  date: Date,
): Promise<MeterReading | null> => {
  return repo.findOne({
    where: { meterId, readingDate: LessThanOrEqual(startOfDay(date).toDate()) },
    order: { readingDate: 'DESC' },
  });
};

/**
 * 在已取回的表计读数列表（按抄表日期倒序）中找指定日期前（含）最近一条，
 * 与 findReadingAtOrBefore 同语义，用于列表场景免逐条查询。
 */
export const findReadingAtOrBeforeInList = (
  readings: MeterReading[] | undefined,
  date: Date,
): MeterReading | null => {
  if (!readings) return null;
  const day = startOfDay(date).valueOf();
  return (
    readings.find((r) => startOfDay(r.readingDate).valueOf() <= day) ?? null
  );
};

/** 表计分组读数在指定后付周期起止是否齐全（hasCompleteUtilityReadings 的内存版） */
export const hasCompleteUtilityReadingsInList = (input: {
  waterReadings?: MeterReading[];
  powerReadings?: MeterReading[];
  periodStart: Date;
  periodEnd: Date;
}): boolean => {
  const { waterReadings, powerReadings, periodStart, periodEnd } = input;
  return hasCompleteUtilityReadings({
    previousWater: findReadingAtOrBeforeInList(waterReadings, periodStart),
    currentWater: findReadingAtOrBeforeInList(waterReadings, periodEnd),
    previousPower: findReadingAtOrBeforeInList(powerReadings, periodStart),
    currentPower: findReadingAtOrBeforeInList(powerReadings, periodEnd),
  });
};

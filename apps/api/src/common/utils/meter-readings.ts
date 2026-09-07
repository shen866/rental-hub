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

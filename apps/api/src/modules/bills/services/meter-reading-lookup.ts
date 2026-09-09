import { LessThanOrEqual, Repository } from 'typeorm';
import { startOfUtcDay } from '../../../common/utils/date.util';
import { MeterReading } from '../entities/meter-reading.entity';

/** 后付周期起止的四个读数点位 */
export type UtilityReadingsForPeriod = {
  previousWater: MeterReading | null;
  currentWater: MeterReading | null;
  previousPower: MeterReading | null;
  currentPower: MeterReading | null;
};

/**
 * 查找表计在指定日期（对齐 UTC 零点）或之前最近的一条读数。
 * 应收/应付引擎、退租结算、台账统计共用此实现，保证读数取点口径一致。
 */
export const findReadingAtOrBefore = (
  repo: Repository<MeterReading>,
  meterId: string,
  date: Date,
): Promise<MeterReading | null> =>
  repo.findOne({
    where: {
      meterId,
      readingDate: LessThanOrEqual(startOfUtcDay(date).toDate()),
    },
    order: { readingDate: 'DESC' },
  });

/** 读数齐全要求：起止均有读数且不是同一条记录 */
export const hasCompleteUtilityReadings = (
  readings: UtilityReadingsForPeriod,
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

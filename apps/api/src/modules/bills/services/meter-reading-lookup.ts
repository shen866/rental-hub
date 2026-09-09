import { LessThanOrEqual, Raw, Repository } from 'typeorm';
import { dateKeyOf, startOfUtcDay } from '../../../common/utils/date.util';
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

/**
 * 按「表计 + 日历日」upsert 抄表读数：同日已有读数则更新数值，否则插入。
 * 匹配使用 UTC 日历日键等值比较（date 列不受会话时区影响），
 * 避免 JS Date 相等匹配在负 UTC 偏移时区下失效导致同日重复插入。
 */
export const upsertMeterReading = async (
  repo: Repository<MeterReading>,
  data: {
    meterId: string;
    leaseId: string | null;
    readingDate: Date;
    value: number;
  },
): Promise<void> => {
  const existing = await repo.findOne({
    where: {
      meterId: data.meterId,
      readingDate: Raw((alias) => `${alias} = :dateKey`, {
        dateKey: dateKeyOf(data.readingDate),
      }),
    },
    order: { createdAt: 'DESC' },
  });
  if (existing) {
    await repo.update(existing.id, { value: data.value });
    return;
  }
  await repo.save(repo.create(data));
};

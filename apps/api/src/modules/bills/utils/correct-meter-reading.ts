import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager, LessThan, MoreThan, Not, Raw } from 'typeorm';
import { dateKeyOf, startOfDay } from '../../../common/utils/date.util';
import { addMoney } from '../../../common/utils/money.util';
import { Meter } from '../../apartments/entities/meter.entity';
import { MeterReading } from '../entities/meter-reading.entity';
import { billingValue } from './meter-usage';

type CorrectReadingInput = {
  /** 新的表盘读数（不传表示只改日期） */
  value?: number;
  /** 新的抄表日期（不传表示只改读数） */
  readingDate?: Date;
  /** 更正原因（必填，随读数留痕） */
  reason: string;
  /** 更正经办人 */
  userId: string;
  /** 更正后归属的租约（不传保持原值） */
  leaseId?: string | null;
};

/**
 * 在事务中锁定表计后更正房间分表读数：
 * 校验同日唯一与前后读数的累计顺序，只改 value/日期并写入更正留痕，不做物理删除。
 */
export async function correctMeterReading(
  manager: EntityManager,
  readingId: string,
  input: CorrectReadingInput,
): Promise<MeterReading> {
  const repo = manager.getRepository(MeterReading);
  const target = await repo.findOne({
    where: { id: readingId },
    relations: { meter: true },
  });
  if (!target) throw new NotFoundException('抄表读数不存在');
  if (target.masterLeaseId || !target.meter?.roomId)
    throw new BadRequestException('仅房间分表读数支持更正');
  if (target.transition)
    throw new BadRequestException(
      '换表/回零衔接记录不支持直接更正，请核对衔接值后重新登记',
    );
  // 与 saveMeterReading 相同的加锁顺序（先锁表计再读写数），避免并发录入/更正互相覆盖
  const meter = await manager.getRepository(Meter).findOneOrFail({
    where: { id: target.meterId },
    lock: { mode: 'pessimistic_write' },
  });
  const reading = await repo.findOneOrFail({ where: { id: readingId } });
  const value = input.value ?? reading.value;
  // 未改日期时不重写 readingDate，避免对 date 列做无意义、且依赖驱动时区语义的往返归一化
  const readingDate = input.readingDate
    ? startOfDay(input.readingDate).toDate()
    : reading.readingDate;

  const duplicate = await repo.findOne({
    where: {
      meterId: reading.meterId,
      id: Not(readingId),
      readingDate: Raw((alias) => `${alias} = :dateKey`, {
        dateKey: dateKeyOf(readingDate),
      }),
    },
  });
  if (duplicate)
    throw new BadRequestException('该表在目标日期已有读数，请核对日期后再更正');

  const previous = await repo.findOne({
    where: {
      meterId: reading.meterId,
      id: Not(readingId),
      readingDate: LessThan(readingDate),
    },
    order: { readingDate: 'DESC', createdAt: 'DESC' },
  });
  const next = await repo.findOne({
    where: {
      meterId: reading.meterId,
      id: Not(readingId),
      readingDate: MoreThan(readingDate),
    },
    order: { readingDate: 'ASC', createdAt: 'ASC' },
  });

  const correctedBillingValue = addMoney(value, reading.usageOffset ?? 0);
  const previousBillingValue = previous
    ? billingValue(previous)
    : meter.initialValue;
  if (correctedBillingValue < previousBillingValue)
    throw new BadRequestException(
      `更正后读数不能小于上一期累计读数 ${previousBillingValue}，否则该期用量为负`,
    );
  if (next && correctedBillingValue > billingValue(next))
    throw new BadRequestException(
      `更正后读数不能大于下一期累计读数 ${billingValue(next)}，否则下期用量为负`,
    );

  return repo.save(
    repo.create({
      ...reading,
      value,
      readingDate,
      leaseId: input.leaseId === undefined ? reading.leaseId : input.leaseId,
      correctedAt: new Date(),
      correctedById: input.userId,
      correctionNote: input.reason,
      previousValue: reading.value,
      previousReadingDate: reading.readingDate,
    }),
  );
}

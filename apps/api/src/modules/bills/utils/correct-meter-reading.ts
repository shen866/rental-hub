import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager, IsNull, LessThan, MoreThan, Not } from 'typeorm';
import { monthOf } from '../../../common/utils/date.util';
import { addMoney } from '../../../common/utils/money.util';
import { Meter } from '../../apartments/entities/meter.entity';
import { MeterReading } from '../entities/meter-reading.entity';
import { billingValue } from './meter-usage';

type CorrectReadingInput = {
  /** 新的表盘读数（不传表示只改月份） */
  value?: number;
  /** 新的归属月份（不传表示只改读数） */
  month?: Date;
  /** 更正原因（必填，随读数留痕） */
  reason: string;
  /** 更正经办人 */
  userId: string;
  /** 更正后归属的租约（不传保持原值） */
  leaseId?: string | null;
};

/**
 * 在事务中锁定表计后更正分表或总表读数：
 * 校验同归属域同月唯一与前后月份读数的累计顺序，只改 value/月份并写入更正留痕，不做物理删除。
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
  if (!target.meter?.roomId && !target.meter?.apartmentId)
    throw new BadRequestException('读数未关联有效表计');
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
  const month = input.month ? monthOf(input.month) : reading.month;
  const leaseId = input.leaseId === undefined ? reading.leaseId : input.leaseId;

  // 同归属域同月至多一条；同月换租客的另一份归属不受影响
  const duplicate = await repo.findOne({
    where: {
      meterId: reading.meterId,
      month,
      id: Not(readingId),
      leaseId: leaseId ?? IsNull(),
      masterLeaseId: reading.masterLeaseId ?? IsNull(),
    },
  });
  if (duplicate)
    throw new BadRequestException(
      '该归属在目标月份已有读数，请核对月份后再更正',
    );

  // 表计物理读数连续：上下限校验取全表相邻月份读数（不限归属域、排除自身）
  const previous = await repo.findOne({
    where: {
      meterId: reading.meterId,
      id: Not(readingId),
      month: LessThan(month),
    },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
  const next = await repo.findOne({
    where: {
      meterId: reading.meterId,
      id: Not(readingId),
      month: MoreThan(month),
    },
    order: { month: 'ASC', createdAt: 'ASC' },
  });

  const correctedBillingValue = addMoney(value, reading.usageOffset ?? 0);
  const previousBillingValue = previous
    ? billingValue(previous)
    : meter.initialValue;
  if (
    previousBillingValue != null &&
    correctedBillingValue < previousBillingValue
  )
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
      month,
      leaseId,
      correctedAt: new Date(),
      correctedById: input.userId,
      correctionNote: input.reason,
      previousValue: reading.value,
      previousMonth: reading.month,
    }),
  );
}

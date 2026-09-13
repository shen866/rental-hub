import { BadRequestException } from '@nestjs/common';
import { EntityManager, LessThan, MoreThan, Raw } from 'typeorm';
import { dateKeyOf } from '../../../common/utils/date.util';
import { Meter } from '../../apartments/entities/meter.entity';
import {
  MeterTransitionDto,
  MeterTransitionKind,
} from '../dto/meter-transition.dto';
import { MeterReading } from '../entities/meter-reading.entity';
import { nextUsageOffset, utilityAmount } from './meter-usage';

type ReadingInput = {
  meterId: string;
  readingDate: Date;
  value: number;
  leaseId?: string | null;
  masterLeaseId?: string | null;
  note?: string | null;
};

/** 在事务中锁定表计，校验前后读数并保存可追溯的换表/回零衔接。 */
export async function saveMeterReading(
  manager: EntityManager,
  input: ReadingInput,
  transition?: MeterTransitionDto,
) {
  const meter = await manager.getRepository(Meter).findOneOrFail({
    where: { id: input.meterId },
    lock: { mode: 'pessimistic_write' },
  });
  const repo = manager.getRepository(MeterReading);
  // 以 UTC 日历日键等值匹配 date 列（不受会话时区影响），
  // 避免 JS Date 相等匹配在负 UTC 偏移时区下失效导致同日重复插入
  const existing = await repo.findOne({
    where: {
      meterId: input.meterId,
      readingDate: Raw((alias) => `${alias} = :dateKey`, {
        dateKey: dateKeyOf(input.readingDate),
      }),
    },
    order: { createdAt: 'DESC' },
  });
  if (existing) {
    if (existing.value === input.value && !transition) return existing;
    throw new BadRequestException(
      '该表当日已有读数；如需修改，请在「查看历史」中更正该条读数（换表/回零请按日期顺序登记）',
    );
  }
  const previous = await repo.findOne({
    where: { meterId: input.meterId, readingDate: LessThan(input.readingDate) },
    order: { readingDate: 'DESC', createdAt: 'DESC' },
  });
  const next = await repo.findOne({
    where: { meterId: input.meterId, readingDate: MoreThan(input.readingDate) },
    order: { readingDate: 'ASC', createdAt: 'ASC' },
  });
  if (transition && next)
    throw new BadRequestException('换表/回零之后已有读数，不能补插衔接记录');
  const usageOffset = nextUsageOffset(
    previous ?? { value: meter.initialValue },
    input.value,
    transition,
  );
  if (next)
    utilityAmount(input.value, next.transition?.oldFinalValue ?? next.value, 1);
  const note = transition
    ? [
        input.note,
        `${transition.kind === MeterTransitionKind.RESET ? '回零' : '换表'}：旧表终值 ${transition.oldFinalValue}，新表起值 ${transition.newInitialValue}；${transition.reason}`,
      ]
        .filter(Boolean)
        .join('；')
    : input.note;
  return repo.save(
    repo.create({
      ...input,
      note,
      usageOffset,
      transition: transition ?? null,
    }),
  );
}

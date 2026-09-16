import { BadRequestException } from '@nestjs/common';
import { EntityManager, IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { monthOf } from '../../../common/utils/date.util';
import { Meter } from '../../apartments/entities/meter.entity';
import {
  MeterTransitionDto,
  MeterTransitionKind,
} from '../dto/meter-transition.dto';
import { MeterReading } from '../entities/meter-reading.entity';
import { nextUsageOffset, utilityAmount } from './meter-usage';

type ReadingInput = {
  meterId: string;
  /** 读数归属月份（自动归一到当月 1 号 UTC） */
  month: Date;
  value: number;
  leaseId?: string | null;
  masterLeaseId?: string | null;
  note?: string | null;
};

/** 同月内按归属域（租约/拿房合同）定位已登记的读数；同月换租客时两份归属各自成条 */
const findTenancyReadingInMonth = (
  repo: Repository<MeterReading>,
  input: ReadingInput,
  month: Date,
) => {
  return repo.findOne({
    where: {
      meterId: input.meterId,
      month,
      leaseId: input.leaseId ?? IsNull(),
      masterLeaseId: input.masterLeaseId ?? IsNull(),
    },
    order: { createdAt: 'DESC' },
  });
};

/** 在事务中锁定表计，校验同月唯一与前后月份读数顺序并保存可追溯的换表/回零衔接。 */
export async function saveMeterReading(
  manager: EntityManager,
  input: ReadingInput,
  transition?: MeterTransitionDto,
) {
  const month = monthOf(input.month);
  const meter = await manager.getRepository(Meter).findOneOrFail({
    where: { id: input.meterId },
    lock: { mode: 'pessimistic_write' },
  });
  const repo = manager.getRepository(MeterReading);
  const existing = await findTenancyReadingInMonth(repo, input, month);
  if (existing) {
    if (existing.value === input.value && !transition) return existing;
    throw new BadRequestException(
      '该表当月已有读数；如需修改，请在「查看历史」中更正该条读数（换表/回零请按月份顺序登记）',
    );
  }
  // 表计物理读数连续：衔接量与下限校验取全表上一条读数（不限归属域），
  // 换表/回零不得补插在更晚月份的读数之后
  const previous = await repo.findOne({
    where: { meterId: input.meterId, month: LessThan(month) },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
  const next = await repo.findOne({
    where: { meterId: input.meterId, month: MoreThan(month) },
    order: { month: 'ASC', createdAt: 'ASC' },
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
      month,
      note,
      usageOffset,
      transition: transition ?? null,
    }),
  );
}

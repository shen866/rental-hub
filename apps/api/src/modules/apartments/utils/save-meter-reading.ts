import { BadRequestException } from '@nestjs/common';
import { EntityManager, IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { monthKeyOf, monthOf } from '../../../common/utils/date.util';
import { Meter } from '../entities/meter.entity';
import {
  MeterTransitionDto,
  MeterTransitionKind,
} from '../dto/meter-transition.dto';
import { MeterReading } from '../entities/meter-reading.entity';
import { nextUsageOffset } from './meter-usage';

type ReadingInput = {
  meterId: string;
  /** 读数归属月份（自动归一到当月 1 号 UTC） */
  month: Date;
  value: number;
  leaseId?: string | null;
  finalCheckoutId?: string;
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
  // 正常抄表：读数须落在上期与下期已登记读数之间，分别给出可定位到月份的错误提示
  const baseline =
    previous ??
    (meter.initialValue == null ? null : { value: meter.initialValue });
  if (!transition && baseline) {
    if (input.value < baseline.value)
      throw new BadRequestException(
        previous
          ? `本期读数 ${input.value} 小于上期读数 ${previous.value}（${monthKeyOf(previous.month)}），请先登记换表或回零`
          : `本期读数 ${input.value} 小于表计初值 ${meter.initialValue}，请先登记换表或回零`,
      );
  }
  const usageOffset = nextUsageOffset(baseline, input.value, transition);
  if (next) {
    const nextBound = next.transition?.oldFinalValue ?? next.value;
    if (input.value > nextBound)
      throw new BadRequestException(
        `本期读数 ${input.value} 大于下期已登记读数 ${nextBound}（${monthKeyOf(next.month)}）；请先更正下期读数，或按不大于下期的实际值录入`,
      );
  }
  const note = transition
    ? [
        input.note,
        `${transition.kind === MeterTransitionKind.RESET ? '回零' : '换表'}：旧表终值 ${transition.oldFinalValue}，新表起值 ${transition.newInitialValue}；${transition.reason}`,
      ]
        .filter(Boolean)
        .join('；')
    : input.note;
  const reading = await repo.save(
    repo.create({
      ...input,
      month,
      note,
      usageOffset,
    }),
  );
  if (transition)
    await manager.query(
      `INSERT INTO meter_transitions ("readingId",kind,"oldFinalValue","newInitialValue",reason) VALUES ($1,$2,$3,$4,$5)`,
      [
        reading.id,
        transition.kind,
        transition.oldFinalValue,
        transition.newInitialValue,
        transition.reason,
      ],
    );
  reading.transition = transition ?? null;
  return reading;
}

/** 作废仅撤回本次新建的终读，保留此前正常抄表和后续人工更正。 */
export async function withdrawCheckoutReadings(
  manager: EntityManager,
  leaseId: string,
  checkoutId: string,
) {
  await manager.softDelete(MeterReading, {
    leaseId,
    finalCheckoutId: checkoutId,
    correctedAt: IsNull(),
    deletedAt: IsNull(),
  });
}

/** 更新迁入校验已允许调整的期初读数。 */
export function updateImportedBaselineReading(
  manager: EntityManager,
  id: string,
  value: number,
) {
  return manager.getRepository(MeterReading).update(id, { value });
}

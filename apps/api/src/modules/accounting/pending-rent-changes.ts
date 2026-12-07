import { ConflictException, NotFoundException } from '@nestjs/common';
import { businessToday, dateKeyOf } from '../../common/utils/date.util';
import type { RentChangeRecord } from '../../shared/rent-change.dto';

/** 出账和变更共用合同锁。游标已经越过的账期禁止回改。 */
export function requirePendingRentChange<T extends RentChangeRecord>(
  changes: T[],
  id: string,
  revision: number,
  nextBillingDate?: Date | null,
): T {
  const change = changes.find((item) => item.id === id);
  if (!change) throw new NotFoundException('协商变更记录不存在');
  if ((change.revision ?? 0) !== revision || change.cancelledAt)
    throw new ConflictException('变更记录已更新，请刷新后重试');
  if (
    change.effectiveDate <= businessToday() ||
    (nextBillingDate && change.effectiveDate < dateKeyOf(nextBillingDate))
  )
    throw new ConflictException('变更已生效或已出账');
  return change;
}

/** 更正沿用原记录编号，留存上一次填写的条款和操作人。 */
export function correctPendingRentChange<T extends RentChangeRecord>(
  previous: T,
  terms: Omit<T, 'id' | 'operatorId' | 'effectiveDate'>,
  operatorId: string,
): T {
  const { previousRevisions = [], ...snapshot } = previous;
  return {
    ...previous,
    ...terms,
    revision: (previous.revision ?? 0) + 1,
    correctedAt: new Date().toISOString(),
    correctedById: operatorId,
    previousRevisions: [...previousRevisions, snapshot],
  };
}

/** 第一条期限约定的原值即为这组约定之前的到期日（null 表示无固定期限）。 */
export function contractEndBeforeChanges(
  changes: RentChangeRecord[],
  finalEnd: string | null,
) {
  const first = changes.find((change) => change.previousEndDate !== undefined);
  return first?.previousEndDate === undefined
    ? finalEnd
    : first.previousEndDate;
}

/** 更正原期限时重放该版本的全部期限约定；改撤协商记录时只重排待生效部分。 */
export function projectRentChangeSchedule<T extends RentChangeRecord>(
  history: T[],
  active: T[],
  baseEnd: string | null,
  amendment?: T,
) {
  const today = businessToday();
  const ids = new Set(active.map((change) => change.id));
  const ordered = amendment
    ? [
        ...history.filter((change) => change.id !== amendment.id),
        amendment,
      ].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
    : history;
  let endDate = baseEnd;
  const changes = ordered.map((change) => {
    if (
      change.cancelledAt ||
      (change !== amendment &&
        (!ids.has(change.id) || (amendment && change.effectiveDate <= today)))
    )
      return change;
    let previousEndDate: string | null | undefined;
    if (change.endDate !== undefined) {
      previousEndDate = endDate;
      endDate = change.endDate;
    }
    if (endDate && change.effectiveDate > endDate)
      throw new ConflictException(
        '调整后有待生效变更超出合同期限，请先处理该变更',
      );
    return change.previousEndDate === previousEndDate
      ? change
      : { ...change, previousEndDate };
  });
  return { changes, endDate };
}

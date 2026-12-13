/** @file 阶段⑦。使用本地房源目录匹配房间，并在同一工作表的草稿间建立账单与合同关联。 */

import type { ReviewBatch } from './domain.ts';
import type { Options, Draft } from './types.ts';

/** 按公寓编码和完整房号原地关联草稿，只有唯一匹配才写入房间 ID。 */
export function matchRoom(draft: Draft, options: Options) {
  const { directory, apartmentCode } = options;
  const { roomNo } = draft.fields;
  if (!directory || roomNo == null) return;
  const matches = directory.filter(
    (x) => x.apartmentCode === apartmentCode && x.roomNo === roomNo,
  );
  if (matches.length === 1) draft.matchedRoomId = matches[0].id;
  else
    draft.issues.push({
      code: matches.length ? 'ambiguous_room' : 'room_not_found',
      roomNo,
    });
}

/** 合同可能排在账单之后，收集同一张表内的全部草稿后再关联。 */
export function linkBills(batch: ReviewBatch) {
  // 房号相同的合同只能在同一张工作表中参与匹配。
  const leases = new Map<string, Draft[]>();
  for (const { record, draft } of batch) {
    if (draft.recordKind !== 'lease_candidate') continue;
    if (!leases.has(record.sheet)) leases.set(record.sheet, []);
    leases.get(record.sheet)!.push(draft);
  }

  for (const { record, draft } of batch) {
    if (
      draft.recordKind !== 'unclassified' ||
      !['receivableAmount', 'receivedAmount'].some((k) =>
        Object.hasOwn(draft.fields, k),
      )
    )
      continue;

    draft.recordKind = 'bill_candidate';
    const room = draft.fields.roomNo;

    // 目录已报告房间缺失或多义时，不能再凭相同房号推断合同。
    if (
      draft.issues.some(
        (i) => i.code === 'room_not_found' || i.code === 'ambiguous_room',
      )
    ) {
      draft.issues.push({ code: 'parent_not_confirmed' });
      continue;
    }

    // 缺少房号时不搜索合同。双方都提供租客姓名时，还要排除姓名冲突。
    const matches =
      room == null
        ? []
        : (leases.get(record.sheet) ?? []).filter(
            (d) =>
              d.fields.roomNo === room &&
              d.matchedRoomId === draft.matchedRoomId &&
              (!draft.fields.tenantName ||
                !d.fields.tenantName ||
                draft.fields.tenantName === d.fields.tenantName),
          );
    if (matches.length === 1)
      draft.relatedSourceRecordId = matches[0].sourceRecordId;
    else
      draft.issues.push({
        code: matches.length ? 'ambiguous_parent' : 'parent_not_confirmed',
      });
  }
}

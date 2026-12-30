import type { WorkspaceCardDto } from '@rental-hub/api-client';

/** 汇总卡展示可见金额，快捷收款角标只统计同一公寓内有权登记的待收账单。 */
export function quickAccess(
  cards: WorkspaceCardDto[],
  can: (id: string, permission: string) => boolean,
) {
  const allowed = (...permissions: string[]) =>
    cards.some(({ apartmentId }) =>
      permissions.every((p) => can(apartmentId, p)),
    );
  const collection = cards.filter(
    ({ apartmentId: id }) => can(id, 'bill:view') && can(id, 'payment:collect'),
  );
  return {
    orders: allowed('work_order:view'),
    prospects: allowed('room:view', 'lease:view'),
    bills: allowed('bill:view'),
    collect: collection.length > 0,
    count:
      collection.length && collection.every((a) => a.collectibleCount != null)
        ? collection.reduce((sum, a) => sum + a.collectibleCount, 0)
        : undefined,
    sign: allowed('room:view', 'lease:manage'),
    leases: allowed('lease:view'),
    expenses: allowed('expense:view', 'expense:manage'),
    meter: allowed('bill:view', 'meter:record'),
  };
}

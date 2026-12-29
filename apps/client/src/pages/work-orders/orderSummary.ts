import type { WorkOrderDto } from '@rental-hub/api-client';

export type OrderScope = 'OPEN' | 'CLOSED' | 'LOG';

/** 与单栋分页顺序保持一致，时间相同时以工单 ID 打破平局。 */
export function orderPriority(scope: OrderScope) {
  return (a: WorkOrderDto, b: WorkOrderDto) =>
    scope === 'OPEN'
      ? Date.parse(a.expectedCompletionAt) -
          Date.parse(b.expectedCompletionAt) || a.id.localeCompare(b.id)
      : Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        b.id.localeCompare(a.id);
}

export const orderTone = {
  IN_PROGRESS: 'info',
  PENDING_ACCEPTANCE: 'warning',
  COMPLETED: 'success',
} as const;
export const roomNumbers = (o: WorkOrderDto) =>
  o.rooms.map((r) => r.roomNo).join('、');
export const blocksRental = (o: WorkOrderDto) =>
  o.affectsRental && o.status !== 'COMPLETED';

import type { WorkOrderDto } from '@rental-hub/api-client';

export const orderTone = {
  IN_PROGRESS: 'info',
  PENDING_ACCEPTANCE: 'warning',
  COMPLETED: 'success',
} as const;
export const roomNumbers = (o: WorkOrderDto) =>
  o.rooms.map((r) => r.roomNo).join('、');
export const blocksRental = (o: WorkOrderDto) =>
  o.affectsRental && o.status !== 'COMPLETED';

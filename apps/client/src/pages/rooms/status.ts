import type { RoomDayDto } from '@rental-hub/api-client';
export const labels = {
  occupied: '在租',
  vacant: '空置',
  planned: '预订与计划',
  pending: '待入住',
  repair: '维修',
  inactive: '未运营',
  unknown: '未知',
};

/** 颜色只突出一个状态，细节仍按服务端各维度展示，预约退房不释放占用。 */
export function status(day?: RoomDayDto): keyof typeof labels {
  if (!day || day.operation === 'UNKNOWN') return 'unknown';
  if (day.operation !== 'OPERATING') return 'inactive';
  if (day.maintenance === 'BLOCKING') return 'repair';
  if (day.fulfillment === 'PENDING_MOVE_IN') return 'pending';
  if (
    day.booking === 'RESERVED' ||
    (day.plan !== 'NONE' && day.plan !== 'UNKNOWN')
  )
    return 'planned';
  if (day.occupancy === 'OCCUPIED') return 'occupied';
  if (day.occupancy === 'VACANT') return 'vacant';
  return 'unknown';
}

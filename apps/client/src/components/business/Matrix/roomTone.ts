import type { RoomDayDto } from '@rental-hub/api-client';
import type { Tone } from './roomMatrix';
/** 颜色只突出一个状态，细节仍按服务端各维度展示，预约退房不释放占用。 */
export function status(day?: RoomDayDto): Tone {
  if (!day || day.operation === 'UNKNOWN') return 'unknown';
  if (day.operation !== 'OPERATING') return 'inactive';
  if (day.maintenance === 'BLOCKING') return 'repair';
  if (day.occupancy === 'OCCUPIED')
    return day.plan === 'CHECKOUT' ? 'leaving' : 'occupied';
  if (day.occupancy === 'VACANT')
    return day.booking === 'RESERVED' ? 'reserved' : 'vacant';
  return 'unknown';
}

/** 待入住和退房计划可以同时存在，均不改变占用。 */
export function roomDisplay(day?: RoomDayDto) {
  const tone = status(day);
  if (!day || tone === 'unknown' || tone === 'inactive')
    return { tone, markers: '' };
  const markers: string[] = [];
  if (day.fulfillment === 'PENDING_MOVE_IN' || day.plan === 'TRANSFER_IN')
    markers.push('将入住');
  if (
    day.plan === 'TRANSFER_OUT' ||
    day.plan === 'HANDOVER' ||
    (day.plan === 'CHECKOUT' && tone !== 'leaving')
  )
    markers.push('将退房');
  if (
    tone === 'leaving' &&
    day.source === 'PROJECTED' &&
    day.planDate &&
    day.day > day.planDate
  )
    markers.push('预计腾房');
  return { tone, markers: markers.join(' ') };
}

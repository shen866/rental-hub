import type { RoomDayDto } from '@rental-hub/api-client';
import { roomStatusLabels as labels } from '../../components/business';

export { labels };

/** 颜色只突出一个状态，细节仍按服务端各维度展示，预约退房不释放占用。 */
export function status(day?: RoomDayDto): keyof typeof labels {
  if (!day || day.operation === 'UNKNOWN') return 'unknown';
  if (day.operation !== 'OPERATING') return 'inactive';
  if (day.maintenance === 'BLOCKING') return 'repair';
  if (day.occupancy === 'OCCUPIED') return 'occupied';
  if (day.occupancy === 'VACANT') return 'vacant';
  return 'unknown';
}

/** 预订只标注空房。待入住和退房计划可以同时存在，均不改变占用。 */
export function roomDisplay(day?: RoomDayDto) {
  const tone = status(day);
  if (!day || tone === 'unknown' || tone === 'inactive')
    return { tone, markers: '' };
  const markers: string[] = [];
  if (day.occupancy === 'VACANT' && day.booking === 'RESERVED')
    markers.push('已预订');
  if (day.fulfillment === 'PENDING_MOVE_IN' || day.plan === 'TRANSFER_IN')
    markers.push('将入住');
  if (
    day.plan === 'TRANSFER_OUT' ||
    day.plan === 'CHECKOUT' ||
    day.plan === 'HANDOVER'
  )
    markers.push('将退房');
  return { tone, markers: markers.join(' ') };
}

export function roomAppearance(day: RoomDayDto, hasVisit = false) {
  const { tone, markers } = roomDisplay(day);
  let badge = labels[tone];
  if (!markers && tone === 'occupied' && day.expiry === 'EXPIRING')
    badge = '在租 · 即将到期';
  if (!markers && tone === 'vacant' && hasVisit) badge = '空置 · 待带看';
  return { tone, badge, markers };
}

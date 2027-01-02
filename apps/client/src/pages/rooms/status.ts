import type { RoomDayDto } from '@rental-hub/api-client';
import { roomStatusLabels as labels } from '../../components/business';

import { roomDisplay, status } from '../../components/business/Matrix/roomTone';

export { labels, roomDisplay, status };

export function roomAppearance(day: RoomDayDto) {
  const { tone, markers } = roomDisplay(day);
  let badge = labels[tone];
  if (!markers && tone === 'occupied' && day.expiry === 'EXPIRING')
    badge = '在租 · 即将到期';
  return { tone, badge, markers };
}

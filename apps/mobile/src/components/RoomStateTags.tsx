import { Tag } from 'antd-mobile';
import type { Room } from '@rental-hub/api-client';

/** 出租和维护两个维度独立展示。 */
export default function RoomStateTags({ room }: { room: Room }) {
  const rented =
    room.rentalStatus === 'RENTED' ||
    ['OCCUPIED', 'RESERVED'].includes(room.status);
  const maintaining = room.maintenanceStatus === 'MAINTENANCE';
  return (
    <div className="inline-actions">
      <Tag color={rented ? 'success' : 'default'}>
        {rented ? '已出租' : '未出租'}
      </Tag>
      <Tag color={maintaining ? 'warning' : 'default'}>
        维护：{maintaining ? '维护中' : '无'}
      </Tag>
    </div>
  );
}

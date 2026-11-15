import { Space, Tag } from 'antd';
import type { Room } from '@rental-hub/api-client';

/** 房间经营事实与维护限制分别展示。 */
export default function RoomStateTags({ room }: { room: Room }) {
  const rented =
    room.rentalStatus === 'RENTED' ||
    ['OCCUPIED', 'RESERVED'].includes(room.status);
  const maintaining = room.maintenanceStatus === 'MAINTENANCE';
  return (
    <Space>
      <Tag color={rented ? 'success' : 'default'}>
        {rented ? '已出租' : '未出租'}
      </Tag>
      <Tag color={maintaining ? 'warning' : 'default'}>
        维护：{maintaining ? '维护中' : '无'}
      </Tag>
    </Space>
  );
}

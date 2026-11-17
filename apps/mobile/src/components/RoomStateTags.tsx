import { Tag } from 'antd-mobile';
import type { Room } from '@rental-hub/api-client';
import { isRoomRented } from '../lib/room';
import layoutStyles from '../styles/layout.module.css';

/** 出租和维护两个维度独立展示。 */
export default function RoomStateTags({ room }: { room: Room }) {
  const rented = isRoomRented(room);
  const maintaining = room.maintenanceStatus === 'MAINTENANCE';
  return (
    <div className={layoutStyles.inlineActions}>
      <Tag color={rented ? 'success' : 'default'}>
        {rented ? '已出租' : '未出租'}
      </Tag>
      <Tag color={maintaining ? 'warning' : 'default'}>
        维护：{maintaining ? '维护中' : '无'}
      </Tag>
    </div>
  );
}

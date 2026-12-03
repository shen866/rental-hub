import { Tag } from 'antd-mobile';
import { mobileStatusColor } from '../../lib/status-color';
import type { Room } from '@rental-hub/api-client';
import { isRoomRented } from './room';
import statusStyles from '../../styles/status-tag.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 出租和维护两个维度独立展示。 */
export default function RoomStateTags({
  room,
  compact = false,
}: {
  room: Room;
  compact?: boolean;
}) {
  const rented = isRoomRented(room);
  const maintaining = room.maintenanceStatus === 'MAINTENANCE';
  const fill = compact ? 'outline' : 'solid';
  return (
    <span className={layoutStyles.inlineActions}>
      <Tag
        className={statusStyles.statusTag}
        color={mobileStatusColor(rented ? 'RENTED' : 'UNRENTED', fill)}
        fill={fill}
        round={compact}
      >
        {rented ? '已出租' : '未出租'}
      </Tag>
      {room.hasOpenBooking && (
        <Tag fill={fill} round={compact} color="warning">
          已预订
        </Tag>
      )}
      {(!compact || maintaining) && (
        <Tag
          className={statusStyles.statusTag}
          color={mobileStatusColor(maintaining ? 'MAINTENANCE' : 'NONE', fill)}
          fill={fill}
          round={compact}
        >
          {compact ? '维护中' : `维护：${maintaining ? '维护中' : '无'}`}
        </Tag>
      )}
    </span>
  );
}

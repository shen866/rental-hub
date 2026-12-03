import { Tag } from 'antd-mobile';
import { mobileStatusColor } from '../../lib/status-color';
import type { Room } from '@rental-hub/api-client';
import { roomStatusLabels } from '../../lib/labels';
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
  const maintaining = room.maintenanceStatus === 'MAINTENANCE';
  return (
    <span className={layoutStyles.inlineActions}>
      <Tag
        className={statusStyles.statusTag}
        color={mobileStatusColor(room.status)}
        fill="outline"
        round={compact}
      >
        {roomStatusLabels[room.status]}
      </Tag>
      {room.hasOpenBooking && (
        <Tag
          className={statusStyles.statusTag}
          fill="outline"
          round={compact}
          color={mobileStatusColor('BOOKED')}
        >
          已预订
        </Tag>
      )}
      {(!compact || maintaining) && (
        <Tag
          className={statusStyles.statusTag}
          color={mobileStatusColor(maintaining ? 'MAINTENANCE' : 'NONE')}
          fill="outline"
          round={compact}
        >
          {compact ? '维护中' : `维护：${maintaining ? '维护中' : '无'}`}
        </Tag>
      )}
    </span>
  );
}

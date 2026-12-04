import { formatRoomLayout, type Room } from '@rental-hub/api-client';
import ActionCard from '../../../../components/ActionCard';
import { formatMoney, formatPercent } from '../../../../lib/format';
import RoomStateTags from '../../../rooms/RoomStateTags';
import styles from './ApartmentRoomListItem.module.css';

/** 按房间、房态和租金组织卡片，将管理操作收进菜单。 */
export default function ApartmentRoomListItem({
  room,
  evaluating,
  onOpen,
}: {
  room: Room;
  evaluating: boolean;
  onOpen: () => void;
}) {
  const details = [
    formatRoomLayout(room),
    room.floor != null && `${room.floor} 层`,
    room.area != null && `${room.area} ㎡`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ActionCard
      className={styles.card}
      bodyClassName={styles.content}
      onOpen={onOpen}
      aria-haspopup="dialog"
      aria-label={`房间 ${room.roomNo} 的操作`}
    >
      <span className={styles.roomInfo}>
        <span className={styles.roomHeading}>
          <strong className={styles.roomNumber}>{room.roomNo}</strong>
          <RoomStateTags room={room} compact />
        </span>
        <span className={styles.roomDetails}>{details}</span>
        {evaluating && (
          <span className={styles.roomDetails}>
            {room.furnishings?.join('、') || '家具家电待补充'}
          </span>
        )}
      </span>
      {!evaluating && (
        <span className={styles.roomMetrics}>
          <span className={styles.roomDetails}>目标月租</span>
          <strong className={styles.roomRent}>
            {formatMoney(room.targetRent)}
          </strong>
          <span className={styles.roomDetails}>
            分摊 {formatPercent(room.shareRatio)}
          </span>
        </span>
      )}
    </ActionCard>
  );
}

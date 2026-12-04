import { formatRoomLayout, type Room } from '@rental-hub/api-client';
import ActionCard from '../../../../components/ActionCard';
import { formatMoney, formatPercent } from '../../../../lib/format';
import RoomStateTags from '../../../rooms/RoomStateTags';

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
      className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
      bodyClassName="flex justify-between items-center gap-2 text-start"
      onOpen={onOpen}
      aria-haspopup="dialog"
      aria-label={`房间 ${room.roomNo} 的操作`}
    >
      <span className="grid min-w-0 gap-1">
        <span className="flex flex-wrap items-center gap-y-1 gap-x-2">
          <strong className="text-ui-body font-semibold leading-ui-body [overflow-wrap:anywhere] min-w-0">
            {room.roomNo}
          </strong>
          <RoomStateTags room={room} compact />
        </span>
        <span className="text-muted text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
          {details}
        </span>
        {evaluating && (
          <span className="text-muted text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
            {room.furnishings?.join('、') || '家具家电待补充'}
          </span>
        )}
      </span>
      {!evaluating && (
        <span className="grid gap-0.25 min-w-0 text-end">
          <span className="text-muted text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
            目标月租
          </span>
          <strong className="text-ink text-ui-body leading-ui-body font-semibold [overflow-wrap:anywhere]">
            {formatMoney(room.targetRent)}
          </strong>
          <span className="text-muted text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
            分摊 {formatPercent(room.shareRatio)}
          </span>
        </span>
      )}
    </ActionCard>
  );
}

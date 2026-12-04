import { CheckOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { Room } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import { roomStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import { roomFocusStatus } from './room';

export type MatrixRoom = Pick<
  Room,
  | 'id'
  | 'roomNo'
  | 'floor'
  | 'status'
  | 'targetRent'
  | 'maintenanceStatus'
  | 'hasOpenBooking'
> & {
  detail?: string;
};

export type RoomMatrixProps<T extends MatrixRoom> = {
  rooms: T[];
  action?: 'view' | 'edit' | 'select';
  showListingInfo?: boolean;
  selectedIds?: string[];
  onOpen: (room: NoInfer<T>) => void;
};

/** 用紧凑网格展示房号、出租状态及选择状态。 */
export default function RoomMatrix<T extends MatrixRoom>({
  rooms,
  action = 'view',
  showListingInfo = false,
  selectedIds,
  onOpen,
}: RoomMatrixProps<T>) {
  const square = action === 'select';
  const actionLabel = { view: '查看', edit: '编辑', select: '选择' }[action];
  const roomClassName = `flex min-w-0 cursor-pointer flex-col items-start
    border border-[color:color-mix(in_srgb,currentColor_40%,var(--line))]
    bg-[color:color-mix(in_srgb,currentColor_4%,var(--surface))] text-start no-underline
    [font:inherit] [overflow-wrap:anywhere]
    hover:bg-[color:color-mix(in_srgb,currentColor_7%,var(--surface))]
    focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary
    aria-pressed:border-primary aria-pressed:[box-shadow:inset_0_0_0_1px_var(--adm-color-primary)]
    min-h-13.5 gap-0.5 rounded-field px-2 py-1
    ${square ? 'aspect-square max-w-26 justify-center overflow-hidden' : ''}`;
  return (
    <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,76px),1fr))]">
      {rooms.map((room) => {
        const statusLabel = roomStatusLabels[room.status];
        const maintaining = room.maintenanceStatus === 'MAINTENANCE';
        const rent =
          showListingInfo && room.targetRent != null
            ? formatMoney(room.targetRent)
            : undefined;
        const selected = selectedIds?.includes(room.id);
        const label = `${actionLabel}房间 ${room.roomNo}，${statusLabel}${room.detail ? `，${room.detail}` : ''}${room.hasOpenBooking ? '，已预订' : ''}${maintaining ? '，维护中' : ''}${rent ? `，目标月租 ${rent}` : ''}`;
        const statusColor = mobileStatusColor(room.status);
        const accent = mobileStatusColor(roomFocusStatus(room));
        const content = (
          <>
            <strong className="inline-flex items-center gap-1 text-ink text-ui-body leading-ui-body">
              {room.roomNo}
              {selected && <CheckOutline aria-hidden="true" />}
            </strong>
            {room.detail && (
              <span
                title={room.detail}
                className="text-muted text-ui-meta max-w-full truncate"
              >
                {room.detail}
              </span>
            )}
            <span
              className="inline-flex items-center gap-1 text-ui-caption"
              style={{ color: statusColor }}
            >
              <span
                aria-hidden="true"
                className="w-1.75 h-1.75 flex-none rounded-[50%] [background:currentColor]"
              />
              {statusLabel}
            </span>
            {room.hasOpenBooking && (
              <span
                className="inline-flex items-center gap-1 text-ui-caption"
                style={{ color: mobileStatusColor('BOOKED') }}
              >
                <span
                  aria-hidden="true"
                  className="w-1.75 h-1.75 flex-none rounded-[50%] [background:currentColor]"
                />
                已预订
              </span>
            )}
            {maintaining && (
              <span
                className="inline-flex items-center gap-1 text-ui-caption"
                style={{ color: mobileStatusColor('MAINTENANCE') }}
              >
                <span
                  aria-hidden="true"
                  className="w-1.75 h-1.75 flex-none rounded-[50%] [background:currentColor]"
                />
                维护中
              </span>
            )}
            {rent && (
              <span
                className="text-ink flex flex-wrap items-baseline justify-between gap-y-0.5 gap-x-1 self-stretch
                pt-1 [border-top:1px_solid_var(--line)] text-ui-meta [&_small]:text-muted
                [&_small]:text-ui-caption"
              >
                <small>目标月租</small>
                <b>{rent}</b>
              </span>
            )}
          </>
        );
        return action === 'view' ? (
          <Link
            key={room.id}
            to={`/rooms/${room.id}`}
            className={roomClassName}
            style={{ color: accent }}
            aria-label={label}
          >
            {content}
          </Link>
        ) : (
          <button
            key={room.id}
            type="button"
            className={roomClassName}
            style={{ color: accent }}
            aria-label={label}
            aria-pressed={selected}
            aria-haspopup={action === 'edit' ? 'dialog' : undefined}
            onClick={() => onOpen(room)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}

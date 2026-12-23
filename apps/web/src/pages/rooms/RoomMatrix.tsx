import { Tag } from 'antd-mobile';
import { CheckOutline } from 'antd-mobile-icons';
import { BusinessLink } from '../../lib/businessRoutes';
import type { Room } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import { roomStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import { roomFocusStatus } from './room';

const compactRentMaxChars = 12;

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
  showListingInfo?: boolean;
  compact?: boolean;
  selectedIds?: string[];
  onOpen?: (room: NoInfer<T>) => void;
};

/** 用紧凑网格展示房号、出租状态及选择状态。 */
export default function RoomMatrix<T extends MatrixRoom>({
  rooms,
  showListingInfo = false,
  compact = false,
  selectedIds,
  onOpen,
}: RoomMatrixProps<T>) {
  const actionLabel = onOpen ? '选择' : '查看';
  const size = compact
    ? 'min-h-18 gap-0.5 rounded-field px-2'
    : showListingInfo
      ? 'min-h-24 gap-1.5 rounded-ui-card px-2.5'
      : 'min-h-16 rounded-ui-card px-2.5';
  const roomClassName = `flex min-w-0 cursor-pointer flex-col items-start
    border border-[color:color-mix(in_srgb,currentColor_40%,var(--line))]
    bg-[color:color-mix(in_srgb,currentColor_4%,var(--surface))] text-start no-underline
    [font:inherit] [overflow-wrap:anywhere]
    hover:bg-[color:color-mix(in_srgb,currentColor_7%,var(--surface))]
    focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary
    aria-pressed:border-primary aria-pressed:[box-shadow:inset_0_0_0_1px_var(--adm-color-primary)]
    box-border ${size} w-full justify-center py-1`;
  return (
    <div
      className={
        showListingInfo && !compact
          ? 'grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,148px),1fr))]'
          : 'grid gap-1.5 grid-cols-[repeat(auto-fill,minmax(min(100%,108px),1fr))]'
      }
    >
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
            <div
              className={
                compact
                  ? 'flex w-full flex-col items-start gap-0.5'
                  : 'grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1'
              }
            >
              <strong
                className={`flex min-w-0 items-center gap-1 text-ink leading-ui-body tabular-nums ${compact ? 'w-full justify-between text-ui-body' : 'text-ui-section'}`}
              >
                <span className="truncate" title={room.roomNo}>
                  {room.roomNo}
                </span>
                {selectedIds && (
                  <span
                    aria-hidden="true"
                    className={`grid size-4 shrink-0 place-items-center rounded border border-solid ${selected ? 'border-primary bg-primary text-white' : 'border-line bg-surface'}`}
                  >
                    {selected && <CheckOutline />}
                  </span>
                )}
              </strong>
              {(room.hasOpenBooking || maintaining) && (
                <span
                  className={
                    compact
                      ? 'flex flex-wrap gap-0.5'
                      : 'col-start-2 row-start-1 row-span-3 flex flex-col items-end gap-0.5 whitespace-nowrap'
                  }
                >
                  {room.hasOpenBooking && (
                    <Tag fill="outline" color={mobileStatusColor('BOOKED')}>
                      已预订
                    </Tag>
                  )}
                  {maintaining && (
                    <Tag
                      fill="outline"
                      color={mobileStatusColor('MAINTENANCE')}
                    >
                      维护中
                    </Tag>
                  )}
                </span>
              )}
              {room.detail && (
                <span
                  title={room.detail}
                  className="col-start-1 text-muted text-ui-meta max-w-full truncate"
                >
                  {room.detail}
                </span>
              )}
              <span
                className="col-start-1 inline-flex items-center gap-1 whitespace-nowrap text-ui-caption"
                style={{ color: statusColor }}
              >
                <span
                  aria-hidden="true"
                  className="w-1.75 h-1.75 flex-none rounded-[50%] [background:currentColor]"
                />
                {statusLabel}
              </span>
            </div>
            {showListingInfo && (
              <span className="text-ink flex w-full flex-wrap items-baseline justify-between gap-x-1 whitespace-nowrap text-ui-meta leading-4">
                {!compact && <span className="text-muted">目标月租</span>}
                <b
                  className="tabular-nums"
                  title={rent ? `月租 ${rent}` : undefined}
                >
                  {rent ?? '未定价'}
                </b>
              </span>
            )}
          </>
        );
        return !onOpen ? (
          <BusinessLink
            key={room.id}
            to={`/rooms/${room.id}`}
            className={roomClassName}
            style={{ color: accent }}
            aria-label={label}
          >
            {content}
          </BusinessLink>
        ) : (
          <button
            key={room.id}
            type="button"
            className={
              compact && rent && rent.length > compactRentMaxChars
                ? roomClassName + ' col-span-2'
                : roomClassName
            }
            style={{ color: accent }}
            aria-label={label}
            aria-pressed={selected}
            onClick={() => onOpen(room)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}

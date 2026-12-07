import type { Apartment } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';

/** 按公寓经营状态展示房间数量或规划指标。 */
export default function ApartmentRoomSummary({
  apartment,
}: {
  apartment: Apartment;
}) {
  const rooms = apartment.rooms ?? [];
  const total = rooms.length;
  if (apartment.status !== 'OPERATING') {
    const isPreparing = apartment.status === 'PREPARING';
    const targetRent = rooms.reduce(
      (sum, room) => sum + (room.targetRent ?? 0),
      0,
    );
    return (
      <section
        className="flex flex-wrap items-center gap-y-1 gap-x-2 mt-3 py-2 px-3 [background:var(--adm-color-fill-content)] rounded-field"
        aria-label={isPreparing ? '公寓规划' : '房间概览'}
      >
        <span className="inline-flex flex-wrap items-baseline gap-y-0.5 gap-x-1 min-w-0">
          <span className="meta-text">
            {isPreparing ? '目标月租' : '房间总数'}
          </span>
          <strong className="text-ui-metric font-semibold leading-ui-display [overflow-wrap:anywhere]">
            {isPreparing ? formatMoney(targetRent) : `${total} 间`}
          </strong>
        </span>
        <span className="meta-text ml-auto">
          {isPreparing ? `共规划 ${total} 间房间` : '历史房间档案'}
        </span>
      </section>
    );
  }

  const occupied = rooms.filter(
    ({ status }) => status === 'OCCUPIED' || status === 'PENDING_MOVE_OUT',
  ).length;
  const vacant = rooms.filter((room) => room.status === 'VACANT').length;
  return (
    <section
      className="meta-text mt-2 py-2 px-3 [background:var(--adm-color-fill-content)] rounded-field"
      aria-label="房间经营概览"
    >
      共 {total} 间 · 已租 {occupied} 间 · 空置 {vacant} 间
    </section>
  );
}

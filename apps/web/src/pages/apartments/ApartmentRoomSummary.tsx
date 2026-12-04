import type { Apartment } from '@rental-hub/api-client';
import { ProgressBar } from 'antd-mobile';
import { formatMoney, formatPercent } from '../../lib/format';

const PERCENT_BASE = 100;

/** 以出租率为视觉中心展示经营数据，非经营阶段切换为规划主指标。 */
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
          <span className="text-muted text-ui-meta leading-ui-body">
            {isPreparing ? '目标月租' : '房间总数'}
          </span>
          <strong className="text-ui-metric font-semibold leading-ui-display [overflow-wrap:anywhere]">
            {isPreparing ? formatMoney(targetRent) : `${total} 间`}
          </strong>
        </span>
        <span className="text-muted text-ui-meta leading-ui-body ml-auto">
          {isPreparing ? `共规划 ${total} 间房间` : '历史房间档案'}
        </span>
      </section>
    );
  }

  const occupied = rooms.filter(
    ({ status }) => status === 'OCCUPIED' || status === 'PENDING_MOVE_OUT',
  ).length;
  const vacant = rooms.filter((room) => room.status === 'VACANT').length;
  const occupancy = total > 0 ? occupied / total : null;
  return (
    <section
      className="flex flex-wrap items-center gap-y-1 gap-x-2 mt-3 py-2 px-3 [background:var(--adm-color-fill-content)] rounded-field"
      aria-label="房间经营概览"
    >
      <span className="inline-flex flex-wrap items-baseline gap-y-0.5 gap-x-1 min-w-0">
        <span className="text-muted text-ui-meta leading-ui-body">出租率</span>
        <strong className="text-ui-metric font-semibold leading-ui-display [overflow-wrap:anywhere] text-primary">
          {occupancy === null ? '—' : formatPercent(occupancy)}
        </strong>
      </span>
      <ProgressBar
        className="[:root_&]:[--track-width:5px] [:root_&]:[--track-color:var(--adm-color-border)]
          [:root_&]:[--fill-color:var(--adm-color-primary)] [:root_&]:[flex:1_0_32px]"
        percent={(occupancy ?? 0) * PERCENT_BASE}
        rounded
      />
      <span className="text-muted text-ui-meta leading-ui-body ml-auto">
        共 {total} 间 · 已租 {occupied} 间 · 空置 {vacant} 间
      </span>
    </section>
  );
}

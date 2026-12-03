import type { Apartment } from '@rental-hub/api-client';
import { ProgressBar } from 'antd-mobile';
import { formatMoney, formatPercent } from '../../lib/format';
import styles from './ApartmentRoomSummary.module.css';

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
        className={styles.roomPanel}
        aria-label={isPreparing ? '公寓规划' : '房间概览'}
      >
        <span className={styles.roomMetric}>
          <span className={styles.heroLabel}>
            {isPreparing ? '目标月租' : '房间总数'}
          </span>
          <strong className={styles.planningValue}>
            {isPreparing ? formatMoney(targetRent) : `${total} 间`}
          </strong>
        </span>
        <span className={styles.heroMeta}>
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
    <section className={styles.roomPanel} aria-label="房间经营概览">
      <span className={styles.roomMetric}>
        <span className={styles.heroLabel}>出租率</span>
        <strong className={styles.heroValue}>
          {occupancy === null ? '—' : formatPercent(occupancy)}
        </strong>
      </span>
      <ProgressBar
        className={styles.occupancyProgress}
        percent={(occupancy ?? 0) * PERCENT_BASE}
        rounded
      />
      <span className={styles.heroMeta}>
        共 {total} 间 · 已租 {occupied} 间 · 空置 {vacant} 间
      </span>
    </section>
  );
}

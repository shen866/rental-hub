import type { RoomCountDto } from '@rental-hub/api-client';
import { KeyOutline, RightOutline } from 'antd-mobile-icons';
import { BusinessLink } from '../../lib/businessRoutes';
import { roomStatusLabels } from '../../lib/labels';
import styles from './Dashboard.module.css';

const colors = {
  VACANT: 'var(--adm-color-primary)',
  OCCUPIED: 'var(--adm-color-success)',
  PENDING_MOVE_IN: 'var(--accent-purple)',
  PENDING_MOVE_OUT: 'var(--adm-color-warning)',
  PENDING_START:
    'color-mix(in srgb, var(--adm-color-primary), var(--adm-color-success))',
  EXITED: 'var(--adm-color-light)',
} satisfies Record<RoomCountDto['status'], string>;

/** 扇区按房间数占比绘制，无房源时仅显示底环。 */
function distribution(
  segments: { color: string; count: number }[],
  total: number,
) {
  if (!total) return 'var(--line)';
  let offset = 0;
  const stops = segments
    .filter(({ count }) => count > 0)
    .map(({ color, count }) => {
      const start = offset;
      offset += count;
      return `${color} ${(start / total) * 100}% ${(offset / total) * 100}%`;
    });
  return `conic-gradient(${stops.join(', ')})`;
}

/** 标题右侧进入房间列表，图例直接打开相应房态。 */
export default function DashboardRooms({ rooms }: { rooms: RoomCountDto[] }) {
  const total = rooms.reduce((n, row) => n + row.count, 0);
  const segments = Object.entries(colors).map(([status, color]) => ({
    status,
    color,
    count: rooms.find((row) => row.status === status)?.count ?? 0,
  }));
  return (
    <section
      className={'card-frame ' + styles.card}
      aria-labelledby="rooms-heading"
    >
      <div className={styles.heading}>
        <h2 id="rooms-heading">
          <KeyOutline aria-hidden="true" />
          房间状态
        </h2>
        <BusinessLink to="/apartments">
          全部房间
          <RightOutline aria-hidden="true" />
        </BusinessLink>
      </div>
      <div className={styles.rooms}>
        <div
          className={styles.ring}
          style={{ background: distribution(segments, total) }}
        >
          <div>
            <strong>{total}</strong>总房间数
          </div>
        </div>
        <div className={styles.legend}>
          {segments.map(({ status, color, count }) => (
            <BusinessLink
              key={status}
              to={'/apartments?status=' + status}
              data-emphasis={status === 'VACANT' || undefined}
            >
              <span>
                <i style={{ background: color }} aria-hidden="true" />
                {status === 'VACANT' ? '空房数量' : roomStatusLabels[status]}
              </span>
              <strong>{count}</strong>
            </BusinessLink>
          ))}
        </div>
      </div>
    </section>
  );
}

import type { LeaseCountDto } from '@rental-hub/api-client';
import { FileOutline, RightOutline } from 'antd-mobile-icons';
import { BusinessLink } from '../../lib/businessRoutes';
import { leaseStatusLabels } from '../../lib/labels';
import styles from './Dashboard.module.css';

const colors = {
  ACTIVE: 'var(--adm-color-primary)',
  EXPIRED: 'var(--adm-color-warning)',
  TERMINATED: 'var(--adm-color-light)',
} satisfies Record<LeaseCountDto['status'], string>;

const activities = [
  { label: '占用中', key: 'OCCUPIED', field: 'occupied' },
  { label: '待退房', key: 'CHECKOUT_PLANNED', field: 'planned' },
  { label: '待换房', key: 'TRANSFER_PLANNED', field: 'transfers' },
] as const;

/** 只有互斥的合同状态参与比例计算，履约计划可以与占用重叠。 */
export default function DashboardLeases({
  leases,
}: {
  leases: LeaseCountDto[];
}) {
  const total = leases.reduce((n, row) => n + row.count, 0);
  const segments = Object.entries(colors).map(([status, color]) => ({
    status,
    color,
    count: leases.find((row) => row.status === status)?.count ?? 0,
  }));
  return (
    <section
      className={'card-frame ' + styles.card}
      aria-labelledby="leases-heading"
    >
      <div className={styles.heading}>
        <h2 id="leases-heading">
          <FileOutline aria-hidden="true" />
          租约状态
        </h2>
        <BusinessLink to="/leases">
          全部 {total} 份<RightOutline aria-hidden="true" />
        </BusinessLink>
      </div>
      <div className={styles.distribution}>
        <div className={styles.track} aria-hidden="true">
          {segments.map(({ status, color, count }) => (
            <span key={status} style={{ background: color, flex: count }} />
          ))}
        </div>
        <div className={styles.legend}>
          {segments.map(({ status, color, count }) => (
            <BusinessLink key={status} to={'/leases?status=' + status}>
              <span>
                <i style={{ background: color }} aria-hidden="true" />
                {leaseStatusLabels[status]}
              </span>
              <strong>{count}</strong>
            </BusinessLink>
          ))}
        </div>
      </div>
      <div className={styles.activities}>
        <h3>履约情况</h3>
        {activities.map(({ label, key, field }) => (
          <BusinessLink key={key} to={'/leases?activity=' + key}>
            <span>{label}</span>
            <strong>{leases.reduce((n, row) => n + row[field], 0)}</strong> 份
            <RightOutline aria-hidden="true" />
          </BusinessLink>
        ))}
      </div>
    </section>
  );
}

import type {
  LeaseListItemResponseDto,
  LeasePendingSummaryDto,
} from '@rental-hub/api-client';
import { Link } from 'react-router-dom';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { leaseStatusLabels } from '../../lib/labels';
import styles from './LeaseListCard.module.css';

/** 用房号和状态定位租约，保留租客、租金与完整租期。 */
export default function LeaseListCard({
  lease,
  pending,
}: {
  lease: LeaseListItemResponseDto;
  pending?: LeasePendingSummaryDto;
}) {
  const roomNo = lease.room?.roomNo ?? '未知房间';
  const apartment = lease.room?.apartment?.name;
  const tenant = lease.tenant?.name ?? '未知租客';

  return (
    <Link className={styles.card} to={`/leases/${lease.id}`}>
      <div className={styles.heading}>
        <h3 className={styles.roomNo} title={roomNo}>
          {roomNo}
        </h3>
        <StatusTag
          status={lease.status}
          label={leaseStatusLabels[lease.status]}
        />
      </div>
      {apartment && (
        <p className={styles.apartment} title={apartment}>
          {apartment}
        </p>
      )}
      <p className={styles.tenant} title={tenant}>
        {tenant}
      </p>
      <div className={styles.summary}>
        <p className={styles.rent}>
          <strong>{formatMoney(lease.rentAmount)}</strong> / 期
        </p>
        {pending && pending.pending > 0 && (
          <p>
            待收 {formatMoney(pending.pending)}
            {pending.hasOverdue && ` · 逾期 ${pending.overdueDays} 天`}
          </p>
        )}
        <p className={styles.period}>
          <span>{formatDate(lease.startDate)}</span>{' '}
          {lease.endDate ? (
            <span>至 {formatDate(lease.endDate)}</span>
          ) : (
            <span>起 · 不定期</span>
          )}
        </p>
      </div>
    </Link>
  );
}

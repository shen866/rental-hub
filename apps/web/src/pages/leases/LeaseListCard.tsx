import { BillOutline, CalendarOutline } from 'antd-mobile-icons';
import { Tag } from 'antd-mobile';
import type {
  LeaseListItemResponseDto,
  LeasePendingSummaryDto,
  RecurringLeaseChargeDto,
} from '@rental-hub/api-client';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatMoney } from '../../lib/format';
import { leaseStatusLabels, rentCycleLabels } from '../../lib/labels';
import statusStyles from '../../styles/status-tag.module.css';
import styles from './LeaseListCard.module.css';

/** 用房号和状态定位租约，保留租客、租金与完整租期。 */
export default function LeaseListCard({
  lease,
  pending,
  charges = [],
  billMessage,
}: {
  lease: LeaseListItemResponseDto;
  charges?: RecurringLeaseChargeDto[];
  billMessage: string;
  pending?: LeasePendingSummaryDto;
}) {
  const roomNo = lease.room?.roomNo ?? '未知房间';
  const apartment = lease.room?.apartment?.name ?? '未知公寓';
  const tenant = lease.tenant?.name ?? '未知租客';

  const feeTags = [
    { key: 'rent', name: '租金', amount: lease.rentAmount, unit: '' },
    ...lease.fees.map((fee) => ({
      key: `fee-${fee.id}`,
      name: fee.name,
      amount: fee.amount,
      unit: '',
    })),
    ...charges.map((charge) => ({
      key: `charge-${charge.id}`,
      name: charge.name,
      amount: charge.monthlyAmount,
      unit: ' / 月',
    })),
  ];

  return (
    <Link className={styles.card} to={`/leases/${lease.id}`}>
      <div className={styles.heading}>
        <h3 className={styles.identity}>
          <span>{apartment}</span>
          <span>{roomNo}</span>
          <span className={styles.tenant}>租客：{tenant}</span>
        </h3>
        <Tag
          className={statusStyles.statusTag}
          color={mobileStatusColor(lease.status)}
          fill="outline"
        >
          {leaseStatusLabels[lease.status] ?? lease.status}
        </Tag>
      </div>
      <div className={styles.fees} aria-label="周期费用">
        {feeTags.map(({ key, name, amount, unit }, index) => (
          <Tag
            key={key}
            className={styles.feeTag}
            style={{ '--fee-index': index } as CSSProperties}
          >
            <span>{name}</span>
            <strong>
              {formatMoney(amount)}
              {unit}
            </strong>
          </Tag>
        ))}
      </div>
      <div className={styles.balance}>
        <span className={styles.fieldLabel}>
          <BillOutline aria-hidden="true" />
          账单
        </span>
        {pending && pending.pending > 0 ? (
          <>
            <span>
              待收 <strong>{formatMoney(pending.pending)}</strong>
            </span>
            {pending.hasOverdue && (
              <span className={styles.overdue}>
                逾期 {pending.overdueDays} 天
              </span>
            )}
          </>
        ) : (
          <span>{billMessage}</span>
        )}
      </div>
      <p className={styles.period}>
        <span className={styles.fieldLabel}>
          <CalendarOutline aria-hidden="true" />
          租期
        </span>
        <span>{formatDate(lease.startDate)}</span>
        <span>
          {lease.endDate ? `至 ${formatDate(lease.endDate)}` : '起 · 不定期'}
        </span>
        <span className={styles.cycle}>
          {rentCycleLabels[lease.rentCycle] ?? '每期'}
        </span>
      </p>
    </Link>
  );
}

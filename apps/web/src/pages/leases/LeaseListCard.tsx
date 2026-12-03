import { BillOutline, CalendarOutline, RightOutline } from 'antd-mobile-icons';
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

/** 将命中的第一段原文标亮，保留其余文本和原始大小写。 */
function highlightMatch(value: string, keyword?: string) {
  if (!keyword) return value;
  const start = value.toLowerCase().indexOf(keyword.toLowerCase());
  if (start < 0) return value;
  const end = start + keyword.length;
  return (
    <>
      {value.slice(0, start)}
      <mark className={styles.match}>{value.slice(start, end)}</mark>
      {value.slice(end)}
    </>
  );
}

/** 用房号和状态定位租约，保留租客、租金与完整租期。 */
export default function LeaseListCard({
  lease,
  pending,
  charges = [],
  keyword,
  billMessage,
  onCollect,
}: {
  lease: LeaseListItemResponseDto;
  charges?: RecurringLeaseChargeDto[];
  keyword?: string;
  billMessage: string;
  onCollect?: () => void;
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

  const hasPending = pending && pending.pending > 0;
  const balanceTone = hasPending
    ? pending.hasOverdue
      ? styles.overdueBalance
      : styles.pendingBalance
    : '';
  const showCollection = hasPending && onCollect && pending.collectible > 0;
  const BalanceRow = showCollection ? 'button' : 'div';
  function openCollection() {
    if (!showCollection) return;
    onCollect();
  }
  return (
    <article className={styles.card}>
      <div className={styles.heading}>
        <h3 className={styles.identity}>
          <Link
            className={styles.detailLink}
            to={`/leases/${lease.id}`}
            aria-label={`查看 ${apartment} ${roomNo} · ${tenant} 的租约`}
          >
            {highlightMatch(apartment, keyword)}
          </Link>
          <span>{highlightMatch(roomNo, keyword)}</span>
          <span className={styles.tenant}>
            租客：{highlightMatch(tenant, keyword)}
          </span>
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
      <BalanceRow
        className={`${styles.balance} ${balanceTone}`}
        type={showCollection ? 'button' : undefined}
        onClick={showCollection ? openCollection : undefined}
        aria-label={
          showCollection
            ? `为 ${apartment} ${roomNo} · ${tenant} 收款，待收 ${formatMoney(pending.pending)}`
            : undefined
        }
      >
        <span className={styles.fieldLabel}>
          <BillOutline aria-hidden="true" />
          账单
        </span>
        {hasPending ? (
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
        {showCollection && (
          <span className={styles.collectionAction}>
            收款 <RightOutline aria-hidden="true" />
          </span>
        )}
      </BalanceRow>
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
    </article>
  );
}

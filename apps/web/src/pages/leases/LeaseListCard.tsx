import { CalendarOutline, RightOutline, UserOutline } from 'antd-mobile-icons';
import { Tag } from 'antd-mobile';
import type {
  LeaseListItemResponseDto,
  LeasePendingSummaryDto,
  RecurringLeaseChargeDto,
} from '@rental-hub/api-client';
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

/** 租约默认展示房间、租客与收款情况，附加费用可独立展开核对。 */
export default function LeaseListCard({
  lease,
  pending,
  charges = [],
  keyword,
  showBalance,
  balanceMessage,
  canCollect,
}: {
  lease: LeaseListItemResponseDto;
  charges?: RecurringLeaseChargeDto[];
  keyword?: string;
  showBalance: boolean;
  balanceMessage?: string;
  canCollect: boolean;
  pending?: LeasePendingSummaryDto;
}) {
  const room = lease.room?.roomNo ?? '未知房间';
  const apartment = lease.room?.apartment?.name ?? '未知公寓';
  const tenant = lease.tenant?.name ?? '未知租客';
  const fees = [
    ...lease.fees.map((fee) => ({
      key: `lease-${fee.id}`,
      name: fee.name,
      value: formatMoney(fee.amount),
    })),
    ...charges.map((fee) => ({
      key: `charge-${fee.id}`,
      name: fee.name,
      value: `${formatMoney(fee.monthlyAmount)} / 月`,
    })),
  ];
  const hasBalance = !!pending && pending.pending > 0;
  const overdue = hasBalance && pending.hasOverdue;
  const checkoutDate =
    lease.status !== 'TERMINATED' &&
    lease.status !== 'HANDED_OVER' &&
    lease.checkoutPlan?.terminateDate;
  return (
    <article className={styles.card}>
      <div className={styles.identity}>
        <Link
          className={styles.detail}
          to={`/leases/${lease.id}`}
          aria-label={`查看 ${apartment} ${room} · ${tenant} 的租约`}
        >
          <span className={styles.apartment}>
            {highlightMatch(apartment, keyword)}
          </span>
          <h2>
            {highlightMatch(room, keyword)} <RightOutline aria-hidden="true" />
          </h2>
        </Link>
        <div className={styles.tenant}>
          <UserOutline aria-hidden="true" />
          <span>{highlightMatch(tenant, keyword)}</span>
        </div>
        <Tag
          className={`${statusStyles.statusTag} ${styles.status}`}
          color={mobileStatusColor(lease.status)}
          fill="outline"
        >
          {leaseStatusLabels[lease.status] ?? lease.status}
        </Tag>
      </div>
      <div className={styles.finances}>
        <div>
          <span className={styles.label}>
            每期租金 · {rentCycleLabels[lease.rentCycle] ?? '每期'}
          </span>
          <strong className={styles.amount}>
            {formatMoney(lease.rentAmount)}
          </strong>
        </div>
        {showBalance && (
          <div>
            <span className={styles.label}>待收金额</span>
            {balanceMessage ? (
              <span className={styles.quiet}>{balanceMessage}</span>
            ) : hasBalance ? (
              <strong className={overdue ? styles.overdue : styles.amount}>
                {formatMoney(pending.pending)}
              </strong>
            ) : (
              <span className={styles.quiet}>暂无待收</span>
            )}
            {overdue && (
              <small className={styles.late}>
                逾期 {pending.overdueDays} 天
              </small>
            )}
            {canCollect && hasBalance && pending.collectible > 0 && (
              <Link
                className={styles.collect}
                to={`/leases/${lease.id}/collect`}
              >
                收款 <RightOutline aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
      <div className={styles.term}>
        <span className={styles.label}>
          <CalendarOutline aria-hidden="true" />
          租期
        </span>
        <span>
          {formatDate(lease.startDate)}{' '}
          {lease.endDate ? `至 ${formatDate(lease.endDate)}` : '起 · 不定期'}
        </span>
        {checkoutDate && (
          <strong className={styles.checkout}>
            约定退租日 {formatDate(checkoutDate)}
          </strong>
        )}
      </div>
      {!!fees.length && (
        <details className={styles.fees}>
          <summary>附加费用 · {fees.length} 项</summary>
          <dl>
            {fees.map((fee) => (
              <div key={fee.key}>
                <dt>{fee.name}</dt>
                <dd>{fee.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </article>
  );
}

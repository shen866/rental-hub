import { Tag } from 'antd-mobile';
import type {
  LeaseListItemResponseDto,
  LeasePendingSummaryDto,
  RecurringLeaseChargeDto,
} from '@rental-hub/api-client';
import { Link } from 'react-router-dom';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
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
  const collect = canCollect && hasBalance && pending.collectible > 0;
  return (
    <article className={styles.card}>
      <header className={styles.heading}>
        <div>
          <h2>
            <Link
              className={styles.detail}
              to={`/leases/${lease.id}`}
              aria-label={`查看 ${apartment} ${room} · ${tenant} 的租约`}
            >
              {highlightMatch(apartment, keyword)} ·{' '}
              {highlightMatch(room, keyword)}
            </Link>
          </h2>
          <p className={styles.meta}>
            {highlightMatch(lease.ref, keyword)} · 更新于{' '}
            {formatDateTime(lease.updatedAt)}
          </p>
        </div>
        <Tag
          className={statusStyles.statusTag}
          color={mobileStatusColor(lease.status)}
          fill="outline"
        >
          {leaseStatusLabels[lease.status] ?? lease.status}
        </Tag>
      </header>
      <div className={styles.body}>
        <div>
          <span className={styles.meta}>
            每期租金 · {rentCycleLabels[lease.rentCycle] ?? '每期'}
          </span>
          <strong className={styles.amount}>
            {formatMoney(lease.rentAmount)}
          </strong>
          {showBalance && (
            <small className={overdue ? styles.overdue : styles.meta}>
              {balanceMessage
                ? `待收金额${balanceMessage}`
                : hasBalance
                  ? `待收 ${formatMoney(pending.pending)}`
                  : '暂无待收'}
              {overdue && ` · 逾期 ${pending.overdueDays} 天`}
            </small>
          )}
        </div>
        <Link
          className={styles.action}
          to={collect ? `/leases/${lease.id}/collect` : `/leases/${lease.id}`}
        >
          {collect ? '收款' : '查看详情'}
        </Link>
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
      <footer className={styles.foot}>
        <span>租客：{highlightMatch(tenant, keyword)}</span>
        <span>
          租期 {formatDate(lease.startDate)}{' '}
          {lease.endDate ? `至 ${formatDate(lease.endDate)}` : '起 · 不定期'}
        </span>
        {checkoutDate && (
          <strong className={styles.checkout}>
            约定退租日 {formatDate(checkoutDate)}
          </strong>
        )}
      </footer>
    </article>
  );
}

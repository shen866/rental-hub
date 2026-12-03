import { Button, Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type {
  LeaseListItemResponseDto,
  LeasePendingSummaryDto,
} from '@rental-hub/api-client';
import { Link, useNavigate } from 'react-router-dom';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import { leaseStatusLabels } from '../../lib/labels';
import cardStyles from '../../styles/card.module.css';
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

/** 整张卡片进入租约详情，可收款租约另有独立的收款入口。 */
export default function LeaseListCard({
  lease,
  pending,
  keyword,
  canCollect,
}: {
  lease: LeaseListItemResponseDto;
  keyword?: string;
  canCollect: boolean;
  pending?: LeasePendingSummaryDto;
}) {
  const navigate = useNavigate();
  const room = lease.room?.roomNo ?? '未知房间';
  const apartment = lease.room?.apartment?.name ?? '未知公寓';
  const tenant = lease.tenant?.name ?? '未知租客';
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
              className={cardStyles.stretchedLink}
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
        <div className={cardStyles.headerAside}>
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(lease.status)}
            fill="outline"
          >
            {leaseStatusLabels[lease.status] ?? lease.status}
          </Tag>
          <RightOutline aria-hidden="true" className={cardStyles.detailArrow} />
        </div>
      </header>
      <div className={styles.body}>
        <div>
          <span className={styles.meta}>每月固定费用</span>
          <strong className={styles.amount}>
            {formatMoney(lease.monthlyFixedAmount)}
          </strong>
          {overdue && (
            <small className={styles.overdue}>
              逾期 {pending.overdueDays} 天
            </small>
          )}
        </div>
        {collect && (
          <Button
            size="small"
            fill="outline"
            color="primary"
            className={styles.action}
            onClick={() => void navigate(`/leases/${lease.id}/collect`)}
          >
            收款
          </Button>
        )}
      </div>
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

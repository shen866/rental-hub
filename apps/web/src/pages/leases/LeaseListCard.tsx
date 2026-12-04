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

/** 将命中的第一段原文标亮，保留其余文本和原始大小写。 */
function highlightMatch(value: string, keyword?: string) {
  if (!keyword) return value;
  const start = value.toLowerCase().indexOf(keyword.toLowerCase());
  if (start < 0) return value;
  const end = start + keyword.length;
  return (
    <>
      {value.slice(0, start)}
      <mark className="text-brand-ink [background:var(--brand-tint)]">
        {value.slice(start, end)}
      </mark>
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
    <article className="min-w-0 py-3 px-4 bg-surface border border-solid border-line rounded-ui-card [overflow-wrap:anywhere] relative isolate">
      <header className="flex justify-between gap-2 items-start [&>div]:min-w-0 [&>:last-child]:flex-none [&_h2]:text-ui-section [&_p]:mt-1">
        <div>
          <h2>
            <Link
              className="[--keyboard-focus-outline:none] text-inherit no-underline [&::after]:content-['']
                [&::after]:absolute [&::after]:inset-0 [&::after]:rounded-ui-card
                [&:focus-visible::after]:[outline:2px_solid_var(--field-focus)]
                [&:focus-visible::after]:[outline-offset:2px] [&:hover]:text-brand-ink"
              to={`/leases/${lease.id}`}
              aria-label={`查看 ${apartment} ${room} · ${tenant} 的租约`}
            >
              {highlightMatch(apartment, keyword)} ·{' '}
              {highlightMatch(room, keyword)}
            </Link>
          </h2>
          <p className="text-muted text-ui-meta">
            {highlightMatch(lease.ref, keyword)} · 更新于{' '}
            {formatDateTime(lease.updatedAt)}
          </p>
        </div>
        <div className="flex flex-none items-center gap-1 text-muted">
          <Tag
            className="status-tag"
            color={mobileStatusColor(lease.status)}
            fill="outline"
          >
            {leaseStatusLabels[lease.status] ?? lease.status}
          </Tag>
          <RightOutline
            aria-hidden="true"
            className="flex-none text-muted pointer-events-none"
          />
        </div>
      </header>
      <div className="flex justify-between gap-2 [&>div]:min-w-0 items-center mt-3">
        <div>
          <span className="text-muted text-ui-meta">每月固定费用</span>
          <strong className="block text-[1.25rem] leading-ui-display my-0.5">
            {formatMoney(lease.monthlyFixedAmount)}
          </strong>
          {overdue && (
            <small className="text-muted text-ui-meta text-status-error">
              逾期 {pending.overdueDays} 天
            </small>
          )}
        </div>
        {collect && (
          <Button
            size="small"
            fill="outline"
            color="primary"
            className="flex-none z-1"
            onClick={() => void navigate(`/leases/${lease.id}/collect`)}
          >
            收款
          </Button>
        )}
      </div>
      <footer className="flex justify-between gap-2 text-muted text-ui-meta items-baseline flex-wrap mt-2 pt-2 [border-top:1px_solid_var(--line)]">
        <span>租客：{highlightMatch(tenant, keyword)}</span>
        <span>
          租期 {formatDate(lease.startDate)}{' '}
          {lease.endDate ? `至 ${formatDate(lease.endDate)}` : '起 · 不定期'}
        </span>
        {checkoutDate && (
          <strong className="[flex-basis:100%] text-status-warning font-semibold">
            约定退租日 {formatDate(checkoutDate)}
          </strong>
        )}
      </footer>
    </article>
  );
}

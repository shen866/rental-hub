import { Tag } from 'antd-mobile';
import { FileOutline, RightOutline } from 'antd-mobile-icons';
import type {
  LeaseListItemResponseDto,
  LeasePendingSummaryDto,
} from '@rental-hub/api-client';
import { useNavigate } from 'react-router-dom';
import ActionCard from '../../components/ActionCard';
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

/** 整张卡片打开租约操作面板，按权限和余额提供收款入口。 */
export default function LeaseListCard({
  lease,
  pending,
  keyword,
  canCollect,
}: {
  lease: LeaseListItemResponseDto;
  keyword?: string;
  canCollect: boolean;
  pending?: LeasePendingSummaryDto | null;
}) {
  const navigate = useNavigate();
  const room = lease.room?.roomNo ?? '未知房间';
  const apartment = lease.room?.apartment?.name ?? '未知公寓';
  const tenant = lease.tenant?.name ?? '未知租客';
  const hasBalance = !!pending && pending.pending > 0;
  const checkoutDate =
    lease.status !== 'TERMINATED' &&
    !lease.managementHandoverId &&
    lease.checkoutPlan?.terminateDate;
  const collect = canCollect && hasBalance && pending.collectible > 0;
  return (
    <ActionCard
      className="min-w-0 border border-solid border-line rounded-ui-card [overflow-wrap:anywhere]"
      aria-label={`${apartment} ${room} · ${tenant}的租约操作`}
      onView={() => void navigate(`/leases/${lease.id}`)}
      actions={
        collect
          ? [
              {
                key: 'collect',
                text: '收款',
                onClick: () => void navigate(`/leases/${lease.id}/collect`),
              },
            ]
          : undefined
      }
    >
      <header className="flex items-center">
        <span
          className="mr-2 grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-info text-xl text-primary"
          aria-hidden="true"
        >
          <FileOutline />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-ui-section">
              {highlightMatch(apartment, keyword)} ·{' '}
              {highlightMatch(room, keyword)}
            </h2>
            <span className="text-muted text-ui-meta">
              {highlightMatch(lease.ref, keyword)}
            </span>
          </div>
          <p className="m-0 text-ui-meta text-muted">
            签约日期 {formatDateTime(lease.createdAt).split(' ')[0]}
          </p>
        </div>
        <div className="ml-3 flex shrink-0 items-center gap-1 text-muted">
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
      <div className="mt-2 flex justify-between gap-2">
        <div>
          <span className="block text-ui-meta text-muted">每月固定费用</span>
          <strong className="block text-xl font-semibold leading-ui-display whitespace-nowrap tabular-nums">
            {formatMoney(lease.monthlyFixedAmount)}
          </strong>
        </div>
        {pending !== undefined && (
          <div className="flex shrink-0 flex-col items-end text-muted">
            <span className="block text-ui-meta">账单状态</span>
            <span
              className={`flex flex-1 items-center text-sm ${hasBalance ? 'font-semibold text-status-warning' : ''}`}
            >
              {hasBalance ? '未结清' : '已结清'}
            </span>
          </div>
        )}
      </div>
      <footer className="flex justify-between gap-2 text-muted text-ui-meta items-baseline flex-wrap mt-2 pt-2 [border-top:1px_solid_var(--line)]">
        <span>租客：{highlightMatch(tenant, keyword)}</span>
        <span>
          租期 {formatDate(lease.startDate)}{' '}
          {lease.endDate ? `至 ${formatDate(lease.endDate)}` : '起 · 不定期'}
        </span>
        {lease.plannedTransferDate && (
          <strong className="[flex-basis:100%] text-status-warning font-semibold">
            待换房 · {formatDate(lease.plannedTransferDate)}
          </strong>
        )}
        {checkoutDate && (
          <strong className="[flex-basis:100%] text-status-warning font-semibold">
            待退房 · {formatDate(checkoutDate)}
          </strong>
        )}
      </footer>
    </ActionCard>
  );
}

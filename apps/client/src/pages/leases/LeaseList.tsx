import type { LeaseRowDto } from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Button, Grid, LoadingState, Tag } from '../../components/ui';
import { money } from '../../lib/money';
import { LeaseCard } from './LeaseCard';
import { useLeaseRows } from './useLeaseRows';

/** 使用游标首页的总数，卡片只打开详情。 */
export function LeaseList({
  query,
  title,
  select,
}: {
  query: ReturnType<typeof useLeaseRows>;
  title: string;
  select: (row: LeaseRowDto) => void;
}) {
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const page = query.data?.pages[0];
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  if (page && !page.scopeCount)
    return (
      <Notice message="当前组合没有可查看租约的公寓，请核对组合或岗位权限。" />
    );
  if (!page) return <LoadingState>正在加载租约…</LoadingState>;
  return (
    <>
      {page.partial && (
        <Notice
          message="租约加载不完整"
          busy={query.isFetching}
          retry={() => void query.refetch()}
        />
      )}
      <h3 className="tw:mt-3.5 tw:mb-2.5">
        {title} · {page.total}
      </h3>
      <Grid columns={1} gap="md" className="tw:@container">
        {rows.map((r) => (
          <LeaseCard
            key={r.apartmentId + r.id}
            title={r.apartmentName + ' · ' + (r.roomNo ?? '—')}
            person={r.tenantName ?? '—'}
            term={
              r.startDate +
              ' 至 ' +
              (r.endDate ?? '无固定期限') +
              (r.checkoutDate ? ' · 计划退房 ' + r.checkoutDate : '')
            }
            rent={money(r.monthlyRent).replace(/\.00$/, '')}
            tag={
              <Tag
                compact
                tone={
                  !r.occupiesRoom
                    ? 'neutral'
                    : r.checkoutDate
                      ? 'error'
                      : r.expiringSoon
                        ? 'warning'
                        : 'success'
                }
              >
                {!r.occupiesRoom
                  ? '已结束'
                  : r.startDate > page.businessDay
                    ? '待入住'
                    : r.checkoutDate
                      ? '待退房'
                      : r.endDate && r.endDate < page.businessDay
                        ? '已到期'
                        : r.expiringSoon
                          ? '即将到期'
                          : '在租中'}
              </Tag>
            }
            onClick={() => select(r)}
          />
        ))}
        {!rows.length && <p>没有匹配的租约</p>}
      </Grid>
      {query.hasNextPage && (
        <Button
          appearance="link"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          加载更多
        </Button>
      )}
    </>
  );
}

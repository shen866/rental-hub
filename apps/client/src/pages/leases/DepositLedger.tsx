import type { LeaseRowDto } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { LoadingState, Empty, ListRow, Note } from '../../components/ui';
import { drawerBodyPadding } from '../../components/ui/styles';
import { money } from '../../lib/money';
import { DepositFilters } from './DepositFilters';
import { type LeaseSelection } from './LeaseDetails';
import { useLeaseRows } from './useLeaseRows';

function depositCaption(row: LeaseRowDto) {
  const contract =
    row.depositAmount == null
      ? '约定金额未知'
      : '约定 ' + money(row.depositAmount);
  return row.depositDueAmount && row.roomBalance
    ? contract + ' · 持有 ' + money(row.roomBalance)
    : contract;
}

export const filters = {
  DEPOSITS: '全部状态',
  HELD: '持有中',
  UNCHARGED: '未收取',
  RETURNED: '已退还或抵扣',
};

export type Select = (row: LeaseSelection) => void;

export type LedgerPanel = 'extraBonds' | 'bondLog';

/** 房租押金按租约统计，钥匙独立按交付批次管理。 */
export function DepositLedger({
  filter,
  update,
  view,
  change,
  select,
  open,
}: {
  filter: { apt: string; keyword: string };
  update: (filter: { apt: string; keyword: string }) => void;
  view: keyof typeof filters;
  change: (key: keyof typeof filters) => void;
  select: Select;
  open: (panel: LedgerPanel) => void;
}) {
  const { label, scope, can } = useScope();
  const apartments = scope.apartments
    .filter(
      (a) =>
        can(a.apartmentId, 'lease:view') && can(a.apartmentId, 'deposit:view'),
    )
    .map((a) => ({
      value: a.apartmentId,
      label: label(a.apartmentId, a.name),
    }));
  const apt = apartments.some((a) => a.value === filter.apt) ? filter.apt : '';
  const query = useLeaseRows(
    view,
    filter.keyword.trim(),
    apt,
    apartments.length > 0,
  );
  if (
    !scope.apartments.some(
      (a) =>
        can(a.apartmentId, 'deposit:view') ||
        can(a.apartmentId, 'master_lease:view'),
    )
  )
    return <Notice message="当前范围没有押金查看权限" />;

  const first = query.data?.pages[0];
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className={drawerBodyPadding}>
      {!!apartments.length && (
        <Note>
          当前筛选 · 持有押金 {first ? money(first.roomTotal ?? 0) : '—'} ·
          不计入经营收入
        </Note>
      )}
      <ListRow
        title="房东与钥匙押金"
        tail={
          apartments.length && first
            ? '钥匙 ' + money(first.keyTotal ?? 0)
            : undefined
        }
        onClick={() => open('extraBonds')}
      />
      <ListRow title="押金变动记录" onClick={() => open('bondLog')} />
      {!apartments.length ? (
        <Notice message="当前范围没有可查看租客押金的公寓" />
      ) : (
        <>
          <DepositFilters
            apartment={apt}
            apartments={apartments}
            choose={(apt) => update({ ...filter, apt })}
            query={filter.keyword}
            search={(keyword) => update({ ...filter, keyword })}
            value={view}
            options={Object.entries(filters).map(([value, label]) => ({
              value,
              label,
            }))}
            change={(key) => change(key as keyof typeof filters)}
          />
          {(query.error || first?.partial) && (
            <Notice
              error={query.error}
              message="押金加载不完整"
              busy={query.isFetching}
              retry={() => void query.refetch()}
            />
          )}
          {query.isPending && <LoadingState>正在读取押金…</LoadingState>}
          {rows.map((r) => (
            <ListRow
              key={r.apartmentId + r.id}
              title={
                [r.roomNo, r.tenantName].filter(Boolean).join(' · ') || r.ref
              }
              description={
                <>
                  {label(r.apartmentId, r.apartmentName)}
                  <span className="tw:block tw:tabular-nums">
                    {depositCaption(r)}
                  </span>
                </>
              }
              tail={
                <span className="tw:block tw:text-right tw:tabular-nums">
                  {(r.depositDueAmount ?? 0) > 0 ? (
                    <>
                      <small className="tw:block">待收</small>
                      {money(r.depositDueAmount ?? 0)}
                    </>
                  ) : r.roomBalance ? (
                    <>
                      <small className="tw:block">持有</small>
                      {money(r.roomBalance)}
                    </>
                  ) : r.received ? (
                    '已退还或抵扣'
                  ) : (
                    '未收取'
                  )}
                </span>
              }
              onClick={() => select(r)}
            />
          ))}
          {first && !first.partial && !query.error && !rows.length && (
            <Empty>没有符合条件的押金记录</Empty>
          )}
          {query.hasNextPage && (
            <ListRow
              title="加载更多"
              onClick={() => void query.fetchNextPage()}
            />
          )}
        </>
      )}
    </div>
  );
}

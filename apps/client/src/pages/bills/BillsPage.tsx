import { useDirectoryReturn } from '../../hooks/useDirectoryReturn';
import {
  ApiError,
  WorkspaceStatementsQueryDtoView,
  feeTypesControllerList,
  pendingCash,
  type StatementRowDto,
} from '@rental-hub/api-client';
import { useInfiniteQuery, useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { ListEmpty, Notice, TaskDrawer } from '../../components/business';
import { Button, Drawer, Grid, ListRow, LoadingState } from '@rental-hub/ui';
import { money } from '../../lib/money';
import { today as businessToday } from '../../lib/today';
import CashRecovery from '../bills/CashRecovery';
import { statementSummary } from './statementSummary';
import { BillCard } from './BillCard';
import { BillFilter, type BillRange } from './BillFilter';
import { BillToolbar } from './BillToolbar';
import ChargeFlow, { canCharge } from './ChargeFlow';
import Collection from './Collection';
import Receipts from './Receipts';
import { Statement } from './Statement';

type Filter = Pick<
  StatementRowDto,
  'leaseId' | 'apartmentId' | 'roomNo' | 'tenantName'
>;

/** 从签约或退房进入时仅查原租约。常规列表按组合游标读取，默认只看未收。 */
export default function BillsPage({ quick }: { quick?: () => void }) {
  const returnToDirectory = useDirectoryReturn();
  const navigate = useNavigate();
  const from = useLocation().state as Filter | null;
  const { scope, refresh, can, label } = useScope();
  const filter =
    !quick && from?.apartmentId && can(from.apartmentId, 'bill:view')
      ? from
      : null;
  const [searchParams, setParams] = useSearchParams();
  const item = quick ? null : searchParams.get('item');
  const params = quick ? new URLSearchParams() : searchParams;
  const view =
    Object.values(WorkspaceStatementsQueryDtoView).find(
      (k) => k === params.get('view'),
    ) ?? 'COLLECTIBLE';
  const [keyword, search] = useState('');
  const [range, setRange] = useState<BillRange>();
  const [editing, edit] = useState(false);

  function finish() {
    setSelected(undefined);
    show(undefined);
    quick?.();
  }
  const month = params.get('month') || undefined;
  const onlyDue = view === 'COLLECTIBLE';
  function toggle(only: boolean) {
    const next = new URLSearchParams(params);
    next.set('view', only ? 'COLLECTIBLE' : 'ALL');
    setParams(next, { replace: true, state: filter });
  }
  const types = useQueries({
    queries: scope.apartments
      .filter(
        (a) =>
          can(a.apartmentId, 'bill:manage') ||
          can(a.apartmentId, 'lease:manage') ||
          can(a.apartmentId, 'settings:manage'),
      )
      .map(({ apartmentId: id }) => ({
        queryKey: [...scope.queryKey, id, 'available-fees'],
        enabled: editing,
        queryFn: async () =>
          (await feeTypesControllerList((await scope.enter(id)).request)).data,
      })),
  });
  const [statement, show] = useState<{
    row: StatementRowDto;
    view: 'detail' | 'share';
  }>();
  const detail = statement?.row;
  const [selected, setSelected] = useState<StatementRowDto>();
  const charge = params.get('view') === 'charge';
  const permitted = scope.apartments.some((a) => canCharge(can, a.apartmentId));
  function openCharge(open: boolean) {
    if (!open && returnToDirectory) return returnToDirectory();
    const next = new URLSearchParams(params);
    if (open) next.set('view', 'charge');
    else next.delete('view');
    setParams(next, { replace: true });
  }
  const flows = !quick && params.get('view') === 'flows';
  const accessible = scope.apartments.some(
    ({ apartmentId: id }) =>
      can(id, 'bill:view') && (!quick || can(id, 'payment:collect')),
  );
  const query = useInfiniteQuery({
    enabled: accessible && !flows,
    initialPageParam: '',
    queryKey: [
      ...scope.queryKey,
      'statements',
      view,
      month,
      filter,
      keyword,
      range,
    ],
    queryFn: async ({ pageParam, signal }) =>
      (
        await scope.workspace.statements(
          {
            view,
            billingMonth: month,
            keyword: keyword.trim() || undefined,
            ...range,
            leaseId: filter?.leaseId,
            cursor: pageParam || undefined,
          },
          signal,
        )
      ).data,
    getNextPageParam: (page) => page.nextCursor,
  });
  const blocked = new Set(
    scope.apartments
      .filter((a) => pendingCash(a.membershipId))
      .map((a) => a.apartmentId),
  );
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const collectible = quick
    ? rows.filter(
        (r) => r.collectibleAmount > 0 && can(r.apartmentId, 'payment:collect'),
      )
    : [];
  const today = query.data?.pages[0].businessDay ?? businessToday();
  const reload = () =>
    query.error instanceof ApiError && [403, 409].includes(query.error.status)
      ? refresh()
      : void query.refetch();
  const partial = query.data?.pages.some((page) => page.partial);
  const denied =
    !accessible || (!flows && query.data?.pages[0].scopeCount === 0);
  if (!quick && !charge && denied)
    return (
      <Notice
        message={
          flows
            ? '当前范围没有可查看收支流水的公寓，请核对公寓组合或账单查看权限。'
            : '当前范围没有可查看账单的公寓，请核对公寓组合或岗位权限。'
        }
      />
    );
  const narrowed = !!(keyword.trim() || range || month || filter);
  function resetFilters() {
    search('');
    setRange(undefined);
    const next = new URLSearchParams(params);
    next.delete('month');
    setParams(next, { replace: true, state: null });
  }
  if (flows) return <Receipts today={today} />;
  return (
    <>
      {quick ? (
        !selected && (
          <TaskDrawer
            title="登记收款"
            progress={{
              steps: [
                { id: 'bill', label: '选择账单' },
                { id: 'payment', label: '登记收款' },
              ],
              current: 0,
            }}
            onClose={finish}
          >
            {denied ? (
              <Notice message="当前范围没有可登记收款的公寓，请核对账单查看和收款权限。" />
            ) : query.error ? (
              <Notice
                error={query.error}
                busy={query.isFetching}
                retry={reload}
              />
            ) : query.isPending ? (
              <LoadingState>正在加载账单…</LoadingState>
            ) : (
              <>
                {partial && (
                  <Notice
                    message="部分账单未加载"
                    busy={query.isFetching}
                    retry={reload}
                  />
                )}
                {collectible.map((r) => (
                  <ListRow
                    key={r.apartmentId + r.id}
                    title={
                      label(r.apartmentId, r.apartmentName) + ' · ' + r.roomNo
                    }
                    description={[
                      r.tenantName,
                      r.dueDate.slice(0, 10),
                      statementSummary(r).status,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    tail={
                      blocked.has(r.apartmentId)
                        ? '待核对'
                        : money(r.collectibleAmount)
                    }
                    onClick={() => {
                      if (!blocked.has(r.apartmentId)) setSelected(r);
                    }}
                  />
                ))}
                {!collectible.length && !partial && (
                  <p>
                    {query.hasNextPage
                      ? '本页没有可登记账单，请加载更多。'
                      : '有收款权限的公寓暂无待收账单'}
                  </p>
                )}
                {query.hasNextPage && (
                  <Button
                    disabled={query.isFetching}
                    onClick={() => void query.fetchNextPage()}
                  >
                    加载更多
                  </Button>
                )}
              </>
            )}
            {scope.apartments.map((member) => (
              <CashRecovery member={member} key={member.membershipId} />
            ))}
          </TaskDrawer>
        )
      ) : (
        <>
          <BillToolbar
            query={keyword}
            search={search}
            onlyDue={onlyDue}
            toggle={(v) => {
              if (v && range?.kind === '已核销') setRange(undefined);
              toggle(v);
            }}
            filter={range}
            edit={() => edit(true)}
            charge={permitted ? () => openCharge(true) : undefined}
            flows={() => {
              const next = new URLSearchParams(params);
              next.set('view', 'flows');
              setParams(next);
            }}
          />
          {editing && (
            <BillFilter
              today={today}
              fees={Array.from(
                new Set(types.flatMap((t) => t.data?.map((f) => f.name) ?? [])),
              )}
              range={range}
              close={() => edit(false)}
              apply={(next) => {
                setRange(next);
                if (next?.kind === '已核销') toggle(false);
                edit(false);
              }}
            />
          )}
          {charge &&
            (permitted ? (
              <ChargeFlow onClose={() => openCharge(false)} />
            ) : (
              <TaskDrawer title="临时收费" onClose={() => openCharge(false)}>
                <Notice message="当前范围无法临时收费，需要同一公寓的租约查看和账单管理权限。" />
              </TaskDrawer>
            ))}
          {scope.apartments.map((member) => (
            <CashRecovery key={member.membershipId} member={member} />
          ))}
          {filter && (
            <Button
              appearance="link"
              onClick={() => void navigate('/bills', { replace: true })}
            >
              {filter.roomNo} · {filter.tenantName} × 取消租约筛选
            </Button>
          )}
          {denied ? null : query.error ? (
            <Notice
              error={query.error}
              busy={query.isFetching}
              retry={reload}
            />
          ) : query.isPending ? (
            <LoadingState>正在加载账单…</LoadingState>
          ) : (
            <>
              {partial && (
                <Notice
                  message="部分账单未加载，请先刷新核对"
                  busy={query.isFetching}
                  retry={reload}
                />
              )}
              <Grid gap="md" className="tw:desktop:grid-cols-1">
                {rows.map((row) => {
                  const due = row.collectibleAmount > 0;
                  const summary = statementSummary(row);
                  return (
                    <BillCard
                      key={row.apartmentId + row.id}
                      apartment={label(row.apartmentId, row.apartmentName)}
                      roomNo={row.roomNo ?? '—'}
                      detail={
                        <>
                          {row.tenantName && row.tenantName + ' · '}
                          <span className="tw:whitespace-nowrap">
                            {row.dueDate.slice(0, 10)} 应收
                          </span>
                          <span className="tw:block">整单 {row.ref}</span>
                          {due && row.paidAmount > 0 && (
                            <span className="tw:block">
                              已收 {money(row.paidAmount)}
                            </span>
                          )}
                          {due && row.refundAmount > 0 && (
                            <span className="tw:block">
                              另待退 {money(row.refundAmount)}
                            </span>
                          )}
                        </>
                      }
                      amount={money(summary.amount)}
                      amountLabel={summary.label}
                      collectible={due}
                      statusLabel={summary.status}
                      onDetail={() => show({ row, view: 'detail' })}
                      onShare={() => show({ row, view: 'share' })}
                      blocked={blocked.has(row.apartmentId)}
                      onCollect={
                        due && can(row.apartmentId, 'payment:collect')
                          ? () => setSelected(row)
                          : undefined
                      }
                    />
                  );
                })}
              </Grid>
              {!partial && !rows.length && !query.hasNextPage && (
                <ListEmpty
                  message={
                    narrowed
                      ? '没有匹配的账单'
                      : onlyDue
                        ? '暂无待收账单'
                        : '暂无账单'
                  }
                  reset={narrowed ? resetFilters : undefined}
                />
              )}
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
          )}
        </>
      )}{' '}
      {!detail &&
        !selected &&
        item &&
        scope.apartments
          .filter(
            (a) =>
              a.apartmentId === params.get('apt') &&
              can(a.apartmentId, 'bill:view'),
          )
          .map((a) => (
            <Statement
              key={a.apartmentId}
              row={
                rows.find(
                  (r) => r.id === item && r.apartmentId === a.apartmentId,
                ) ?? {
                  id: item,
                  apartmentId: a.apartmentId,
                  apartmentName: a.name,
                  roomNo: null,
                  tenantName: null,
                }
              }
              close={() => {
                params.delete('item');
                setParams(params, { replace: true });
              }}
            />
          ))}
      {detail && !selected && (
        <Statement
          row={detail}
          view={statement.view}
          collect={
            blocked.has(detail.apartmentId)
              ? undefined
              : (current) => setSelected({ ...detail, ...current })
          }
          close={() => show(undefined)}
        />
      )}
      {selected && (
        <Drawer
          size="large"
          title="登记收款"
          onClose={finish}
          onBack={detail || quick ? () => setSelected(undefined) : undefined}
        >
          <Collection
            row={selected}
            done={() => {
              finish();
              void query.refetch();
            }}
          />
        </Drawer>
      )}
    </>
  );
}

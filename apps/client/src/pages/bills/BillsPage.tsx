import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  billsControllerStatements,
  pendingCash,
  type StatementRowDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/Drawer';
import Notice from '../../components/Notice';
import { money } from '../../lib/money';
import Collection from './Collection';
import Receipts from './Receipts';
import CashRecovery from './CashRecovery';

type Filter = Pick<
  StatementRowDto,
  'leaseId' | 'apartmentId' | 'roomNo' | 'tenantName'
>;

/** 从签约或退房进入时仅查原租约。常规列表按组合游标读取，默认只看未收。 */
export default function BillsPage() {
  const navigate = useNavigate();
  const from = useLocation().state as Filter | null;
  const { scope, refresh, can, label } = useScope();
  const filter = from && can(from.apartmentId, 'bill:view') ? from : null;
  const [all, setAll] = useState(false);
  const [selected, setSelected] = useState<StatementRowDto>();
  const [flows, setFlows] = useState(false);
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'statements', all, filter],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) => {
      if (!filter)
        return (
          await scope.workspace.statements(
            {
              view: all ? 'ALL' : 'COLLECTIBLE',
              cursor: pageParam || undefined,
            },
            signal,
          )
        ).data;
      const member = scope.apartments.find(
        (a) => a.apartmentId === filter.apartmentId,
      );
      const target = await scope.enter(filter.apartmentId);
      const page = Number(pageParam) || 1;
      const { data } = await billsControllerStatements(
        {
          leaseId: filter.leaseId,
          view: all ? undefined : 'COLLECTIBLE',
          page,
          pageSize: 20,
        },
        { ...target.request, signal },
      );
      return {
        items: data.items.map((item) => ({
          ...item,
          apartmentName: member.name,
          apartmentId: member.apartmentId,
          roomNo: filter.roomNo,
          tenantName: filter.tenantName,
        })),
        partial: false,
        nextCursor: data.total > page * 20 ? String(page + 1) : undefined,
      };
    },
    getNextPageParam: (page) => page.nextCursor,
  });
  const blocked = new Set(
    scope.apartments
      .filter((a) => pendingCash(a.membershipId))
      .map((a) => a.apartmentId),
  );
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="stack">
      <div className="line toolbar">
        <button aria-pressed={!all} onClick={() => setAll(!all)}>
          {all ? '全部账单' : '只看未收'}
        </button>
        <button onClick={() => setFlows(true)}>收款流水</button>
      </div>
      {scope.apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {filter && (
        <button onClick={() => void navigate('/bills', { replace: true })}>
          {filter.roomNo} · {filter.tenantName} × 取消租约筛选
        </button>
      )}
      {query.error ? (
        <Notice error={query.error} retry={refresh} />
      ) : query.isPending ? (
        <Notice message="正在加载账单…" />
      ) : (
        <>
          {query.data.pages.some((p) => p.partial) && (
            <Notice message="部分账单未加载，请先刷新核对" retry={refresh} />
          )}
          {!rows.length && (
            <Notice
              message={
                !scope.apartments.length
                  ? '暂无账单查看权限'
                  : all
                    ? '暂无账单'
                    : '暂无待收账单'
              }
            />
          )}
          <div className="cards">
            {rows.map((row) => (
              <article className="card stack" key={row.apartmentId + row.id}>
                <div>
                  <h3>
                    {label(row.apartmentId, row.apartmentName)} · {row.roomNo} ·{' '}
                    {row.tenantName}
                  </h3>
                  <p>
                    {row.ref} · 应收日 {row.dueDate.slice(0, 10)}
                  </p>
                  <p>
                    应收 {money(row.totalAmount)} · 已收 {money(row.paidAmount)}
                  </p>
                </div>
                <div className="line">
                  <strong>
                    {row.refundAmount > 0
                      ? '待退 ' + money(row.refundAmount)
                      : '待收 ' + money(row.collectibleAmount)}
                  </strong>
                  {row.collectibleAmount > 0 &&
                    can(row.apartmentId, 'payment:collect') && (
                      <button
                        disabled={blocked.has(row.apartmentId)}
                        onClick={() => setSelected(row)}
                      >
                        登记收款
                      </button>
                    )}
                </div>
              </article>
            ))}
          </div>
          {query.hasNextPage && (
            <button
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              加载更多
            </button>
          )}
        </>
      )}
      {selected && (
        <Drawer title="登记收款" onClose={refresh}>
          <Collection row={selected} />
        </Drawer>
      )}
      {flows && (
        <Drawer title="收款流水" onClose={() => setFlows(false)}>
          <Receipts initialId={filter?.apartmentId} />
        </Drawer>
      )}
    </div>
  );
}

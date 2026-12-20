import { FormChoice } from '../../components/ui/FormPanels';
import { LoadingState, Toolbar, CardGrid } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Controls';
import { useState } from 'react';
import { BillCard } from '../../components/business/Cards';
import ChargeFlow, { canCharge } from './ChargeFlow';
import { Statement } from './Details';
import { WorkspaceStatementsQueryDtoView } from '@rental-hub/api-client';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  billsControllerStatements,
  pendingCash,
  type StatementRowDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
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
  const [params, setParams] = useSearchParams();
  const view =
    Object.values(WorkspaceStatementsQueryDtoView).find(
      (k) => k === params.get('view'),
    ) ?? 'COLLECTIBLE';
  const month = params.get('month') ?? '';
  function change(key: string, value: string) {
    if (value) params.set(key, value);
    else params.delete(key);
    setParams(params, { replace: true, state: filter });
  }
  const [detail, show] = useState<StatementRowDto>();
  const [selected, setSelected] = useState<StatementRowDto>();
  const [charge, openCharge] = useState(false);
  const [flows, setFlows] = useState(false);
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'statements', view, month, filter],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) => {
      if (!filter)
        return (
          await scope.workspace.statements(
            {
              view,
              billingMonth: month || undefined,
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
          view: view === 'ALL' ? undefined : view,
          billingMonth: month || undefined,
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
      <Toolbar>
        <div className="controlField">
          账单状态
          <FormChoice
            fieldTitle="账单状态"
            value={view}
            onChange={(e) => change('view', e.target.value)}
          >
            {Object.entries({
              COLLECTIBLE: '只看未收',
              ALL: '全部账单',
              UNPAID: '未收款',
              PARTIAL: '部分收款',
              PAID: '已收',
              REFUND: '待退',
              PENDING: '待确认',
              WRITTEN_OFF: '已核销',
              VOID: '作废',
            }).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </FormChoice>
        </div>
        <label>
          交租月份
          <input
            type="month"
            value={month}
            onChange={(e) => change('month', e.target.value)}
          />
        </label>
        <Button variant="link" onClick={() => setFlows(true)}>
          收款流水
        </Button>
        {scope.apartments.some((a) => canCharge(can, a.apartmentId)) && (
          <Button variant="link" onClick={() => openCharge(true)}>
            临时收费
          </Button>
        )}
      </Toolbar>
      {charge && <ChargeFlow onClose={() => openCharge(false)} />}
      {scope.apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {filter && (
        <Button
          variant="link"
          onClick={() => void navigate('/bills', { replace: true })}
        >
          {filter.roomNo} · {filter.tenantName} × 取消租约筛选
        </Button>
      )}
      {query.error ? (
        <Notice error={query.error} retry={refresh} />
      ) : query.isPending ? (
        <LoadingState>正在加载账单…</LoadingState>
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
                  : view !== 'COLLECTIBLE'
                    ? '暂无账单'
                    : '暂无待收账单'
              }
            />
          )}
          <CardGrid>
            {rows.map((row) => (
              <BillCard
                key={row.apartmentId + row.id}
                title={
                  label(row.apartmentId, row.apartmentName) +
                  ' · ' +
                  (row.roomNo ?? '—')
                }
                detail={[
                  row.tenantName,
                  row.ref,
                  '应收日 ' + row.dueDate.slice(0, 10),
                  '应收 ' + money(row.totalAmount),
                  '已收 ' + money(row.paidAmount),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                amount={
                  row.refundAmount > 0
                    ? '待退 ' + money(row.refundAmount)
                    : row.collectibleAmount > 0
                      ? '待收 ' + money(row.collectibleAmount)
                      : '已收 ' + money(row.paidAmount)
                }
                paid={view === 'PAID'}
                onDetail={() => show(row)}
                blocked={blocked.has(row.apartmentId)}
                onCollect={
                  row.collectibleAmount > 0 &&
                  can(row.apartmentId, 'payment:collect')
                    ? () => setSelected(row)
                    : undefined
                }
              />
            ))}
          </CardGrid>
          {query.hasNextPage && (
            <Button
              variant="link"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              加载更多
            </Button>
          )}
        </>
      )}
      {detail && (
        <Drawer title="账单明细" onClose={() => show(undefined)}>
          <Statement id={detail.apartmentId} item={detail.id} />
        </Drawer>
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

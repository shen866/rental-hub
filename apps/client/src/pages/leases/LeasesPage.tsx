import LeaseDetails from './LeaseDetails';
import type { WorkspaceLeasesQueryDtoView } from '@rental-hub/api-client';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { LeaseRowDto } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/Drawer';
import Notice from '../../components/Notice';
import CashRecovery from '../bills/CashRecovery';
import Checkout from '../checkouts/Checkout';

/** 按仍占房的租约办理退房，预约本身不释放房间。 */
export default function LeasesPage() {
  const { scope, refresh, can, label } = useScope();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view: WorkspaceLeasesQueryDtoView =
    (['EXPIRING', 'CHECKOUT', 'ALL'] as const).find(
      (key) => params.get('view') === key,
    ) ?? 'OCCUPIED';
  const [detail, setDetail] = useState<LeaseRowDto>();
  const [keyword, search] = useState('');
  const [lease, setLease] = useState<LeaseRowDto>();
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'leases', view, keyword],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      (
        await scope.workspace.leases(
          {
            view,
            keyword: keyword || undefined,
            cursor: pageParam || undefined,
          },
          signal,
        )
      ).data,
    getNextPageParam: (p) => p.nextCursor,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const page = query.data?.pages[0];
  return (
    <div className="stack">
      <div className="line toolbar">
        <strong>租约 · {page?.total ?? '—'}</strong>
        {(
          [
            ['OCCUPIED', '在履'],
            ['CHECKOUT', '只看预约退房'],
            ['EXPIRING', '即将到期'],
            ['ALL', '全部租约'],
          ] as const
        ).map(([key, title]) => (
          <button
            key={key}
            aria-pressed={view === key}
            onClick={() =>
              setParams(
                { ...Object.fromEntries(params), view: key },
                { replace: true },
              )
            }
          >
            {title}
          </button>
        ))}
      </div>
      <input
        aria-label="搜索租约"
        placeholder="搜索房号、租客或合同号"
        value={keyword}
        onChange={(e) => search(e.target.value)}
      />
      {detail && (
        <Drawer
          title="租约详情"
          onClose={() => {
            setDetail(undefined);
            void query.refetch();
          }}
        >
          <LeaseDetails row={detail} today={page.businessDay} />
        </Drawer>
      )}
      {scope.apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {query.error ? (
        <Notice error={query.error} retry={refresh} />
      ) : !page ? (
        <Notice message="正在加载租约…" />
      ) : (
        <>
          {page.partial && <Notice message="租约加载不完整" retry={refresh} />}
          {!rows.length && (
            <Notice
              message={
                scope.apartments.length
                  ? '暂无符合条件的租约'
                  : '暂无租约查看权限'
              }
            />
          )}
          <div className="cards">
            {rows.map((row) => (
              <article className="card" key={row.apartmentId + row.id}>
                <h3>
                  {label(row.apartmentId, row.apartmentName)} · {row.roomNo} ·{' '}
                  {row.tenantName}
                </h3>
                <p>
                  {row.startDate} 至 {row.endDate ?? '无固定期限'}
                </p>
                {row.expiring && <strong>即将到期</strong>}
                {!row.occupiesRoom && <small>已结束</small>}
                {row.checkoutDate && <p>预约退房 · {row.checkoutDate}</p>}
                <div className="line">
                  <button onClick={() => setDetail(row)}>租约详情</button>
                  {can(row.apartmentId, 'bill:view') && (
                    <button
                      onClick={() =>
                        void navigate('/bills', {
                          state: {
                            leaseId: row.id,
                            apartmentId: row.apartmentId,
                            roomNo: row.roomNo,
                            tenantName: row.tenantName,
                          },
                        })
                      }
                    >
                      查看账单
                    </button>
                  )}
                  {row.occupiesRoom && can(row.apartmentId, 'lease:manage') && (
                    <button onClick={() => setLease(row)}>
                      {row.checkoutDate ? '办理退房' : '预约退房'}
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
          {lease && (
            <Drawer
              title={lease.checkoutDate ? '办理退房' : '预约退房'}
              onClose={refresh}
            >
              <Checkout lease={lease} today={page.businessDay} />
            </Drawer>
          )}
        </>
      )}
    </div>
  );
}

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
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
  const [plans, setPlans] = useState(false);
  const [lease, setLease] = useState<LeaseRowDto>();
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'leases', plans],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      (
        await scope.workspace.leases(
          {
            view: plans ? 'CHECKOUT' : 'OCCUPIED',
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
        <strong>
          {plans ? '预约退房' : '在履租约'} · {page?.total ?? '—'}
        </strong>
        <button aria-pressed={plans} onClick={() => setPlans(!plans)}>
          {plans ? '全部在履' : '只看预约退房'}
        </button>
      </div>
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
                {row.checkoutDate && <p>预约退房 · {row.checkoutDate}</p>}
                <div className="line">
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
                  {can(row.apartmentId, 'lease:manage') && (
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

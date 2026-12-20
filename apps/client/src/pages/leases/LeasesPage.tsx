import {
  LoadingState,
  Toolbar,
  CardGrid,
  Card,
} from '../../components/ui/Layout';
import { Tag, Button } from '../../components/ui/Controls';
import { SearchBar } from '../../components/ui/Inputs';
import { useState } from 'react';
import { LeaseCard } from '../../components/business/Cards';
import LeaseDetails from './LeaseDetails';
import type { WorkspaceLeasesQueryDtoView } from '@rental-hub/api-client';
import { useLeaseRows } from './useLeaseRows';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { LeaseRowDto } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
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
  const query = useLeaseRows(view, keyword);
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const page = query.data?.pages[0];
  return (
    <div className="stack">
      <Toolbar>
        <strong>租约 · {page?.total ?? '—'}</strong>
        {(
          [
            ['OCCUPIED', '在履'],
            ['CHECKOUT', '只看预约退房'],
            ['EXPIRING', '即将到期'],
            ['ALL', '全部租约'],
          ] as const
        ).map(([key, title]) => (
          <Button
            variant="link"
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
          </Button>
        ))}
      </Toolbar>
      <SearchBar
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
        <LoadingState>正在加载租约…</LoadingState>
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
          <CardGrid>
            {rows.map((row) => (
              <Card key={row.apartmentId + row.id}>
                <LeaseCard
                  title={
                    label(row.apartmentId, row.apartmentName) +
                    ' · ' +
                    (row.roomNo ?? '—')
                  }
                  person={row.tenantName ?? '—'}
                  term={row.startDate + ' 至 ' + (row.endDate ?? '无固定期限')}
                  tag={
                    <Tag
                      tone={
                        !row.occupiesRoom
                          ? 'neutral'
                          : row.checkoutDate || row.expiring
                            ? 'warning'
                            : 'occupied'
                      }
                    >
                      {!row.occupiesRoom
                        ? '已结束'
                        : row.checkoutDate
                          ? '预约退房 · ' + row.checkoutDate
                          : row.expiring
                            ? '即将到期'
                            : '在租'}
                    </Tag>
                  }
                  onClick={() => setDetail(row)}
                  accessibleName="租约详情"
                />
                <div className="line">
                  {can(row.apartmentId, 'bill:view') && (
                    <Button
                      variant="link"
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
                    </Button>
                  )}
                  {row.occupiesRoom && can(row.apartmentId, 'lease:manage') && (
                    <Button variant="link" onClick={() => setLease(row)}>
                      {row.checkoutDate ? '办理退房' : '预约退房'}
                    </Button>
                  )}
                </div>
              </Card>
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

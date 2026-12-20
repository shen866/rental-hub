import { useState } from 'react';
import { Steps, Button } from '../../components/ui/Controls';
import { LoadingState } from '../../components/ui/Layout';
import {
  leasesControllerGetById,
  type LeaseRowDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
import { Picker } from '../../components/business/Picker';
import { useLeaseRows } from '../leases/useLeaseRows';
import { useRead } from '../operations/forms';
import { Incidental } from './Details';

export function canCharge(can: ReturnType<typeof useScope>['can'], id: string) {
  return (
    can(id, 'lease:view') &&
    can(id, 'payment:collect') &&
    can(id, 'bill:manage')
  );
}
/** 进入收款前按租约详情重新核对可办理状态。 */
function ChargeDetails({ row }: { row: LeaseRowDto }) {
  const { label } = useScope();
  const lease = useRead(row.apartmentId, ['chargeLease', row.id], (request) =>
    leasesControllerGetById(row.id, request),
  );
  if (lease.error)
    return <Notice error={lease.error} retry={() => void lease.refetch()} />;
  if (!lease.data) return <LoadingState>正在核对租约…</LoadingState>;
  if (!lease.data.canSettle)
    return <Notice message="此租约已不可办理，请返回重选" />;
  return (
    <>
      <strong>
        {label(row.apartmentId, row.apartmentName)} · {row.roomNo} ·{' '}
        {row.tenantName}
      </strong>
      <small>{row.ref}</small>
      <Incidental id={row.apartmentId} item={row.id} />
    </>
  );
}
/** 列表仅提供在履候选，公寓和租约共同标识办理对象。 */
export default function ChargeFlow({ onClose }: { onClose: () => void }) {
  const { can, label } = useScope();
  const [key, select] = useState('');
  const query = useLeaseRows('OCCUPIED', '');
  const pages = query.data?.pages;
  const rows =
    pages
      ?.flatMap((p) => p.items)
      .filter((r) => r.occupiesRoom && canCharge(can, r.apartmentId)) ?? [];
  const identifier = (r: LeaseRowDto) => r.apartmentId + ':' + r.id;
  const chosen = rows.find((r) => identifier(r) === key);
  return (
    <Drawer
      title="临时收费"
      onClose={onClose}
      onBack={key ? () => select('') : undefined}
    >
      <Steps labels={['选择租约', '填写费用']} current={key ? 1 : 0} />
      {query.error ? (
        <Notice error={query.error} retry={() => void query.refetch()} />
      ) : !pages ? (
        <LoadingState>正在加载租约…</LoadingState>
      ) : key ? (
        chosen ? (
          <ChargeDetails row={chosen} />
        ) : (
          <Notice message="租约状态已变化，请返回重选" />
        )
      ) : (
        <>
          {pages.some((p) => p.partial) && (
            <Notice
              message="部分公寓未加载"
              retry={() => void query.refetch()}
            />
          )}
          <Picker
            mode="临时收费"
            items={rows.map((r) => ({
              id: identifier(r),
              no: r.roomNo ?? r.ref,
              person: r.tenantName ?? '未登记',
              apartmentId: r.apartmentId,
              apartment: label(r.apartmentId, r.apartmentName),
              floor: '',
            }))}
            today={pages[0].businessDay}
            selected={[]}
            onSelect={([id]) => select(id)}
          />
          {query.hasNextPage && (
            <Button
              variant="link"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              仅搜索已加载的 {rows.length} 份 · 加载更多
            </Button>
          )}
        </>
      )}
    </Drawer>
  );
}

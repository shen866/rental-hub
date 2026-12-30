import { leasesControllerList } from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, Picker, TaskDrawer } from '../../components/business';
import { LoadingState } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { today } from '../../lib/today';
import { ChargeDetails } from './ChargeDetails';

export function canCharge(can: ReturnType<typeof useScope>['can'], id: string) {
  return can(id, 'lease:view') && can(id, 'bill:manage');
}

/** 列表仅提供在履候选，公寓和租约共同标识办理对象。 */
export default function ChargeFlow({ onClose }: { onClose: () => void }) {
  const { scope, can, label } = useScope();
  const [selected, select] = useState('');
  const [editing, edit] = useState(false);
  const key = editing ? selected : '';
  const queries = useQueries({
    queries: scope.apartments
      .filter((a) => canCharge(can, a.apartmentId))
      .map(({ apartmentId, name }) => ({
        queryKey: [...scope.queryKey, apartmentId, 'chargeCandidates'],
        queryFn: async () => {
          const { request } = await scope.enter(apartmentId);
          const leases = await allPages((page, pageSize) =>
            leasesControllerList(
              { page, pageSize, activity: 'OCCUPIED' },
              request,
            ),
          );
          return leases
            .filter((l) => l.canSettle)
            .map((l) => ({ ...l, apartmentId, apartmentName: name }));
        },
      })),
  });
  const rows = queries.flatMap((q) => q.data ?? []);
  const identifier = (r: (typeof rows)[number]) => r.apartmentId + ':' + r.id;
  const day = today();
  const chosen = rows.find((r) => identifier(r) === key);
  return (
    <TaskDrawer
      title="临时收费"
      progress={{
        steps: [
          { id: 'lease', label: '选择租约' },
          { id: 'charge', label: '填写费用' },
        ],
        current: key ? 1 : 0,
      }}
      onClose={onClose}
      onBack={key ? () => edit(false) : undefined}
    >
      {queries.some((q) => q.isPending) ? (
        <LoadingState>正在加载租约…</LoadingState>
      ) : (
        <>
          {' '}
          {key &&
            (chosen ? (
              <ChargeDetails
                row={chosen}
                change={() => edit(false)}
                day={day}
                done={onClose}
              />
            ) : (
              <Notice message="租约状态已变化，请返回重选" />
            ))}
          {!key && queries.some((q) => q.error) && (
            <Notice
              message="部分公寓未加载"
              retry={() => queries.forEach((q) => void q.refetch())}
            />
          )}
          <Picker
            filterFloors
            hidden={!!key}
            placeholder="租客、公寓或房号"
            unit="份"
            empty="没有符合条件的租约"
            searchText={(r) => r.person ?? ''}
            detail={(r) => <small className="tw:text-micro">{r.person}</small>}
            summary={(n) => (
              <small className="tw:block tw:mt-sm">可选租约 · {n} 份</small>
            )}
            items={rows.map((r) => ({
              id: identifier(r),
              no: r.room?.roomNo ?? r.ref,
              person: r.tenant?.name ?? '未登记',
              apartmentId: r.apartmentId,
              apartment: label(r.apartmentId, r.apartmentName),
              floor: String(r.room?.floor ?? '未分层'),
            }))}
            selected={selected ? [selected] : []}
            onSelect={(id) => {
              select(id);
              edit(true);
            }}
          />
        </>
      )}
    </TaskDrawer>
  );
}

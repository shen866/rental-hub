import { leasesControllerList } from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice } from '../../components/business';
import { ListRow, Pager, Empty, LoadingState } from '../../components/ui';
import { useRead } from '../../auth/useRead';
import type { WorkspaceRoomDto } from '@rental-hub/api-client';

/** 分页查看房间租住记录，点击历史合同打开对应租约。 */
export default function RoomRecords({
  room,
  openLease,
}: {
  room: Pick<WorkspaceRoomDto, 'roomId' | 'apartmentId'>;
  openLease: (leaseId: string) => void;
}) {
  const { roomId, apartmentId: id } = room;
  const [page, set] = useState(1);
  const leases = useRead(id, ['room-history', roomId, page], (r) =>
    leasesControllerList({ roomId, page, pageSize: 20 }, r),
  );
  if (leases.error)
    return (
      <Notice
        error={leases.error}
        busy={leases.isFetching}
        retry={() => void leases.refetch()}
      />
    );
  if (!leases.data) return <LoadingState>正在读取租住记录…</LoadingState>;
  if (!leases.data.total) return <Empty>暂无租住记录</Empty>;
  return (
    <div>
      {leases.data.items.map((l) => (
        <ListRow
          key={l.id}
          title={l.tenant.name ?? '未登记姓名'}
          description={
            l.startDate.slice(0, 10) +
            ' 至 ' +
            (l.endDate?.slice(0, 10) ?? '不定期')
          }
          tail={l.occupiesRoom ? '在租' : '已结束'}
          onClick={() => openLease(l.id)}
        />
      ))}
      <Pager page={page} total={leases.data.total} onPageChange={set} />
    </div>
  );
}

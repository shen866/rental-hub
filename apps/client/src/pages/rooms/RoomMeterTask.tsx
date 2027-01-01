import {
  meterReadingsControllerListTasks,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice } from '../../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  Empty,
  ListRow,
  LoadingState,
} from '@rental-hub/ui';
import { useRead } from '../../auth/useRead';
import { Batch } from '../meter-readings/Batch';

/** 房间已选定，只办理当前租约的待抄月份。没有任务时可直接查历史。 */
export function RoomMeterTask({
  room,
  complete,
  records,
}: {
  room: WorkspaceRoomDto;
  complete: () => void;
  records: (month?: string) => void;
}) {
  const { apartmentId, roomId, roomNo, apartmentName } = room;
  const day = room.days[0];
  const occupied = day.occupancy === 'OCCUPIED';
  const leaseId = occupied ? day.leaseId : undefined;
  return (
    <MeterMonths
      {...{
        apartmentId,
        roomId,
        roomNo,
        apartmentName,
        occupied,
        leaseId,
        complete,
        records,
      }}
    />
  );
}

/** 从历史租约进入时只取指定合同，不回退到当前入住人。 */
export function MeterMonths({
  apartmentId,
  roomId,
  roomNo,
  apartmentName,
  occupied,
  leaseId,
  complete,
  records,
}: Pick<
  WorkspaceRoomDto,
  'apartmentId' | 'roomId' | 'roomNo' | 'apartmentName'
> & {
  occupied: boolean;
  leaseId?: string;
  complete: () => void;
  records?: (month?: string) => void;
}) {
  const [selected, select] = useState('');
  const tasks = useRead(
    apartmentId,
    ['room-tasks', roomId, roomNo, leaseId],
    (r) =>
      meterReadingsControllerListTasks(
        // 无租约查看权限时房态不返回租约编号，房号模糊匹配后仍须核对房间主键。
        {
          leaseId,
          keyword: leaseId ? undefined : roomNo,
          upcomingDays: 30,
          pageSize: 1000,
        },
        r,
      ),
    occupied,
  );
  const pending =
    tasks.data?.items.filter(
      (t) =>
        t.apartmentId === apartmentId &&
        t.roomId === roomId &&
        (!leaseId || t.leaseId === leaseId) &&
        t.readingStatus !== 'READ',
    ) ?? [];
  const task =
    pending.length === 1
      ? pending[0]
      : pending.find((t) => t.taskId === selected);
  if (tasks.error)
    return (
      <Notice
        error={tasks.error}
        busy={tasks.isFetching}
        retry={() => void tasks.refetch()}
      />
    );
  if (occupied && tasks.isPending)
    return <LoadingState>正在读取待抄月份…</LoadingState>;
  if (task?.readingStatus === 'INVALID') {
    return (
      <Card stack>
        <strong>
          {apartmentName} · {roomNo}
        </strong>
        <p>{task.month} 已有读数，存在倒退，请核对抄表记录。</p>
        <DrawerFooter>
          {records && (
            <Button appearance="link" onClick={() => records(task.month)}>
              查看该月抄表记录
            </Button>
          )}
          {pending.length > 1 && (
            <Button appearance="soft" onClick={() => select('')}>
              上一步
            </Button>
          )}
        </DrawerFooter>
      </Card>
    );
  }
  if (task)
    return (
      <Batch
        key={task.taskId}
        rows={[task]}
        complete={complete}
        back={pending.length > 1 ? () => select('') : undefined}
      />
    );
  return (
    <Card stack>
      <strong className="tw:text-subtitle">
        {apartmentName} · {roomNo}
      </strong>
      {pending.length ? (
        <>
          <span className="tw:text-caption tw:text-secondary">
            选择应抄月份
          </span>
          {pending.map((t) => (
            <ListRow
              key={t.taskId}
              title={t.month}
              description={
                t.readingStatus === 'INVALID'
                  ? '读数异常，需核对'
                  : '出账日 ' + t.billingDate
              }
              onClick={() => select(t.taskId)}
            />
          ))}
        </>
      ) : (
        <>
          <Empty icon="Meter">
            <p>{occupied ? '该租约暂无待抄月份' : '当前房间暂无在租租约'}</p>
          </Empty>
          {records && (
            <DrawerFooter>
              <Button appearance="link" onClick={() => records()}>
                查看抄表记录
              </Button>
            </DrawerFooter>
          )}
        </>
      )}
    </Card>
  );
}

import type { VisitDto, WorkspaceRoomDto } from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { useSuccess } from '../../components/ui';
import { RoomLease } from './detail/RoomLease';
import { RoomMeterHistory } from './detail/RoomMeterHistory';
import { roomTask, type RoomTask, type RoomView } from './detail/roomViews';
import { useRoomDetails } from './useRoomDetails';

/** 房间入口只维护当前任务、选中带看和提交后的刷新。 */
export default function RoomDetails({
  room,
  today,
  close,
  calendar,
  initialEdit = false,
}: {
  room: WorkspaceRoomDto;
  today: string;
  close: () => void;
  calendar: () => void;
  initialEdit?: boolean;
}) {
  const { scope, can } = useScope();
  const success = useSuccess();
  const client = useQueryClient();
  const [visitId, selectVisit] = useState('');
  const [task, setTask] = useState<RoomTask>(() =>
    roomTask(
      initialEdit && can(room.apartmentId, 'room:manage')
        ? 'editRoom'
        : 'roomDetails',
    ),
  );
  const data = useRoomDetails(room, visitId);
  const { Screen } = task;
  const back = task.onBack ?? (initialEdit ? close : () => go('roomDetails'));
  function go(name: RoomView, visit?: VisitDto) {
    if (visit) selectVisit(visit.id);
    setTask(roomTask(name, visit));
  }
  function openLease(leaseId: string, panel?: string) {
    setTask({ Screen: RoomLease, leaseId, panel, onBack: () => setTask(task) });
  }
  function openRecords(month = '') {
    setTask({ Screen: RoomMeterHistory, month });
  }
  async function finish(message: string) {
    success(message);
    close();
    await client.invalidateQueries({ queryKey: scope.queryKey });
  }
  return (
    <Screen
      task={task}
      room={room}
      today={today}
      data={data}
      profile={data.profile.data}
      booking={data.booking}
      visits={data.activeVisits}
      visit={data.activeVisits.find((v) => v.id === task.visitId)}
      go={go}
      openLease={openLease}
      openRecords={openRecords}
      calendar={calendar}
      finish={finish}
      back={back}
      close={close}
    />
  );
}

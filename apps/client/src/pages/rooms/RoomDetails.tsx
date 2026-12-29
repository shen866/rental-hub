import { useTaskDraft } from '../../components/business/useTaskDraft';
import { type LeasePanel } from '../leases/leasePanels';
import type { VisitDto, WorkspaceRoomDto } from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { useSuccess } from '../../components/ui';
import { RoomLease } from './detail/RoomLease';
import { TaskDrawer, Notice } from '../../components/business';
import { RoomMeterRecordsDrawer } from './RoomMeterRecordsDrawer';
import { RoomOverview } from './RoomOverview';
import { RoomEdit } from './detail/RoomEdit';
import { RoomAnalysis } from './detail/RoomAnalysis';
import RoomRecords from './RoomRecords';
import { RoomMeterTask } from './RoomMeterTask';
import { NewOrder } from '../work-orders/NewOrder';
import WorkOrders from '../work-orders/WorkOrders';
import SignLease from '../leases/SignLease';
import { ProspectTask } from '../leases/prospect/ProspectTask';
import {
  roomTitles,
  bookingProgress,
  type RoomTask,
  type RoomView,
} from './detail/roomViews';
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
  const [task, setTask] = useState<RoomTask>(() => ({
    kind: 'view',
    view:
      initialEdit && can(room.apartmentId, 'room:manage')
        ? 'editRoom'
        : 'roomDetails',
  }));
  const draft = useTaskDraft(task.kind === 'view' ? task.view : task.kind);
  const exit = () => draft.leave(close);
  function previous() {
    if (draft.previous.current) return draft.previous.current();
    draft.leave(back);
  }
  const data = useRoomDetails(room, visitId);
  const back = initialEdit ? close : () => go('roomDetails');
  function go(name: RoomView, visit?: VisitDto) {
    if (visit) selectVisit(visit.id);
    setTask({ kind: 'view', view: name, visitId: visit?.id });
  }
  function openLease(leaseId: string, panel?: LeasePanel) {
    setTask({ kind: 'lease', leaseId, panel, previous: task });
  }
  function openRecords(month = '') {
    setTask({ kind: 'meterHistory', month });
  }
  async function finish(message: string) {
    success(message);
    close();
    await client.invalidateQueries({ queryKey: scope.queryKey });
  }
  if (task.kind === 'lease')
    return (
      <RoomLease
        apartmentId={room.apartmentId}
        leaseId={task.leaseId}
        initialPanel={task.panel}
        today={today}
        close={close}
        back={() => {
          setTask(task.previous);
          if (data.lease.isEnabled) void data.lease.refetch();
        }}
      />
    );
  if (task.kind === 'meterHistory')
    return (
      <RoomMeterRecordsDrawer
        room={room}
        initialMonth={task.month}
        onClose={close}
        onBack={back}
      />
    );
  const { view } = task;
  const visit = data.activeVisits.find((v) => v.id === task.visitId);
  const { booking, failed } = data;
  if (view === 'directSign' || view === 'bookingSign')
    return (
      <SignLease
        room={room}
        today={today}
        contact={booking ?? visit}
        booking={booking}
        visitId={visit?.id}
        onEdit={draft.edit}
        onClose={exit}
        onBack={previous}
        onSigned={() => void finish('签约成功')}
      />
    );
  function content(name: Exclude<RoomView, 'directSign' | 'bookingSign'>) {
    switch (name) {
      case 'roomDetails':
        return (
          <RoomOverview
            room={room}
            data={data}
            go={go}
            openLease={openLease}
            calendar={calendar}
            close={close}
            openRecords={openRecords}
          />
        );
      case 'editRoom':
        return <RoomEdit room={room} profile={data.profile} finish={finish} />;
      case 'repair':
        return (
          <NewOrder
            onEdit={draft.edit}
            id={room.apartmentId}
            rooms={[room]}
            done={() => void finish('已创建工单')}
          />
        );
      case 'orders':
        return <WorkOrders id={room.apartmentId} roomId={room.roomId} />;
      case 'meterReading':
        return data.canRecord ? (
          <RoomMeterTask room={room} complete={back} records={openRecords} />
        ) : null;
      case 'records':
        return <RoomRecords room={room} openLease={openLease} />;
      case 'analysis':
        return (
          <RoomAnalysis
            room={room}
            today={today}
            openRecords={() => go('records')}
          />
        );
      default:
        return (
          <ProspectTask
            draft={draft}
            key={name}
            view={name}
            room={room}
            profile={data.profile.data}
            visit={visit}
            visits={data.activeVisits}
            booking={booking}
            today={today}
            go={go}
            close={close}
            finish={(message) => void finish(message)}
          />
        );
    }
  }
  return (
    <TaskDrawer
      title={roomTitles[view]}
      grouped={view === 'roomDetails' || view === 'meterReading'}
      progress={view === 'newBooking' ? bookingProgress : undefined}
      onClose={exit}
      onBack={view === 'roomDetails' ? undefined : previous}
    >
      {failed && (
        <Notice
          error={failed.error}
          busy={failed.isFetching}
          retry={() => void failed.refetch()}
        />
      )}
      {content(view)}
    </TaskDrawer>
  );
}

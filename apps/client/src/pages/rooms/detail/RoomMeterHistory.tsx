import { RoomMeterRecordsDrawer } from '../RoomMeterRecordsDrawer';
import type { RoomPageProps, RoomTask } from './roomViews';

export function RoomMeterHistory({
  room,
  task,
  close,
  back,
}: RoomPageProps & { task: RoomTask }) {
  return (
    <RoomMeterRecordsDrawer
      room={room}
      initialMonth={task.month}
      onClose={close}
      onBack={back}
    />
  );
}

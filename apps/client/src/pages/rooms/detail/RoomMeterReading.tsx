import { RoomMeterTask } from '../RoomMeterTask';
import type { RoomPageProps } from './roomViews';

export function RoomMeterReading({
  room,
  data,
  back,
  openRecords,
}: RoomPageProps) {
  if (!data.canRecord) return null;
  return <RoomMeterTask room={room} complete={back} records={openRecords} />;
}

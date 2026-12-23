import { NewOrder } from '../../work-orders/NewOrder';
import type { RoomPageProps } from './roomViews';

export function RoomRepair({ room, finish }: RoomPageProps) {
  return (
    <NewOrder
      id={room.apartmentId}
      rooms={[room]}
      done={() => void finish('已创建工单')}
    />
  );
}

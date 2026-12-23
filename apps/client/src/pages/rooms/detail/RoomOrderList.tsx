import WorkOrders from '../../work-orders/WorkOrders';
import type { RoomPageProps } from './roomViews';

export function RoomOrderList({ room }: RoomPageProps) {
  return <WorkOrders id={room.apartmentId} roomId={room.roomId} />;
}

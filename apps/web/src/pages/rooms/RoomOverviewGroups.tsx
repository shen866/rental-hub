import type { MatrixRoom } from './RoomMatrix';
import RoomMatrixFloors from './RoomMatrixFloors';

type OverviewRoom = MatrixRoom & {
  apartmentId: string;
  apartment: { name: string; address?: string | null };
};

/** 按楼层展示本公寓房间。 */
export default function RoomOverviewGroups({
  rooms,
  onOpen,
  selectedIds,
  showListingInfo = false,
}: {
  rooms: OverviewRoom[];
  selectedIds?: string[];
  showListingInfo?: boolean;
  onOpen: (room: OverviewRoom) => void;
}) {
  return (
    <RoomMatrixFloors
      className="card-grid"
      rooms={rooms}
      selectedIds={selectedIds}
      showListingInfo={showListingInfo}
      onOpen={onOpen}
    />
  );
}

import {
  roomsControllerUpdate,
  type Room,
  type UpdateRoomDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import { useDrawerBusy } from '../../components/ui';
import { ListingEditor } from './ListingEditor';
import { listing } from './listing';

/** 单间与批量共享四项挂牌资料表单。 */
export function RoomProfile({
  room,
  profile,
  saved,
}: {
  room: WorkspaceRoomDto;
  profile: Room;
  saved: () => Promise<void>;
}) {
  const { scope } = useScope();
  const change = useMutation({
    mutationFn: async (input: UpdateRoomDto) =>
      roomsControllerUpdate(
        room.roomId,
        input,
        (await scope.enter(room.apartmentId)).request,
      ),
    onSuccess: saved,
  });
  useDrawerBusy(change.isPending);
  return (
    <>
      <OperationError error={change.error} />
      <ListingEditor
        individual
        rows={[listing(room, profile)]}
        name={room.apartmentName}
        busy={change.isPending}
        submit={(v) =>
          change.mutate({
            targetRent: v.rent ? +v.rent : null,
            area: v.area ? +v.area : null,
            layout: v.layout.trim() || null,
            direction: v.direction || null,
          })
        }
      />
    </>
  );
}

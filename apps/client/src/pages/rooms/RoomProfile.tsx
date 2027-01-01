import {
  roomsControllerUpdate,
  type Room,
  type UpdateRoomDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import { useState } from 'react';
import { parseFurnishings } from './roomData';
import { useDrawerBusy, TextInput } from '@rental-hub/ui';
import { ListingEditor } from './ListingEditor';
import { listing } from './listing';

/** 单间可额外修改房号、楼层和家具家电，未编辑的字段不覆盖原值。 */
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
  const [number, setNumber] = useState(profile.roomNo);
  const [floor, setFloor] = useState(String(profile.floor ?? ''));
  const [furnishings, setFurnishings] = useState(
    profile.furnishings.join('、'),
  );
  const original = listing(room, profile);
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
        rows={[original]}
        name={room.apartmentName}
        busy={change.isPending}
        submit={(v) =>
          change.mutate({
            targetRent: v.rent ? +v.rent : null,
            area: v.area ? +v.area : null,
            layout:
              v.layout === original.layout
                ? undefined
                : v.layout.trim() || null,
            roomNo:
              number.trim() === profile.roomNo ? undefined : number.trim(),
            floor:
              floor === String(profile.floor ?? '')
                ? undefined
                : floor === ''
                  ? null
                  : Number(floor),
            furnishings:
              furnishings === profile.furnishings.join('、')
                ? undefined
                : parseFurnishings(furnishings),
            direction: v.direction || null,
          })
        }
      >
        <TextInput
          label="房号"
          required
          pattern=".*\S.*"
          value={number}
          disabled={change.isPending}
          onChange={(e) => setNumber(e.target.value)}
        />
        <TextInput
          label="楼层"
          type="number"
          step="1"
          min="-2147483648"
          max="2147483647"
          placeholder="留空表示未设置"
          value={floor}
          disabled={change.isPending}
          onChange={(e) => setFloor(e.target.value)}
        />
        <TextInput
          label="家具家电"
          placeholder="空调、冰箱、洗衣机"
          value={furnishings}
          disabled={change.isPending}
          onChange={(e) => setFurnishings(e.target.value)}
        />
      </ListingEditor>
    </>
  );
}

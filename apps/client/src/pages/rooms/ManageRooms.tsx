import { compareRooms } from '../../components/business/Matrix/placement';
import {
  apartmentsControllerUpdateRoomRents,
  roomsControllerList,
  type RoomRentDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import { useDrawerBusy, LoadingState, Note } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { useRead } from '../../auth/useRead';
import { listing } from './listing';
import { ListingEditor } from './ListingEditor';
import { ManageSelection } from './ManageSelection';

/** 批量只发送已勾选的属性，由服务端一次核对全部房间。 */
export default function ManageRooms({
  id,
  rooms,
  name,
  saved,
  add,
  pick,
  ids,
  apply,
}: {
  id: string;
  rooms: WorkspaceRoomDto[];
  name: string;
  saved: () => Promise<void>;
  add: () => void;
  pick: (room: WorkspaceRoomDto) => void;
  ids?: string[];
  apply: (ids: string[]) => void;
}) {
  const { scope } = useScope();
  const query = useRead(id, ['listingProfiles'], async (request) => ({
    data: await allPages((page) =>
      roomsControllerList({ page, pageSize: 100 }, request),
    ),
  }));
  const change = useMutation({
    mutationFn: async (values: Omit<RoomRentDto, 'id'>) =>
      apartmentsControllerUpdateRoomRents(
        id,
        { rooms: ids.map((id) => ({ id, ...values })) },
        (await scope.enter(id)).request,
      ),
    onSuccess: saved,
  });
  useDrawerBusy(change.isPending);
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <LoadingState>正在加载房间…</LoadingState>;
  const byId = new Map(query.data.map((r) => [r.id, r]));
  const selected = new Set(ids);
  if (ids?.length > 1000)
    return <Note>每批最多可设置 1000 间房，请减少所选房间</Note>;
  if (
    rooms.some((r) => !byId.has(r.roomId)) ||
    ids?.some((id) => !rooms.some((r) => r.roomId === id))
  )
    return (
      <Notice
        message="房间资料有变化，请刷新后重新选择"
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  const units = rooms
    .filter((r) => !ids || selected.has(r.roomId))
    .map((r) => listing(r, byId.get(r.roomId)))
    .sort(compareRooms);
  if (!ids)
    return (
      <ManageSelection
        apartmentId={id}
        units={units}
        name={name}
        apply={apply}
        pick={(id) => pick(rooms.find((r) => r.roomId === id))}
        add={add}
      />
    );
  return (
    <>
      <OperationError error={change.error} />
      <ListingEditor
        name={name}
        rows={units}
        busy={change.isPending}
        submit={(v, keys) =>
          change.mutate({
            ...(keys.includes('rent') && { targetRent: +v.rent }),
            ...(keys.includes('area') && { area: +v.area }),
            ...(keys.includes('direction') && { direction: v.direction }),
            ...(keys.includes('layout') && { layout: v.layout.trim() }),
          })
        }
      />
    </>
  );
}

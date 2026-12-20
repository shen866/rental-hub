import { TextInput } from '../../components/ui/Inputs';
import { Button } from '../../components/ui/Controls';
import { Card, FieldPair } from '../../components/ui/Layout';
import { useState, type FormEvent } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  roomsControllerGetById,
  roomsControllerUpdate,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Notice from '../../components/ui/Notice';
import ActionError from '../../components/business/ActionError';
import RoomFields from './RoomFields';
import { roomData } from './roomData';

/** 编辑资料不修改由合同、预订与维修决定的房态。 */
export default function RoomProfile({
  room,
  saved,
  current,
}: {
  room: WorkspaceRoomDto;
  saved: () => Promise<void>;
  current: boolean;
}) {
  const { scope, can, refresh } = useScope();
  const [editing, edit] = useState(false);
  const { roomId, apartmentId } = room;
  const detail = useQuery({
    queryKey: [...scope.queryKey, apartmentId, 'room', roomId],
    queryFn: async ({ signal }) =>
      (
        await roomsControllerGetById(roomId, {
          ...(await scope.enter(apartmentId)).request,
          signal,
        })
      ).data,
  });
  const update = useMutation({
    mutationFn: async (fields: FormData) =>
      roomsControllerUpdate(
        roomId,
        {
          ...roomData(fields),
          roomNo: (fields.get('roomNo') as string).trim(),
          floor: fields.get('floor') ? Number(fields.get('floor')) : null,
        },
        (await scope.enter(apartmentId)).request,
      ),
    onSuccess: saved,
  });
  const r = detail.data;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!update.isPending) update.mutate(new FormData(e.currentTarget));
  }
  if (detail.error) return <Notice error={detail.error} retry={refresh} />;
  if (!r) return <Notice message="正在读取房间资料…" />;
  if (!editing)
    return (
      <Card as="section">
        <h3>当前房间资料</h3>
        <p>
          {r.floor ?? '—'} 层 · {r.area ?? '—'} ㎡ · {r.bedroomCount ?? '—'} 室{' '}
          {r.livingRoomCount ?? '—'} 厅 {r.bathroomCount ?? '—'} 卫
        </p>
        <p>目标月租 {r.targetRent ?? '—'} 元</p>
        <p>{r.furnishings?.join('、')}</p>
        {current && can(apartmentId, 'room:manage') && (
          <Button variant="link" onClick={() => edit(true)}>
            编辑房间
          </Button>
        )}
      </Card>
    );
  return (
    <form onSubmit={submit}>
      <fieldset disabled={update.isPending} className="stack">
        <FieldPair>
          <label>
            楼层
            <TextInput
              type="number"
              name="floor"
              min="-2147483648"
              max="2147483647"
              defaultValue={r.floor ?? ''}
            />
          </label>
          <label>
            房号
            <TextInput
              name="roomNo"
              required
              pattern=".*\S.*"
              maxLength={100}
              defaultValue={r.roomNo}
            />
          </label>
        </FieldPair>
        <RoomFields room={r} />
        <ActionError error={update.error} />
        <Button type="submit">保存房间</Button>
        <Button variant="link" type="button" onClick={() => edit(false)}>
          取消编辑
        </Button>
      </fieldset>
    </form>
  );
}

import { Button, List, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useRoomsControllerRemove, type Room } from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import { errorMessage, statusText } from '../../lib/format';
import RoomEditForm from './RoomEditForm';

/** 提供房间档案维护入口，不改变房间矩阵的租约导航。 */
export default function RoomMaintenance({
  rooms,
  onSaved,
}: {
  rooms: Room[];
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState<Room | null>(null);
  const [deleting, setDeleting] = useState<Room | null>(null);
  const remove = useRoomsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('房间已删除');
        setDeleting(null);
        onSaved();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <Can permission={PERMISSIONS.roomManage}>
      <List>
        {rooms.map((room) => (
          <List.Item
            key={room.id}
            description={`${room.layout}${room.area ? ` · ${room.area}㎡` : ''} · ${statusText(room.status)}${room.furnishings.length ? ` · ${room.furnishings.join('、')}` : ''}`}
            extra={
              <>
                <Button size="mini" onClick={() => setEditing(room)}>
                  编辑
                </Button>
                <Button
                  size="mini"
                  color="danger"
                  fill="none"
                  onClick={() => setDeleting(room)}
                >
                  删除
                </Button>
              </>
            }
          >
            {room.roomNo}
          </List.Item>
        ))}
      </List>
      <RoomEditForm
        room={editing}
        onClose={() => setEditing(null)}
        onSaved={onSaved}
      />
      <ConfirmSheet
        open={!!deleting}
        title={`删除房间 ${deleting?.roomNo ?? ''}`}
        description="已有租约或业务记录的房间不可删除。"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </Can>
  );
}

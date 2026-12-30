import {
  roomsControllerRemove,
  roomsControllerRemoveBatch,
} from '@rental-hub/api-client';
import { DeleteRecord } from '../../components/business';

export function DeleteRooms({
  apartmentId,
  rooms,
  trigger,
  done,
}: {
  apartmentId: string;
  trigger?: 'button' | 'grid';
  rooms: { id: string; no: string }[];
  done: () => void;
}) {
  const roomIds = rooms.map((r) => r.id);
  return (
    <DeleteRecord
      trigger={trigger}
      apartmentId={apartmentId}
      title={rooms.length === 1 ? '删除房间' : '批量删除'}
      subject={rooms.length + ' 间房 · ' + rooms.map((r) => r.no).join('、')}
      target={roomIds.join(',')}
      impact="将清除所选房间、带看、预订、仪表、专属工单及支出、相关租约及账务，含续租和换到其他房间的后续租约。"
      remove={(request) =>
        roomIds.length === 1
          ? roomsControllerRemove(roomIds[0], request)
          : roomsControllerRemoveBatch({ roomIds }, request)
      }
      done={done}
    />
  );
}

import { useParams } from 'react-router-dom';
import type { ComponentProps } from 'react';
import { roomStatusLabels } from '../../lib/labels';
import EntityPicker from '../../components/EntityPicker/EntityPicker';
import type { MatrixRoom } from './RoomMatrix';
import RoomOverviewGroups from './RoomOverviewGroups';

type PickerRoom = MatrixRoom & {
  apartmentId: string;
  apartmentName: string;
  isRenovating?: boolean;
};

/** 复用速览的公寓和楼层矩阵；选项编号由调用方决定，可对应房间、租约或抄表任务。 */
export default function RoomPicker({
  rooms,
  value = [],
  multiple,
  ...props
}: Pick<
  ComponentProps<typeof EntityPicker>,
  | 'title'
  | 'placeholder'
  | 'selectedOption'
  | 'onChange'
  | 'onSearch'
  | 'searchPlaceholder'
  | 'listFooter'
  | 'loading'
  | 'error'
  | 'onRetry'
  | 'value'
  | 'multiple'
> & { rooms: PickerRoom[] }) {
  const { scopeId } = useParams();
  const options = rooms.map((room) => ({
    ...room,
    value: room.id,
    label: [!scopeId && room.apartmentName, room.roomNo, room.detail]
      .filter(Boolean)
      .join(' · '),
    description: roomStatusLabels[room.status],
    apartment: { name: room.apartmentName },
    maintenanceStatus: room.isRenovating
      ? ('MAINTENANCE' as const)
      : room.maintenanceStatus,
  }));
  return (
    <EntityPicker
      {...props}
      value={value}
      multiple={multiple}
      options={options}
      renderChoices={(items, choose) => (
        <RoomOverviewGroups
          rooms={items}
          selectedIds={value}
          onOpen={({ id }) => choose(id)}
        />
      )}
    />
  );
}

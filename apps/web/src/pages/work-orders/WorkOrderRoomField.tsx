import { Button } from 'antd-mobile';
import { useRoomsControllerListOptions } from '@rental-hub/api-client';
import { roomStatusLabels } from '../../lib/labels';
import EntityPicker from '../../components/EntityPicker';
import layoutStyles from '../../styles/layout.module.css';

const ROOM_OPTIONS_PAGE_SIZE = 1000;

export type WorkOrderRoomOption = {
  value: string;
  label: string;
  roomNo: string;
};

/** 展示完整房间列表，支持多选以及一键全选或清空。 */
export default function WorkOrderRoomField({
  value = [],
  onChange,
  apartmentId,
}: {
  value?: string[];
  onChange?: (value: string[], rooms: WorkOrderRoomOption[]) => void;
  apartmentId?: string;
}) {
  const rooms = useRoomsControllerListOptions({
    apartmentId,
    pageSize: ROOM_OPTIONS_PAGE_SIZE,
  });
  const options: WorkOrderRoomOption[] = (rooms.data?.data.items ?? []).map(
    (room) => ({
      label: apartmentId
        ? room.roomNo
        : `${room.apartmentName} · ${room.roomNo}`,
      description: roomStatusLabels[room.status],
      value: room.id,
      roomNo: room.roomNo,
    }),
  );
  const allSelected =
    options.length > 0 && options.every(({ value: id }) => value.includes(id));
  const handleChange = (next: string[]) => {
    onChange?.(
      next,
      options.filter(({ value: id }) => next.includes(id)),
    );
  };

  return (
    <div className={layoutStyles.listContent}>
      <div className={layoutStyles.filterRow}>
        <span className={layoutStyles.emptyHint}>
          已选 {value.length} / {options.length} 间房
        </span>
        <Button
          type="button"
          size="small"
          fill="none"
          disabled={!options.length}
          onClick={() =>
            handleChange(allSelected ? [] : options.map(({ value: id }) => id))
          }
        >
          {allSelected ? '取消全选' : '全选'}
        </Button>
      </div>
      <EntityPicker
        title="选择房间"
        multiple
        options={options}
        value={value}
        onChange={handleChange}
        loading={rooms.isLoading}
        error={rooms.data ? null : rooms.error}
        onRetry={() => void rooms.refetch()}
      />
    </div>
  );
}

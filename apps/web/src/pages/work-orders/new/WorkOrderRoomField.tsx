import { Button } from 'antd-mobile';
import {
  useRoomsControllerListOptions,
  type RoomOptionDto,
} from '@rental-hub/api-client';
import RoomPicker from '../../rooms/RoomPicker';
import layoutStyles from '../../../styles/layout.module.css';

const ROOM_OPTIONS_PAGE_SIZE = 1000;

/** 展示完整房间列表，支持多选以及一键全选或清空。 */
export default function WorkOrderRoomField({
  value = [],
  onChange,
  apartmentId,
}: {
  value?: string[];
  onChange?: (value: string[], rooms: RoomOptionDto[]) => void;
  apartmentId?: string;
}) {
  const rooms = useRoomsControllerListOptions({
    apartmentId,
    pageSize: ROOM_OPTIONS_PAGE_SIZE,
  });
  const options = rooms.data?.data.items ?? [];
  const allSelected =
    options.length > 0 && options.every(({ id }) => value.includes(id));
  const handleChange = (next: string[]) => {
    onChange?.(
      next,
      options.filter(({ id }) => next.includes(id)),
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
            handleChange(allSelected ? [] : options.map(({ id }) => id))
          }
        >
          {allSelected ? '取消全选' : '全选'}
        </Button>
      </div>
      <RoomPicker
        title="选择房间"
        multiple
        rooms={options}
        value={value}
        onChange={handleChange}
        loading={rooms.isLoading}
        error={rooms.data ? null : rooms.error}
        onRetry={() => void rooms.refetch()}
      />
    </div>
  );
}

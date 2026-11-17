import { Button } from 'antd-mobile';
import { useRoomsControllerListOptions } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { Selector } from '../../components/FieldControls';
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
      <AsyncContent
        loading={rooms.isLoading}
        error={rooms.data ? null : rooms.error}
        empty={!options.length}
        emptyDescription="当前公寓暂无可选房间。"
        onRetry={() => void rooms.refetch()}
      >
        <Selector
          multiple
          columns={3}
          options={options}
          value={value}
          onChange={handleChange}
        />
      </AsyncContent>
    </div>
  );
}

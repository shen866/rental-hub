import {
  getRoomsControllerListOptionsQueryKey,
  roomsControllerListOptions,
} from '@rental-hub/api-client';
import { useState } from 'react';
import CardListLoader from '../../components/CardListLoader';
import EntityPicker from '../../components/EntityPicker';
import useCardList from '../../hooks/useCardList';

const ROOM_OPTIONS_PAGE_SIZE = 30;

/** 按房间号查询工单房间，滚动时加载下一页并保留所选房间名称。 */
export default function WorkOrderRoomField({
  value,
  onChange,
}: {
  value?: string[];
  onChange?: (value: string[]) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<{ label: string; value: string }>();
  const rooms = useCardList(
    roomsControllerListOptions,
    getRoomsControllerListOptionsQueryKey,
    { pageSize: ROOM_OPTIONS_PAGE_SIZE, keyword: keyword || undefined },
  );
  const options = (rooms.data?.data.items ?? []).map((room) => ({
    label: `${room.apartmentName} ${room.roomNo}`.trim(),
    value: room.id,
  }));

  return (
    <EntityPicker
      title="房间"
      placeholder="请选择房间"
      searchPlaceholder="搜索房间号"
      options={options}
      value={value}
      selectedOption={selected}
      onChange={(next) => {
        setSelected(options.find((option) => option.value === next[0]));
        onChange?.(next);
      }}
      onSearch={setKeyword}
      loading={rooms.isLoading}
      error={rooms.data ? undefined : rooms.error}
      onRetry={() => void rooms.refetch()}
      listFooter={<CardListLoader query={rooms} />}
    />
  );
}

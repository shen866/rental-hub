import {
  getRoomsControllerListOptionsQueryKey,
  roomsControllerListOptions,
} from '@rental-hub/api-client';
import { useState } from 'react';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import EntityPicker from '../../components/EntityPicker';
import { SearchBar, Selector } from '../../components/FieldControls';
import useCardList from '../../hooks/useCardList';
import layoutStyles from '../../styles/layout.module.css';

const ROOM_OPTIONS_PAGE_SIZE = 30;

/** 按房间号搜索；装修可以跨页选择同一公寓内的多个房间。 */
export default function WorkOrderRoomField({
  value = [],
  onChange,
  apartmentId,
}: {
  value?: string[];
  onChange?: (value: string[]) => void;
  apartmentId?: string;
}) {
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<{ label: string; value: string }[]>(
    [],
  );
  const rooms = useCardList(
    roomsControllerListOptions,
    getRoomsControllerListOptionsQueryKey,
    {
      pageSize: ROOM_OPTIONS_PAGE_SIZE,
      keyword: keyword.trim() || undefined,
      apartmentId,
    },
  );
  const options = (rooms.data?.data.items ?? []).map((room) => ({
    label: apartmentId ? room.roomNo : `${room.apartmentName} · ${room.roomNo}`,
    value: room.id,
  }));
  const handleChange = (next: string[]) => {
    setSelected(
      [
        ...new Map(
          [...options, ...selected].map((item) => [item.value, item]),
        ).values(),
      ].filter((item) => next.includes(item.value)),
    );
    onChange?.(next);
  };
  if (!apartmentId) {
    return (
      <EntityPicker
        title="房间"
        placeholder="请选择房间"
        searchPlaceholder="搜索房间号"
        options={options}
        value={value}
        selectedOption={selected[0]}
        onChange={handleChange}
        onSearch={setKeyword}
        loading={rooms.isLoading}
        error={rooms.data ? undefined : rooms.error}
        onRetry={() => void rooms.refetch()}
        listFooter={<CardListLoader query={rooms} />}
      />
    );
  }
  const visible = [
    ...selected.filter(
      (item) => !options.some(({ value }) => value === item.value),
    ),
    ...options,
  ];
  return (
    <div className={layoutStyles.listContent}>
      <SearchBar
        value={keyword}
        placeholder="搜索房间号"
        onChange={setKeyword}
      />
      <AsyncContent
        loading={rooms.isLoading && !selected.length}
        error={rooms.data ? null : rooms.error}
        empty={!visible.length}
        emptyDescription="没有匹配的房间。"
        onRetry={() => void rooms.refetch()}
      >
        <Selector
          multiple
          columns={3}
          options={visible}
          value={value}
          onChange={handleChange}
        />
      </AsyncContent>
      {rooms.hasNextPage && <CardListLoader query={rooms} />}
    </div>
  );
}

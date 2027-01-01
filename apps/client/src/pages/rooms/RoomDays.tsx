import {
  roomsControllerStatesByDay,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import {
  Button,
  Card,
  DateField,
  FormStack,
  LoadingState,
  shiftDay,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { useState } from 'react';
import { useRead } from '../../auth/useRead';
import { Notice } from '../../components/business';
import { labels, roomDisplay } from './status';

const sources = {
  HISTORY: '历史日终',
  CURRENT: '当前',
  PROJECTED: '推演',
  MISSING: '历史缺失',
};

/** 单房查询保留每日状态来源，不把历史缺口当作空置。 */
export function RoomDays({
  room,
  today,
}: {
  room: WorkspaceRoomDto;
  today: string;
}) {
  const [{ from, to }, setRange] = useState({
    from: shiftDay(today, -6),
    to: today,
  });
  const { roomId, roomNo, apartmentId, apartmentName } = room;
  const error =
    to < from
      ? '结束日期不能早于开始日期'
      : to > shiftDay(from, 61)
        ? '含首尾日期最多查询 62 天'
        : '';
  const query = useRead(
    apartmentId,
    ['room-days', roomId, from, to],
    (request) =>
      roomsControllerStatesByDay(
        { roomId, from, to, page: 1, pageSize: 1 },
        request,
      ),
    !error,
  );
  return (
    <Card stack>
      <h3>
        {apartmentName} · {roomNo}
      </h3>
      <FormStack
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          setRange({ from: read(values, 'from'), to: read(values, 'to') });
        }}
      >
        <DateField
          name="from"
          showLabel
          required
          label="开始日期"
          defaultValue={from}
        />
        <DateField
          name="to"
          showLabel
          required
          label="结束日期"
          defaultValue={to}
        />
        <Button type="submit">查询房态</Button>
      </FormStack>
      {error ? (
        <p role="alert">{error}</p>
      ) : query.error ? (
        <Notice error={query.error} retry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingState>查询房态中…</LoadingState>
      ) : (
        (query.data.items[0]?.days.map((day) => {
          const { tone, markers } = roomDisplay(day);
          return (
            <p key={day.day}>
              {day.day} · {labels[tone]} {markers} · {sources[day.source]}
            </p>
          );
        }) ?? <p>未找到该房间</p>)
      )}
    </Card>
  );
}

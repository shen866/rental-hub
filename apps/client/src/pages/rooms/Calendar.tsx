import {
  roomsControllerStatesByDay,
  type RoomDayDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  LoadingState,
  shiftDay,
} from '../../components/ui';
import { labels, roomDisplay } from './status';
import { Timeline } from './Timeline';

const windowDays = 60;
const totalDays = 180;
const pageSize = 100;

/** 每段最多返回 6000 个房间日，按房间和日期拼接，避免分页顺序变化造成错位。 */
async function loadWindow(start: string, request: RequestInit) {
  const items = new Map<string, RoomDayDto[]>();
  for (let page = 1; ; page++) {
    const { data } = await roomsControllerStatesByDay(
      { from: start, to: shiftDay(start, windowDays - 1), page, pageSize },
      request,
    );
    for (const item of data.items) items.set(item.roomId, item.days);
    if (page * pageSize >= data.total) return items;
  }
}

/** 同屏展示所选公寓，保留服务端的缺失、历史、当前和推演状态。 */
export default function Calendar({
  buildings,
  today,
  onPick,
}: {
  buildings: [string, WorkspaceRoomDto[]][];
  today: string;
  onPick: (room: WorkspaceRoomDto) => void;
}) {
  const { scope, label } = useScope();
  const [picked, setPicked] = useState<{ key: string; date: string }>();
  const start = shiftDay(today, -80);
  const results = useQueries({
    queries: buildings.map(([id]) => ({
      queryKey: [...scope.queryKey, id, 'calendar', start, totalDays],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const target = await scope.enter(id);
        const windows = await Promise.all(
          Array.from({ length: totalDays / windowDays }, (_, i) =>
            loadWindow(shiftDay(start, i * windowDays), {
              ...target.request,
              signal,
            }),
          ),
        );
        return windows;
      },
    })),
  });
  const failed = results.find((q) => q.error);
  if (failed)
    return (
      <Notice
        error={failed.error}
        busy={failed.isFetching}
        retry={() => void failed.refetch()}
      />
    );
  if (results.some((q) => !q.data))
    return <LoadingState>正在加载日历…</LoadingState>;
  const byId = new Map<string, WorkspaceRoomDto>();
  const calendar = new Map<string, Map<string, RoomDayDto>>();
  const groups = buildings.map(([id, rooms], i) => ({
    id,
    name: label(id, rooms[0].apartmentName),
    rooms: rooms.map((room) => {
      const key = id + ':' + room.roomId;
      byId.set(key, room);
      const days = new Map(
        results[i].data
          .flatMap((w) => w.get(room.roomId) ?? [])
          .map((d) => [d.day, d]),
      );
      calendar.set(key, days);
      return {
        id: key,
        no: room.roomNo,
        states: Array.from({ length: totalDays }, (_, i) => {
          const day = days.get(shiftDay(start, i));
          return roomDisplay(day);
        }),
      };
    }),
  }));
  const room = picked && byId.get(picked.key);
  const day = picked && calendar.get(picked.key)?.get(picked.date);
  const { tone, markers } = roomDisplay(day);
  return (
    <>
      <Timeline
        start={start}
        today={today}
        days={totalDays}
        groups={groups}
        onPick={(key, date) => setPicked({ key, date })}
      />
      {room && picked && (
        <Drawer
          title="房态详情"
          footer={
            <Button
              onClick={() => {
                setPicked(undefined);
                onPick(room);
              }}
            >
              查看当前房间
            </Button>
          }
          onClose={() => setPicked(undefined)}
        >
          <Card stack>
            <h3>
              {label(room.apartmentId, room.apartmentName)} · {room.roomNo}
            </h3>
            <b>
              {picked.date} · {labels[tone]}
            </b>
            <small>
              {day
                ? {
                    CURRENT: '当日房态',
                    HISTORY: '历史记录',
                    PROJECTED: '未来推演，以实际办理为准',
                    MISSING: '当日暂无记录',
                  }[day.source]
                : '当日暂无记录'}
            </small>
            {day?.endDate && <p>租约到期 {day.endDate}</p>}
            {markers && <p>{markers}</p>}
            {day?.maintenance === 'BLOCKING' && <p>维修工单尚未验收</p>}
          </Card>
        </Drawer>
      )}
    </>
  );
}

import {
  ApiError,
  roomsControllerStatesByDay,
  type RoomDayDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  ActionGrid,
  Card,
  Drawer,
  LoadingState,
  shiftDay,
} from '@rental-hub/ui';
import { labels, roomDisplay } from './status';
import { Timeline } from './Timeline';

const windowDays = 60;
const fullCalendarDays = 180;
const pageSize = 100;
const historyDays = 80;
const prefetchDays = 7;
const calendarFreshMs = 60_000;
const currentWindow = Math.floor(historyDays / windowDays);

export function calendarStart(today: string, days: number) {
  return days === fullCalendarDays ? shiftDay(today, -historyDays) : today;
}

function calendarError(error: unknown, action: string) {
  if (error instanceof ApiError && error.status === 429)
    return new ApiError(429, action + '过于频繁，请稍后重新加载', error.body);
  return error;
}

/** 每段最多返回 6000 个房间日，按房间和日期拼接，避免分页顺序变化造成错位。 */
async function loadWindow(start: string, count: number, request: RequestInit) {
  const items = new Map<string, RoomDayDto[]>();
  for (let page = 1; ; page++) {
    const { data } = await roomsControllerStatesByDay(
      { from: start, to: shiftDay(start, count - 1), page, pageSize },
      request,
    );
    for (const item of data.items) items.set(item.roomId, item.days);
    if (page * pageSize >= data.total) return items;
  }
}

/** 同屏展示所选公寓，保留服务端的缺失、历史、当前和推演状态。 */
export default function Calendar({
  buildings,
  days: totalDays,
  today,
  onPick,
}: {
  buildings: [string, WorkspaceRoomDto[]][];
  days: number;
  today: string;
  onPick: (room: WorkspaceRoomDto) => void;
}) {
  const { scope, label } = useScope();
  const [picked, setPicked] = useState<{ key: string; date: string }>();
  const [loadedWindows, setWindows] = useState([currentWindow]);
  const windows = totalDays === fullCalendarDays ? loadedWindows : [0];
  const count = Math.min(totalDays, windowDays);
  const start = calendarStart(today, totalDays);
  const visible = buildings.filter(([, rooms]) => rooms.length > 0);
  const results = useQueries({
    queries: visible.flatMap(([id]) =>
      windows.map((index) => {
        const from = shiftDay(start, index * windowDays);
        return {
          queryKey: [...scope.queryKey, id, 'calendar', from, count],
          staleTime: calendarFreshMs,
          refetchOnWindowFocus: false,
          queryFn: async ({ signal }: { signal: AbortSignal }) => {
            const target = await scope.enter(id).catch((error: unknown) => {
              throw calendarError(error, '公寓授权请求');
            });
            signal.throwIfAborted();
            return loadWindow(from, count, { ...target.request, signal }).catch(
              (error: unknown) => {
                throw calendarError(error, '房态查询');
              },
            );
          },
        };
      }),
    ),
  });
  /** 靠近日期段边界时提前加载一周，已打开的区间保留在时间轴上。 */
  const showRange = useCallback(
    (first: number, last: number) => {
      if (totalDays !== fullCalendarDays) return;
      const left = Math.max(0, first - prefetchDays);
      const right = Math.min(totalDays - 1, last + prefetchDays);
      setWindows((previous) => {
        const next = new Set(previous);
        for (
          let i = Math.floor(left / windowDays);
          i <= Math.floor(right / windowDays);
          i++
        )
          next.add(i);
        return next.size === previous.length ? previous : [...next];
      });
    },
    [totalDays],
  );
  const failures = results.filter((q) => q.error);
  function retry() {
    for (const query of failures) void query.refetch({ cancelRefetch: false });
  }
  if (failures.length)
    return (
      <Notice
        error={failures[0].error}
        busy={failures.some((q) => q.isFetching)}
        retry={retry}
      />
    );
  if (results.some((q, i) => i % windows.length === 0 && !q.data))
    return <LoadingState>正在加载日历…</LoadingState>;
  const dates = Array.from({ length: totalDays }, (_, i) => shiftDay(start, i));
  const byId = new Map<string, WorkspaceRoomDto>();
  const calendar = new Map<string, Map<string, RoomDayDto>>();
  const groups = visible.map(([id, rooms], i) => ({
    id,
    name: label(id, rooms[0].apartmentName),
    rooms: rooms.map((room) => {
      const key = id + ':' + room.roomId;
      byId.set(key, room);
      const days = new Map(
        windows
          .flatMap(
            (_, j) =>
              results[i * windows.length + j].data?.get(room.roomId) ?? [],
          )
          .map((d) => [d.day, d]),
      );
      calendar.set(key, days);
      return {
        id: key,
        no: room.roomNo,
        states: dates.map((date, offset) => {
          const j = windows.indexOf(Math.floor(offset / windowDays));
          if (j < 0 || !results[i * windows.length + j].data) return undefined;
          return roomDisplay(days.get(date));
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
        key={totalDays}
        start={start}
        today={today}
        days={totalDays}
        groups={groups}
        onRange={showRange}
        loading={results.some((q) => !q.data)}
        onPick={(key, date) => setPicked({ key, date })}
      />
      {room && picked && (
        <Drawer title="房态详情" onClose={() => setPicked(undefined)}>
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
            {tone === 'leaving' && day?.planDate && (
              <p>计划退房 {day.planDate}，实际交房前不可出租。</p>
            )}
            {day?.endDate && <p>租约到期 {day.endDate}</p>}
            {markers && <p>{markers}</p>}
            {day?.maintenance === 'BLOCKING' && <p>维修工单尚未验收</p>}
          </Card>
          <ActionGrid
            items={[
              {
                id: 'room',
                icon: 'Door',
                label: '查看当前房间',
                onClick: () => {
                  setPicked(undefined);
                  onPick(room);
                },
              },
            ]}
          />
        </Drawer>
      )}
    </>
  );
}

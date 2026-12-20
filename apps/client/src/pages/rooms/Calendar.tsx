import { FormDate } from '../../components/ui/FormPanels';
import { Button } from '../../components/ui/Controls';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  roomsControllerStatesByDay,
  type RoomDayDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Notice from '../../components/ui/Notice';
import { labels, status } from './status';

const pageSize = 50;
const weeks = 2;
const daysPerWindow = weeks * 7;
function offset(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** 日历固定日期与房号，按公寓分批读取。用服务端业务日标明推演与历史的界线。 */
export default function Calendar({
  id,
  today,
  onPick,
}: {
  id: string;
  today: string;
  onPick: (room: WorkspaceRoomDto, day: RoomDayDto) => void;
}) {
  const { scope, refresh } = useScope();
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState(today);
  const to = offset(from, daysPerWindow - 1);
  const result = useQuery({
    queryKey: [...scope.queryKey, id, 'calendar', from, to, page],
    queryFn: async ({ signal }) => {
      const target = await scope.enter(id);
      return (
        await roomsControllerStatesByDay(
          { from, to, page, pageSize },
          { ...target.request, signal },
        )
      ).data;
    },
  });
  const data = result.data;
  const first = data?.items[0];
  const name = scope.apartments.find((a) => a.apartmentId === id).name;
  return (
    <section className="stack">
      <div className="line">
        <Button
          variant="link"
          aria-label="前两周"
          disabled={from < '1000-01-15'}
          onClick={() => setFrom(offset(from, -daysPerWindow))}
        >
          ‹
        </Button>
        <FormDate
          fieldTitle="日历起始日"
          aria-label="日历起始日"
          type="date"
          min="1000-01-01"
          max="9999-12-18"
          value={from}
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid)
              setFrom(e.target.value);
          }}
        />
        <Button
          variant="link"
          aria-label="后两周"
          disabled={from > '9999-12-04'}
          onClick={() => setFrom(offset(from, daysPerWindow))}
        >
          ›
        </Button>
        <Button variant="link" onClick={() => setFrom(today)}>
          今天
        </Button>
      </div>
      {result.error ? (
        <Notice error={result.error} retry={refresh} />
      ) : !data ? (
        <Notice message="正在读取日历…" />
      ) : data.businessDay !== today ? (
        <Notice message="业务日已变化，请刷新房态" retry={refresh} />
      ) : !first ? (
        <Notice message="本页暂无房间" retry={refresh} />
      ) : (
        <>
          <small>
            {from} 至 {to} · 今天以前为历史，之后为推演。缺失记录不计为空置。
          </small>
          <div className="calendar" key={from + page}>
            <table>
              <thead>
                <tr>
                  <th scope="col">房号</th>
                  {first.days.map((d) => (
                    <th
                      key={d.day}
                      scope="col"
                      aria-current={d.day === today ? 'date' : undefined}
                    >
                      {d.day.slice(5)}
                      <small>
                        {d.day === today
                          ? '今天'
                          : d.day > today
                            ? '推演'
                            : '历史'}
                      </small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((room) => (
                  <tr key={room.roomId}>
                    <th scope="row">{room.roomNo}</th>
                    {room.days.map((day) => (
                      <td key={day.day}>
                        <Button
                          variant="link"
                          data-tone={status(day)}
                          aria-label={
                            room.roomNo +
                            ' ' +
                            day.day +
                            ' ' +
                            labels[status(day)]
                          }
                          onClick={() =>
                            onPick({ ...room, apartmentName: name }, day)
                          }
                        >
                          {day.source === 'MISSING'
                            ? '缺记录'
                            : labels[status(day)]}
                        </Button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="line">
            <Button
              variant="link"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              上一页
            </Button>
            <small>
              第 {page} 页 · 共 {data.total} 间
            </small>
            <Button
              variant="link"
              disabled={page * pageSize >= data.total}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

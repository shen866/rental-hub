import { useRef, useLayoutEffect, useState, type CSSProperties } from 'react';
import { shiftDay } from '../ui/DateField';
import { Button, IconButton } from '../ui/Controls';
import { labels } from '../../pages/rooms/status';

type Tone = keyof typeof labels;
export type Unit = { id: string; no: string; floor: number | null; tone: Tone };
const floorLabel = (n: number | null) => (n === null ? '其他' : n + 'F');
/** 以同一份房态渲染迷你矩阵和速览。缺号不产生可点击的占位项。 */
export function Matrix({
  units,
  onPick,
  onFloor,
  selected = [],
}: {
  units: Unit[];
  onPick?: (unit: Unit) => void;
  onFloor?: (ids: string[]) => void;
  selected?: string[];
}) {
  const floors = Map.groupBy(units, (u) => u.floor);
  const columns = Math.max(
    1,
    ...Array.from(floors.values(), (row) => row.length),
  );
  const width = Math.max(45, ...units.map((u) => u.no.length * 9 + 8));
  const pitch =
    'min(' +
    Math.min(8, 62 / Math.max(1, floors.size)) +
    'px, ' +
    100 / columns +
    'cqw)';
  if (!onPick)
    return (
      <span
        className="mini"
        aria-hidden
        style={{ gap: 'calc(' + pitch + ' / 4)' }}
      >
        {Array.from(floors, ([floor, row]) => (
          <span key={floorLabel(floor)} className="floor">
            {row.map((u) => (
              <i
                key={u.id}
                data-tone={u.tone}
                style={{
                  width: 'calc(' + pitch + ' * 0.75)',
                  aspectRatio: '1',
                }}
              />
            ))}
          </span>
        ))}
      </span>
    );
  return (
    <div className="card pad roomScroll matrix">
      <div
        className="rooms"
        style={{
          width: 29 + columns * (width + 8),
          gridTemplateColumns:
            '29px repeat(' + columns + ',minmax(' + width + 'px,1fr))',
        }}
      >
        {Array.from(floors, ([floor, row], i) => (
          <div
            key={floorLabel(floor)}
            className="floor"
            style={{ display: 'contents' }}
          >
            <small style={{ gridColumn: 1, gridRow: i + 1 }}>
              {onFloor ? (
                <button
                  type="button"
                  aria-pressed={row.every((u) => selected.includes(u.id))}
                  onClick={() => onFloor(row.map((u) => u.id))}
                >
                  {floorLabel(floor)}
                </button>
              ) : (
                <strong>{floorLabel(floor)}</strong>
              )}
            </small>
            {row.map((u, j) => (
              <button
                type="button"
                key={u.id}
                data-tone={u.tone}
                style={{ gridColumn: j + 2, gridRow: i + 1 }}
                aria-pressed={onFloor ? selected.includes(u.id) : undefined}
                aria-label={u.no + ' ' + labels[u.tone]}
                onClick={() => onPick(u)}
              >
                {u.no}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
type Track = { id: string; no: string; states: Tone[] };
/** 仅合并相邻同状态的日期，不跨越数据缺口。 */
function spans(states: Tone[]) {
  const result: { start: number; end: number; tone: Tone }[] = [];
  for (let i = 0; i < states.length; i++) {
    const last = result.at(-1);
    if (last && last.tone === states[i]) last.end = i;
    else result.push({ start: i, end: i, tone: states[i] });
  }
  return result;
}
/** 只显示上游已加载日期，点击状态条回传所点日期，键盘激活返回区间首日。 */
export function Timeline({
  start,
  today,
  days,
  groups,
  onPick,
}: {
  start: string;
  today: string;
  days: number;
  groups: { id: string; name: string; rooms: Track[] }[];
  onPick: (id: string, date: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dates = Array.from({ length: days }, (_, i) => shiftDay(start, i));
  const length = Math.max(
    4,
    ...groups.flatMap((g) => g.rooms.map((r) => r.no.length)),
  );
  const current = dates.indexOf(today);
  const [first, setFirst] = useState(0);
  const dayWidth = 52;
  useLayoutEffect(() => {
    ref.current.scrollLeft = Math.max(0, current - 1) * dayWidth;
  }, [current, start]);
  return (
    <div className="card timeline">
      <div className="between">
        <b>{dates[first]?.slice(0, 7)}</b>
        <div className="actions">
          <IconButton
            label="上周"
            icon="Left"
            variant="round"
            size={16}
            onClick={() => ref.current.scrollBy(-7 * dayWidth, 0)}
          />
          <Button
            variant="soft"
            disabled={current < 0}
            onClick={() => (ref.current.scrollLeft = current * dayWidth)}
          >
            今天
          </Button>
          <IconButton
            label="下周"
            icon="Right"
            variant="round"
            size={16}
            onClick={() => ref.current.scrollBy(7 * dayWidth, 0)}
          />
        </div>
      </div>
      <div className="legend calendarKey">
        {['occupied', 'vacant', 'planned', 'pending', 'repair'].map((k) => (
          <span key={k}>
            <i data-tone={k} />
            {labels[k as Tone]}
          </span>
        ))}
      </div>
      <div
        className="timelineScroll"
        tabIndex={0}
        role="region"
        aria-label="房态时间轴"
        ref={ref}
        style={
          {
            '--rail': Math.min(84, 44 + (length - 4) * 8) + 'px',
            '--days': days,
          } as CSSProperties
        }
        onScroll={(e) =>
          setFirst(Math.round(e.currentTarget.scrollLeft / dayWidth))
        }
      >
        <div className="timelineTrack">
          <div className="week dates">
            <small>房号</small>
            {dates.map((date) => {
              const weekday = new Date(date).getUTCDay();
              return (
                <div
                  title={date}
                  key={date}
                  className={
                    today === date
                      ? 'today'
                      : weekday % 6 === 0
                        ? 'weekend'
                        : ''
                  }
                >
                  <small>
                    {today === date ? '今天' : '周' + '日一二三四五六'[weekday]}
                  </small>
                  <b>
                    {date.endsWith('-01')
                      ? Number(date.slice(5, 7)) + '月1'
                      : date.slice(-2)}
                  </b>
                </div>
              );
            })}
          </div>
          {groups.map((g) => (
            <section key={g.id}>
              <div className="groupTitle">
                <span>
                  {g.name} {g.rooms.length} 间
                </span>
              </div>
              {g.rooms.map((r) => (
                <div key={r.id} className="week">
                  <b>{r.no}</b>
                  {current >= 0 && (
                    <i
                      className="todayCol"
                      style={{ gridColumn: current + 2, gridRow: 1 }}
                    />
                  )}
                  {spans(r.states.slice(0, days)).map((s) => (
                    <button
                      key={s.start}
                      type="button"
                      data-tone={s.tone}
                      aria-label={
                        r.no +
                        ' · ' +
                        dates[s.start] +
                        ' 至 ' +
                        dates[s.end] +
                        ' ' +
                        labels[s.tone]
                      }
                      style={{
                        gridColumn: s.start + 2 + ' / ' + (s.end + 3),
                        gridRow: 1,
                      }}
                      onClick={(e) => {
                        const offset = e.detail
                          ? Math.floor(
                              (e.clientX -
                                e.currentTarget.getBoundingClientRect().left) /
                                dayWidth,
                            )
                          : 0;
                        onPick(
                          r.id,
                          dates[Math.min(s.end, s.start + Math.max(0, offset))],
                        );
                      }}
                    >
                      <span>{labels[s.tone]}</span>
                    </button>
                  ))}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

import { clsx } from 'clsx';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  roomStatusLabels as labels,
  RoomMarkers,
  type Unit,
} from '../../components/business';
import { flatButtonClasses, rowClasses } from '@rental-hub/ui/styles';
import { Button, shiftDay, StickyGroup, StickyToolbar } from '@rental-hub/ui';

type DayState = Pick<Unit, 'tone' | 'markers'>;
type Track = { id: string; no: string; states: (DayState | undefined)[] };
/** 预告变化时分段，区间底色只取当天房态。 */
function spans(states: (DayState | undefined)[]) {
  const result: (DayState & { start: number; end: number })[] = [];
  for (const [i, state] of states.entries()) {
    if (!state) continue;
    const last = result.at(-1);
    if (
      last &&
      last.end === i - 1 &&
      last.tone === state.tone &&
      last.markers === state.markers
    )
      last.end = i;
    else result.push({ start: i, end: i, ...state });
  }
  return result;
}
/** 只显示上游已加载日期，点击状态条回传所点日期，键盘激活返回区间首日。 */
export function Timeline({
  start,
  today,
  days,
  groups,
  onRange,
  loading,
  onPick,
}: {
  start: string;
  today: string;
  days: number;
  groups: { id: string; name: string; rooms: Track[] }[];
  onRange: (first: number, last: number) => void;
  loading: boolean;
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
  const [canScrollForward, setCanScrollForward] = useState(false);
  const dayWidth = 52;
  useLayoutEffect(() => {
    ref.current.scrollLeft = Math.max(0, current - 1) * dayWidth;
  }, [current, start]);
  /** 滚动和容器尺寸变化时同步可视日期范围。 */
  useLayoutEffect(() => {
    const rail = ref.current;
    function updateRange() {
      const offset = Math.max(0, rail.scrollLeft);
      setFirst(Math.min(days - 1, Math.round(offset / dayWidth)));
      setCanScrollForward(rail.scrollWidth > offset + rail.clientWidth + 1);
      onRange(
        Math.floor(offset / dayWidth),
        Math.ceil((offset + rail.clientWidth) / dayWidth),
      );
    }
    const observer = new ResizeObserver(updateRange);
    observer.observe(rail);
    rail.addEventListener('scroll', updateRange);
    return () => {
      observer.disconnect();
      rail.removeEventListener('scroll', updateRange);
    };
  }, [onRange, days]);
  return (
    <div
      data-drawer-surface=""
      data-timeline=""
      className={clsx(
        'tw:bg-surface tw:rounded-card tw:shadow-card',
        'tw:flex tw:flex-col tw:flex-1',
        'tw:min-w-0 tw:min-h-47.5',
        timelineStyle,
      )}
    >
      <div
        className={clsx(
          rowClasses,
          'tw:flex-none tw:flex-wrap tw:min-h-12.5 tw:px-md tw:py-xs tw:gap-1.5 tw:max-small:px-sm',
        )}
      >
        <b className="tw:max-small:text-label">
          {dates[first]?.slice(0, 7).replace('-', '年') + '月'}
        </b>
        {loading && (
          <span role="status" className="tw:text-caption">
            加载中…
          </span>
        )}
        <div className="tw:flex tw:items-center tw:gap-xs tw:flex-none tw:whitespace-nowrap">
          <Button
            className={navigationClasses}
            label="上周"
            disabled={!first}
            icon="Left"
            appearance="round"
            iconSize={16}
            onClick={() => ref.current.scrollBy(-7 * dayWidth, 0)}
          />
          <Button
            className={navigationClasses}
            appearance="soft"
            disabled={current < 0}
            onClick={() => (ref.current.scrollLeft = current * dayWidth)}
          >
            今天
          </Button>
          <Button
            className={navigationClasses}
            label="下周"
            disabled={!canScrollForward}
            icon="Right"
            appearance="round"
            iconSize={16}
            onClick={() => ref.current.scrollBy(7 * dayWidth, 0)}
          />
        </div>
      </div>
      <div
        className={clsx(
          'tw:flex-1 tw:overflow-auto tw:overscroll-contain tw:snap-x tw:snap-proximity',
          'tw:min-h-0',
          'tw:[--rail:var(--hit)] tw:[scroll-padding:--spacing(23)_0_0_var(--rail)]',
          'tw:[scrollbar-width:thin] tw:divider-t tw:[overflow-anchor:none]',
        )}
        tabIndex={0}
        role="region"
        aria-label="房态时间轴"
        ref={ref}
        style={
          {
            '--rail': Math.min(84, 44 + (length - 4) * 8) + 'px',
            '--days': days,
            '--day-width': dayWidth + 'px',
          } as CSSProperties
        }
        aria-busy={loading}
      >
        <div className="tw:w-max tw:min-w-full">
          <StickyToolbar
            padded={false}
            background="surface"
            layer={5}
            className={clsx(weekStyle, 'tw:h-14')}
          >
            <small
              className={clsx(
                'tw:sticky tw:left-0 tw:self-stretch tw:grid tw:place-items-center tw:z-6',
                'tw:text-text tw:text-micro tw:tabular-nums tw:leading-4 tw:wrap-anywhere',
                'tw:bg-surface tw:shadow-rail',
                'tw:px-0.75',
              )}
            >
              房号
            </small>
            {dates.map((date) => {
              const weekday = new Date(date).getUTCDay();
              return (
                <div
                  title={date}
                  key={date}
                  className={clsx(
                    'tw:[scroll-snap-align:none_start] tw:[scroll-margin-left:--spacing(0.75)]',
                    'tw:rounded-button',
                    'tw:m-0.75 tw:py-xs tw:px-0',
                    'tw:text-body-size',
                    today === date
                      ? 'tw:bg-brand tw:text-inverse'
                      : weekday % 6 === 0
                        ? 'tw:bg-selected'
                        : '',
                  )}
                >
                  <small
                    className={
                      today === date
                        ? 'tw:text-fine tw:mb-0.5 tw:block tw:text-inherit'
                        : 'tw:text-fine tw:mb-0.5 tw:block tw:text-secondary'
                    }
                  >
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
          </StickyToolbar>
          {groups.map((g) => (
            <StickyGroup
              key={g.id}
              background="selected"
              headingClassName="tw:[--group-top:--spacing(14)] tw:z-3 tw:h-8.5"
              header={
                <span className="tw:sticky tw:left-2.5 tw:inline-block tw:text-caption tw:leading-8.5">
                  {g.name} {g.rooms.length} 间
                </span>
              }
            >
              {g.rooms.map((r) => (
                <div key={r.id} className={clsx(weekStyle, 'tw:relative')}>
                  <b
                    className={clsx(
                      'tw:sticky tw:left-0 tw:z-2 tw:self-stretch tw:grid tw:place-items-center',
                      'tw:bg-surface tw:shadow-rail',
                      'tw:text-micro tw:tabular-nums tw:leading-4 tw:wrap-anywhere',
                      'tw:px-0.75',
                    )}
                  >
                    {r.no}
                  </b>
                  {current >= 0 && (
                    <i
                      className="tw:z-1 tw:w-px tw:justify-self-start tw:bg-accent tw:opacity-55 tw:pointer-events-none"
                      style={{ gridColumn: current + 2, gridRow: 1 }}
                    />
                  )}
                  {spans(r.states.slice(0, days)).map((s) => (
                    <Button
                      className={clsx(
                        'tw:block',
                        'tw:text-left tw:font-[550] tw:text-micro tw:text-(color:--solid)',
                        'tw:p-0 tw:my-0 tw:mx-px tw:min-h-8.5',
                        'tw:rounded-lg tw:bg-(--tone)',
                      )}
                      appearance="plain"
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
                        [labels[s.tone], s.markers].filter(Boolean).join(' ')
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
                                (e.currentTarget.getBoundingClientRect().width /
                                  (s.end - s.start + 1)),
                            )
                          : 0;
                        onPick(
                          r.id,
                          dates[Math.min(s.end, s.start + Math.max(0, offset))],
                        );
                      }}
                    >
                      <span
                        className={clsx(
                          'tw:sticky tw:left-[calc(var(--rail)_+_--spacing(0.25))] tw:grid tw:place-items-center',
                          'tw:w-12.5 tw:min-h-8.5 tw:wrap-anywhere',
                        )}
                      >
                        {labels[s.tone]}
                        <RoomMarkers markers={s.markers} />
                      </span>
                    </Button>
                  ))}
                </div>
              ))}
            </StickyGroup>
          ))}
        </div>
      </div>
    </div>
  );
}
const timelineStyle = [flatButtonClasses, 'tw:overflow-hidden tw:p-0'].join(
  ' ',
);

const weekStyle = clsx(
  'tw:grid tw:items-center tw:isolate',
  'tw:grid-cols-[var(--rail)_repeat(var(--days),minmax(var(--day-width),1fr))]',
  'tw:text-center',
  'tw:min-h-11.5',
  'tw:divider-b',
);

const navigationClasses = clsx(
  'tw:min-w-hit tw:min-h-hit',
  'tw:max-small:py-0 tw:max-small:px-1.5',
);

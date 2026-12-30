import { clsx } from 'clsx';
import { useLayoutEffect, useState, useRef } from 'react';
import {
  PickerSearch,
  toggle,
  usePickerSearch,
} from '../../components/business';
import { pickerStyle, resultsStyle } from '../../components/business/styles';
import { Button, Empty, StickyGroup } from '../../components/ui';
import { LayoutChoice } from './LayoutChoice';
import { FilterTrigger } from './FilterTrigger';
import { RentalCell } from './RentalCell';
import { RentalMatrix } from './RentalMatrix';
import { ViewingFilter } from './ViewingFilter';
import { initial, matchesViewing, type Criteria } from './viewing';
import {
  compareFloors,
  floorName,
  roomCaption,
} from '../../components/business/Picker/roomSelection';
import type { RecruitUnit } from './recruitmentRules';

export type RoomSelection = {
  query: string;
  apartment: string;
  floors: string[];
  filter: Criteria;
  selected: string;
  scrollTop: number;
};

/** 入口先限定可办理房源，选房只在该范围内筛选，返回时按公寓与房间组成的 ID 回显。 */
export function RecruitRooms({
  items,
  mode,
  previous,
  bookedOnly = false,
  pick,
}: {
  items: RecruitUnit[];
  mode: 'browse' | 'reserve' | 'sign';
  previous?: RoomSelection;
  bookedOnly?: boolean;
  pick: (unit: RecruitUnit, selection: RoomSelection) => void;
}) {
  const browse = mode === 'browse';

  const panel = useRef<HTMLDivElement>(null);
  const state = usePickerSearch(items, previous?.query, previous?.apartment);
  const { body, query, scoped, apt, reset } = state;
  const [floors, setFloors] = useState(previous?.floors ?? []);
  const [filter, setFilter] = useState(
    previous?.filter ??
      (bookedOnly ? { ...initial, status: '已预订' } : initial),
  );
  const [editing, edit] = useState(false);
  useLayoutEffect(() => {
    if (browse || !previous) return;
    // 横屏低高度下筛选区随列表滚动，只有可滚动的容器会接受原位置。
    const frame = requestAnimationFrame(() => {
      panel.current?.scrollTo(0, previous.scrollTop);
      body.current?.scrollTo(0, previous.scrollTop);
    });
    return () => cancelAnimationFrame(frame);
  }, [body, browse, previous]);
  const levels = [...new Set(scoped.map((r) => r.floor))].sort(compareFloors);
  const active = floors.filter((f) => levels.includes(f));
  const matched = scoped.filter(
    (r) =>
      (!active.length || active.includes(r.floor)) &&
      (r.apartment + r.no).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const rows = matched.filter((r) => matchesViewing(r, filter));
  const selected = rows.find((r) => r.id === previous?.selected);
  const count = [
    filter.status !== '全部',
    filter.layout.length,
    filter.direction.length,
    filter.rent.some(Boolean),
    filter.area.some(Boolean),
  ].filter(Boolean).length;
  const free = rows.filter((r) => r.vacant).length;
  const booked = rows.filter((r) => r.reserved).length;
  function clear() {
    state.choose('');
    state.search('');
    setFloors([]);
    setFilter(initial);
    reset();
  }
  return (
    <div
      ref={panel}
      data-drawer-picker={browse ? undefined : ''}
      className={
        browse ? 'tw:min-w-0' : clsx(pickerStyle, 'tw:short:overflow-y-auto')
      }
    >
      <div className="tw:bg-surface tw:rounded-card tw:overflow-hidden tw:shrink-0 tw:pb-sm">
        <PickerSearch
          state={state}
          placeholder="搜房号"
          primaryFilter={
            browse ? (
              <LayoutChoice
                rooms={matched}
                selected={filter.layout}
                onChange={(layout) => {
                  setFilter({ ...filter, layout });
                  reset();
                }}
              />
            ) : undefined
          }
          onApartmentChange={() => setFloors([])}
        >
          <FilterTrigger inline count={count} open={() => edit(true)} />
        </PickerSearch>
        {levels.length > 1 && (
          <div
            role="group"
            aria-label="筛选楼层"
            className="tw:flex tw:gap-xs tw:overflow-x-auto tw:px-md tw:mt-sm"
          >
            {['', ...levels].map((f) => (
              <Button
                key={f}
                appearance="plain"
                aria-pressed={f ? active.includes(f) : !active.length}
                className="tw:shrink-0 tw:rounded-control tw:px-sm tw:min-h-9 tw:text-caption tw:text-secondary tw:aria-pressed:bg-selected tw:aria-pressed:text-accent"
                onClick={() => {
                  setFloors(f ? toggle(active, f) : []);
                  reset();
                }}
              >
                {f ? floorName(f) : '全部楼层'}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div
        ref={body}
        className={
          browse
            ? undefined
            : clsx(resultsStyle, 'tw:short:shrink-0 tw:short:overflow-visible')
        }
      >
        <div className="tw:flex tw:items-center tw:gap-sm tw:flex-wrap tw:text-caption tw:py-sm tw:tabular-nums">
          <b className="tw:text-success-fg">可出租 {free} 间</b>
          {browse && (
            <>
              <b className="tw:text-warning-fg">
                即将退租 {rows.length - free - booked} 间
              </b>
              <b className="tw:text-info-fg">已预订 {booked} 间</b>
            </>
          )}
          {count || active.length || query || apt ? (
            <Button appearance="link" className="tw:ml-auto" onClick={clear}>
              清空筛选
            </Button>
          ) : null}
        </div>
        {selected && (
          <small className="tw:block tw:wrap-anywhere tw:text-accent">
            已选 · {roomCaption(selected.apartment, selected.room)}
          </small>
        )}
        {!rows.length && (
          <Empty>
            {!items.length
              ? browse
                ? '暂无可带看的房间'
                : '暂无可出租的房间'
              : '没有符合条件的房间'}
          </Empty>
        )}
        {Array.from(
          Map.groupBy(rows, (r) => r.apartmentId),
          ([id, units]) => (
            <StickyGroup
              key={id}
              headingClassName={
                browse ? 'tw:[--group-top:var(--viewbar-height)]' : undefined
              }
              title={units[0].apartment}
              count={units.length + ' 间'}
            >
              <div className={clsx('tw:min-w-0', browse && 'tw:mb-card-gap')}>
                <RentalMatrix
                  expanded={browse}
                  groups={Array.from(Map.groupBy(units, (r) => r.floor))
                    .sort(([a], [b]) => compareFloors(a, b))
                    .map(([floor, list]) => [
                      floor,
                      list.sort((a, b) =>
                        a.no.localeCompare(b.no, 'zh', { numeric: true }),
                      ),
                    ])}
                  cell={(r) => (
                    <RentalCell
                      key={r.id}
                      r={r}
                      selected={selected?.id === r.id}
                      open={() =>
                        pick(r, {
                          query,
                          apartment: apt,
                          floors: active,
                          filter,
                          selected: r.id,
                          scrollTop:
                            panel.current?.scrollTop ||
                            body.current?.scrollTop ||
                            0,
                        })
                      }
                    />
                  )}
                />
              </div>
            </StickyGroup>
          ),
        )}
      </div>
      {editing && (
        <ViewingFilter
          criteria={filter}
          showStatus={browse}
          items={matched}
          apply={(v) => {
            setFilter(v);
            reset();
          }}
          close={() => edit(false)}
        />
      )}
    </div>
  );
}

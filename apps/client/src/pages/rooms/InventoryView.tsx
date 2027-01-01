import { compareRooms } from '../../components/business/Matrix/placement';
import { clsx } from 'clsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  RoomStatusTag,
  roomStatusLabels as labels,
  Matrix,
  type Tone,
} from '../../components/business';
import { rowClasses } from '@rental-hub/ui/styles';
import {
  Button,
  Choice,
  Grid,
  StickyGroup,
  StickyToolbar,
  Segments,
  TextInput,
} from '@rental-hub/ui';
import { BuildingLink } from './BuildingLink';
import { InventoryCard, type InventoryRow } from './InventoryCard';

const views = ['速览', '日历', '列表'] as const;
/** 速览、日历与列表共用公寓选择。房号搜索、楼层和房态条件只作用于列表。 */
export function InventoryView({
  rooms,
  apartments,
  focus,
  mode,
  select,
  apt,
  choose,
  onlyVacant,
  pick,
  openApartment,
  manage,
  calendar,
}: {
  rooms: InventoryRow[];
  apartments: Map<string, string>;
  focus?: string | null;
  mode: number;
  select: (mode: number) => void;
  apt: string;
  choose?: (id: string) => void;
  onlyVacant: boolean;
  pick: (id: string) => void;
  openApartment: (id: string) => void;
  manage?: () => void;
  calendar: ReactNode;
}) {
  const highlighted = useRef<HTMLElement>(null);
  useEffect(() => {
    const target = highlighted.current;
    if (!target) return;
    const reduce = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    target.scrollIntoView({
      block: 'start',
      behavior: reduce ? 'instant' : 'smooth',
    });
    if (!reduce)
      target.animate(
        [
          { outline: '2px solid var(--accent)' },
          { outline: '2px solid transparent' },
        ],
        { duration: 1600 },
      );
  }, [focus, mode]);
  const [query, search] = useState('');
  const [status, filter] = useState(onlyVacant ? 'vacant' : 'all');

  const [floor, chooseFloor] = useState('all');
  const floors = Array.from(
    new Set(
      rooms.filter((r) => apt === 'all' || r.apt === apt).map((r) => r.floor),
    ),
  ).sort((a, b) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : b - a));
  const selectedFloor = floors.some((f) => String(f) === floor) ? floor : 'all';
  const keyword = query.trim();
  function matchesRoom(r: InventoryRow) {
    return (
      (r.apartment + ' · ' + r.no).includes(keyword) ||
      (r.no + ' · ' + r.apartment).includes(keyword)
    );
  }
  const rows = rooms.filter(
    (r) =>
      (apt === 'all' || String(r.apt) === apt) &&
      (mode !== 2 ||
        (matchesRoom(r) &&
          (selectedFloor === 'all' || String(r.floor) === selectedFloor) &&
          (status === 'all' ||
            (status === 'vacant'
              ? r.vacant
              : status === 'occupied'
                ? r.occupied
                : r.tone === status)))),
  );
  if (mode === 2) rows.sort((a, b) => Number(b.vacant) - Number(a.vacant));

  const visible = Array.from(
    Map.groupBy(rows, (r) => r.apt),
    ([id, units]) => ({
      id: String(id),
      name: apartments.get(id),
      units: mode === 0 ? units.sort(compareRooms) : units,
      free: units.filter((r) => r.vacant).length,
    }),
  );
  const legend: Tone[] = ['occupied', 'vacant', 'repair'];
  const extraTones = (['reserved', 'inactive', 'unknown'] as const).filter(
    (tone) => rows.some((r) => r.tone === tone),
  );
  const free = rows.filter((r) => r.vacant).length;
  return (
    <>
      <div
        className={clsx(
          rowClasses,
          'tw:-mt-1.5 tw:mb-1.5 tw:gap-1.5 tw:min-h-10',
        )}
      >
        <div className="tw:text-caption tw:text-secondary tw:font-medium">
          {rows.length} 间 · 在租 {rows.filter((r) => r.occupied).length} · 空置{' '}
          {free}
        </div>
        {choose && apartments.size > 1 ? (
          <Choice
            compact
            label="筛选公寓"
            options={[
              { label: '不限公寓', value: 'all' },
              ...Array.from(apartments.keys(), (id) => ({
                label: apartments.get(id),
                value: String(id),
              })),
            ]}
            value={apt}
            onChange={(value) => {
              chooseFloor('all');
              choose(value);
            }}
          />
        ) : !choose ? (
          <strong className="tw:text-caption tw:text-right tw:wrap-anywhere">
            {apartments.get(apt)}
          </strong>
        ) : null}
      </div>
      <StickyToolbar
        padded={false}
        layer={6}
        className={clsx(
          'viewbar',
          'tw:flex tw:items-center tw:justify-between tw:gap-1.5',
          'tw:h-viewbar tw:-mt-1.5',
        )}
      >
        <div
          className={clsx(
            'tw:flex tw:flex-col tw:items-start tw:gap-0.75',
            'tw:min-w-0',
            'tw:leading-[1.4] tw:text-micro',
            'tw:[--legend-pad:--spacing(1)]',
            'tw:max-viewbar:text-fine tw:max-viewbar:[--legend-pad:--spacing(0.75)]',
            'tw:max-mini:text-badge tw:max-mini:[--legend-pad:--spacing(0.5)] tw:max-mini:gap-0.5',
          )}
        >
          <b className="tw:text-body-size">
            {['房间速览', '房源日历', '房间列表'][mode]}
          </b>
          <span
            className={clsx(
              'tw:flex tw:items-center tw:gap-0.75',
              'tw:max-w-full tw:overflow-x-auto',
              'tw:max-mini:gap-0.5',
            )}
          >
            {[...legend, ...extraTones].map((tone) => (
              <RoomStatusTag key={tone} tone={tone}>
                {labels[tone]}
              </RoomStatusTag>
            ))}
          </span>
        </div>
        <Segments
          label="房源视图"
          items={[
            { value: '速览', label: '速览', icon: 'Grid' },
            { value: '日历', label: '日历', icon: 'Calendar' },
            { value: '列表', label: '列表', icon: 'UnorderedList' },
          ]}
          value={views[mode]}
          onChange={(view) => select(views.indexOf(view))}
        />
      </StickyToolbar>
      {mode === 0 ? (
        <Grid gap="lg" className="tw:overflow-y-clip">
          {visible.map(({ name, id, units, free }) => (
            <StickyGroup
              layout="grid"
              key={id}
              id={'apt-' + id}
              ref={id === focus ? highlighted : null}
              className="tw:min-w-0 tw:scroll-mt-viewbar"
              headingClassName="tw:[--group-top:var(--viewbar-height)]"
              title={
                <BuildingLink name={name} open={() => openApartment(id)} />
              }
              count={
                <>
                  {units.filter((r) => r.occupied).length} 租 · {free} 空
                </>
              }
            >
              <Matrix units={units} onPick={(u) => pick(u.id)} />
            </StickyGroup>
          ))}
        </Grid>
      ) : mode === 1 ? (
        calendar
      ) : (
        <>
          <StickyToolbar
            padded={false}
            belowToolbar
            className="tw:flex tw:flex-wrap tw:gap-sm tw:py-1.5"
          >
            <TextInput
              aria-label="搜索公寓或房号"
              placeholder="公寓或房号"
              className="tw:flex-1 tw:basis-32 tw:max-w-90 tw:text-label tw:px-2.25"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <Choice
              autoWidth
              label="房态"
              value={status}
              onChange={filter}
              options={[
                { value: 'all', label: '全部房态' },
                ...Object.entries(labels).map(([value, label]) => ({
                  value,
                  label,
                })),
              ]}
            />
            <Choice
              autoWidth
              label="楼层"
              value={selectedFloor}
              onChange={chooseFloor}
              options={[
                { value: 'all', label: '全部楼层' },
                ...floors.map((f) => ({
                  value: String(f),
                  label: f == null ? '未设置' : f + ' 层',
                })),
              ]}
            />
            {manage && (
              <Button appearance="link" onClick={manage}>
                房间管理
              </Button>
            )}
          </StickyToolbar>
          <Grid gap="lg">
            {rows.map((r) => (
              <InventoryCard key={r.id} r={r} open={() => pick(r.id)} />
            ))}
            {!rows.length && <p>没有符合条件的房间</p>}
          </Grid>
        </>
      )}
    </>
  );
}

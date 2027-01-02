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
  Icon,
  StickyGroup,
  StickyToolbar,
  Segments,
} from '@rental-hub/ui';
import { initial, matchesAttributes } from '../leases/viewing';
import { InventoryFilter } from './InventoryFilter';
import { InventoryToolbar } from './InventoryToolbar';
import {
  attributeTags,
  matchesLocation,
  matchesStatus,
  onFloor,
  quickSelected,
  type RoomFilter,
} from './inventoryFilters';
import { BuildingLink } from './BuildingLink';
import { InventoryCard, type InventoryRow } from './InventoryCard';

const views = ['速览', '日历', '列表'] as const;
/** 速览、日历与列表共用同一组匹配房间，时段与紧凑显示仅影响对应视图。 */
export function InventoryView({
  rooms,
  apartments,
  focus,
  mode,
  select,
  apt,
  choose,
  filter,
  apply,
  editing,
  edit,
  pending,
  today,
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
  filter: RoomFilter;
  apply: (value: RoomFilter) => void;
  editing: boolean;
  edit: (value: boolean) => void;
  pending: boolean;
  today: string;
  pick: (id: string) => void;
  openApartment: (id: string) => void;
  manage?: () => void;
  calendar: (ids: Set<string>, days: number) => ReactNode;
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
  const [days, period] = useState(7);
  const [compact, hide] = useState(false);
  const { statuses, floors, query, criteria } = filter;
  const tags = [
    ...statuses,
    ...floors,
    query.trim(),
    ...attributeTags(criteria),
  ].filter(Boolean);
  const pool = rooms.filter(
    (r) => matchesLocation(r, filter) && matchesAttributes(r, criteria),
  );
  const rows = pool.filter((r) => matchesStatus(r, statuses));
  const ids = new Set(rows.map((r) => r.id));
  const full = mode === 0 ? rooms.filter((r) => onFloor(r, floors)) : rows;
  const dimmed = new Set(full.filter((r) => !ids.has(r.id)).map((r) => r.id));
  const overview = compact ? rows : full;
  if (mode === 2)
    rows.sort(
      (a, b) =>
        Number(b.vacant) - Number(a.vacant) ||
        (a.arrival ?? '9999').localeCompare(b.arrival ?? '9999'),
    );
  const visible = Array.from(
    Map.groupBy(overview, (r) => r.apt),
    ([id, units]) => ({
      id: String(id),
      name: apartments.get(id),
      units: mode === 0 ? units.sort(compareRooms) : units,
      free: units.filter((r) => r.vacant).length,
    }),
  );
  const legend: Tone[] = ['occupied', 'leaving', 'vacant', 'repair'];
  const extraTones = (['reserved', 'inactive', 'unknown'] as const).filter(
    (tone) => rooms.some((r) => r.tone === tone),
  );
  const free = rows.filter((r) => r.vacant).length;
  return (
    <>
      {(apartments.size > 1 || !choose || (mode === 2 && manage)) && (
        <div className={clsx(rowClasses, 'tw:mb-1.5 tw:min-h-10')}>
          {mode === 2 && manage && (
            <Button appearance="link" onClick={manage}>
              房间管理
            </Button>
          )}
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
              onChange={choose}
            />
          ) : !choose ? (
            <strong className="tw:text-caption tw:text-right tw:wrap-anywhere">
              {apartments.get(apt)}
            </strong>
          ) : null}
        </div>
      )}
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
      <InventoryToolbar
        available={pool.filter((r) => r.available).length}
        leaving={pool.filter((r) => matchesStatus(r, ['将退房'])).length}
        statuses={statuses}
        change={(statuses) => apply({ ...filter, statuses })}
        calendar={mode === 1}
        today={today}
        days={days}
        period={period}
        count={tags.length}
        open={() => edit(true)}
      />
      <div
        className={clsx(
          rowClasses,
          'tw:h-5 tw:mb-2.5 tw:text-caption tw:text-secondary tw:leading-5',
        )}
      >
        <span>
          {tags.length
            ? '匹配 ' + rows.length + ' 间'
            : rows.length +
              ' 间 · 在租 ' +
              rows.filter((r) => r.occupied).length +
              ' · 空置 ' +
              free}
        </span>
        {dimmed.size > 0 && rows.length > 0 && (
          <Button
            type="button"
            appearance="plain"
            role="checkbox"
            aria-checked={compact}
            onClick={() => hide(!compact)}
            className="tw:relative tw:inline-flex tw:items-center tw:h-5 tw:min-h-5 tw:gap-1.5 tw:before:absolute tw:before:inset-x-0 tw:before:-inset-y-2.5 tw:text-caption tw:font-normal tw:text-secondary tw:aria-checked:text-accent"
          >
            <span
              className={clsx(
                'tw:grid tw:size-4 tw:place-items-center tw:rounded-xs tw:border tw:border-solid',
                compact
                  ? 'tw:bg-accent tw:border-accent tw:text-white'
                  : 'tw:border-secondary tw:bg-surface',
              )}
            >
              {compact && <Icon name="Check" size={13} />}
            </span>
            仅显示匹配房间
          </Button>
        )}
      </div>
      {tags.length > 0 && (
        <div
          className={clsx(
            rowClasses,
            'tw:mb-2 tw:text-caption tw:text-secondary tw:wrap-anywhere',
          )}
        >
          <span>{tags.join(' · ')}</span>
          <Button
            className="tw:shrink-0"
            appearance="link"
            onClick={() =>
              apply({ statuses: [], floors: [], query: '', criteria: initial })
            }
          >
            清除条件
          </Button>
        </div>
      )}
      {editing && (
        <InventoryFilter
          value={filter}
          rooms={rooms}
          apply={apply}
          close={() => edit(false)}
          pending={pending}
        />
      )}
      {!rows.length ? (
        (rooms.length > 0 || mode === 2) && (
          <>
            <p>没有符合条件的房间</p>
            {quickSelected(statuses) && (
              <Button
                appearance="link"
                onClick={() => apply({ ...filter, statuses: [] })}
              >
                清除房态，保留其他条件
              </Button>
            )}
          </>
        )
      ) : mode === 0 ? (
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
              <Matrix
                dimmed={compact ? undefined : dimmed}
                units={units}
                onPick={(u) => pick(u.id)}
              />
            </StickyGroup>
          ))}
        </Grid>
      ) : mode === 1 ? (
        calendar(ids, days)
      ) : (
        <Grid gap="lg">
          {rows.map((r) => (
            <InventoryCard key={r.id} r={r} open={() => pick(r.id)} />
          ))}
        </Grid>
      )}
    </>
  );
}

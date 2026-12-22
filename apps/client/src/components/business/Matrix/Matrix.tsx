import { RoomMarkers } from './RoomMarkers';
import { surfaceClasses } from '../../ui/layoutStyles';

import {
  floorLabel,
  roomColumn as column,
  roomStatusLabels as labels,
  type Unit,
} from './roomMatrix';

/** 交互房态矩阵。批量选择时保留同列不可选房间的占位。 */
export function Matrix({
  units,
  onPick,
  selection,
}: {
  units: Unit[];
  onPick: (unit: Unit) => void;
  selection?: {
    onFloor: (ids: string[]) => void;
    visibleIds?: Set<string>;
    selected: string[];
  };
}) {
  const { visibleIds, selected = [], onFloor } = selection ?? {};
  const visible = visibleIds
    ? units.filter((u) => visibleIds.has(u.id))
    : units;

  const positions = visibleIds ? [...new Set(visible.map(column))].sort() : [];
  const levels = new Set(visible.map((u) => u.floor));
  const floors = Map.groupBy(
    visibleIds
      ? units.filter(
          (u) => levels.has(u.floor) && positions.includes(column(u)),
        )
      : units,
    (u) => u.floor,
  );
  const columns =
    positions.length ||
    Math.max(1, ...Array.from(floors.values(), (row) => row.length));
  const width = Math.max(45, ...visible.map((u) => u.no.length * 9 + 8));
  return (
    <div
      data-room-matrix=""
      className={
        surfaceClasses +
        ' tw:min-h-0 tw:overscroll-x-contain tw:overflow-auto tw:[scroll-padding-inline-start:--spacing(10.75)] tw:[scroll-snap-type:x_proximity] tw:pl-0 tw:pr-sm tw:py-md'
      }
    >
      <div
        className={'' + roomsStyle + ' tw:m-0 tw:min-w-full'}
        style={{
          width: 35 + columns * (width + 8),
          gridTemplateColumns:
            '35px repeat(' + columns + ',minmax(' + width + 'px,1fr))',
        }}
      >
        {Array.from(floors, ([floor, row], i) => {
          const keys = row
            .map((u) => u.id)
            .filter((id) => !visibleIds || visibleIds.has(id));
          return (
            <div
              key={floorLabel(floor)}
              className=""
              style={{ display: 'contents' }}
            >
              <small
                className="tw:sticky tw:left-0 tw:pl-1.5 tw:z-1 tw:bg-surface tw:self-stretch tw:flex tw:items-center tw:justify-center tw:shadow-floor tw:text-micro tw:font-semibold tw:tabular-nums"
                style={{ gridColumn: 1, gridRow: i + 1 }}
              >
                {onFloor ? (
                  <button
                    className="tw:focus-visible:-outline-offset-3 tw:min-w-0 tw:w-7.25 tw:p-0 tw:not-aria-[pressed=false]:text-accent"
                    type="button"
                    aria-label={'选择第 ' + floor + ' 层'}
                    aria-pressed={
                      keys.every((id) => selected.includes(id))
                        ? true
                        : keys.some((id) => selected.includes(id))
                          ? 'mixed'
                          : false
                    }
                    onClick={() => onFloor(keys)}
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
                  className="tw:flex-col tw:gap-0.5 tw:self-stretch tw:bg-(--tone) tw:text-(color:--solid) tw:whitespace-nowrap tw:px-0 tw:py-0.75 tw:text-body-size tw:rounded-button tw:font-semibold tw:[scroll-snap-align:none_start] tw:[scroll-margin-block-start:calc(var(--room-top)_+_var(--hit))] tw:focus-visible:-outline-offset-3 tw:relative tw:disabled:opacity-45 tw:disabled:bg-track tw:disabled:text-secondary tw:aria-pressed:shadow-chosen tw:aria-pressed:after:content-['✓'] tw:after:absolute tw:after:top-px tw:after:right-px tw:after:rounded-full tw:after:w-3.5 tw:after:leading-3.5 tw:after:bg-accent tw:after:text-inverse tw:after:text-badge"
                  data-room-cell=""
                  data-tone={u.tone}
                  disabled={visibleIds && !visibleIds.has(u.id)}
                  style={{
                    gridColumn:
                      (visibleIds ? positions.indexOf(column(u)) : j) + 2,
                    gridRow: i + 1,
                  }}
                  aria-pressed={onFloor ? selected.includes(u.id) : undefined}
                  aria-label={[u.no, labels[u.tone], u.markers]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => onPick(u)}
                >
                  {u.no}
                  <RoomMarkers markers={u.markers} />
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
const roomsStyle =
  'tw:grid tw:grid-cols-[--spacing(7.5)_repeat(4,1fr)] tw:gap-sm tw:items-center';

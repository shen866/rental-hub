import { useRef, useEffect, useState } from 'react';
import { roomColumns } from './placement';
import { clsx } from 'clsx';
import { RoomMarkers } from './RoomMarkers';
import { surfaceClasses } from '@rental-hub/ui/styles';

import {
  floorLabel,
  roomStatusLabels as labels,
  type Unit,
} from './roomMatrix';
import styles from './Matrix.module.css';

/** 交互房态矩阵。批量选择时保留同列不可选房间的占位。 */
export function Matrix({
  units,
  onPick,
  selection,
  dimmed,
}: {
  units: Unit[];
  dimmed?: ReadonlySet<string>;
  onPick: (unit: Unit) => void;
  selection?: {
    onFloor: (ids: string[]) => void;
    visibleIds?: Set<string>;
    selected: string[];
  };
}) {
  const { visibleIds, selected = [], onFloor } = selection ?? {};
  const unavailable = (id: string) =>
    dimmed?.has(id) || (!!visibleIds && !visibleIds.has(id));
  const visible = visibleIds
    ? units.filter((u) => visibleIds.has(u.id))
    : units;

  const scroller = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el || selection) return;
    const observer = new ResizeObserver(() =>
      setOverflow(el.scrollWidth > el.clientWidth + 1),
    );
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [selection]);
  const placement = visibleIds ? roomColumns(units) : undefined;
  const column = (u: Unit) => placement?.get(u) ?? '';
  const positions = visibleIds
    ? [...new Set(visible.map(column))].sort((a, b) =>
        a.localeCompare(b, 'zh-CN', { numeric: true }),
      )
    : [];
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
  // 速览的隐式列宽仅依赖卡片可用宽度。批量管理按真实列号排布，保留缺房位置。
  const desktopCellLimit = 112;
  const width = Math.max(45, ...visible.map((u) => u.no.length * 9 + 8));
  const floorWidth = !selection || levels.has(null) ? 48 : 35;
  return (
    <>
      <div
        ref={scroller}
        style={{ scrollPaddingInlineStart: floorWidth + 8 }}
        data-room-matrix=""
        className={clsx(
          surfaceClasses,
          !selection && 'tw:@container',
          'tw:min-h-0 tw:pl-0 tw:pr-sm tw:py-md',
          'tw:overscroll-x-contain tw:overflow-auto',
          'tw:[scroll-snap-type:x_proximity]',
        )}
      >
        <div
          className={clsx(
            'tw:grid tw:gap-sm tw:items-center',
            selection ? 'tw:auto-rows-13' : 'tw:auto-rows-16',
            selection
              ? 'tw:max-desktop:min-w-full tw:desktop:min-w-[min(100%,var(--room-grid-limit))]'
              : [
                  'tw:w-max tw:min-w-full tw:[--slots:4] tw:@xs:[--slots:5] tw:@xl:[--slots:6] tw:@2xl:[--slots:7] tw:@3xl:[--slots:8]',
                  'tw:auto-cols-[clamp(var(--hit),calc((100cqi_-_var(--floor-width))/var(--slots)_-_var(--sm)),--spacing(26))]',
                ],
          )}
          style={
            selection
              ? {
                  ...{
                    '--room-grid-limit':
                      floorWidth + columns * desktopCellLimit + 'px',
                  },
                  width: floorWidth + columns * (width + 8),
                  gridTemplateColumns: `${floorWidth}px repeat(${columns},minmax(${width}px,1fr))`,
                }
              : {
                  ...{ '--floor-width': floorWidth + 'px' },
                  gridTemplateColumns: 'var(--floor-width)',
                }
          }
        >
          {Array.from(floors, ([floor, row], i) => {
            const keys = row.map((u) => u.id).filter((id) => !unavailable(id));
            return (
              <div key={floorLabel(floor)} className="tw:contents">
                <small
                  className={clsx(
                    'tw:sticky tw:left-0 tw:z-1 tw:self-stretch tw:flex tw:items-center tw:justify-center',
                    'tw:pl-1.5',
                    'tw:bg-surface tw:shadow-floor',
                    'tw:text-micro tw:font-semibold tw:tabular-nums',
                  )}
                  style={{ gridColumn: 1, gridRow: i + 1 }}
                >
                  {onFloor ? (
                    <button
                      className={clsx(
                        'tw:focus-visible:-outline-offset-3',
                        'tw:min-w-0 tw:w-full tw:p-0',
                        'tw:not-aria-[pressed=false]:text-accent',
                      )}
                      type="button"
                      aria-label={
                        floor === null
                          ? '选择未分层房间'
                          : '选择第 ' + floor + ' 层'
                      }
                      aria-pressed={
                        keys.every((id) => selected.includes(id))
                          ? true
                          : keys.some((id) => selected.includes(id))
                            ? 'mixed'
                            : false
                      }
                      disabled={!keys.length}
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
                    className={clsx(
                      'tw:flex-col tw:gap-0.5 tw:self-stretch tw:relative',
                      'tw:bg-(--tone) tw:rounded-button tw:[scroll-snap-align:none_start]',
                      'tw:[scroll-margin-block-start:calc(var(--room-top)_+_var(--hit))]',
                      'tw:text-(color:--solid) tw:wrap-anywhere tw:min-w-0 tw:tabular-nums tw:text-body-size tw:font-semibold',
                      'tw:p-0 tw:leading-none',
                      'tw:focus-visible:-outline-offset-3',
                      'tw:disabled:opacity-45 tw:disabled:bg-track tw:disabled:text-secondary',
                      styles.cell,
                      'tw:aria-pressed:shadow-chosen',
                    )}
                    data-room-cell=""
                    data-tone={u.tone}
                    disabled={unavailable(u.id)}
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
                    <span
                      className="tw:max-w-full tw:truncate tw:shrink-0"
                      title={u.no}
                    >
                      {u.no}
                    </span>
                    {!selection && (
                      <span className="tw:text-micro tw:font-medium tw:leading-tight">
                        {labels[u.tone]}
                      </span>
                    )}
                    <RoomMarkers markers={u.markers} compact />
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {!selection && overflow && (
        <small className="tw:text-center">左右滑动查看更多房间</small>
      )}
    </>
  );
}

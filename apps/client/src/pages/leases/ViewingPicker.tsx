import { clsx } from 'clsx';
import { useState } from 'react';
import {
  floorButtonClasses,
  pickerStyle,
  resultsStyle,
} from '../../components/business/styles';
import {
  byFloorAndNumber,
  PickerSearch,
  usePickerSearch,
  type PickerProps,
} from '../../components/business';
import { lineClasses, stickyGroupClasses } from '../../components/ui/styles';
import { Button, Empty, GroupBar } from '../../components/ui';
import { FilterTrigger } from './FilterTrigger';
import { RentalMatrix } from './RentalMatrix';
import { initial, matchesViewing, release, type Candidate } from './viewing';
import { ViewingFilter } from './ViewingFilter';
import styles from './ViewingPicker.module.css';
/** 带看默认只显示可出租房间，应用意向条件后再按公寓和楼层展示。 */
export function ViewingPicker({
  initialQuery,
  disabled,
  singleApartment,
  items,
  today,
  selected,
  onSelect,
}: Pick<
  PickerProps<Candidate>,
  'items' | 'selected' | 'disabled' | 'singleApartment' | 'initialQuery'
> & { today: string; onSelect: (ids: string[]) => void }) {
  const state = usePickerSearch(items, initialQuery);
  const { body, reset, scoped, query } = state;

  const [criteria, set] = useState({ ...initial, status: '可出租' });
  const [open, show] = useState(false);
  const filtered = scoped
    .filter(
      (r) =>
        (r.apartment + r.no).includes(query.trim()) &&
        matchesViewing(r, criteria, today),
    )
    .sort(byFloorAndNumber);
  /** 标明退房或到期提示，避免把尚在出租的房间当作空房。 */
  function cell(r: Candidate) {
    const hint = release(r, today);
    const active = selected.includes(r.id);
    return (
      <Button
        appearance="plain"
        key={r.id}
        disabled={disabled}
        aria-pressed={active}
        className={clsx(
          floorButtonClasses,
          'tw:hover:shadow-hover-cell',
          hint
            ? 'tw:py-1.25 tw:bg-reserved-bg tw:text-reserved-fg'
            : 'tw:text-vacant-fg tw:bg-vacant-bg',
        )}
        onClick={() => onSelect([r.id])}
      >
        <b>{r.no}</b>
        {(!singleApartment || r.rent != null) && (
          <small>
            {!r.rent ? '待定价' : '¥' + r.rent.toLocaleString('en-US')}
          </small>
        )}
        {hint && <span className="tw:text-fine tw:tabular-nums">{hint}</span>}
      </Button>
    );
  }
  return (
    <div
      data-drawer-picker=""
      className={clsx(pickerStyle, singleApartment && styles.singleApartment)}
    >
      <PickerSearch
        state={state}
        placeholder="公寓或房号"
        singleApartment={singleApartment}
      >
        <FilterTrigger inline open={() => show(true)} />
      </PickerSearch>
      {singleApartment && (
        <div
          className={clsx(
            lineClasses,
            'tw:py-sm tw:px-md tw:text-caption tw:text-vacant-fg',
          )}
        >
          <b>可出租 {filtered.filter((r) => !release(r, today)).length}</b>
          <b className="tw:text-reserved-fg">
            即将退租 {filtered.filter((r) => release(r, today)).length}
          </b>
        </div>
      )}
      <div className={resultsStyle} ref={body}>
        {!filtered.length && <Empty>没有符合条件的房间</Empty>}
        {Array.from(
          Map.groupBy(filtered, (r) => r.apartmentId),
          ([id, rows]) => {
            const groups = Array.from(Map.groupBy(rows, (r) => r.floor));

            return (
              <section key={id} className={stickyGroupClasses}>
                <GroupBar
                  title={rows[0].apartment}
                  count={rows.length + ' 间'}
                />
                <RentalMatrix groups={groups} cell={cell} />
              </section>
            );
          },
        )}
      </div>
      {open && (
        <ViewingFilter
          today={today}
          criteria={criteria}
          items={scoped}
          apply={(v) => {
            set(v);
            reset();
          }}
          close={() => show(false)}
        />
      )}
    </div>
  );
}

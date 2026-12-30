import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { compareFloors, floorName } from './roomSelection';
import { useState } from 'react';
import { Choice } from '../../ui/Choice/Choice';
import { flatButtonClasses } from '../../ui/controlStyles';
import { Empty } from '../../ui/Empty';
import { StickyGroup } from '../../ui/StickyGroup';
import { PickerSearch } from './PickerSearch';
import {
  byFloorAndNumber,
  pickerStyle,
  resultsStyle,
  usePickerSearch,
} from './usePickerSearch';
export type PickerItem = {
  id: string;
  no: string;
  apartmentId: string;
  apartment: string;
  floor: string;
  disabled?: boolean;
  hint?: string;
};

export type PickerProps<T extends PickerItem = PickerItem> = {
  filterFloors?: boolean;
  hidden?: boolean;
  placeholder?: string;
  searchText?: (item: T) => string;
  detail?: (item: T) => ReactNode;
  summary?: (count: number) => ReactNode;
  empty?: string;
  unit?: string;
  disabled?: boolean;
  initialQuery?: string;
  singleApartment?: boolean;
  items: T[];

  selected: string[];
  onSelect: (id: string) => void;
  onApartmentChange?: (id: string) => void;
};

/** 只按稳定 ID 选中，筛选和重排不改变已选对象。 */
export function Picker<T extends PickerItem>({
  initialQuery,
  disabled,
  singleApartment,
  filterFloors,
  hidden,
  placeholder = '公寓或房号',
  searchText,
  detail,
  summary,
  empty = '没有符合条件的房间',
  unit = '间',
  items,

  selected,
  onSelect,
  onApartmentChange,
}: PickerProps<T>) {
  const state = usePickerSearch(items, initialQuery);
  const { body, reset, scoped, query } = state;
  const [requestedFloor, setFloor] = useState('');
  const floor = scoped.some((r) => r.floor === requestedFloor)
    ? requestedFloor
    : '';
  const filtered = scoped
    .filter(
      (r) =>
        (r.apartment + r.no + (searchText?.(r) ?? ''))
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        (!floor || floor === r.floor),
    )
    .sort(byFloorAndNumber);
  /** 仅上报点击的候选，由调用方决定如何更新选中集合。 */
  function cell(r: T) {
    const active = selected.includes(r.id);

    return (
      <button
        type="button"
        key={r.id}
        className={clsx(
          'tw:min-h-submit tw:py-xs tw:px-0.5',
          'tw:gap-px tw:flex-col',
          'tw:leading-[1.25] tw:wrap-anywhere',
          'tw:rounded-button tw:bg-surface tw:border tw:border-solid tw:border-divider',
          'tw:aria-pressed:bg-selected tw:aria-pressed:border-accent tw:aria-pressed:text-accent',
        )}
        disabled={disabled || r.disabled}
        aria-pressed={active}
        onClick={() => onSelect(r.id)}
      >
        <b>{r.no}</b>
        {detail?.(r)}
      </button>
    );
  }
  return (
    <div
      hidden={hidden}
      data-drawer-picker=""
      className={clsx(pickerStyle, 'tw:when-hidden:hidden')}
    >
      <PickerSearch
        state={state}
        placeholder={placeholder}
        singleApartment={singleApartment}
        onApartmentChange={(id) => {
          setFloor('');
          onApartmentChange?.(id);
        }}
      >
        {filterFloors && (
          <Choice
            label="筛选楼层"
            value={floor}
            onChange={(v) => {
              setFloor(v);
              reset();
            }}
            options={[
              { value: '', label: '全部楼层' },
              ...Array.from(
                [...new Set(scoped.map((r) => r.floor))].sort(compareFloors),
                (value) => ({
                  value,
                  label: floorName(value),
                }),
              ),
            ]}
          />
        )}
      </PickerSearch>
      <div className={resultsStyle} ref={body}>
        {summary?.(filtered.length)}
        {!filtered.length && <Empty>{empty}</Empty>}
        {Array.from(
          [...Map.groupBy(filtered, (r) => r.apartmentId)].sort(([a], [b]) =>
            (state.apartments.get(a) ?? '').localeCompare(
              state.apartments.get(b) ?? '',
              'zh-CN',
              { numeric: true },
            ),
          ),
          ([id, rows]) => {
            const groups = Array.from(Map.groupBy(rows, (r) => r.floor));
            return groups.map(([f, units]) => (
              <StickyGroup
                key={id + '-' + f}
                title={
                  <>
                    {rows[0].apartment}
                    {f && ' · ' + floorName(f)}
                  </>
                }
                count={
                  <>
                    {units.length} {unit}
                  </>
                }
              >
                <div
                  className={clsx(
                    'tw:gap-1.5 tw:mb-xs',
                    'tw:grid-cols-[repeat(auto-fill,minmax(--spacing(15),1fr))]',
                    signRoomsStyle,
                  )}
                >
                  {units.map(cell)}
                </div>
              </StickyGroup>
            ));
          },
        )}
      </div>
    </div>
  );
}
const signRoomsStyle = clsx(flatButtonClasses, 'tw:grid');

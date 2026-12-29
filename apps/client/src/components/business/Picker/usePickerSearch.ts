import { compareFloors } from './roomSelection';
import { useRef, useState } from 'react';
import type { PickerItem } from './Picker';
export function toggle(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value];
}

/** 搜索和切换公寓后回到候选列表顶部，保留当前已选项。 */
export function usePickerSearch<T extends PickerItem>(
  items: T[],
  initialQuery = '',
  initialApartment = '',
) {
  const [query, search] = useState(initialQuery);
  const [requested, choose] = useState(initialApartment);
  const apt = items.some((r) => r.apartmentId === requested) ? requested : '';
  const body = useRef<HTMLDivElement>(null);
  const scoped = items.filter((r) => !apt || r.apartmentId === apt);
  const apartments = new Map(items.map((r) => [r.apartmentId, r.apartment]));
  function reset() {
    body.current?.scrollTo(0, 0);
  }
  return { query, search, apt, choose, body, scoped, apartments, reset };
}
export function byFloorAndNumber(a: PickerItem, b: PickerItem) {
  return (
    compareFloors(a.floor, b.floor) ||
    a.no.localeCompare(b.no, 'zh', { numeric: true })
  );
}
export const pickerStyle =
  'tw:flex tw:flex-col tw:min-w-0 tw:max-h-[min(66dvh,var(--picker-height))] tw:bg-page';
export const resultsStyle =
  'tw:overflow-auto tw:overscroll-contain tw:px-(--panel-x) tw:pb-md';

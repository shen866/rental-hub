import type { Criteria } from '../leases/viewing';
import type { InventoryRow } from './InventoryCard';

export const quickStatuses = ['空房', '将退房'];
export const roomStatuses = [
  ...quickStatuses,
  '已预订',
  '在租',
  '维修中',
  '全部空置',
];
export type RoomFilter = {
  statuses: string[];
  floors: string[];
  query: string;
  criteria: Criteria;
};
export const floorName = (floor: number | null) =>
  floor == null ? '未分层' : floor + ' 层';
export function quickSelected(statuses: string[]) {
  return (
    statuses.length === quickStatuses.length &&
    quickStatuses.every((s) => statuses.includes(s))
  );
}
export function matchesStatus(r: InventoryRow, statuses: string[]) {
  return (
    !statuses.length ||
    statuses.some((s) => {
      switch (s) {
        case '空房':
          return r.available;
        case '将退房':
          return r.tone === 'leaving' && !r.reserved;
        case '已预订':
          return r.reserved;
        case '在租':
          return r.occupied;
        case '全部空置':
          return r.vacant;
        default:
          return r.badge === s;
      }
    })
  );
}
export function onFloor(r: InventoryRow, floors: string[]) {
  return !floors.length || floors.includes(floorName(r.floor));
}
export function matchesLocation(
  r: InventoryRow,
  { floors, query }: RoomFilter,
) {
  const term = query.trim().toLowerCase();
  return (
    onFloor(r, floors) &&
    (!term ||
      [r.apartment + ' · ' + r.no, r.no + ' · ' + r.apartment].some((text) =>
        text.toLowerCase().includes(term),
      ))
  );
}
export function attributeTags({ layout, direction, rent, area }: Criteria) {
  const range = (pair: string[], unit: string) =>
    pair.some(Boolean)
      ? (pair[0] || '0') + '–' + (pair[1] || '不限') + unit
      : '';
  return [...layout, ...direction, range(rent, '元'), range(area, '㎡')].filter(
    Boolean,
  );
}

import { useState } from 'react';
import { TextInput } from '@rental-hub/ui';
import { ViewingFilter } from '../leases/ViewingFilter';
import { FilterOptions } from '../leases/FilterOptions';
import type { InventoryRow } from './InventoryCard';
import {
  floorName,
  matchesLocation,
  matchesStatus,
  roomStatuses,
  type RoomFilter,
} from './inventoryFilters';

export function InventoryFilter({
  value,
  rooms,
  apply,
  close,
  pending,
}: {
  value: RoomFilter;
  rooms: InventoryRow[];
  apply: (v: RoomFilter) => void;
  close: () => void;
  pending: boolean;
}) {
  const [draft, set] = useState(value);
  const floors = Array.from(new Set(rooms.map((r) => r.floor)))
    .sort((a, b) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : b - a))
    .map(floorName);
  const extra = Array.from(
    new Set(
      rooms
        .filter((r) => r.tone === 'inactive' || r.tone === 'unknown')
        .map((r) => r.badge),
    ),
  );
  const candidates = rooms.filter(
    (r) => matchesLocation(r, draft) && matchesStatus(r, draft.statuses),
  );
  return (
    <ViewingFilter
      criteria={value.criteria}
      pending={pending}
      items={rooms}
      candidates={candidates}
      close={close}
      reset={() => set({ ...value, statuses: [], floors: [], query: '' })}
      apply={(criteria) => apply({ ...draft, criteria })}
    >
      <TextInput
        aria-label="搜索公寓或房号"
        placeholder="公寓或房号"
        value={draft.query}
        onChange={(e) => set({ ...draft, query: e.target.value })}
      />
      <FilterOptions
        title="房间状态"
        all="全部房态"
        options={[...roomStatuses, ...extra]}
        values={draft.statuses}
        change={(statuses) => set({ ...draft, statuses })}
      />
      <FilterOptions
        title="楼层"
        all="全部楼层"
        options={floors}
        values={draft.floors}
        change={(floors) => set({ ...draft, floors })}
      />
    </ViewingFilter>
  );
}

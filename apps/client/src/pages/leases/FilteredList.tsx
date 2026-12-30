import type { WorkspaceLeasesQueryDtoView } from '@rental-hub/api-client';
import { useState } from 'react';
import { Button, Flex, SearchField } from '../../components/ui';
import { type LeaseSelection } from './LeaseDetails';
import { LeaseList } from './LeaseList';
import { views } from './leaseViews';
import { useLeaseRows } from './useLeaseRows';

/** 筛选和分页均由当前公寓组合内的后端聚合完成。 */
export function FilteredList({
  apartmentId,
  view,
  change,
  select,
}: {
  apartmentId: string;
  view: keyof typeof views;
  change: (key: WorkspaceLeasesQueryDtoView) => void;
  select: (row: LeaseSelection) => void;
}) {
  const [keyword, search] = useState('');
  const query = useLeaseRows(view, keyword, apartmentId);

  return (
    <>
      <SearchField
        aria-label="查找租约"
        value={keyword}
        placeholder="搜索租客、公寓或房号"
        onChange={search}
      />
      <Flex align="center" justify="space-between" gap="sm" wrap>
        {Object.entries({
          URGENT: '近期到期',
          CHECKOUT: '待退房',
          ALL: '全部租约',
        }).map(([key, name]) => (
          <Button
            key={key}
            appearance="link"
            aria-pressed={view === key}
            onClick={() => change(key as WorkspaceLeasesQueryDtoView)}
          >
            {name}
          </Button>
        ))}
      </Flex>
      <LeaseList
        reset={keyword.trim() ? () => search('') : undefined}
        query={query}
        title={views[view]}
        select={select}
      />
    </>
  );
}

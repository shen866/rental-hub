import { clsx } from 'clsx';
import { searchInputClasses } from '../../components/ui/styles';
import {
  Button,
  Flex,
  SearchField,
  StickyToolbar,
  Toggle,
} from '../../components/ui';
import { type BillRange } from './BillFilter';

/** 未收开关与筛选条件独立，保持同一组入口。 */
export function BillToolbar({
  query,
  search,
  onlyDue,
  toggle,
  filter,
  edit,
  charge,
  flows,
}: {
  query: string;
  search: (q: string) => void;
  onlyDue: boolean;
  toggle: (v: boolean) => void;
  filter?: BillRange;
  edit: () => void;
  charge?: () => void;
  flows: () => void;
}) {
  return (
    <StickyToolbar className="tw:flow-root tw:[--toolbar-bottom:0]">
      <Flex className="tw:gap-2.5">
        <SearchField
          aria-label="搜索账单"
          value={query}
          placeholder="搜索租客、公寓或房号"
          onChange={search}
          className={searchInputClasses}
        />
        {charge && (
          <Button
            appearance="soft"
            icon="Add"
            className={clsx(
              'tw:gap-1.25',
              'tw:px-md tw:min-h-hit',
              'tw:leading-[1.3] tw:whitespace-nowrap',
              'tw:[&_svg]:block tw:[&_svg]:flex-none',
            )}
            onClick={charge}
          >
            临时收费
          </Button>
        )}
      </Flex>
      <div className="tw:my-xs tw:flex tw:items-center tw:gap-md tw:justify-between">
        <Toggle
          className="tw:min-w-0 tw:text-label tw:p-0"
          checked={onlyDue}
          onChange={toggle}
          label={onlyDue ? '只看未收' : '全部账单'}
        />
        <Button
          className="tw:gap-xs tw:p-0 tw:min-w-0"
          appearance="link"
          onClick={edit}
        >
          {filter ? '已筛选' : '筛选'}
        </Button>
        <Button
          className="tw:gap-xs tw:p-0 tw:min-w-0"
          appearance="link"
          onClick={flows}
        >
          收支流水
        </Button>
      </div>
    </StickyToolbar>
  );
}

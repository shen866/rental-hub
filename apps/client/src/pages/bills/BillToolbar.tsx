import { searchInputClasses } from '../../components/ui/styles';
import {
  Button,
  Flex,
  SearchField,
  StickyToolbar,
  Toggle,
} from '../../components/ui';
import { type BillRange } from './BillFilter';

/** 查询条件和账单操作分行展示。 */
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
      <Flex align="center" gap="md" className="tw:max-phone-wide:gap-sm">
        <SearchField
          aria-label="搜索账单"
          value={query}
          placeholder="搜索账单"
          aria-description="可搜索租客、公寓或房号"
          onChange={search}
          className={searchInputClasses}
        />
        <Toggle
          className="tw:shrink-0 tw:text-label tw:p-0"
          checked={onlyDue}
          onChange={toggle}
          label={onlyDue ? '只看未收' : '全部账单'}
        />
        <Button
          className="tw:gap-xs tw:p-0 tw:shrink-0 tw:min-h-hit"
          appearance="link"
          icon="Filter"
          onClick={edit}
        >
          {filter ? '已筛选' : '筛选'}
        </Button>
      </Flex>
      <div className="tw:mt-sm tw:mb-md tw:grid tw:grid-flow-col tw:auto-cols-fr tw:gap-sm">
        {charge && (
          <Button
            appearance="soft"
            icon="Add"
            className="tw:min-h-hit"
            onClick={charge}
          >
            临时收费
          </Button>
        )}
        <Button
          appearance="soft"
          icon="Flow"
          className="tw:min-h-hit"
          onClick={flows}
        >
          收支流水
        </Button>
      </div>
    </StickyToolbar>
  );
}

import {
  Button,
  Choice,
  SearchField,
  StickyToolbar,
} from '../../components/ui';

/** 流水的文字查询、收支类型和区间筛选。 */
export function FlowTools({
  query,
  search,
  kind,
  choose,
  filtered,
  edit,
  add,
}: {
  query: string;
  search: (v: string) => void;
  kind: string;
  choose: (v: string) => void;
  filtered: boolean;
  edit: () => void;
  add?: () => void;
}) {
  return (
    <>
      {' '}
      <div className="tw:flex tw:justify-between tw:items-center tw:my-3.5 tw:flex-wrap tw:gap-md">
        <h3>收支流水</h3>
        <Button
          icon="Filter"
          appearance="link"
          className="tw:min-h-hit"
          onClick={edit}
        >
          {filtered ? '已筛选' : '筛选'}
        </Button>
        {add && (
          <Button
            appearance="soft"
            className="tw:min-h-hit"
            icon="Add"
            onClick={add}
          >
            登记支出
          </Button>
        )}
      </div>
      <StickyToolbar className="tw:grid tw:grid-cols-2 tw:gap-md tw:mb-3.5">
        <SearchField
          placeholder="公寓、房间或交易摘要"
          aria-label="公寓、房间或交易摘要"
          value={query}
          onChange={search}
        />
        <Choice
          label="收支类型"
          value={kind}
          options={['全部收支', '收入', '支出'].map((value) => ({
            value,
            label: value,
          }))}
          onChange={choose}
        />
      </StickyToolbar>
    </>
  );
}

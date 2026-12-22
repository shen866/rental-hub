import { Choice, SearchField, StickyToolbar } from '../../components/ui';

/** 押金列表共享吸顶筛选，状态码由各数据源提供。 */
export function DepositFilters({
  query,
  search,
  value,
  options,
  change,
}: {
  query: string;
  search: (s: string) => void;
  value: string;
  options: { label: string; value: string }[];
  change: (key: string) => void;
}) {
  return (
    <StickyToolbar
      padded={false}
      background="surface"
      layer={2}
      className="tw:grid tw:grid-cols-2 tw:gap-md tw:py-sm"
    >
      <SearchField
        aria-label="查找押金"
        placeholder="租客或房号"
        value={query}
        onChange={search}
      />
      <Choice
        label="押金状态"
        value={value}
        options={options}
        onChange={change}
      />
    </StickyToolbar>
  );
}

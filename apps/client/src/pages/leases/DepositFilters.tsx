import { Choice, SearchField, StickyToolbar } from '../../components/ui';

/** 押金列表共享吸顶筛选，状态码由各数据源提供。 */
export function DepositFilters({
  apartment,
  apartments,
  choose,
  query,
  search,
  value,
  options,
  change,
}: {
  apartment: string;
  apartments: { value: string; label: string }[];
  choose: (id: string) => void;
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
      className="tw:grid tw:grid-cols-2 tw:gap-sm tw:py-sm"
    >
      <SearchField
        className="tw:col-span-full"
        aria-label="查找押金"
        placeholder="租客或房号"
        value={query}
        onChange={search}
      />
      <Choice
        label="筛选公寓"
        value={apartment}
        options={[{ label: '全部公寓', value: '' }, ...apartments]}
        onChange={choose}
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

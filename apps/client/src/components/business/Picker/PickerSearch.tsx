import { type ReactNode } from 'react';
import { Choice } from '../../ui/Choice/Choice';
import { SearchField } from '../../ui/SearchField';

/**
 * 选房筛选栏。提供关键词搜索、公寓范围选择，楼层等额外条件由 children 或调用方提供。
 * state 来自 usePickerSearch，单公寓时传 singleApartment 省略范围选择。
 *
 * @example
 * ```tsx
 * <PickerSearch state={picker} placeholder="公寓或房号" />
 * ```
 */
export function PickerSearch({
  state,
  placeholder,
  singleApartment,
  onApartmentChange,
  children,
}: {
  state: {
    query: string;
    search: (value: string) => void;
    apt: string;
    choose: (value: string) => void;
    apartments: ReadonlyMap<string, string>;
    reset: () => void;
  };
  placeholder: string;
  singleApartment?: boolean;
  onApartmentChange?: () => void;
  children?: ReactNode;
}) {
  const { query, search, apt, choose, apartments, reset } = state;
  return (
    <div
      data-drawer-filters=""
      className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(--spacing(21.5),1fr)] tw:gap-sm tw:pt-md tw:px-lg tw:bg-surface tw:[&:has([aria-haspopup=dialog]:last-child:not([aria-expanded]))]:grid-cols-[minmax(0,1fr)_minmax(--spacing(23),1fr)_auto] tw:[&_[aria-expanded]]:text-label tw:[&_[aria-expanded]]:px-1.5 tw:[&:has([aria-expanded]+[aria-expanded])_input]:[grid-column:1/-1]"
    >
      <SearchField
        placeholder={placeholder}
        aria-label={'搜索' + placeholder}
        value={query}
        onChange={(value) => {
          search(value);
          reset();
        }}
      />
      {!singleApartment && (
        <Choice
          label="筛选公寓"
          options={[
            { value: '', label: '全部公寓' },
            ...Array.from(apartments, ([value, label]) => ({ value, label })),
          ]}
          value={apt}
          onChange={(v) => {
            choose(v);
            onApartmentChange?.();
            reset();
          }}
        />
      )}
      {children}
    </div>
  );
}

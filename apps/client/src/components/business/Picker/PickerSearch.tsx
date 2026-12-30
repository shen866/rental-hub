import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { Choice } from '../../ui/Choice/Choice';
import { SearchField } from '../../ui/SearchField';
import styles from './PickerSearch.module.css';

/**
 * 选房筛选栏。默认提供关键词搜索，可用 primaryFilter 替换搜索框。公寓范围选择由组件提供，楼层等额外条件由 children 或调用方提供。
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
  primaryFilter,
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
  primaryFilter?: ReactNode;
  singleApartment?: boolean;
  onApartmentChange?: (id: string) => void;
  children?: ReactNode;
}) {
  const { query, search, apt, choose, apartments, reset } = state;
  return (
    <div
      data-drawer-filters=""
      className={clsx(
        styles.filters,
        'tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(--spacing(21.5),1fr)] tw:gap-sm',
        'tw:pt-md tw:px-lg',
        'tw:bg-surface',
      )}
    >
      {primaryFilter ?? (
        <SearchField
          placeholder={placeholder}
          aria-label={'搜索' + placeholder}
          value={query}
          onChange={(value) => {
            search(value);
            reset();
          }}
        />
      )}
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
            onApartmentChange?.(v);
            reset();
          }}
        />
      )}
      {children}
    </div>
  );
}

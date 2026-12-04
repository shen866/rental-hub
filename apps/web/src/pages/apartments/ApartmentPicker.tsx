import { InfiniteScroll } from 'antd-mobile';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  apartmentsControllerSearchOptions,
  getApartmentsControllerSearchOptionsQueryKey,
  useApartmentsControllerGetById,
} from '@rental-hub/api-client';
import { useDeferredValue, useState } from 'react';
import EntityPicker from '../../components/EntityPicker/EntityPicker';

/** 打开后从服务端搜索公寓，滚动追加结果并保留已选公寓名称。 */
export default function ApartmentPicker({
  value = '',
  onChange,
  clearable = false,
  title = '公寓',
  triggerVariant,
}: {
  value?: string;
  onChange?: (id: string) => void;
  clearable?: boolean;
  title?: string;
  triggerVariant?: 'text';
}) {
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');
  const keyword = useDeferredValue(search);
  const updating = keyword !== search;
  const params = { keyword: keyword || undefined };
  const list = useInfiniteQuery({
    queryKey: getApartmentsControllerSearchOptionsQueryKey(params),
    initialPageParam: '',
    queryFn: ({
      pageParam,
      signal,
    }: {
      pageParam: string;
      signal: AbortSignal;
    }) =>
      apartmentsControllerSearchOptions(
        { ...params, cursor: pageParam || undefined },
        { signal },
      ),
    getNextPageParam: ({ data }) => data.nextCursor,
    enabled: visible && !updating,
  });
  const options = updating
    ? []
    : (list.data?.pages.flatMap(({ data }) => data.items) ?? []).map(
        ({ id, name }) => ({
          value: id,
          label: name,
        }),
      );
  const [picked, setPicked] = useState<(typeof options)[number]>();
  const listed =
    options.some((item) => item.value === value) || picked?.value === value;
  const selected = useApartmentsControllerGetById(value, {
    query: { enabled: !!value && !listed },
  });

  return (
    <EntityPicker
      title={title}
      searchPlaceholder="搜索公寓名称"
      placeholder={clearable ? '全部公寓' : '选择公寓'}
      clearable={clearable}
      triggerVariant={triggerVariant}
      options={options}
      value={value ? [value] : []}
      selectedOption={
        value
          ? picked?.value === value
            ? picked
            : {
                value,
                label: (selected.data?.data || undefined)?.name ?? '已选公寓',
              }
          : undefined
      }
      onChange={([id]) => {
        setPicked(options.find((option) => option.value === id));
        onChange?.(id ?? '');
      }}
      onSearch={setSearch}
      onVisibilityChange={setVisible}
      loading={updating || list.isLoading}
      error={list.isFetchNextPageError ? null : list.error}
      onRetry={() => void list.refetch()}
      listFooter={
        visible &&
        options.length > 0 && (
          <InfiniteScroll
            key={keyword}
            hasMore={list.hasNextPage}
            loadMore={async () => {
              await list.fetchNextPage({
                cancelRefetch: false,
                throwOnError: true,
              });
            }}
          />
        )
      }
    />
  );
}

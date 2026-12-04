import { InfiniteScroll } from 'antd-mobile';
import {
  apartmentsControllerListOptions,
  getApartmentsControllerListOptionsQueryKey,
  useApartmentsControllerGetById,
} from '@rental-hub/api-client';
import { useState } from 'react';
import EntityPicker from '../../components/EntityPicker/EntityPicker';
import useCardList from '../../hooks/useCardList';

const PAGE_SIZE = 30;

/** 按名称搜索公寓，并保留从旧页面带入的公寓名称。 */
export default function WorkOrderApartmentPicker({
  value = '',
  onChange,
  clearable = false,
}: {
  value?: string;
  onChange?: (id: string) => void;
  clearable?: boolean;
}) {
  const [keyword, setKeyword] = useState('');
  const list = useCardList(
    apartmentsControllerListOptions,
    getApartmentsControllerListOptionsQueryKey,
    { keyword: keyword || undefined, pageSize: PAGE_SIZE },
  );
  const options = (list.data?.data.items ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const listed = options.some((item) => item.value === value);
  const selected = useApartmentsControllerGetById(value, {
    query: { enabled: !!value && !listed && !list.isLoading },
  });
  const apartment = selected.data?.data;

  return (
    <EntityPicker
      title="公寓"
      placeholder={clearable ? '全部公寓' : '选择公寓'}
      clearable={clearable}
      options={options}
      value={value ? [value] : []}
      selectedOption={
        value
          ? { value, label: apartment ? apartment.name : '已选公寓' }
          : undefined
      }
      onChange={([id]) => onChange?.(id ?? '')}
      onSearch={setKeyword}
      loading={list.isLoading}
      error={list.isFetchNextPageError ? null : list.error}
      onRetry={() => void list.refetch()}
      listFooter={
        !!list.data?.data.items.length && (
          <InfiniteScroll
            key={list.listKey}
            hasMore={list.hasNextPage}
            loadMore={list.loadMore}
          />
        )
      }
    />
  );
}

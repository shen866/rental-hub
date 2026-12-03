import { Button, Form } from 'antd-mobile';
import { useState } from 'react';
import {
  getLeasesControllerListQueryKey,
  leasesControllerList,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import EntityPicker from '../../components/EntityPicker';
import useCardList from '../../hooks/useCardList';
import { canChangeLease } from './lease';

/** 在可换房的在住租约中选择旧房间。 */
export default function TransferSourceField({
  lease,
  onSelect,
}: {
  lease?: LeaseDetailResponseDto;
  onSelect: (leaseId: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const leases = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    { status: 'OCCUPIED', keyword: keyword || undefined, pageSize: 40 },
  );
  const options = (leases.data?.data.items ?? [])
    .filter((item) => !item.checkoutPlan && canChangeLease(item))
    .map((item) => ({
      value: item.id,
      label: [item.room?.apartment?.name, item.room?.roomNo, item.tenant?.name]
        .filter(Boolean)
        .join(' · '),
    }));
  return (
    <Form.Item label="旧房间" required>
      <EntityPicker
        title="选择旧房间"
        placeholder="选择在住租约"
        value={lease ? [lease.id] : []}
        selectedOption={
          lease
            ? {
                value: lease.id,
                label: [
                  lease.room?.apartment?.name,
                  lease.room?.roomNo,
                  lease.tenant?.name,
                ]
                  .filter(Boolean)
                  .join(' · '),
              }
            : undefined
        }
        options={options}
        loading={leases.isLoading}
        error={leases.error}
        onRetry={() => void leases.refetch()}
        onSearch={setKeyword}
        searchPlaceholder="搜索公寓、房号或租客"
        listFooter={
          leases.hasNextPage && (
            <Button
              type="button"
              size="small"
              fill="none"
              loading={leases.isFetchingNextPage}
              onClick={() => void leases.fetchNextPage()}
            >
              加载更多
            </Button>
          )
        }
        onChange={(ids) => {
          if (ids[0] && ids[0] !== lease?.id) onSelect(ids[0]);
        }}
      />
    </Form.Item>
  );
}

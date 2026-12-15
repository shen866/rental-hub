import { useParams } from 'react-router-dom';
import { Button } from 'antd-mobile';
import { useState } from 'react';
import {
  getLeasesControllerListQueryKey,
  leasesControllerList,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import RoomPicker from '../../rooms/RoomPicker';
import useCardList from '../../../hooks/useCardList';
import { canChangeLease } from '../lease';

/** 在可换房的在住租约中选择旧房间。 */
export default function TransferSourceField({
  lease,
  onSelect,
}: {
  lease?: LeaseDetailResponseDto;
  onSelect: (leaseId: string) => void;
}) {
  const { scopeId } = useParams();
  const [keyword, setKeyword] = useState('');
  const leases = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    { activity: 'OCCUPIED', keyword: keyword || undefined, pageSize: 40 },
  );
  const sourceRooms = (leases.data?.data.items ?? [])
    .filter((item) => item.room && !item.checkoutPlan && canChangeLease(item))
    .map((item) => ({
      ...item.room,
      id: item.id,
      apartmentName: item.room.apartment?.name ?? '未标注公寓',
      detail: item.tenant?.name ?? undefined,
    }));
  return (
    <Form.Item
      label="旧房间"
      required
      description={
        lease ? undefined : '先选择在住租约，再选择新房间和交接日期。'
      }
    >
      <RoomPicker
        title="选择旧房间"
        placeholder="选择在住租约"
        value={lease ? [lease.id] : []}
        selectedOption={
          lease
            ? {
                value: lease.id,
                label: [
                  !scopeId && lease.room?.apartment?.name,
                  lease.room?.roomNo,
                  lease.tenant?.name,
                ]
                  .filter(Boolean)
                  .join(' · '),
              }
            : undefined
        }
        rooms={sourceRooms}
        loading={leases.isLoading}
        error={leases.error}
        onRetry={() => void leases.refetch()}
        onSearch={setKeyword}
        searchPlaceholder={scopeId ? '搜索房号或租客' : '搜索公寓、房号或租客'}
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

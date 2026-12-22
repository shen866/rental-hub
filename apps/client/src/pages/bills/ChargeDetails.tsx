import {
  leasesControllerGetById,
  type LeaseRowDto,
} from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { LoadingState } from '../../components/ui';
import { useRead } from '../../lib/operations';
import Incidental from './Incidental';

/** 进入收款前按租约详情重新核对可办理状态。 */
export function ChargeDetails({
  row,
  day,
  done,
  change,
}: {
  row: Pick<LeaseRowDto, 'id' | 'apartmentId'>;
  change: () => void;
  day: string;
  done: () => void;
}) {
  const lease = useRead(row.apartmentId, ['chargeLease', row.id], (request) =>
    leasesControllerGetById(row.id, request),
  );
  if (lease.error)
    return (
      <Notice
        error={lease.error}
        busy={lease.isFetching}
        retry={() => void lease.refetch()}
      />
    );
  if (!lease.data) return <LoadingState>正在核对租约…</LoadingState>;
  if (!lease.data.canSettle)
    return <Notice message="此租约已不可办理，请返回重选" />;
  return (
    <Incidental
      apartmentId={row.apartmentId}
      lease={lease.data}
      day={day}
      done={done}
      change={change}
    />
  );
}

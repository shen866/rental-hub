import { LoadingState } from '../../components/ui';
import {
  feeTypesControllerList,
  leaseChargesControllerDeposit,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { useRead } from '../../auth/useRead';
import { ChargeForm, type Props } from './ChargeForm';

/** 费用类型和当前待收均来自租约所属公寓。 */
export default function Incidental(props: Props) {
  const { apartmentId, lease } = props;
  const { can } = useScope();
  const types = useRead(
    apartmentId,
    ['available-fees'],
    feeTypesControllerList,
    can(apartmentId, 'bill:manage') ||
      can(apartmentId, 'lease:manage') ||
      can(apartmentId, 'settings:manage'),
  );
  const due = useRead(apartmentId, ['deposit', lease.id], (r) =>
    leaseChargesControllerDeposit(lease.id, r),
  );
  if (due.error || types.error)
    return (
      <Notice
        error={due.error ?? types.error}
        retry={() => {
          void due.refetch();
          if (types.isEnabled) void types.refetch();
        }}
      />
    );
  if (!due.data || types.isLoading)
    return <LoadingState>正在读取费用…</LoadingState>;
  return (
    <ChargeForm
      {...props}
      fees={[...(types.data ?? [])]
        .sort(
          (a, b) =>
            Number(a.defaultPrice == null) - Number(b.defaultPrice == null),
        )
        .map((t) => ({
          name: t.name,
          unit: t.unit,
          rate: t.defaultPrice?.toString() ?? '',
        }))}
      summary={due.data}
    />
  );
}

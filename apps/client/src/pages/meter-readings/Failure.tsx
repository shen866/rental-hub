import { leasesControllerGetById } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';

/** 出账失败尚无已确认金额。仅显示关联合同月租供定位。 */
export function Failure({ id, lease }: { id: string; lease: string }) {
  const { scope, can, label } = useScope();
  const query = useRead(
    id,
    ['failureLease', lease],
    (r) => leasesControllerGetById(lease, r),
    can(id, 'lease:view'),
  );
  const apt = scope.apartments.find((a) => a.apartmentId === id);
  return (
    <>
      <h3>
        {label(id, apt?.name ?? '')} ·{' '}
        {query.data?.room.roomNo ?? '租约 ' + lease.slice(-8)}
      </h3>
      <p>
        异常金额待出账
        {query.data ? ' · 合同月租 ' + money(query.data.rentAmount) : ''}
      </p>
    </>
  );
}

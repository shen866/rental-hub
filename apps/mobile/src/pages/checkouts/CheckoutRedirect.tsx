import {
  useCheckoutsControllerGetById,
  type Checkout,
} from '@rental-hub/api-client';
import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout';
import { hasPermission } from '../../lib/permissions';

/** 兼容历史提醒及收藏链接，在对应合同内打开验收单。 */
export default function CheckoutRedirect() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const canViewLease = hasPermission(user, 'lease:view');
  const canViewMasterLease = hasPermission(user, 'master_lease:view');
  const query = useCheckoutsControllerGetById(id, {
    query: { enabled: canViewLease || canViewMasterLease },
  });
  const checkout = query.data?.data as unknown as Checkout | undefined;

  if (canViewLease && checkout?.leaseId) {
    return (
      <Navigate to={`/leases/${checkout.leaseId}?checkout=${id}`} replace />
    );
  }
  const apartmentId = checkout?.masterLease?.apartmentId;
  if (
    canViewMasterLease &&
    hasPermission(user, 'apartment:view') &&
    checkout?.masterLeaseId &&
    apartmentId
  ) {
    return (
      <Navigate
        to={`/apartments/${apartmentId}?tab=contracts&contract=${checkout.masterLeaseId}&checkout=${id}`}
        replace
      />
    );
  }

  return (
    <DetailPageLayout title="退房记录" back="/leases">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty
        emptyDescription="该验收单已不存在，或当前账号没有查看其合同的权限。"
        onRetry={() => void query.refetch()}
      >
        {null}
      </AsyncContent>
    </DetailPageLayout>
  );
}

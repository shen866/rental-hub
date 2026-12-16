import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import { useParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../../../lib/businessRoutes';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../../auth/AuthContext';
import AsyncContent from '../../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../../hooks/usePageBack';
import { hasPermission } from '../../../../../lib/permissions';
import MasterLeaseSignForm from './MasterLeaseSignForm';

/** 从公寓录入拿房合同，签约前检查已有合同及权限。 */
export default function MasterLeaseCreatePage() {
  const goBack = usePageBack();
  const { scopeId, propertyId } = useParams();
  const id = scopeId ?? propertyId ?? '';
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const cache = useQueryClient();
  const canSign = [
    'apartment:view',
    'master_lease:manage',
    'landlord:view',
  ].every((p) => hasPermission(user, p));
  const canView = hasPermission(user, 'master_lease:view');
  const apartment = useApartmentsControllerGetById(id, {
    query: { enabled: canSign },
  });
  const contracts = useMasterLeasesControllerList(
    { apartmentId: id, pageSize: 1000 },
    { query: { enabled: canSign && canView } },
  );
  const record = apartment.data?.data;
  const canRecord =
    canSign &&
    record &&
    (!canView ||
      (contracts.isSuccess &&
        !contracts.data.data.items.some(
          (lease) =>
            lease.status === 'ACTIVE' ||
            (lease.exitMethod && lease.exitProgress !== 'COMPLETED'),
        )));
  const back = `/apartments/${id}?section=contracts`;
  const close = () =>
    void navigate(back, { replace: true, state: { returnToParent: true } });
  return (
    <>
      {canRecord ? (
        <MasterLeaseSignForm
          key={id}
          apartmentId={id}
          continuing={record.status === 'OPERATING'}
          onClose={() => goBack(back)}
          onSuccess={async () => {
            await cache.invalidateQueries();
            close();
          }}
        />
      ) : (
        <DetailPageLayout
          desktopDrawer
          title="录入拿房合同"
          back={() => goBack(back)}
        >
          <AsyncContent
            loading={apartment.isLoading || contracts.isLoading}
            error={apartment.error ?? contracts.error}
            onRetry={() =>
              void (apartment.isError
                ? apartment.refetch()
                : contracts.refetch())
            }
          >
            <p>当前公寓或账号无法录入拿房合同。</p>
          </AsyncContent>
        </DetailPageLayout>
      )}
    </>
  );
}

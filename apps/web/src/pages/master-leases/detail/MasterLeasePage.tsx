import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import { useMasterLeasesControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../hooks/usePageBack';
import { hasPermission } from '../../../lib/permissions';
import MasterLeaseDetails from './MasterLeaseDetails';

/** 查看指定拿房合同及其交割记录。 */
export default function MasterLeasePage() {
  const goBack = usePageBack();
  const navigate = useBusinessNavigate();
  const { id = '' } = useParams();
  const { user } = useAuth();
  const canOpen = hasPermission(user, 'master_lease:view');
  const query = useMasterLeasesControllerGetById(id, {
    query: { enabled: canOpen && !!id },
  });
  const lease = query.data?.data;

  return (
    <DetailPageLayout
      inShell
      title="拿房合同"
      back={() =>
        goBack(
          lease && hasPermission(user, 'apartment:view')
            ? `/apartments/${lease.apartmentId}?section=contracts`
            : '/dashboard',
        )
      }
    >
      {canOpen ? (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!lease}
          onRetry={() => void query.refetch()}
        >
          {lease && (
            <MasterLeaseDetails
              lease={lease}
              onDeleted={() =>
                navigate(`/apartments/${lease.apartmentId}?section=contracts`, {
                  replace: true,
                })
              }
              isCurrent={lease.apartment?.currentMasterLeaseId === lease.id}
            />
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有查看拿房合同的权限。</p>
      )}
    </DetailPageLayout>
  );
}

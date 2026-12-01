import { useParams } from 'react-router-dom';
import { useMasterLeasesControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import MasterLeaseDetails from './MasterLeaseDetails';
import PageHeader from '../../components/PageHeader';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';

/** 查看指定拿房合同及其交割记录。 */
export default function MasterLeasePage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const canOpen = hasPermission(user, 'master_lease:view');
  const query = useMasterLeasesControllerGetById(id, {
    query: { enabled: canOpen && !!id },
  });
  const lease = query.data?.data;

  return (
    <div className={layoutStyles.page}>
      <PageHeader
        title="拿房合同"
        back={
          lease && hasPermission(user, 'apartment:view')
            ? `/apartments/${lease.apartmentId}?tab=contracts`
            : '/'
        }
      />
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
              isCurrent={lease.apartment?.currentMasterLeaseId === lease.id}
            />
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有查看拿房合同的权限。</p>
      )}
    </div>
  );
}

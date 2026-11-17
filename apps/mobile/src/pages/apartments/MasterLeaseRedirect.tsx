import { useMasterLeasesControllerGetById } from '@rental-hub/api-client';
import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';

/** 将旧合同详情链接转到对应公寓的合同页签。 */
export default function MasterLeaseRedirect() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const canOpen =
    hasPermission(user, 'apartment:view') &&
    hasPermission(user, 'master_lease:view');
  const query = useMasterLeasesControllerGetById(id, {
    query: { enabled: canOpen && !!id },
  });
  const lease = query.data?.data;

  if (!canOpen) return <Navigate to="/apartments" replace />;
  if (lease)
    return (
      <Navigate
        to={`/apartments/${lease.apartmentId}?tab=contracts&contract=${lease.id}`}
        replace
      />
    );

  return (
    <div className={layoutStyles.page}>
      <PageHeader title="拿房合同" back="/apartments" />
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty
        onRetry={() => void query.refetch()}
      >
        {null}
      </AsyncContent>
    </div>
  );
}

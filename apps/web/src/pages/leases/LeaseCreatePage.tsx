import { useParams, useSearchParams } from 'react-router-dom';
import { useRoomsControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import LeaseCreateForm from './LeaseCreateForm';
import layoutStyles from '../../styles/layout.module.css';

/** 从指定房间进入完整签约流程，并保留选房时输入的租期。 */
export default function LeaseCreatePage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const canCreate =
    hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage');
  const query = useRoomsControllerGetById(id, {
    query: { enabled: canCreate },
  });
  const room = query.data?.data;

  return (
    <div className={layoutStyles.formPage}>
      {room && canCreate ? (
        <LeaseCreateForm
          room={room}
          initialStartDate={params.get('availableFrom') || undefined}
          initialEndDate={params.get('availableTo') || undefined}
        />
      ) : (
        <>
          <PageHeader title="创建租约" back="/rooms" />
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty
            emptyDescription="房间不存在或当前账号没有创建租约的权限。"
            onRetry={() => void query.refetch()}
          >
            {null}
          </AsyncContent>
        </>
      )}
    </div>
  );
}

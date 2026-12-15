import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import { Button } from 'antd-mobile';
import { useAuth } from '../../auth/AuthContext';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { hasPermission } from '../../lib/permissions';

/** 筹备期优先展示建档和迁入入口，开始经营后让出工作台空间。 */
export default function ApartmentSetup() {
  const { apartment, user } = useAuth();
  const navigate = useBusinessNavigate();
  const profile = useApartmentsControllerGetById(apartment?.apartmentId ?? '', {
    query: { enabled: !!apartment && hasPermission(user, 'apartment:view') },
  });
  if (
    !apartment ||
    !profile.data?.data ||
    profile.data.data.status !== 'PREPARING'
  )
    return null;
  const rooms =
    hasPermission(user, 'room:manage') && hasPermission(user, 'room:view');
  const contracts =
    hasPermission(user, 'master_lease:manage') &&
    hasPermission(user, 'landlord:view');
  const imports = hasPermission(user, 'import:manage');
  if (!rooms && !contracts && !imports) return null;
  return (
    <section className="card-frame bg-surface p-4">
      <h2 className="section-heading">开业准备</h2>
      <p className="supporting-text my-2">
        拿房合同生效后即可出租。
        {imports && '已有在营台账时，可直接迁入本公寓。'}
      </p>
      <div className="flex flex-wrap gap-2">
        {contracts && (
          <Button
            size="small"
            color="primary"
            onClick={() =>
              void navigate(
                '/apartments/' + apartment.apartmentId + '/contracts/new',
              )
            }
          >
            登记拿房合同
          </Button>
        )}
        {rooms && (
          <Button
            size="small"
            onClick={() =>
              void navigate(
                '/apartments/' + apartment.apartmentId + '/rooms/batch',
              )
            }
          >
            批量建房
          </Button>
        )}
        {imports && (
          <Button
            size="small"
            onClick={() => void navigate('/imports/migration')}
          >
            迁入台账
          </Button>
        )}
      </div>
    </section>
  );
}

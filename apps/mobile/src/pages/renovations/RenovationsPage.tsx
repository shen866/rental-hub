import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import ModuleHeader from '../../components/ModuleHeader';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import RenovationApartmentPicker from './RenovationApartmentPicker';
import RenovationsPanel from './RenovationsPanel';

/** 在租务中集中管理工程，可按公寓查看记录。 */
export default function RenovationsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const apartmentId = params.get('apartmentId') ?? '';
  const canView = hasPermission(user, 'work_order:view');
  const canManage = hasPermission(user, 'work_order:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canCreate = canManage && canViewRooms && canViewApartments;

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      {canView && canViewApartments && (
        <RenovationApartmentPicker
          value={apartmentId}
          clearable
          onChange={(id) =>
            setParams(id ? { apartmentId: id } : {}, { replace: true })
          }
        />
      )}
      {canView || canCreate ? (
        <RenovationsPanel
          apartmentId={canViewApartments ? apartmentId : ''}
          canView={canView}
          canManage={canManage}
          canViewRooms={canViewRooms}
          canCreate={canCreate}
        />
      ) : (
        <p className={layoutStyles.emptyHint}>
          当前账号没有查看装修维护工程的权限。
        </p>
      )}
    </div>
  );
}

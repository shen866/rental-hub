import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

/** 菜单和档案页按可读对象命名，永久删除单独授权。 */
export default function usePeopleAccess() {
  const { user } = useAuth();
  const canViewTenants = hasPermission(user, 'lease:view');
  const canViewLandlords = hasPermission(user, 'landlord:view');
  const title =
    canViewTenants && canViewLandlords
      ? '租客与房东档案'
      : canViewTenants
        ? '租客档案'
        : canViewLandlords
          ? '房东档案'
          : undefined;
  return { canViewTenants, canViewLandlords, title };
}

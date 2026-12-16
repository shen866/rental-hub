import { useDashboardControllerSummary } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { hasPermission } from '../../lib/permissions';
import DashboardRooms from './DashboardRooms';
import DashboardLeases from './DashboardLeases';
import DashboardStatements from './DashboardStatements';

/** 与待办共享公寓概览，交租月筛选只影响账单卡片。 */
export default function ApartmentStatistics() {
  const { user, apartment } = useAuth();
  const canView = ['room:view', 'lease:view', 'bill:view'].some((key) =>
    hasPermission(user, key),
  );
  const query = useDashboardControllerSummary(
    {},
    { query: { enabled: canView } },
  );
  const { rooms, leases, statements } = query.data?.data ?? {};
  if (!canView)
    return !apartment?.permissions.length ? (
      <p>当前岗位没有业务权限，请联系公寓所有者。</p>
    ) : null;
  return (
    <AsyncContent
      loading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      {rooms && <DashboardRooms rooms={rooms} />}
      {leases && <DashboardLeases leases={leases} />}
      {statements && <DashboardStatements statements={statements} />}
    </AsyncContent>
  );
}

import {
  AppstoreOutline,
  KeyOutline,
  LocationOutline,
} from 'antd-mobile-icons';
import {
  useApartmentsControllerList,
  useRoomsControllerList,
} from '@rental-hub/api-client';
import { BusinessLink } from '../../lib/businessRoutes';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

/** 按房源查看权限展示当前数量，空房沿用房间列表的空置状态。 */
export default function DashboardRoomStatistics() {
  const { user, apartment } = useAuth();
  const canViewApartments = !apartment && hasPermission(user, 'apartment:view');
  const canViewRooms = hasPermission(user, 'room:view');
  const apartments = useApartmentsControllerList(
    { pageSize: 1 },
    { query: { enabled: canViewApartments } },
  );
  const rooms = useRoomsControllerList(
    { pageSize: 1 },
    { query: { enabled: canViewRooms } },
  );
  const vacantRooms = useRoomsControllerList(
    { pageSize: 1, status: 'VACANT' },
    { query: { enabled: canViewRooms } },
  );
  const metrics = [
    {
      label: '公寓数量',
      icon: LocationOutline,
      unit: '个',
      visible: canViewApartments,
      query: apartments,
      path: '/apartments',
    },
    {
      label: '房间数量',
      icon: AppstoreOutline,
      unit: '间',
      visible: canViewRooms,
      query: rooms,
      path: '/apartments',
    },
    {
      label: '空房数量',
      icon: KeyOutline,
      unit: '间',
      visible: canViewRooms,
      query: vacantRooms,
      path: '/apartments?status=VACANT',
    },
  ].filter(({ visible }) => visible);

  if (!metrics.length) return null;
  return (
    <dl
      aria-label="房间状态统计"
      className="grid grid-flow-col auto-cols-fr m-0 py-4 px-2
        [background:linear-gradient(115deg,var(--surface),var(--brand-tint))] card-frame"
    >
      {metrics.map(({ label, unit, query, path, icon: Icon }) => (
        <div
          className="relative min-w-0 text-center text-muted text-ui-meta [&+&]:[border-inline-start:1px_solid_var(--line)]
            [&_dt]:flex [&_dt]:flex-wrap [&_dt]:items-center [&_dt]:justify-center [&_dt]:gap-1
            [&_dt_svg]:text-brand-ink [&_dt_svg]:text-[1rem] [&_dd]:[margin:var(--space-4)_0_0]
            [&_strong]:text-brand-ink [&_strong]:text-ui-metric [&_strong]:font-semibold
            [&_strong]:[overflow-wrap:anywhere] [&_strong]:leading-ui-display"
          key={label}
        >
          <dt>
            <Icon aria-hidden="true" />
            {apartment ? (
              <BusinessLink
                to={path}
                className="text-inherit no-underline after:absolute after:inset-0"
              >
                {label} ›
              </BusinessLink>
            ) : (
              label
            )}
          </dt>
          <dd>
            {query.data ? (
              <>
                <strong>{query.data.data.total}</strong> {unit}
              </>
            ) : query.isError ? (
              '暂不可用'
            ) : (
              '加载中…'
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

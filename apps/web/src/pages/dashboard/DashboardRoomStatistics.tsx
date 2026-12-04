import {
  AppstoreOutline,
  KeyOutline,
  LocationOutline,
} from 'antd-mobile-icons';
import {
  useApartmentsControllerList,
  useRoomsControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

/** 按房源查看权限展示当前数量，空房沿用房间列表的空置状态。 */
export default function DashboardRoomStatistics() {
  const { user } = useAuth();
  const canViewApartments = hasPermission(user, 'apartment:view');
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
    },
    {
      label: '房间数量',
      icon: AppstoreOutline,
      unit: '间',
      visible: canViewRooms,
      query: rooms,
    },
    {
      label: '空房数量',
      icon: KeyOutline,
      unit: '间',
      visible: canViewRooms,
      query: vacantRooms,
    },
  ].filter(({ visible }) => visible);

  if (!metrics.length) return null;
  return (
    <dl
      aria-label="房间状态统计"
      className="grid grid-flow-col auto-cols-fr m-0 py-4 px-2
        [background:linear-gradient(115deg,var(--surface),var(--brand-tint))] card-frame border border-solid
        border-line rounded-ui-card shadow-ui-card"
    >
      {metrics.map(({ label, unit, query, icon: Icon }) => (
        <div
          className="min-w-0 text-center text-muted text-ui-meta [&+&]:[border-inline-start:1px_solid_var(--line)]
            [&_dt]:flex [&_dt]:flex-wrap [&_dt]:items-center [&_dt]:justify-center [&_dt]:gap-1
            [&_dt_svg]:text-brand-ink [&_dt_svg]:text-[1rem] [&_dd]:[margin:var(--space-4)_0_0]
            [&_strong]:text-brand-ink [&_strong]:text-ui-metric [&_strong]:font-semibold
            [&_strong]:[overflow-wrap:anywhere] [&_strong]:leading-ui-display"
          key={label}
        >
          <dt>
            <Icon aria-hidden="true" />
            {label}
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

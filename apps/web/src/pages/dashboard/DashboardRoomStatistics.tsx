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

import styles from './Dashboard.module.css';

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
    <section className={'card-frame ' + styles.card} aria-label="房间状态统计">
      <div className={styles.heading}>
        <h2>
          <AppstoreOutline aria-hidden="true" />
          房源概览
        </h2>
      </div>
      <dl className={styles.inventory}>
        {metrics.map(({ label, unit, query, icon: Icon }) => (
          <div key={label} data-emphasis={label === '空房数量' || undefined}>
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
    </section>
  );
}

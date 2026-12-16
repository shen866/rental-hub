import { useContext } from 'react';
import { RightOutline } from 'antd-mobile-icons';
import {
  useDashboardControllerSummary,
  type Apartment,
} from '@rental-hub/api-client';
import { PageIdentity } from '../../components/PageIdentity';
import { useAuth } from '../../auth/AuthContext';
import { BusinessLink } from '../../lib/businessRoutes';
import { hasPermission } from '../../lib/permissions';
import { useApartmentPages } from '../settings/useApartmentMenu';
import { apartmentStatusLabels } from '../../lib/labels';
import styles from './Dashboard.module.css';

/** 工作台首屏只显示当前公寓的概况。点击指标进入完整列表，明细另行筛选。 */
export default function DashboardEntries({
  property,
}: {
  property?: Apartment;
}) {
  const { apartment, user } = useAuth();
  const identity = useContext(PageIdentity);
  const pages = useApartmentPages();
  const summary = useDashboardControllerSummary(
    {},
    {
      query: {
        enabled:
          !!apartment &&
          ['room:view', 'lease:view', 'bill:view'].some((key) =>
            hasPermission(user, key),
          ),
      },
    },
  );
  const data = summary.data?.data;
  const vacant = data?.rooms
    ? (data.rooms.find((item) => item.status === 'VACANT')?.count ?? 0)
    : property?.rooms?.filter((room) => room.status === 'VACANT').length;
  const active = data?.leases
    ? (data.leases.find((item) => item.status === 'ACTIVE')?.count ?? 0)
    : undefined;
  const bills = data?.statements?.find(
    (item) => item.view === 'COLLECTIBLE',
  )?.count;
  const details: Record<string, string | undefined> = {
    管理: '全部功能',
    房间: vacant !== undefined ? `空房 ${vacant} 间` : undefined,
    租约: active !== undefined ? `有效 ${active} 份` : undefined,
    账单: bills !== undefined ? `待收 ${bills} 张` : undefined,
  };
  const current = apartment ?? property;
  if (!current) return null;
  return (
    <section className={styles.overview} aria-label="公寓概况">
      <div className="flex justify-between items-start gap-3">
        <button
          type="button"
          className="bg-transparent text-inherit border-0 p-0 text-left min-w-0 break-all"
          onClick={identity?.inspect}
          aria-label={`${current.name} · ${current.address}，核对当前公寓`}
        >
          <strong className="text-ui-title font-semibold line-clamp-2">
            {current.name}
          </strong>
          <span className="text-ui-secondary mt-1 line-clamp-2">
            {current.address}
          </span>
        </button>
        <span className="rounded-md px-2 py-1 max-w-[36%] shrink-0 break-all text-ui-meta bg-white/15">
          {property ? apartmentStatusLabels[property.status] : apartment?.role}
        </span>
      </div>
      <div className={styles.entries}>
        {pages.map(({ title, path, icon: Icon }) => (
          <BusinessLink key={path} to={path} aria-label={title}>
            <Icon aria-hidden="true" />
            <span>{title}</span>
            {details[title] && <small>{details[title]}</small>}
          </BusinessLink>
        ))}
      </div>
      {apartment &&
        (apartment.isOwner || hasPermission(user, 'settings:manage')) && (
          <BusinessLink to="/settings/system" className={styles.preferences}>
            公寓配置 <RightOutline aria-hidden="true" />
          </BusinessLink>
        )}
    </section>
  );
}

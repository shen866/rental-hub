import { useContext, useId } from 'react';
import { LocationOutline, RightOutline } from 'antd-mobile-icons';
import {
  useDashboardControllerSummary,
  type Apartment,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { PageIdentity } from '../../components/PageIdentity';
import { BusinessLink } from '../../lib/businessRoutes';
import { formatMoney } from '../../lib/format';
import { apartmentStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import { useApartmentPages } from '../settings/useApartmentMenu';
import styles from './Dashboard.module.css';

/** 公寓名称由页头展示。各入口摘要均为本公寓全量数据，不带筛选进入列表。 */
export default function DashboardEntries({
  property,
}: {
  property?: Apartment;
}) {
  const { apartment, user } = useAuth();
  const identity = useContext(PageIdentity);
  const pages = useApartmentPages('dashboard');
  const id = useId();
  const summary = useDashboardControllerSummary(
    !apartment && property ? { apartmentId: property.id } : {},
    {
      query: {
        enabled:
          !!(apartment || property) &&
          ['room:view', 'lease:view', 'bill:view'].some((key) =>
            hasPermission(user, key),
          ),
      },
    },
  );
  const current = apartment ?? property;
  if (!current) return null;
  const { rooms, leases, statements } = summary.data?.data ?? {};
  const vacant = rooms?.find((item) => item.status === 'VACANT')?.count ?? 0;
  const active = leases?.find((item) => item.status === 'ACTIVE')?.count ?? 0;
  const collectible = statements?.find((item) => item.view === 'COLLECTIBLE');
  const loading = summary.isError ? '统计暂不可用' : '加载中…';
  const details: Record<string, string[]> = {
    房间: rooms
      ? [
          `空置 ${vacant} 间`,
          `共 ${rooms.reduce((n, item) => n + item.count, 0)} 间`,
        ]
      : [loading],
    租约: !hasPermission(user, 'lease:view')
      ? ['签约办理']
      : leases
        ? [
            `有效 ${active} 份`,
            `待退房 ${leases.reduce((n, item) => n + item.planned, 0)} 份`,
          ]
        : [loading],
    账单: collectible
      ? [`待收 ${collectible.count} 张`, formatMoney(collectible.amount)]
      : [loading],
    公寓档案: property
      ? [
          apartmentStatusLabels[property.status],
          property.floors ? `共 ${property.floors} 层` : '基本资料',
        ]
      : ['基本资料'],
  };
  return (
    <section className={styles.overview} aria-label="公寓概况">
      <div className="flex items-center gap-2 mb-2">
        <button
          type="button"
          className="flex flex-1 items-center gap-1 min-h-11 min-w-0 bg-transparent text-inherit border-0 p-0 text-left text-ui-secondary"
          onClick={identity?.inspect}
          aria-label={`${current.name} · ${current.address}，核对当前公寓`}
        >
          <LocationOutline className="shrink-0 text-lg" aria-hidden="true" />
          <span className="line-clamp-2 break-all">
            {current.address || '公寓信息'}
          </span>
        </button>
        {apartment && (
          <span className="rounded-md px-2 py-1 max-w-[32%] break-all text-ui-meta bg-white/15">
            {apartment.role}
          </span>
        )}
      </div>
      <div className={styles.entries}>
        {pages.map(({ title, path, icon: Icon }) => (
          <BusinessLink
            key={path}
            to={path}
            aria-label={title}
            aria-describedby={id + title}
          >
            <span className={styles.entryTitle}>
              <Icon aria-hidden="true" />
              {title}
              <RightOutline aria-hidden="true" />
            </span>
            <span className={styles.entryData} id={id + title}>
              <strong>{details[title][0]}</strong>
              {details[title][1] && <small>{details[title][1]}</small>}
            </span>
          </BusinessLink>
        ))}
      </div>
      {summary.isError && (
        <button
          type="button"
          className="min-h-11 -mb-3 bg-transparent border-0 text-inherit"
          onClick={() => void summary.refetch()}
        >
          重新加载统计
        </button>
      )}
    </section>
  );
}

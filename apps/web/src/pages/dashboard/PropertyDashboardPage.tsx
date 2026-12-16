import { useParams } from 'react-router-dom';
import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import usePageState from '../../hooks/usePageState';
import { BusinessLink } from '../../lib/businessRoutes';
import { currentMonth } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ApartmentOverview from '../apartments/detail/overview/ApartmentOverview';
import ApartmentRoomSummary from '../apartments/ApartmentRoomSummary';
import DashboardEntries from './DashboardEntries';

/** 单组织下使用公寓编号查询房源和月度数据，团队与系统设置仍归组织管理。 */
export default function PropertyDashboardPage() {
  const { propertyId = '' } = useParams();
  const { user } = useAuth();
  const [month, setMonth] = usePageState('period', currentMonth);
  const can = (code: string) => hasPermission(user, code);
  const query = useApartmentsControllerGetById(propertyId, {
    query: { enabled: can('apartment:view') },
  });
  const property = query.data?.data || undefined;
  const base = '/apartments/' + propertyId;
  const actions = [
    {
      label: '创建租约',
      path: '/rooms?apartmentId=' + propertyId,
      visible: property?.canRent && can('lease:manage') && can('room:view'),
    },
    {
      label: '批量建房',
      path: base + '/rooms/batch',
      visible:
        property?.status !== 'CLOSED' && can('room:view') && can('room:manage'),
    },
    {
      label: '拿房合同',
      path: base + '?section=contracts',
      visible:
        can('master_lease:view') ||
        (can('master_lease:manage') && can('landlord:view')),
    },
    {
      label: '费用记录',
      path: base + '?tab=expenses',
      visible: can('expense:view') || can('expense:manage'),
    },
    {
      label: '员工与角色',
      path: '/settings/team',
      visible: can('user:manage') || can('role:manage'),
    },
    {
      label: '系统设置',
      path: '/settings/system',
      visible: can('settings:manage'),
    },
  ].filter((action) => action.visible);
  return (
    <PrimaryPageLayout title="工作台">
      {!can('apartment:view') ? (
        <p>当前账号没有查看公寓的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={!property}
          emptyDescription="未找到公寓"
        >
          {property && (
            <>
              <DashboardEntries property={property} />
              {!!actions.length && (
                <section className="card-frame bg-surface p-4">
                  <h2 className="section-heading">快捷办理</h2>
                  <div className="mt-2 grid grid-cols-2 md:grid-cols-3 gap-2">
                    {actions.map(({ path, label }) => (
                      <BusinessLink
                        className="grid place-items-center rounded-lg min-h-11 text-brand-ink no-underline bg-surface-info"
                        key={path}
                        to={path}
                      >
                        {label}
                      </BusinessLink>
                    ))}
                  </div>
                </section>
              )}
              <section className="card-frame bg-surface p-4">
                <h2 className="section-heading">房源概览</h2>
                <ApartmentRoomSummary apartment={property} />
                {property.status === 'OPERATING' && can('ledger:view') && (
                  <ApartmentOverview
                    apartmentId={propertyId}
                    period={month}
                    onPeriodChange={setMonth}
                  />
                )}
              </section>
            </>
          )}
        </AsyncContent>
      )}
    </PrimaryPageLayout>
  );
}

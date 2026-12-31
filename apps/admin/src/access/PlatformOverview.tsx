import { usePlatformControllerOverview } from '@rental-hub/api-client';
import type { Destination } from '@rental-hub/frontend/adminRoutes';
import { Button, Card, Icon, LoadingState } from '@rental-hub/ui';
import { businessTime } from '@rental-hub/ui/calendar';
import { clsx } from 'clsx';
import { RequestFailure } from '../RequestFailure';
import { RecentAudit } from '../audit/RecentAudit';
import { ServiceSnapshot } from '../operations/ServiceSnapshot';
import type { Can } from './platformShared';
import { QuotaSnapshot } from './QuotaSnapshot';

const metrics = [
  ['users', '用户总数', 'Team', 'tw:bg-selected tw:text-accent'],
  ['apartments', '公寓总数', 'Building', 'tw:bg-success-bg tw:text-success-fg'],
  ['rooms', '房间总数', 'Door', 'tw:bg-reserved-bg tw:text-reserved-fg'],
] as const;

export function PlatformOverview({
  can,
  username,
  roles,
  open,
  home,
  showMenu,
}: {
  can: Can;
  username: string;
  roles: string;
  open: (route: Destination) => void;
  home: boolean;
  showMenu?: () => void;
}) {
  const overview = usePlatformControllerOverview({
    query: { enabled: home && can('overview') },
  });
  const data =
    !can('overview') || overview.error ? undefined : overview.data?.data;
  const health = can('health');
  return (
    <div className="tw:min-w-0 tw:grid tw:gap-lg tw:max-panel:gap-md">
      <header className="tw:flex tw:items-center tw:gap-md">
        <div className="tw:min-w-0 tw:mr-auto">
          <h1>平台管理</h1>
          <p className="tw:mt-xs tw:text-secondary tw:text-label tw:wrap-anywhere">
            {username}
            {roles && ' · ' + roles}
          </p>
        </div>
        {showMenu && (
          <Button
            appearance="plain"
            className="tw:desktop:hidden tw:text-accent tw:text-label tw:shrink-0 tw:min-h-10 tw:gap-xs"
            onClick={showMenu}
          >
            管理功能
            <Icon name="Down" size={16} />
          </Button>
        )}
        {can('overview') && (
          <Button
            appearance="headIcon"
            label="刷新概览"
            icon="Loop"
            disabled={overview.isFetching}
            onClick={() => void overview.refetch()}
          />
        )}
      </header>
      {home && (
        <>
          {can('overview') &&
            (overview.error ? (
              <RequestFailure
                error={overview.error}
                busy={overview.isFetching}
                retry={() => void overview.refetch()}
              />
            ) : !data ? (
              <LoadingState>正在读取概览…</LoadingState>
            ) : (
              <section aria-label="平台规模">
                <div className="tw:grid tw:grid-cols-3 tw:gap-md tw:max-panel:gap-sm">
                  {metrics.map(([key, title, icon, color]) => (
                    <Card
                      key={key}
                      className="tw:flex tw:items-center tw:gap-md tw:max-tablet:flex-col tw:max-tablet:gap-xs tw:max-tablet:text-center tw:max-panel:[--card-x:var(--xs)]"
                    >
                      <span
                        className={clsx(
                          'tw:grid tw:place-items-center tw:size-12 tw:max-panel:size-9 tw:rounded-sheet tw:shrink-0',
                          color,
                        )}
                      >
                        <Icon name={icon} size={22} />
                      </span>
                      <div className="tw:min-w-0">
                        <p className="tw:text-secondary tw:text-label tw:max-panel:text-caption">
                          {title}
                        </p>
                        <strong className="tw:block tw:text-page-title tw:tabular-nums tw:wrap-anywhere">
                          {data[key].toLocaleString('zh-CN')}
                        </strong>
                      </div>
                    </Card>
                  ))}
                </div>
                <p className="tw:mt-sm tw:text-caption tw:text-secondary tw:text-right tw:tabular-nums">
                  概览更新于{' '}
                  {businessTime(new Date(overview.dataUpdatedAt).toISOString())}
                </p>
              </section>
            ))}
          {(data || health) && (
            <div
              className={clsx(
                'tw:grid tw:gap-md',
                data && health && 'tw:tablet:grid-cols-[3fr_2fr]',
              )}
            >
              {data && <QuotaSnapshot data={data} open={() => open('quota')} />}
              {health && (
                <ServiceSnapshot
                  open={can('admin') ? () => open('ops') : undefined}
                />
              )}
            </div>
          )}
          {can('audit') && <RecentAudit open={() => open('audit')} />}
        </>
      )}
    </div>
  );
}

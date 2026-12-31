import * as api from '@rental-hub/api-client';
import Notice from '@rental-hub/frontend/Notice';
import { Button, Card, Grid, LoadingState } from '@rental-hub/ui';
import type { Can } from './platformShared';

/** 概览和就绪状态按各自权限加载。 */
export function PlatformOverview({
  can,
  username,
  roles,
}: {
  can: Can;
  username: string;
  roles: string;
}) {
  const overview = api.usePlatformControllerOverview({
    query: { enabled: can('overview') },
  });
  const health = api.useHealthControllerReadiness({
    query: { enabled: can('health'), retry: false },
  });
  const d = overview.error ? undefined : overview.data?.data;
  return (
    <Card flush className="tw:overflow-hidden tw:[--card-x:0px]">
      <header className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-sm tw:bg-(--account-panel) tw:p-card-pad tw:text-inverse">
        <div className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
          <strong className="tw:text-section-title">{username}</strong>
          {roles && (
            <p className="tw:mt-xs tw:text-caption tw:text-(color:--on-banner)">
              {roles}
            </p>
          )}
        </div>
        {can('health') && (
          <Button
            appearance="plain"
            size="compact"
            disabled={health.isFetching}
            onClick={() => void health.refetch()}
            className="tw:rounded-full tw:bg-inverse/15 tw:text-inverse tw:text-caption"
          >
            运行状态 ·{' '}
            {health.isFetching
              ? '检查中'
              : health.error
                ? '异常，重试'
                : '正常'}
          </Button>
        )}
      </header>
      {can('overview') && (
        <div className="tw:px-card-pad tw:py-sm">
          {d ? (
            <Grid columns={3} className="tw:py-sm tw:text-center">
              {(
                [
                  ['用户', d.users],
                  ['公寓', d.apartments],
                  ['房间', d.rooms],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <strong className="tw:block tw:text-page-title tw:tabular-nums tw:wrap-anywhere">
                    {value}
                  </strong>
                  <span className="tw:text-secondary tw:text-caption">
                    {label}
                  </span>
                </div>
              ))}
            </Grid>
          ) : overview.error ? (
            <Notice
              error={overview.error}
              retry={() => void overview.refetch()}
            />
          ) : (
            <LoadingState>正在读取概览…</LoadingState>
          )}
        </div>
      )}
    </Card>
  );
}

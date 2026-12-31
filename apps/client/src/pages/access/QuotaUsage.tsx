import type { PlatformUserDto } from '@rental-hub/api-client';
import { Grid } from '../../components/ui';
import { quotaLabel } from './platformLabels';

export function QuotaUsage({ user: u }: { user: PlatformUserDto }) {
  return (
    <Grid columns={2} className="tw:mt-md">
      {(
        [
          ['公寓', u.owned, u.apartments],
          ['房间', u.ownedRooms, u.rooms],
        ] as const
      ).map(([label, used, limit]) => {
        const exceeded = limit >= 0 && used > limit;
        const percent =
          limit < 0
            ? 0
            : limit === 0
              ? 100
              : Math.min(100, (used / limit) * 100);
        return (
          <div key={label} className="tw:min-w-0">
            <div className="tw:flex tw:items-center tw:justify-between tw:gap-xs tw:flex-wrap tw:text-caption">
              <span className="tw:text-secondary">{label}</span>
              <strong className="tw:tabular-nums tw:wrap-anywhere">
                {used} / {quotaLabel(limit)}
              </strong>
            </div>
            <div
              aria-hidden="true"
              className="tw:mt-sm tw:h-1.5 tw:rounded-full tw:bg-track"
            >
              <div
                className={
                  exceeded
                    ? 'tw:h-full tw:rounded-full tw:bg-error-fg'
                    : 'tw:h-full tw:rounded-full tw:bg-brand'
                }
                style={{ width: percent + '%' }}
              />
            </div>
          </div>
        );
      })}
    </Grid>
  );
}

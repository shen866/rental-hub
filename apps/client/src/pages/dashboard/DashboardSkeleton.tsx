import { clsx } from 'clsx';
import { Card } from '@rental-hub/ui';
import { heroClasses } from '../../components/business/styles';
import { DashboardLayout, DashboardMain } from './DashboardLayout';
import { DashboardAside } from './DashboardAside';
import { DashboardPanel } from './DashboardPanel';
import { RoomSkeleton, Skeleton, TextSkeleton } from './Skeleton';

export function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="正在读取工作台">
      <DashboardLayout>
        <DashboardMain>
          <div className={clsx(heroClasses, 'tw:grid tw:gap-6')}>
            <div className="tw:flex tw:items-center tw:justify-between tw:h-6">
              <Skeleton inverse className="tw:w-16 tw:h-4" />
              <Skeleton inverse />
            </div>
            <div className="tw:grid tw:grid-cols-[1fr_1.5fr_1fr] tw:gap-sm tw:pb-xs tw:pt-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="tw:grid tw:gap-sm tw:last:justify-items-end"
                >
                  <Skeleton inverse className="tw:w-14 tw:h-3" />
                  <Skeleton
                    inverse
                    className={clsx('tw:h-6', i === 1 ? 'tw:w-24' : 'tw:w-12')}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="tw:w-full tw:flex tw:justify-between tw:items-center tw:px-card-pad tw:min-h-hit tw:max-desktop:mt-card-gap">
            <Skeleton className="tw:w-24 tw:h-4" />
            <Skeleton />
          </div>
          <div className="tw:w-full tw:grid tw:gap-card-gap tw:max-desktop:order-last tw:max-desktop:mt-card-gap">
            <div className="tw:flex tw:items-center tw:justify-between tw:min-h-hit tw:py-1.5">
              <Skeleton className="tw:w-28 tw:h-4" />
              <Skeleton className="tw:w-24 tw:h-3" />
            </div>
            {[0, 1].map((i) => (
              <Card
                key={i}
                className="tw:flex tw:items-center tw:justify-between"
              >
                <div className="tw:grid tw:gap-md tw:w-1/2 tw:max-w-56">
                  <div className="tw:flex tw:items-center tw:gap-sm">
                    <Skeleton className="tw:size-10" />
                    <Skeleton className="tw:w-20 tw:h-4" />
                  </div>
                  <Skeleton className="tw:w-full tw:h-3" />
                </div>
                <RoomSkeleton />
              </Card>
            ))}
          </div>
        </DashboardMain>
        <DashboardAside>
          <Card className="tw:grid tw:grid-cols-4 tw:w-full tw:max-desktop:mt-card-gap">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="tw:grid tw:justify-items-center tw:gap-sm"
              >
                <Skeleton className="tw:size-8" />
                <Skeleton className="tw:w-12 tw:h-3" />
              </div>
            ))}
          </Card>
          <DashboardPanel>
            <TextSkeleton label="正在读取待办" />
          </DashboardPanel>
          <DashboardPanel>
            <TextSkeleton label="正在读取房源" />
          </DashboardPanel>
        </DashboardAside>
      </DashboardLayout>
    </div>
  );
}

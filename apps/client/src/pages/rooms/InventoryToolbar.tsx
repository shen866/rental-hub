import { clsx } from 'clsx';
import { Button, Icon } from '@rental-hub/ui';
import { CalendarPeriod } from './CalendarPeriod';
import { quickSelected, quickStatuses } from './inventoryFilters';

const control = clsx(
  'tw:flex tw:min-w-0 tw:h-12 tw:min-h-12 tw:items-center tw:justify-center tw:gap-2 tw:px-2 tw:rounded-xl tw:border tw:border-solid tw:border-divider tw:bg-surface tw:hover:border-accent tw:focus-visible:border-accent tw:whitespace-nowrap',
  'tw:max-[446px]:gap-1.5 tw:max-[446px]:px-1 tw:max-toolbar:gap-1 tw:max-toolbar:px-0.5',
);
export function InventoryToolbar({
  available,
  leaving,
  statuses,
  change,
  calendar,
  today,
  days,
  period,
  count,
  open,
}: {
  available: number;
  leaving: number;
  statuses: string[];
  change: (v: string[]) => void;
  calendar: boolean;
  today: string;
  days: number;
  period: (days: number) => void;
  count: number;
  open: () => void;
}) {
  const checked = quickSelected(statuses);
  return (
    <div
      className={clsx(
        'tw:grid tw:max-w-122.5 tw:mt-1.5 tw:mb-2.5 tw:gap-2.5 tw:max-[446px]:gap-2 tw:max-toolbar:gap-1.5',
        calendar
          ? 'tw:grid-cols-[minmax(0,1fr)_144px_84px] tw:max-[446px]:grid-cols-[minmax(0,1fr)_112px_72px] tw:max-toolbar:grid-cols-[minmax(0,1fr)_98px_62px] tw:max-[341px]:grid-cols-[minmax(0,1fr)_91px_53px]'
          : 'tw:grid-cols-[minmax(0,1fr)_84px]',
      )}
    >
      <Button
        appearance="plain"
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={
          '只看空房和将退房，空房 ' +
          available +
          ' 间，将退房 ' +
          leaving +
          ' 间'
        }
        className={clsx(
          control,
          'tw:text-text tw:aria-checked:text-accent tw:aria-checked:bg-selected tw:aria-checked:border-accent',
        )}
        onClick={() => change(checked ? [] : quickStatuses)}
      >
        <span
          className={clsx(
            'tw:grid tw:place-items-center tw:size-4.75 tw:max-toolbar:size-4 tw:shrink-0 tw:rounded-[5px] tw:border-2 tw:border-solid',
            checked
              ? 'tw:bg-accent tw:border-accent tw:text-white'
              : 'tw:border-secondary',
          )}
        >
          {checked && <Icon name="Check" size={14} />}
        </span>
        <span className="tw:grid tw:text-left tw:gap-0.5 tw:text-caption tw:max-toolbar:text-micro tw:leading-tight">
          <b className="tw:font-semibold">只看空房和将退房</b>
          <small className="tw:flex tw:gap-2 tw:max-toolbar:gap-1 tw:text-secondary tw:text-fine tw:max-toolbar:text-badge tw:tabular-nums tw:font-normal">
            <span className="tw:flex tw:items-center tw:gap-0.75">
              <i className="tw:size-1.5 tw:rounded-full tw:bg-[#e69226]" />
              空房 {available}
            </span>
            <span className="tw:flex tw:items-center tw:gap-0.75">
              <i className="tw:size-1.5 tw:rounded-full tw:bg-[#3483d0]" />
              将退房 {leaving}
            </span>
          </small>
        </span>
      </Button>
      {calendar && <CalendarPeriod today={today} days={days} change={period} />}
      <Button
        appearance="plain"
        type="button"
        aria-haspopup="dialog"
        className={clsx(
          control,
          'tw:text-accent tw:text-label tw:max-toolbar:text-micro',
        )}
        onClick={open}
      >
        <Icon
          name="Filter"
          size={17}
          className="tw:max-[341px]:hidden tw:shrink"
        />
        筛选{count > 0 && ' ' + count}
      </Button>
    </div>
  );
}

import { clsx } from 'clsx';
import { apartmentHeaderClasses } from '../components/business/styles';
import { Button, Icon } from '../components/ui';

export function AllApartmentsOption({
  summary,
  active,
  onClick,
}: {
  summary: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      appearance="plain"
      className={clsx(
        apartmentHeaderClasses,
        'tw:relative tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-sm tw:overflow-hidden tw:text-left',
      )}
      aria-pressed={active}
      onClick={onClick}
    >
      <span
        aria-hidden="true"
        className="tw:absolute tw:inset-y-0 tw:right-1/4 tw:flex tw:items-end tw:opacity-10 tw:pointer-events-none"
      >
        <Icon name="Building" size={52} className="tw:-mb-2" />
        <Icon name="Building" size={80} className="tw:-ml-4 tw:-mb-3" />
      </span>
      <span className="tw:relative tw:grid tw:gap-xs">
        <b className="tw:text-section-title">全部公寓</b>
        <span className="tw:font-medium tw:tabular-nums tw:text-(color:--on-banner)">
          {summary}
        </span>
      </span>
      <span className="tw:relative tw:flex tw:items-center tw:gap-xs tw:shrink-0 tw:bg-inverse/15 tw:rounded-full tw:py-xs tw:px-md tw:text-caption">
        {active ? (
          <>
            <Icon name="Check" size={16} />
            当前
          </>
        ) : (
          <>
            切换
            <Icon name="Switch" size={15} />
          </>
        )}
      </span>
    </Button>
  );
}

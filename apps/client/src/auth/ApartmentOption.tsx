import { clsx } from 'clsx';
import { Button, Icon } from '../components/ui';

export function ApartmentOption({
  name,
  address,
  role,
  active,
  onClick,
}: {
  name: string;
  address?: string;
  role: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      appearance="plain"
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        'tw:flex tw:w-full tw:items-center tw:gap-md tw:px-lg tw:py-md tw:rounded-none',
        'tw:text-left tw:text-inherit tw:font-normal tw:not-first:divider-t',
        'tw:hover:bg-selected tw:aria-pressed:bg-selected tw:group',
      )}
    >
      <span className="tw:min-w-0 tw:flex-1 tw:grid tw:gap-xs tw:wrap-anywhere">
        <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-sm tw:gap-y-xs">
          <b className="tw:group-aria-pressed:text-accent">{name}</b>
          <span className="tw:text-micro tw:text-secondary tw:rounded-tag tw:bg-page tw:px-sm tw:py-0.5">
            {role}
          </span>
        </span>
        {address && (
          <small className="tw:text-secondary tw:text-caption">{address}</small>
        )}
      </span>
      {active && (
        <span className="tw:flex tw:shrink-0 tw:items-center tw:gap-xs tw:text-accent tw:text-micro">
          <Icon name="Check" size={16} />
          当前
        </span>
      )}
    </Button>
  );
}

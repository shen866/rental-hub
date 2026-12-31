import { clsx } from 'clsx';
import { Button, Icon } from '@rental-hub/ui';

export function PortfolioSwitch({
  name,
  onClick,
  disabled,
}: {
  name: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      appearance="plain"
      className={clsx(
        'tw:rounded-sheet tw:shadow-none tw:bg-selected',
        'tw:min-h-10 tw:py-0 tw:px-2.75 tw:min-w-0',
        'tw:gap-1.5 tw:shrink-2',
        'tw:text-accent tw:text-label tw:font-semibold',
        'tw:hover:bg-selected tw:hover:opacity-100',
        'tw:active:opacity-72',
        'tw:max-phone-wide:py-0 tw:max-phone-wide:px-1.75 tw:max-phone-wide:gap-xs',
        'tw:max-phone-wide:text-caption',
      )}
      disabled={disabled}
      title="经营范围"
      aria-description="切换经营范围"
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <Icon
        className="tw:flex-none tw:max-phone-wide:hidden"
        name="Layers"
        size={18}
      />
      <span className="tw:max-desktop:hidden">经营范围</span>
      <span
        className={clsx(
          'tw:overflow-hidden',
          'tw:text-ellipsis tw:whitespace-nowrap',
          'tw:max-w-[min(24vw,--spacing(47))]',
          'tw:max-panel:max-w-[21vw]',
        )}
      >
        {name}
      </span>
      <Icon className="tw:flex-none" name="Switch" />
    </Button>
  );
}

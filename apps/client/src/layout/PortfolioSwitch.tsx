import { Button, Icon } from '../components/ui';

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
      className="tw:rounded-sheet tw:min-h-10 tw:py-0 tw:px-2.75 tw:gap-1.5 tw:shadow-none tw:bg-selected tw:text-accent tw:text-label tw:font-semibold tw:min-w-0 tw:hover:bg-selected tw:active:opacity-72 tw:max-phone-wide:py-0 tw:max-phone-wide:px-1.75 tw:max-phone-wide:gap-xs tw:max-phone-wide:text-caption tw:hover:opacity-100 tw:shrink-2"
      disabled={disabled}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <Icon className="tw:flex-none" name="Layers" size={18} />
      <span className="tw:overflow-hidden tw:text-ellipsis tw:whitespace-nowrap tw:max-w-[min(24vw,--spacing(47))] tw:max-panel:max-w-[21vw]">
        {name}
      </span>
      <Icon className="tw:flex-none" name="Switch" />
    </Button>
  );
}

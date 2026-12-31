import type { ReactNode } from 'react';
import { Button, Icon, type IconName } from '../../components/ui';

export function AiConfigRow({
  title,
  icon,
  status,
  children,
  onClick,
}: {
  title: string;
  icon: IconName;
  status?: ReactNode;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      appearance="plain"
      className="tw:flex tw:w-full tw:items-center tw:gap-md tw:px-0 tw:py-md tw:text-left"
      onClick={onClick}
    >
      <span className="tw:grid tw:size-10 tw:shrink-0 tw:place-items-center tw:rounded-control tw:bg-selected tw:text-accent">
        <Icon name={icon} size={21} />
      </span>
      <span className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
        <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-sm">
          <strong className="tw:text-body-size">{title}</strong>
          {status}
        </span>
        <small className="tw:block tw:mt-xs">{children}</small>
      </span>
      <Icon name="Right" className="tw:shrink-0 tw:text-secondary" size={17} />
    </Button>
  );
}

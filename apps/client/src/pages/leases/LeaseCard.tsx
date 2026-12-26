import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { surfaceClasses } from '../../components/ui/styles';
import { Button, Icon } from '../../components/ui';

export function LeaseCard({
  title,
  person,
  term,
  rent,
  tag,
  accessibleName,
  onClick,
}: {
  title: string;
  person: string;
  term: string;
  rent?: string;
  accessibleName?: string;
  tag: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      appearance="plain"
      aria-label={accessibleName}
      className={clsx(
        surfaceClasses,
        'tw:w-full tw:@3xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,2fr)_6em_minmax(0,1fr)_auto] tw:@3xl:items-center tw:@3xl:gap-x-lg',
        'tw:grid tw:grid-cols-[minmax(0,1fr)_auto_auto] tw:gap-y-0.75 tw:gap-x-sm',
        'tw:max-narrow:gap-x-xs',
        'tw:text-left tw:wrap-anywhere tw:text-inherit tw:font-normal',
        'tw:[padding:var(--row-pad)]',
      )}
      onClick={onClick}
    >
      <span
        className={clsx(
          'tw:flex tw:items-center tw:flex-wrap tw:gap-y-xs tw:gap-x-sm',
          'tw:max-narrow:gap-x-xs tw:@3xl:contents',
          'tw:text-row-title tw:leading-[1.4] tw:font-semibold',
        )}
      >
        <b>{title}</b>
        <span className="tw:flex tw:@3xl:col-start-4 tw:@3xl:row-start-1">
          {tag}
        </span>
      </span>
      <span className="tw:col-start-1 tw:text-label tw:@3xl:col-start-2 tw:@3xl:row-start-1">
        {person}
      </span>
      <small className="tw:col-[1/3] tw:text-caption tw:@3xl:col-[3/4] tw:@3xl:row-start-1 tw:tabular-nums">
        {term}
      </small>
      {rent && (
        <span
          className={clsx(
            'tw:col-start-2 tw:row-[1/3] tw:self-center tw:@3xl:col-start-5 tw:@3xl:row-[1/2] tw:tabular-nums',
            'tw:text-right tw:text-subtitle',
            'tw:max-narrow:text-body-size',
          )}
        >
          <b>{rent}</b>
          <small className="tw:text-micro"> / 月</small>
        </span>
      )}
      <span className="tw:flex tw:col-start-3 tw:row-[1/4] tw:@3xl:col-start-6 tw:@3xl:row-[1/2] tw:self-center tw:text-secondary tw:flex-none">
        <Icon name="Right" size={15} />
      </span>
    </Button>
  );
}

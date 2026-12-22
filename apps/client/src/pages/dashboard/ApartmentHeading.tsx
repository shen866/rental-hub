import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { Button } from '../../components/ui';

const headingSummaryClasses =
  'tw:text-secondary tw:text-caption tw:max-wide:text-micro';
const headingClasses = clsx(
  'tw:flex tw:items-center tw:gap-md tw:justify-between tw:mb-2.5',
  'tw:max-desktop:mb-1.75 tw:max-desktop:gap-xs',
);
/** 房态加载不完整时，调用方只展示公寓数量。 */
export function ApartmentHeading({
  children,
  actions,
}: { children: ReactNode } & {
  actions: { manage: () => void; create: () => void };
}) {
  return (
    <div
      className={clsx(
        'tw:mt-0',
        headingClasses,
        'tw:max-desktop:mt-2.25 tw:sticky tw:top-0 tw:z-4 tw:bg-page tw:py-1.5',
      )}
    >
      <div className="tw:flex tw:items-center tw:gap-2.25 tw:flex-wrap tw:max-handset-wide:gap-1.5 tw:max-narrow:gap-xs">
        <h2 className="tw:max-desktop:text-section-title tw:max-narrow:text-control-size">
          公寓
        </h2>
        <span
          className={clsx(
            headingSummaryClasses,
            'tw:max-compact-wide:text-fine tw:max-narrow:text-fine',
          )}
        >
          {children}
        </span>
      </div>
      <div
        className={clsx(
          'tw:flex tw:items-center tw:gap-md tw:flex-none',
          'tw:max-wide:gap-sm',
          'tw:max-desktop:gap-2.5',
          'tw:max-handset-wide:gap-sm',
          'tw:max-compact-wide:gap-1.25',
          'tw:max-narrow:gap-1.5',
        )}
      >
        <Button
          className="tw:max-handset-wide:text-caption tw:max-narrow:text-micro"
          appearance="link"
          onClick={actions.manage}
        >
          管理组合
        </Button>
        <Button
          className={clsx(
            'tw:text-label',
            'tw:max-desktop:p-0 tw:max-desktop:text-label tw:max-desktop:text-accent',
            'tw:max-desktop:[background:none] tw:max-desktop:gap-0.75',
            'tw:max-desktop:enabled:hover:opacity-76 tw:max-desktop:enabled:hover:[filter:none]',
            'tw:max-desktop:enabled:hover:not-active:bg-transparent',
            'tw:max-desktop:enabled:active:bg-selected',
            'tw:max-handset-wide:text-caption',
            'tw:max-narrow:text-micro',
            'tw:max-compact-wide:[&_svg]:w-3.5',
          )}
          icon="Add"
          onClick={actions.create}
        >
          新建公寓
        </Button>
      </div>
    </div>
  );
}

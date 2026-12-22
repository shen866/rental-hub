import { clsx } from 'clsx';
import { type ComponentProps } from 'react';

export function FieldActions(props: ComponentProps<'div'>) {
  return (
    <div
      className={clsx(
        'tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_--spacing(8.5)] tw:gap-sm tw:items-end',
        'tw:[&>button]:min-w-0 tw:[&>button]:w-full',
      )}
      {...props}
    />
  );
}

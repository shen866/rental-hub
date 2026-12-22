import { clsx } from 'clsx';
import { type ReactNode } from 'react';

const asideClasses = clsx(
  'tw:grid tw:gap-[var(--group-gap)]',
  'tw:max-desktop:hidden',
);
export function DashboardAside({ children }: { children: ReactNode }) {
  return (
    <div
      className={clsx(
        asideClasses,
        'tw:desktop:[grid-column:2] tw:desktop:[grid-row:1/3] tw:desktop:mt-29',
      )}
    >
      {children}
    </div>
  );
}

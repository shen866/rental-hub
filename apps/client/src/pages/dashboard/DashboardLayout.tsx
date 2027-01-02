import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { flatButtonClasses } from '@rental-hub/ui/styles';

const dashClasses = clsx(
  flatButtonClasses,
  'tw:[&_svg]:block',
  'tw:grid tw:grid-cols-[minmax(0,1.65fr)_minmax(var(--dashboard-aside-min),1fr)] tw:gap-6',
  'tw:items-start',
  'tw:max-wide:gap-lg tw:max-wide:grid-cols-[minmax(0,1fr)_var(--dashboard-aside-width)]',
  'tw:max-desktop:flex tw:max-desktop:flex-col tw:max-desktop:gap-0',
  'tw:max-desktop:*:w-full',
  'tw:desktop:gap-[var(--group-gap)]',
);
export function DashboardLayout({ children }: { children: ReactNode }) {
  return <div className={dashClasses}>{children}</div>;
}

export function DashboardMain({ children }: { children: ReactNode }) {
  return (
    <div className="tw:max-desktop:contents tw:min-w-0 tw:desktop:grid tw:desktop:gap-[var(--group-gap)]">
      {children}
    </div>
  );
}

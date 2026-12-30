import { clsx } from 'clsx';
import { type ReactNode } from 'react';

export const panelClasses = clsx(
  'tw:p-card-pad tw:min-w-0',
  'tw:[&>h2]:mb-sm',
  'tw:bg-surface tw:rounded-card tw:shadow-card',
);
export function DashboardPanel({ children }: { children: ReactNode }) {
  return (
    <div
      data-drawer-surface=""
      className={clsx(panelClasses, 'tw:max-desktop:hidden')}
    >
      {children}
    </div>
  );
}

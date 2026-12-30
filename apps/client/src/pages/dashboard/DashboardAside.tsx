import type { ReactNode } from 'react';

export function DashboardAside({ children }: { children: ReactNode }) {
  return (
    <div className="tw:min-w-0 tw:grid tw:gap-[var(--group-gap)] tw:max-desktop:contents">
      {children}
    </div>
  );
}

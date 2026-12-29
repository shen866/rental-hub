import { type ReactNode } from 'react';

export function FlowList({ children }: { children: ReactNode }) {
  return (
    <div className="tw:mt-card-gap tw:rounded-card tw:shadow-card tw:bg-surface">
      {children}
    </div>
  );
}

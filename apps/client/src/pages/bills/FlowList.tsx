import { type ReactNode } from 'react';

export function FlowList({ children }: { children: ReactNode }) {
  return (
    <div className="tw:rounded-card tw:shadow-card tw:bg-surface">
      {children}
    </div>
  );
}

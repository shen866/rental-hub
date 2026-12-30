import { type ReactNode } from 'react';

const apartmentsClasses = 'tw:grid tw:gap-card-gap';
export function ApartmentGrid({ children }: { children: ReactNode }) {
  return <div className={apartmentsClasses}>{children}</div>;
}

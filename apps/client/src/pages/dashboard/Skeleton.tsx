import { clsx } from 'clsx';
import styles from './Skeleton.module.css';

export function Skeleton({
  className,
  inverse = false,
}: {
  className?: string;
  inverse?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        styles.bar,
        inverse && styles.inverse,
        'tw:inline-block tw:align-middle tw:max-w-full tw:rounded-full',
        className ?? 'tw:w-16 tw:h-3',
      )}
    />
  );
}

export function TextSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className="tw:w-full tw:grid tw:gap-md tw:py-md"
    >
      <Skeleton className="tw:w-1/3 tw:h-4" />
      <Skeleton className="tw:w-5/6 tw:h-3" />
      <Skeleton className="tw:w-3/5 tw:h-3" />
    </div>
  );
}

export function RoomSkeleton() {
  return (
    <span
      role="status"
      aria-label="正在读取房态"
      aria-busy="true"
      className="tw:grid tw:grid-cols-4 tw:gap-1 tw:self-center"
    >
      {Array.from({ length: 12 }, (_, i) => (
        <Skeleton key={i} className="tw:w-3 tw:h-2" />
      ))}
    </span>
  );
}

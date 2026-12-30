import { clsx } from 'clsx';

/** 将入住、将退房等附加信息可在房态格内分行。 */
export function RoomMarkers({
  markers,
  compact = false,
}: {
  markers?: string;
  compact?: boolean;
}) {
  if (!markers) return null;
  return (
    <span
      className={clsx(
        'tw:flex tw:flex-wrap tw:justify-center tw:gap-0.5 tw:text-fine tw:font-medium',
        compact ? 'tw:leading-none' : 'tw:leading-tight',
      )}
    >
      {markers.split(' ').map((label) => (
        <span key={label} className="tw:whitespace-nowrap">
          {label}
        </span>
      ))}
    </span>
  );
}

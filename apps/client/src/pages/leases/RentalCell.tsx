import { clsx } from 'clsx';
import { floorButtonClasses } from '../../components/business/styles';

import { Button } from '../../components/ui';

/** 可带看矩阵区分可出租、已预订和即将退租。 */
export function RentalCell({
  r,
  selected,
  open,
}: {
  r: {
    no: string;
    price: string;
    vacant: boolean;
    reserved: boolean;
    checkout?: string;
    expires?: string;
  };
  selected: boolean;
  open: () => void;
}) {
  const status = r.vacant ? '可出租' : r.reserved ? '已预订' : '即将退租';
  const date = (r.checkout ?? r.expires)?.slice(5, 10);
  const timing =
    !r.reserved && !r.vacant && date
      ? `${date} ${r.checkout ? '退房' : '到期'}`
      : undefined;
  return (
    <Button
      appearance="plain"
      aria-pressed={selected}
      aria-label={[r.no, r.price, status, timing].filter(Boolean).join(' ')}
      className={clsx(
        floorButtonClasses,
        'tw:border-l-3 tw:border-current tw:inset-ring tw:inset-ring-current/20',
        'tw:min-w-0 tw:leading-tight tw:hover:shadow-hover-cell',
        r.vacant
          ? 'tw:text-success-fg tw:bg-success-bg/35'
          : r.reserved
            ? 'tw:bg-info-bg/35 tw:text-info-fg'
            : 'tw:bg-warning-bg/35 tw:text-warning-fg',
      )}
      onClick={open}
    >
      <b
        className="tw:max-w-full tw:truncate tw:text-text tw:tabular-nums"
        title={r.no}
      >
        {r.no}
      </b>
      <span
        className="tw:max-w-full tw:truncate tw:text-micro tw:font-semibold tw:tabular-nums"
        title={r.price}
      >
        {r.price}
      </span>
      {timing && (
        <span className="tw:text-fine tw:leading-none tw:tracking-tight tw:whitespace-nowrap tw:tabular-nums">
          {timing}
        </span>
      )}
    </Button>
  );
}

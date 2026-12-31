import { clsx } from 'clsx';
import { floorButtonClasses } from '../../components/business/styles';

import { Button } from '../../components/ui';

const regularPriceLength = '¥9,999'.length;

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
  selected?: boolean;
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
        'tw:min-w-0 tw:leading-none tw:hover:shadow-hover-cell',
        r.vacant
          ? 'tw:text-success-fg tw:bg-success-bg'
          : r.reserved
            ? 'tw:bg-info-bg tw:text-info-fg'
            : 'tw:bg-warning-bg tw:text-warning-fg',
      )}
      onClick={open}
    >
      <span className="tw:grid tw:w-full tw:grid-cols-1 tw:gap-0.75 tw:pl-1.5 tw:text-left tw:tabular-nums">
        <span className="tw:truncate tw:text-micro tw:font-medium" title={r.no}>
          {r.no}
        </span>
        <b
          className={clsx(
            'tw:truncate tw:tracking-tight',
            r.price.length > regularPriceLength
              ? 'tw:text-caption'
              : 'tw:text-body-size',
          )}
          title={r.price}
        >
          {r.price}
        </b>
        {timing && (
          <span className="tw:text-fine tw:tracking-tight tw:whitespace-nowrap">
            {timing}
          </span>
        )}
      </span>
    </Button>
  );
}

import { clsx } from 'clsx';
import { floorButtonClasses } from '../../components/business/styles';

import { Button } from '@rental-hub/ui';

const regularPriceLength = '¥9,999'.length;

/** 仅在可出租房间中选择。 */
export function RentalCell({
  r,
  selected,
  open,
}: {
  r: {
    no: string;
    price: string;
  };
  selected?: boolean;
  open: () => void;
}) {
  return (
    <Button
      appearance="plain"
      aria-pressed={selected}
      aria-label={[r.no, r.price, '可出租'].join(' ')}
      className={clsx(
        floorButtonClasses,
        'tw:min-w-0 tw:leading-none tw:hover:shadow-hover-cell',
        'tw:text-success-fg tw:bg-success-bg',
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
      </span>
    </Button>
  );
}

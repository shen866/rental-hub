import { clsx } from 'clsx';
import { floorButtonClasses } from '../../components/business/styles';

import { Button } from '../../components/ui';
import styles from './RentalCell.module.css';
/** 可带看矩阵区分空置和计划退租的日期。 */
export function RentalCell({
  r,
  selected,
  open,
}: {
  r: {
    no: string;
    price: string;
    vacant: boolean;
    checkout?: string;
    expires?: string;
  };
  selected: boolean;
  open: () => void;
}) {
  return (
    <Button
      appearance="plain"
      aria-pressed={selected}
      className={clsx(
        floorButtonClasses,
        styles.room,
        'tw:hover:shadow-hover-cell',
        r.vacant
          ? 'tw:text-vacant-fg tw:bg-vacant-bg'
          : 'tw:py-1.25 tw:bg-reserved-bg tw:text-reserved-fg',
      )}
      onClick={open}
    >
      <b>{r.no}</b>
      <span className="tw:text-micro tw:tabular-nums">{r.price}</span>
      {!r.vacant && (
        <span className={clsx(styles.expiry, 'tw:text-fine tw:tabular-nums')}>
          {(r.checkout ?? r.expires)?.slice(5, 10)}{' '}
          {r.checkout ? '退房' : '到期'}
        </span>
      )}
    </Button>
  );
}

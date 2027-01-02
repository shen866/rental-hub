import { clsx } from 'clsx';
import { RoomMarkers, type Unit } from '../../components/business';
import { cardClasses, listCardClasses } from '@rental-hub/ui/styles';
import { Button, Icon } from '@rental-hub/ui';

import type { Attributes } from '../leases/viewing';
export type InventoryRow = Unit &
  Attributes & {
    available: boolean;
    reserved: boolean;
    arrival?: string;
    schedule?: string;
    apt: string;
    apartment: string;
    vacant: boolean;
    occupied: boolean;
    spec: string;
    amount: string;
    monthly: boolean;
    badge: string;
  };
/** 房间列表的挂牌资料和房态标签。 */
export function InventoryCard({
  r,
  open,
}: {
  r: InventoryRow;
  open: () => void;
}) {
  return (
    <Button
      appearance="plain"
      data-drawer-surface=""
      className={clsx(
        cardClasses,
        listCardClasses,
        'tw:grid tw:grid-rows-[auto_1fr_auto] tw:grid-cols-[minmax(0,1fr)_auto_auto]',
        'tw:items-start tw:gap-x-sm tw:gap-y-xs tw:text-left tw:text-text tw:font-normal tw:wrap-anywhere',
      )}
      type="button"
      onClick={open}
    >
      <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-xs">
        <b className="tw:text-row-title tw:[text-wrap:balance]">
          {r.no} · {r.apartment}
        </b>
        <RoomMarkers markers={r.markers} />
      </span>
      <span
        data-tone={r.tone}
        className={clsx(
          'tw:rounded-pill tw:bg-(--tone)',
          'tw:text-micro tw:font-semibold tw:text-(color:--solid)',
          'tw:py-0.75 tw:px-sm',
        )}
      >
        {r.badge}
      </span>
      <span className="tw:col-start-3 tw:row-[1/4] tw:self-center">
        <Icon name="Right" size={15} />
      </span>
      <small className="tw:col-span-2">
        {[r.spec, r.schedule].filter(Boolean).join(' · ')}
      </small>
      <span className="tw:col-span-2 tw:row-start-3 tw:self-end tw:tabular-nums">
        <b>{r.amount}</b> {r.monthly && <small>/ 月</small>}
      </span>
    </Button>
  );
}

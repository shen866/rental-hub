import { clsx } from 'clsx';
import { RoomMarkers, type Unit } from '../../components/business';
import { cardClasses } from '../../components/ui/styles';
import { Button, Icon } from '../../components/ui';

export type InventoryRow = Unit & {
  apt: string;
  title: string;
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
      className={clsx(cardClasses, 'tw:text-left tw:text-text tw:font-normal')}
      type="button"
      onClick={open}
    >
      <span className="tw:flex-1 tw:min-w-0">
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-xs">
          <h3>{r.title}</h3>
          <RoomMarkers markers={r.markers} />
        </div>
        <small>{r.spec}</small>
        <div className="tw:mt-3.25">
          <b>{r.amount}</b> {r.monthly && <small>/ 月</small>}
        </div>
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
      <Icon name="Right" size={15} />
    </Button>
  );
}

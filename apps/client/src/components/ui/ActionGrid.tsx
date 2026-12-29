import { clsx } from 'clsx';
import { Badge } from './Badge';
import { type IconName, Icon } from './Icon';

export type Action = {
  id: string;
  disabled?: boolean;
  primary?: boolean;
  icon: IconName;
  label: string;
  count?: number;
  onClick: () => void;
};
/**
 * 操作网格。详情内多项操作。
 * items 定义各操作，每行四项。标题后使用 gapBefore="sm"，父层已提供间距时使用 "none"。
 *
 * @example
 * ```tsx
 * <ActionGrid items={items} />
 * ```
 */
export function ActionGrid({
  items,
  gapBefore = 'lg',
}: {
  items: Action[];
  gapBefore?: 'none' | 'sm' | 'lg';
}) {
  if (!items.length) return null;
  return (
    <div
      data-drawer-surface=""
      className={clsx(
        aptActionsStyle,
        gapBefore === 'lg' && 'tw:mt-group-gap',
        gapBefore === 'sm' && 'tw:mt-sm',
      )}
    >
      {items.map(({ id, disabled, primary, icon, label, count, onClick }) => (
        <button
          className={clsx(
            'tw:w-full tw:min-w-0 tw:p-[var(--action-pad)]',
            'tw:aspect-[10/9] tw:flex-col tw:gap-xs',
            'tw:font-normal tw:text-caption tw:wrap-anywhere',
            'tw:focus-visible:outline-accent',
            'tw:rounded-card tw:shadow-card',
            primary
              ? 'tw:bg-brand tw:text-inverse'
              : 'tw:bg-surface tw:text-text',
            'tw:max-phone:text-micro',
          )}
          key={id}
          disabled={disabled}
          type="button"
          onClick={onClick}
        >
          <span
            className={clsx(
              'tw:relative tw:grid tw:place-items-center',
              !primary && 'tw:text-accent',
            )}
          >
            <Icon name={icon} size={21} />
            <Badge label={count + ' 项待办'} count={count} />
          </span>
          <b>{label}</b>
        </button>
      ))}
    </div>
  );
}
const aptActionsStyle =
  'tw:grid tw:grid-cols-4 tw:text-center tw:gap-action-gap';
